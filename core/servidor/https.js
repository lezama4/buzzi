// HTTPS local para los móviles: sin él, Chrome no da el micro directo ni los sensores de movimiento.
//  - Certificado de Let's Encrypt para `dominio`, pedido y renovado con lego (reto DNS en Cloudflare).
//  - Registro A público `dominio` → IP del portátil en casa. El juego sigue yendo solo por la LAN.
// Es un extra: si falta la clave, el certificado, Internet o el nombre no resuelve, se juega por HTTP.
import { execFile } from 'node:child_process'
import { X509Certificate } from 'node:crypto'
import dns from 'node:dns/promises'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:https'
import { dirname, join } from 'node:path'
import { setTimeout as esperar } from 'node:timers/promises'

const DIA = 24 * 60 * 60 * 1000
const RENOVAR_DIAS = 30
// Let's Encrypt corta a los 5 fallos por hora: entre dos intentos fallidos se espera de sobra.
const ESPERA_TRAS_FALLO = 20 * 60 * 1000
const REVISION = { listo: 60 * 60 * 1000, pendiente: 60 * 1000 }
const LEGO_MAXIMO = 5 * 60 * 1000
// Tropiezos de Let's Encrypt que se pasan solos: lo que acaba de crear tarda unos segundos en existir para
// todos sus servidores («account not found», «No such authorization»…). No cuentan para su límite de fallos.
const PASAJERO = /accountDoesNotExist|badNonce|serverInternal|No such (authorization|order|challenge)|error: 5\d\d/
const INTENTOS = 3
const TTL = 600
const API = 'https://api.cloudflare.com/client/v4'

// Hay routers que interceptan el DNS normal y contestan ellos, con respuestas viejas, aunque se pregunte
// a 1.1.1.1. Preguntando por HTTPS no pueden: esta es la única forma de saber qué ve Internet.
const SERVICIOS_DNS = ['https://cloudflare-dns.com/dns-query', 'https://dns.google/resolve']
export async function preguntarFuera(nombre, tipo, pedir = fetch) {
  let ultimo
  for (const servicio of SERVICIOS_DNS) {
    try {
      const respuesta = await pedir(`${servicio}?name=${encodeURIComponent(nombre)}&type=${tipo}`, {
        headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(5000),
      })
      const numero = { A: 1, NS: 2 }[tipo]
      return ((await respuesta.json()).Answer ?? []).filter(({ type }) => type === numero).map(({ data }) => data.replace(/\.$/, ''))
    } catch (error) {
      ultimo = error
    }
  }
  throw ultimo
}

export function leerClave(texto) {
  const linea = texto.split(/\r?\n/).find(renglon => /^\s*CLOUDFLARE_DNS_API_TOKEN\s*=/.test(renglon))
  const valor = linea?.slice(linea.indexOf('=') + 1).trim().replace(/^(['"])(.*)\1$/, '$2')
  return /^[\w-]{20,200}$/.test(valor ?? '') ? valor : null
}

// Apunta el nombre a la IP del portátil. Solo toca ese registro A.
export async function apuntarNombre({ dominio, zona, ip, clave, pedir = fetch, servidoresDe = async () => null }) {
  async function llamar(ruta, method = 'GET', cuerpo) {
    const respuesta = await pedir(API + ruta, {
      method, signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
      ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
    })
    const datos = await respuesta.json().catch(() => null)
    if (!respuesta.ok || !datos?.success) {
      const error = new Error(`Cloudflare respondió ${respuesta.status}`)
      error.clave = [400, 401, 403].includes(respuesta.status)
      throw error
    }
    return datos.result
  }
  const [encontrada] = await llamar(`/zones?name=${encodeURIComponent(zona)}`)
  if (!encontrada) throw Object.assign(new Error('La clave no puede ver el dominio'), { clave: true })
  // Un dominio dado de alta pero sin activar acepta registros que nadie ve: hay que decirlo.
  const pedidos = (encontrada.name_servers ?? []).map(nombre => nombre.toLowerCase())
  const reales = (await servidoresDe(zona).catch(() => null))?.map(nombre => nombre.toLowerCase())
  if (encontrada.status !== 'active' || (reales && !reales.some(nombre => pedidos.includes(nombre)))) {
    throw Object.assign(new Error(`${zona} (${encontrada.status}): esta cuenta usa ${pedidos.join(', ')} y el dominio apunta a ${reales?.join(', ') ?? '?'}`), { zona: true })
  }
  const base = `/zones/${encontrada.id}/dns_records`
  const registros = await llamar(`${base}?type=A&name=${encodeURIComponent(dominio)}`)
  const registro = { type: 'A', name: dominio, content: ip, ttl: TTL, proxied: false }
  const [actual] = registros
  if (!actual) await llamar(base, 'POST', registro)
  else if (actual.content !== ip || actual.proxied || actual.ttl !== TTL) await llamar(`${base}/${actual.id}`, 'PUT', registro)
  // Si KabiGames se cerró mientras pedía un certificado queda un reto a medias, y Cloudflare rechaza el siguiente.
  const retos = await llamar(`${base}?type=TXT&name=${encodeURIComponent('_acme-challenge.' + dominio)}`)
  for (const { id } of retos) await llamar(`${base}/${id}`, 'DELETE')
}

// lego guarda <nombre>.crt y <nombre>.key en alguna subcarpeta según la versión: se busca, no se supone.
export async function leerCertificado(carpeta, dominio, ahora = Date.now()) {
  const archivos = await readdir(carpeta, { recursive: true }).catch(() => [])
  let mejor = null
  for (const relativa of archivos.filter(nombre => nombre.endsWith('.crt') && !nombre.endsWith('.issuer.crt'))) {
    try {
      const cert = await readFile(join(carpeta, relativa))
      const key = await readFile(join(carpeta, relativa.replace(/\.crt$/, '.key')))
      const x509 = new X509Certificate(cert)
      const caduca = Date.parse(x509.validTo)
      if (!x509.checkHost(dominio) || caduca <= ahora) continue
      if (!mejor || caduca > mejor.caduca) mejor = { cert, key, caduca }
    } catch {
      // Un par a medias o ilegible no vale: se sigue buscando.
    }
  }
  return mejor
}

function ejecutarLego({ programa, carpeta, dominio, clave, servidor }) {
  const argumentos = ['--log.format', 'text', 'run', '--accept-tos', '--dns', 'cloudflare', '--domains', dominio,
    '--account-id', 'kabigames', '--key-type', 'EC256', '--path', carpeta, '--renew-days', String(RENOVAR_DIAS),
    // Sin comprobar la propagación desde aquí: un router que intercepta el DNS la daría por fallida siempre.
    // Cloudflare publica en segundos y quien lo comprueba de verdad es Let's Encrypt, desde fuera.
    '--dns.propagation.wait', '30s', '--dns.resolvers', '1.1.1.1:53', '--dns.resolvers', '8.8.8.8:53', '--no-random-sleep',
    ...(servidor ? ['--server', servidor] : [])]
  return new Promise((bien, mal) => {
    execFile(programa, argumentos, {
      windowsHide: true, timeout: LEGO_MAXIMO, maxBuffer: 1024 * 1024,
      // La clave viaja por el entorno: en los argumentos la vería cualquier programa del portátil.
      env: { ...process.env, CLOUDFLARE_DNS_API_TOKEN: clave },
    }, (error, salida, avisos) => {
      if (!error) return bien()
      const ultimas = `${avisos}\n${salida}`.trim().split('\n').slice(-3).join(' · ').replaceAll(clave, '***').slice(0, 600)
      mal(new Error(ultimas || 'lego no terminó'))
    })
  })
}

export function crearHttps({
  dirDatos, dominio, zona = dominio.split('.').slice(-2).join('.'), puerto = 443, ip, alCambiar = () => {},
  manejar, manejarUpgrade,
  carpetaConfig = process.env.KABIGAMES_CONFIG || join(dirname(dirDatos), 'config'),
  programa = join(dirname(carpetaConfig), 'herramientas', process.platform === 'win32' ? 'lego.exe' : 'lego'),
  // Para las pruebas.
  pausa = 15_000, pedir = fetch, lego = ejecutarLego, ahora = Date.now, servidorAcme = process.env.KABIGAMES_ACME,
  resolver = nombre => dns.lookup(nombre, { family: 4 }).then(({ address }) => address),
  resolverPublico = async nombre => (await preguntarFuera(nombre, 'A'))[0] ?? null,
  servidoresDe = async nombre => { const lista = await preguntarFuera(nombre, 'NS'); return lista.length ? lista : null },
}) {
  const carpeta = join(carpetaConfig, 'https')
  const marcaFallo = join(carpeta, 'ultimo-fallo.txt')
  let estado = { estado: 'sin-configurar', detalle: null, caduca: null }
  let servidor = null
  const conexiones = new Set()
  let puertoReal = null
  let ipApuntada = null
  let temporizador
  let enMarcha = null
  let cerrado = false

  function cambiar(nuevo) {
    const siguiente = { ...estado, detalle: null, ...nuevo }
    if (JSON.stringify(siguiente) === JSON.stringify(estado)) return
    estado = siguiente
    alCambiar(estado)
  }

  async function servir(certificado) {
    if (servidor) {
      servidor.setSecureContext({ cert: certificado.cert, key: certificado.key })
    } else {
      const nuevo = createServer({ cert: certificado.cert, key: certificado.key, minVersion: 'TLSv1.2' })
      // Un solo juego detrás de las dos puertas: todo se entrega al servidor HTTP de siempre.
      nuevo.on('request', manejar)
      nuevo.on('upgrade', manejarUpgrade)
      nuevo.on('tlsClientError', () => {})
      nuevo.on('secureConnection', conexion => {
        conexiones.add(conexion)
        conexion.on('close', () => conexiones.delete(conexion))
      })
      await new Promise((bien, mal) => {
        nuevo.once('error', mal)
        nuevo.listen(puerto, () => { nuevo.off('error', mal); bien() })
      })
      nuevo.on('error', () => {})
      servidor = nuevo
      puertoReal = nuevo.address().port
    }
    cambiar({ caduca: certificado.caduca })
  }

  async function falloReciente() {
    try {
      return ahora() - (await stat(marcaFallo)).mtimeMs < ESPERA_TRAS_FALLO
    } catch {
      return false
    }
  }

  async function revisarUnaVez() {
    let certificado = await leerCertificado(carpeta, dominio, ahora())
    if (certificado) await servir(certificado)
    const clave = leerClave(await readFile(join(carpetaConfig, '.env'), 'utf8').catch(() => ''))
    // Sin clave aún vale un certificado ya emitido; sin ninguno de los dos, no hay nada que hacer.
    if (!clave && !certificado) return cambiar({ estado: 'sin-configurar' })
    if (!certificado) cambiar({ estado: 'preparando' })
    const destino = ip()
    let problema = null
    if (clave && ipApuntada !== destino) {
      try {
        await apuntarNombre({ dominio, zona, ip: destino, clave, pedir, servidoresDe })
        ipApuntada = destino
      } catch (error) {
        problema = error.zona ? { estado: 'dominio', detalle: error.message } : error.clave ? { estado: 'clave', detalle: error.message } : { estado: 'sin-internet', detalle: null }
      }
    }
    const pocosDias = !certificado || certificado.caduca - ahora() < RENOVAR_DIAS * DIA
    if (clave && pocosDias && !problema && !await falloReciente()) {
      if (!existsSync(programa) && lego === ejecutarLego) problema = { estado: 'sin-lego', detalle: programa }
      else {
        await mkdir(carpeta, { recursive: true })
        try {
          const pedirCertificado = () => lego({ programa, carpeta, dominio, clave, servidor: servidorAcme })
          for (let intento = 1; ; intento++) {
            try {
              await pedirCertificado()
              break
            } catch (error) {
              if (intento === INTENTOS || cerrado || !PASAJERO.test(error.message)) throw error
              await esperar(pausa * intento)
            }
          }
          certificado = await leerCertificado(carpeta, dominio, ahora())
          if (!certificado) throw new Error('lego terminó sin dejar un certificado válido')
          if (!cerrado) await servir(certificado)
        } catch (error) {
          await writeFile(marcaFallo, error.message).catch(() => {})
          // La próxima vez se vuelve a limpiar lo que este intento haya dejado en el DNS.
          ipApuntada = null
        }
      }
    }
    if (!certificado) {
      const detalle = await readFile(marcaFallo, 'utf8').catch(() => null)
      return cambiar({ caduca: null, ...(problema ?? { estado: 'sin-certificado', detalle }) })
    }
    const casa = await resolver(dominio).catch(() => null)
    if (casa === destino) return cambiar({ estado: 'listo' })
    const fuera = await resolverPublico(dominio).catch(() => null)
    // Fuera se ve bien y en casa no: el router esconde las direcciones privadas.
    if (fuera === destino) return cambiar({ estado: 'router' })
    cambiar(problema ?? { estado: fuera || casa ? 'propagando' : 'sin-internet' })
  }

  function revisar() {
    if (cerrado) return Promise.resolve()
    clearTimeout(temporizador)
    enMarcha ??= revisarUnaVez()
      .catch(error => cambiar({ estado: 'puerto', detalle: error.code ?? error.message }))
      .finally(() => {
        enMarcha = null
        if (cerrado || estado.estado === 'sin-configurar') return
        temporizador = setTimeout(revisar, estado.estado === 'listo' ? REVISION.listo : REVISION.pendiente)
        temporizador.unref()
      })
    return enMarcha
  }

  return {
    revisar,
    get estado() { return estado },
    // Dirección que puede probar un móvil; cada uno decide por su cuenta si le funciona.
    get url() {
      if (!servidor || !estado.caduca || estado.caduca <= ahora()) return null
      return `https://${dominio}${puertoReal === 443 ? '' : ':' + puertoReal}`
    },
    esSuya(req) {
      if (!servidor || !req.socket.encrypted) return false
      const host = String(req.headers.host).toLowerCase()
      return host === `${dominio}:${puertoReal}` || (puertoReal === 443 && host === dominio)
    },
    async cerrar() {
      cerrado = true
      clearTimeout(temporizador)
      if (!servidor) return
      const cierre = new Promise(terminar => servidor.close(terminar))
      // Las de los mandos son WebSocket: closeAllConnections() no las cuenta y el cierre no acabaría nunca.
      for (const conexion of conexiones) conexion.destroy()
      servidor.closeAllConnections()
      await cierre
    },
  }
}
