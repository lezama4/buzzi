import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { request } from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { io } from 'socket.io-client'
import { arrancar } from '../core/servidor/index.js'
import { apuntarNombre, crearHttps, leerCertificado, leerClave, preguntarFuera } from '../core/servidor/https.js'
import { EV } from '../core/compartido/eventos.js'

const DOMINIO = 'juegos.ejemplo.test'
const CLAVE = 'clave-de-prueba-0123456789-abcdef'
const taller = mkdtempSync(join(tmpdir(), 'kabigames-https-'))
after(() => rmSync(taller, { recursive: true, force: true }))

// Certificados de usar y tirar: nunca se guarda ninguna clave en el repositorio.
function emitir(nombre, { dias = 90, dominio = DOMINIO } = {}) {
  const carpeta = join(taller, nombre)
  mkdirSync(carpeta)
  const { status, error } = spawnSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1',
    '-nodes', '-days', String(dias), '-subj', `/CN=${dominio}`, '-addext', `subjectAltName=DNS:${dominio}`,
    '-keyout', join(carpeta, `${dominio}.key`), '-out', join(carpeta, `${dominio}.crt`)])
  return !error && status === 0 ? carpeta : null
}
const emitido = emitir('bueno')
const conOpenssl = { skip: emitido ? false : 'openssl no está instalado' }

function casa({ clave = CLAVE, certificado } = {}) {
  const raiz = mkdtempSync(join(taller, 'casa-'))
  const dirDatos = join(raiz, 'datos')
  mkdirSync(join(raiz, 'config', 'https'), { recursive: true })
  mkdirSync(dirDatos)
  if (clave) writeFileSync(join(raiz, 'config', '.env'), `CLOUDFLARE_DNS_API_TOKEN=${clave}\n`)
  if (certificado) cpSync(certificado, join(raiz, 'config', 'https', 'certificates'), { recursive: true })
  return { raiz, dirDatos, carpeta: join(raiz, 'config', 'https') }
}

function cloudflare(registros = [], estadoZona = 'active') {
  const llamadas = []
  const retos = []
  return {
    llamadas, registros, retos,
    async pedir(url, { method = 'GET', body, headers }) {
      const { pathname, searchParams } = new URL(url)
      llamadas.push(`${method} ${pathname.replace('/client/v4', '')}`)
      if (headers.Authorization !== `Bearer ${CLAVE}`) return Response.json({ success: false }, { status: 403 })
      if (pathname.endsWith('/zones')) return Response.json({ success: true, result: searchParams.get('name') === 'ejemplo.test' ? [{ id: 'z1', status: estadoZona, name_servers: ['a.ns', 'b.ns'] }] : [] })
      if (method === 'DELETE') { retos.length = 0; return Response.json({ success: true, result: {} }) }
      if (method === 'GET') return Response.json({ success: true, result: searchParams.get('type') === 'TXT' ? retos : registros })
      registros[0] = { id: 'r1', ...JSON.parse(body) }
      return Response.json({ success: true, result: registros[0] })
    },
  }
}

const sinJuego = { manejar: (_req, res) => res.end('juego'), manejarUpgrade() {} }

test('la clave se lee del .env y se rechaza lo que no lo parece', () => {
  assert.equal(leerClave(`# nota\r\nOTRA=1\r\nCLOUDFLARE_DNS_API_TOKEN="${CLAVE}"\r\n`), CLAVE)
  for (const malo of ['', 'CLOUDFLARE_DNS_API_TOKEN=', 'CLOUDFLARE_DNS_API_TOKEN=corta', `CLOUDFLARE_DNS_API_TOKEN=${CLAVE} --server x`]) {
    assert.equal(leerClave(malo), null)
  }
})

test('el nombre se apunta a la IP y no se toca si ya está bien', async () => {
  const cf = cloudflare()
  const datos = { dominio: DOMINIO, zona: 'ejemplo.test', clave: CLAVE, pedir: cf.pedir }
  await apuntarNombre({ ...datos, ip: '192.168.1.5' })
  assert.deepEqual({ ...cf.registros[0] }, { id: 'r1', type: 'A', name: DOMINIO, content: '192.168.1.5', ttl: 600, proxied: false })
  await apuntarNombre({ ...datos, ip: '192.168.1.5' })
  assert.equal(cf.llamadas.filter(llamada => !llamada.startsWith('GET')).length, 1)
  cf.retos.push({ id: 'viejo' })
  await apuntarNombre({ ...datos, ip: '192.168.1.9' })
  assert.equal(cf.retos.length, 0, 'limpia el reto que dejó un cierre a medias')
  assert.equal(cf.registros[0].content, '192.168.1.9')
  await assert.rejects(apuntarNombre({ ...datos, pedir: cloudflare([], 'moved').pedir, ip: '192.168.1.9' }), /moved.*a\.ns, b\.ns/)
  await assert.rejects(apuntarNombre({ ...datos, ip: '192.168.1.9', servidoresDe: async () => ['otra.ns'] }), /apunta a otra\.ns/)
  await assert.rejects(apuntarNombre({ ...datos, clave: 'x'.repeat(30), ip: '192.168.1.9' }), error => error.clave === true)
})

test('pregunta fuera por HTTPS y prueba el segundo servicio si falla el primero', async () => {
  const pedidos = []
  const pedir = async url => {
    pedidos.push(new URL(url).host)
    if (pedidos.length === 1) throw new TypeError('fetch failed')
    return Response.json({ Answer: [{ type: 5, data: 'alias.' }, { type: 1, data: '192.168.1.5' }] })
  }
  assert.deepEqual(await preguntarFuera(DOMINIO, 'A', pedir), ['192.168.1.5'])
  assert.deepEqual(pedidos, ['cloudflare-dns.com', 'dns.google'])
  assert.deepEqual(await preguntarFuera(DOMINIO, 'A', async () => Response.json({ Status: 3 })), [])
})

test('solo vale un certificado vigente, de este nombre y con su clave', conOpenssl, async () => {
  const { carpeta } = casa({ certificado: emitido })
  assert.ok((await leerCertificado(carpeta, DOMINIO)).caduca > Date.now())
  assert.equal(await leerCertificado(carpeta, 'otro.ejemplo.test'), null)
  assert.equal(await leerCertificado(carpeta, DOMINIO, Date.now() + 100 * 24 * 3600_000), null)
  rmSync(join(carpeta, 'certificates', `${DOMINIO}.key`))
  assert.equal(await leerCertificado(carpeta, DOMINIO), null)
})

test('pide el certificado, abre la puerta y distingue si el router esconde la dirección', conOpenssl, async t => {
  const { dirDatos, carpeta } = casa()
  const cf = cloudflare()
  let pedidos = 0
  let casaResuelve = '192.168.1.5'
  const cambios = []
  const https = crearHttps({
    dirDatos, dominio: DOMINIO, puerto: 0, ip: () => '192.168.1.5', ...sinJuego, pedir: cf.pedir,
    alCambiar: ({ estado }) => cambios.push(estado),
    async lego({ clave }) { pedidos++; assert.equal(clave, CLAVE); cpSync(emitido, join(carpeta, 'certificates'), { recursive: true }) },
    resolver: async () => casaResuelve, servidoresDe: async () => null, resolverPublico: async () => '192.168.1.5',
  })
  t.after(() => https.cerrar())
  assert.equal(https.url, null)
  await https.revisar()
  assert.equal(https.estado.estado, 'listo')
  assert.match(https.url, new RegExp(`^https://${DOMINIO}:\\d+$`))
  assert.equal(cambios[0], 'preparando')
  casaResuelve = null
  await https.revisar()
  assert.equal(https.estado.estado, 'router')
  // Aunque el router estorbe, la puerta sigue abierta para los móviles que sí la encuentren.
  assert.ok(https.url)
  assert.equal(pedidos, 1, 'con el certificado vigente no se vuelve a pedir')
})

test('un fallo de lego se cuenta sin la clave y no se repite enseguida', async t => {
  const { dirDatos } = casa()
  let pedidos = 0
  let hora = Date.now()
  const https = crearHttps({
    dirDatos, dominio: DOMINIO, puerto: 0, ip: () => '192.168.1.5', ...sinJuego, pedir: cloudflare().pedir, ahora: () => hora,
    async lego() { pedidos++; throw new Error('límite alcanzado') },
    resolver: async () => null, servidoresDe: async () => null, resolverPublico: async () => null,
  })
  t.after(() => https.cerrar())
  await https.revisar()
  await https.revisar()
  assert.equal(pedidos, 1)
  assert.deepEqual([https.estado.estado, https.estado.detalle, https.url], ['sin-certificado', 'límite alcanzado', null])
  hora += 21 * 60_000
  await https.revisar()
  assert.equal(pedidos, 2)
})

test('un tropiezo pasajero de Let’s Encrypt se reintenta en el momento, hasta tres veces', conOpenssl, async t => {
  const { dirDatos, carpeta } = casa()
  let pedidos = 0
  const https = crearHttps({
    dirDatos, dominio: DOMINIO, puerto: 0, pausa: 1, ip: () => '192.168.1.5', ...sinJuego, pedir: cloudflare().pedir,
    async lego() {
      if (++pedidos === 1) throw new Error('urn:ietf:params:acme:error:accountDoesNotExist')
      if (pedidos === 2) throw new Error('urn:ietf:params:acme:error:malformed :: No such authorization')
      cpSync(emitido, join(carpeta, 'certificates'), { recursive: true })
    },
    resolver: async () => '192.168.1.5', servidoresDe: async () => null, resolverPublico: async () => null,
  })
  t.after(() => https.cerrar())
  await https.revisar()
  assert.deepEqual([pedidos, https.estado.estado], [3, 'listo'])
})

test('sin configurar no llama a nadie; sin Internet vale el certificado guardado', conOpenssl, async t => {
  const nadie = () => { throw new Error('no debía llamar') }
  const vacio = crearHttps({ dirDatos: casa({ clave: null }).dirDatos, dominio: DOMINIO, puerto: 0, ip: () => '1.2.3.4', ...sinJuego,
    pedir: nadie, lego: nadie, resolver: nadie, resolverPublico: nadie, servidoresDe: nadie })
  await vacio.revisar()
  assert.equal(vacio.estado.estado, 'sin-configurar')
  await vacio.cerrar()

  const caido = async () => { throw new TypeError('fetch failed') }
  const sinInternet = crearHttps({ dirDatos: casa({ certificado: emitido }).dirDatos, dominio: DOMINIO, puerto: 0, ip: () => '192.168.1.5',
    ...sinJuego, pedir: caido, lego: nadie, resolver: caido, resolverPublico: caido, servidoresDe: caido })
  t.after(() => sinInternet.cerrar())
  await sinInternet.revisar()
  assert.equal(sinInternet.estado.estado, 'sin-internet')
  assert.ok(sinInternet.url)
})

test('se juega por las dos puertas a la vez y un nombre ajeno no entra', conOpenssl, async t => {
  const { dirDatos } = casa({ clave: null, certificado: emitido })
  const juego = await arrancar({ puerto: 0, dirDatos, https: { dominio: DOMINIO, puerto: 0, resolver: async () => null, servidoresDe: async () => null, resolverPublico: async () => null } })
  t.after(() => juego.cerrar())
  await juego.seguro.revisar()
  const puerto = new URL(juego.seguro.url).port
  const ca = readFileSync(join(emitido, `${DOMINIO}.crt`))
  const pedir = (ruta, host = `${DOMINIO}:${puerto}`) => new Promise((bien, mal) => request({
    host: '127.0.0.1', port: puerto, path: ruta, servername: DOMINIO, ca, headers: { host },
  }, respuesta => { let texto = ''; respuesta.on('data', trozo => { texto += trozo }); respuesta.on('end', () => bien({ codigo: respuesta.statusCode, texto })) })
    .on('error', mal).end())
  const alli = JSON.parse((await pedir('/api/conexion')).texto)
  const aqui = await (await fetch(`http://127.0.0.1:${juego.puerto}/api/conexion`)).json()
  assert.equal(alli.id, aqui.id)
  assert.equal(aqui.https, juego.seguro.url)
  assert.match(aqui.http, /^http:\/\/[\d.]+:\d+$/)
  assert.equal((await pedir('/play')).codigo, 200)
  assert.equal((await pedir('/socket.io/?EIO=4&transport=polling', 'malo.test')).codigo, 403)

  const tele = io(`http://127.0.0.1:${juego.puerto}`, { transports: ['websocket'] })
  const movil = io(`https://127.0.0.1:${puerto}`, { transports: ['websocket'], ca, servername: DOMINIO, extraHeaders: { host: `${DOMINIO}:${puerto}` } })
  t.after(() => { tele.close(); movil.close() })
  const { sala } = await tele.timeout(3000).emitWithAck(EV.HOST_CREAR_SALA, {})
  const estado = new Promise(bien => movil.once(EV.JUGADOR_ESTADO, bien))
  const union = await movil.timeout(3000).emitWithAck(EV.JUGADOR_UNIRSE, { sala, perfilId: 'leire' })
  assert.equal(union.ok, true)
  assert.equal((await estado).yo.id, 'leire')
  // Con un mando conectado también se cierra: si no, la actualización se quedaría esperando.
  const corte = new Promise(bien => movil.once('disconnect', bien))
  await juego.seguro.cerrar()
  await corte
})

test('el puerto ocupado no tumba el juego', conOpenssl, async t => {
  const ocupado = createServer().listen(0)
  await new Promise(bien => ocupado.once('listening', bien))
  t.after(() => ocupado.close())
  const https = crearHttps({ dirDatos: casa({ clave: null, certificado: emitido }).dirDatos, dominio: DOMINIO, puerto: ocupado.address().port,
    ip: () => '192.168.1.5', ...sinJuego, resolver: async () => null, servidoresDe: async () => null, resolverPublico: async () => null })
  await https.revisar()
  assert.equal(https.estado.estado, 'puerto')
  assert.equal(https.url, null)
  await https.cerrar()
  assert.ok(!existsSync(join(taller, 'nada')))
})
