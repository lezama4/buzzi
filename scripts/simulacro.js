// Simulacro de una noche de juegos completa (H16): una sola sala, todas las apps seguidas,
// fallos inyectados (cortes de mandos, anfitrión y tele, basura, reinicio y caída del servidor)
// y medidas (duración, memoria, temporizadores, carga de red y esperas de más de 30 s).
//
// Uso: node scripts/simulacro.js [--solo buzzi-1,bingo,reinicio] [--sin-fallos] [--ausente] [--semilla 42]
//                                [--puerto 5204] [--informe ruta.md]
// --ausente: en cada juego un mando se queda sin batería a los 8 s y no vuelve hasta el final.
// El servidor se lanza como en producción: un proceso hijo con IPC (igual que el supervisor)
// y BUZZI_DATOS en un directorio temporal. Tarda unos 35 minutos con la noche entera.
import { fork } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { io } from 'socket.io-client'
import { ACCION, EV, FASE, INPUT, MANDO } from '../core/compartido/eventos.js'
import { crearAzar, crearBot, crearOcio, puedeActuar } from './bots.js'

// La medida de esperas vive en bots.js para que también la usen las partidas sueltas.
export { crearOcio, puedeActuar }

// Etapas de la noche, en orden. `reinicio` y `caida` no son juegos: son fallos del servidor.
export const NOCHE = [
  { id: 'buzzi-1', app: 'buzzi', nombre: 'KabiBuzzi rápida (1.ª)' },
  { id: 'bingo', app: 'bingo', nombre: 'Bingo', opciones: { bolas: 30 }, tardio: true },
  { id: 'quien', app: 'quien-es-quien', nombre: 'Quién es quién' },
  { id: 'parchis', app: 'parchis', nombre: 'Parchís (rápido)', opciones: { rapido: true } },
  { id: 'reinicio', nombre: 'Reinicio en punto seguro', reinicio: true },
  { id: 'penaltis', app: 'penaltis', nombre: 'Penaltis' },
  { id: 'huida', app: 'carriles', nombre: 'Huida' },
  { id: 'karts', app: 'karts', nombre: 'Karts' },
  { id: 'obstaculos', app: 'obstaculos', nombre: 'Obstáculos' },
  { id: 'barracas', app: 'barracas', nombre: 'Barracas (2 atracciones + tómbola)' },
  { id: 'buzzi-2', app: 'buzzi', nombre: 'KabiBuzzi rápida (2.ª)' },
  { id: 'caida', app: 'carriles', nombre: 'Huida con caída del servidor', caida: true },
]

const MINIJUEGOS_RAPIDA = 10
const LIMITE_ESPERA = 30_000
const LIMITE_ETAPA = 15 * 60_000
const INICIALES = ['atxitxe', 'leire', 'belen']
const TARDIO = 'koldobika'
const ahora = () => performance.now()
const dormir = ms => new Promise(ok => setTimeout(ok, ms))

// Cuánto habla el presentador mientras se juega: comentarios por minuto y el silencio más largo.
export function resumenVoces({ voces = [], tJugando, tResultados, jugando }) {
  const fin = tResultados ?? tJugando + jugando
  const dichas = voces.filter(t => t >= tJugando && t <= fin)
  const marcas = [tJugando, ...dichas, fin]
  const silencio = Math.max(0, ...marcas.slice(1).map((t, i) => t - marcas[i]))
  const minutos = Math.max(jugando, 1) / 60_000
  return `${dichas.length} frases (${(dichas.length / minutos).toFixed(1)} por minuto), silencio más largo ${Math.round(silencio / 1000)} s`
}

export function leerOpciones(argv) {
  const opciones = { solo: null, fallos: true, ausente: false, semilla: 42, puerto: Number(process.env.PORT ?? 5204), informe: null }
  for (let i = 0; i < argv.length; i++) {
    const argumento = argv[i]
    if (argumento === '--sin-fallos') {
      opciones.fallos = false
      continue
    }
    if (argumento === '--ausente') {
      opciones.ausente = true
      continue
    }
    const valor = argv[++i]
    if (valor === undefined) throw new Error('Falta el valor de ' + argumento)
    if (argumento === '--solo') opciones.solo = valor.split(',')
    else if (argumento === '--semilla') opciones.semilla = Number(valor)
    else if (argumento === '--puerto') opciones.puerto = Number(valor)
    else if (argumento === '--informe') opciones.informe = valor
    else throw new Error('Argumento inválido: ' + argumento)
  }
  const desconocida = opciones.solo?.find(id => !NOCHE.some(etapa => etapa.id === id))
  if (desconocida) throw new Error('Etapa desconocida: ' + desconocida)
  if (!Number.isInteger(opciones.semilla)) throw new Error('semilla debe ser un entero')
  if (!Number.isInteger(opciones.puerto) || opciones.puerto < 1 || opciones.puerto > 65535) throw new Error('puerto inválido')
  return opciones
}

// Cuenta eventos y bytes recibidos y recuerda el segundo más cargado.
export function crearContador() {
  let eventos = 0
  let bytes = 0
  let segundos = new Map()
  return {
    sumar(tamano, t) {
      eventos++
      bytes += tamano
      const segundo = Math.floor(t / 1000)
      segundos.set(segundo, (segundos.get(segundo) ?? 0) + 1)
    },
    // Devuelve lo acumulado y empieza de cero para la etapa siguiente.
    extraer() {
      const resumen = { eventos, bytes, pico: Math.max(0, ...segundos.values()) }
      eventos = 0
      bytes = 0
      segundos = new Map()
      return resumen
    },
  }
}

// Mensajes que un mando real nunca enviaría. Ninguno debe cambiar la partida ni tumbar el servidor.
// `otro` es el perfil de otro jugador: sirve para probar que nadie actúa en nombre ajeno.
export function mensajesBasura(otro) {
  const largo = 'x'.repeat(5000)
  const contaminado = JSON.parse('{"__proto__":{"esAnfitrion":true},"tipo":"voto","valor":{"toString":1}}')
  return [
    [EV.JUGADOR_INPUT, null],
    [EV.JUGADOR_INPUT, 'hola'],
    [EV.JUGADOR_INPUT, 42],
    [EV.JUGADOR_INPUT, []],
    [EV.JUGADOR_INPUT, { tipo: 'inventado' }],
    [EV.JUGADOR_INPUT, { tipo: { tipo: 'voto' } }],
    [EV.JUGADOR_INPUT, { tipo: INPUT.VOTO }],
    [EV.JUGADOR_INPUT, { tipo: INPUT.VOTO, valor: largo }],
    [EV.JUGADOR_INPUT, { tipo: INPUT.VOTO, valor: { a: { b: { c: [1, 2, 3] } } } }],
    [EV.JUGADOR_INPUT, { tipo: INPUT.ELEGIR, valor: 1.5 }],
    [EV.JUGADOR_INPUT, { tipo: INPUT.TEXTO, valor: 'a'.repeat(50_000) }],
    [EV.JUGADOR_INPUT, { tipo: INPUT.COLOR, valor: 'rojo' }],
    [EV.JUGADOR_INPUT, { tipo: INPUT.MOVER, x: 'NaN', y: 1 }],
    [EV.JUGADOR_INPUT, { tipo: INPUT.APUNTAR, x: null, y: {} }],
    [EV.JUGADOR_INPUT, { tipo: INPUT.GIRAR, valor: '1' }],
    [EV.JUGADOR_INPUT, { tipo: INPUT.LANZAR, intensidad: [] }],
    [EV.JUGADOR_INPUT, { tipo: INPUT.CARGAR, fase: 'siempre' }],
    [EV.JUGADOR_INPUT, { tipo: INPUT.FOTO, datos: 'data:image/jpeg;base64,' + 'A'.repeat(40_000) }],
    [EV.JUGADOR_INPUT, { tipo: INPUT.PULSAR, ronda: -1 }],
    [EV.JUGADOR_INPUT, { tipo: INPUT.PULSAR, seq: 1.5 }],
    [EV.JUGADOR_INPUT, contaminado],
    [EV.JUGADOR_ENTENDIDO, 'ya'],
    [EV.JUGADOR_ENTENDIDO, { seq: 'uno' }],
    [EV.JUGADOR_SALIR, { de: 'aquí' }],
    [EV.JUGADOR_PERFILES, { sala: largo }],
    [EV.JUGADOR_FOTO, null],
    [EV.JUGADOR_REACCION, null],
    [EV.JUGADOR_REACCION, { emoji: largo }],
    [EV.JUGADOR_REACCION, { emoji: '👏', puntos: 999 }],
    [EV.DIBUJO_TRAZOS, null],
    [EV.DIBUJO_TRAZOS, { ronda: 'x', seq: 1, trazos: 'garabato' }],
    [EV.DIBUJO_TRAZOS, { ronda: 0, seq: 1, trazos: Array.from({ length: 500 }, () => ({ id: 'z', puntos: [{ x: 9, y: -9 }] })) }],
    // Órdenes de anfitrión y de tele enviadas por quien no lo es.
    [EV.ANFITRION_ACCION, { accion: ACCION.VOLVER_MENU }],
    [EV.ANFITRION_ACCION, { accion: ACCION.TERMINAR }],
    [EV.ANFITRION_ACCION, { accion: ACCION.LIBERAR_PERFIL, datos: { perfilId: otro } }],
    [EV.ANFITRION_ACCION, { accion: 'inventada' }],
    [EV.ANFITRION_ACCION, null],
    [EV.HOST_ACCION, { accion: ACCION.VOLVER_MENU }],
    [EV.HOST_ACCION, { accion: ACCION.MENU_MOVER, datos: { dx: 'x' } }],
    [EV.HOST_ELEGIR_IP, { ip: '8.8.8.8' }],
    ['evento-inventado', { hola: 'mundo' }],
    [EV.HOST_ESTADO, { fase: FASE.MENU }],
  ]
}

// Con N minijuegos compatibles, la segunda rápida solo repite los que no caben entre los nuevos.
export function repeticionesMaximas(compatibles) {
  return Math.min(MINIJUEGOS_RAPIDA, Math.max(0, 2 * MINIJUEGOS_RAPIDA - compatibles))
}

const mb = bytes => (bytes / 1024 / 1024).toFixed(1)
const segundos = ms => (ms / 1000).toFixed(1)

// Tabla del informe: una fila por etapa.
export function tablaInforme(etapas) {
  const filas = [
    '| Etapa | Jugando / total (s) | Heap antes → después (MB) | RSS pico (MB) | Temporizadores | Tele ev/s (pico) · KB/s | Mando ev/s (pico) | Espera máx. (s) | Fallos inyectados | Incidencias |',
    '|---|---|---|---|---|---|---|---|---|---|',
  ]
  for (const e of etapas) {
    if (!e.app) {
      filas.push(`| ${e.nombre} | – / ${segundos(e.total)} | – | – | – | – | – | – | – | ${e.incidencias.length} |`)
      continue
    }
    const total = Math.max(1, e.total / 1000)
    const mando = e.red.mandos.reduce((mayor, m) => m.eventos > mayor.eventos ? m : mayor, { eventos: 0, pico: 0 })
    const antes = e.memoriaAntes?.memoria.heapUsed ?? 0
    const despues = e.memoriaDespues?.memoria.heapUsed ?? 0
    filas.push('| ' + [
      e.nombre,
      `${segundos(e.jugando)} / ${segundos(e.total)}`,
      `${mb(antes)} → ${mb(despues)} (${despues >= antes ? '+' : ''}${mb(despues - antes)})`,
      mb(e.picoRss),
      `${e.memoriaAntes?.temporizadores ?? '?'} → ${e.memoriaDespues?.temporizadores ?? '?'}`,
      `${(e.red.tele.eventos / total).toFixed(1)} (${e.red.tele.pico}) · ${(e.red.tele.bytes / 1024 / total).toFixed(1)}`,
      `${(mando.eventos / total).toFixed(1)} (${mando.pico})`,
      `${segundos(e.ocio.ms)}${e.ocio.ms > LIMITE_ESPERA ? ' ⚠' : ''}`,
      `${e.fallos.cortes} cortes, ${e.fallos.basura} basuras, ${e.fallos.teles} teles`,
      e.incidencias.length,
    ].join(' | ') + ' |')
  }
  return filas.join('\n')
}

// ---------- Proceso hijo: el servidor de verdad más una sonda de memoria ----------

async function servidorHijo() {
  const { arrancar } = await import('../core/servidor/index.js')
  await arrancar()
  process.on('message', mensaje => {
    if (mensaje?.tipo !== 'medir') return
    // Con --expose-gc se recoge la basura antes de medir para ver solo lo que sigue vivo.
    if (mensaje.gc) globalThis.gc?.()
    const recursos = process.getActiveResourcesInfo()
    process.send({
      tipo: 'medida', id: mensaje.id, memoria: process.memoryUsage(),
      temporizadores: recursos.filter(recurso => recurso === 'Timeout').length, recursos: recursos.length,
    })
  })
}

// ---------- La noche ----------

export async function simular(opciones) {
  const dirDatos = await mkdtemp(join(tmpdir(), 'kabigames-simulacro-'))
  const origen = `http://127.0.0.1:${opciones.puerto}`
  const azar = crearAzar(opciones.semilla)
  const inicio = ahora()
  const incidencias = []
  const etapas = []
  const noche = { etapa: null, app: null, pausa: false, terminada: false, rapidas: [] }
  const tele = { socket: null, estado: null, serie: '', cambio: ahora(), contador: crearContador(), sala: null, tokenTele: null, corte: false }
  const mandos = []
  let hijo
  let seguro
  let paradaEsperada = false
  let numeroMedida = 0
  const medidas = new Map()
  const oyentesIPC = new Set()
  let ultima = { clave: null, t: 0 }

  const reloj = () => segundos(ahora() - inicio).padStart(7) + ' s'
  const decir = texto => console.log(`[${reloj()}] ${texto}`)

  // Una incidencia repetida se cuenta, no se repite.
  function incidencia(gravedad, texto) {
    const etapa = noche.etapa
    const previa = incidencias.find(i => i.etapa === (etapa?.id ?? '-') && i.texto === texto)
    if (previa) {
      previa.veces++
      return
    }
    const nueva = { etapa: etapa?.id ?? '-', gravedad, texto, veces: 1 }
    incidencias.push(nueva)
    etapa?.incidencias.push(nueva)
    decir(`${gravedad === 'fallo' ? '✖' : '⚠'} ${texto}`)
  }

  async function esperar(condicion, plazo, paso = 50) {
    const fin = ahora() + plazo
    while (ahora() < fin) {
      if (condicion()) return true
      await dormir(paso)
    }
    return Boolean(condicion())
  }

  // ----- Servidor -----

  async function salud() {
    try {
      const respuesta = await fetch(origen + '/salud', { signal: AbortSignal.timeout(1000) })
      return respuesta.ok ? await respuesta.json() : null
    } catch {
      return null
    }
  }

  function leerSalidaDeError(trozo) {
    for (const linea of String(trozo).split('\n')) {
      // Las líneas de la traza no son incidencias nuevas.
      if (!linea.trim() || /^\s+at /.test(linea) || /^\s*[{}\]]/.test(linea) || /^\s+\w+: /.test(linea)) continue
      const aviso = /Latencia elevada|checkpoint/.test(linea)
      incidencia(aviso ? 'aviso' : 'fallo', 'Servidor: ' + linea.trim().slice(0, 300))
    }
  }

  async function lanzar() {
    const t = ahora()
    paradaEsperada = false
    seguro = undefined
    hijo = fork(fileURLToPath(import.meta.url), [], {
      env: { ...process.env, PORT: String(opciones.puerto), BUZZI_DATOS: dirDatos, SIMULACRO_SERVIDOR: '1' },
      execArgv: ['--expose-gc'],
      silent: true,
    })
    const proceso = hijo
    proceso.stdout.resume()
    proceso.stderr.on('data', leerSalidaDeError)
    proceso.on('message', mensaje => {
      if (mensaje?.tipo === 'seguro') seguro = mensaje.seguro
      if (mensaje?.tipo === 'medida') {
        medidas.get(mensaje.id)?.(mensaje)
        medidas.delete(mensaje.id)
      }
      for (const oyente of oyentesIPC) oyente(mensaje)
    })
    proceso.on('exit', (codigo, senal) => {
      if (!paradaEsperada) incidencia('fallo', `El servidor terminó solo (código ${codigo}, señal ${senal})`)
    })
    let estado
    await esperar(() => {
      salud().then(respuesta => { estado = respuesta ?? estado })
      return estado || proceso.exitCode !== null
    }, 20_000, 200)
    if (!estado) throw new Error('El servidor no respondió a /salud en 20 s')
    return { ms: ahora() - t, salud: estado }
  }

  function medir(gc = true) {
    return new Promise(ok => {
      const id = ++numeroMedida
      const plazo = setTimeout(() => {
        medidas.delete(id)
        ok(null)
      }, 3000)
      medidas.set(id, medida => {
        clearTimeout(plazo)
        ok(medida)
      })
      try {
        hijo.send({ tipo: 'medir', id, gc })
      } catch {
        // Si el servidor ya no escucha, la medida caduca sola.
      }
    })
  }

  function esperarIPC(tipo, plazo) {
    return new Promise(ok => {
      const oyente = mensaje => {
        if (mensaje?.tipo !== tipo) return
        clearTimeout(limite)
        oyentesIPC.delete(oyente)
        ok(mensaje)
      }
      const limite = setTimeout(() => {
        oyentesIPC.delete(oyente)
        ok(null)
      }, plazo)
      oyentesIPC.add(oyente)
    })
  }

  // ----- Conexiones -----

  function abrir() {
    return new Promise((ok, error) => {
      const socket = io(origen, { reconnection: false, transports: ['websocket'], timeout: 5000 })
      socket.once('connect', () => ok(socket))
      socket.once('connect_error', error)
    })
  }

  async function pedir(socket, evento, datos) {
    try {
      return await socket.timeout(3000).emitWithAck(evento, datos)
    } catch {
      return null
    }
  }

  function recibirEstadoTele(estado, serie) {
    if (serie !== tele.serie) tele.cambio = ahora()
    tele.serie = serie
    tele.estado = estado
    const etapa = noche.etapa
    if (!etapa?.app) return
    // Tras un reinicio, una app que ya se había jugado no vuelve a explicarse entera.
    if (estado.fase === FASE.EXPLICACION && noche.recordadas?.has(estado.app?.id) && !etapa.explicacionRevisada) {
      etapa.explicacionRevisada = true
      if (estado.yaJugado === true) decir(`  ${etapa.nombre}: explicación corta, el servidor recuerda que ya se jugó antes del reinicio`)
      else incidencia('fallo', `${etapa.nombre} volvió a la explicación larga tras el reinicio`)
    }
    if (estado.fase === FASE.JUGANDO && etapa.app === 'buzzi' && estado.juego?.id && etapa.minijuegos.at(-1)?.id !== estado.juego.id) {
      etapa.minijuegos.push({ id: estado.juego.id, t: ahora() })
    }
  }

  async function conectarTele() {
    const socket = await abrir()
    tele.socket = socket
    tele.corte = false
    socket.onAny((evento, datos) => {
      const serie = JSON.stringify(datos) ?? ''
      tele.contador.sumar(serie.length, ahora())
      if (evento === EV.HOST_ESTADO) recibirEstadoTele(datos, serie)
      // Cada vez que el presentador habla durante la partida (globo o canto), para medir sus silencios.
      const habla = evento === EV.HOST_EVENTO && datos?.tipo === EV.PRESENTADOR && (datos.datos?.texto || datos.datos?.voz)
      if (habla && tele.estado?.fase === FASE.JUGANDO) noche.etapa?.voces?.push(ahora())
    })
    socket.on('disconnect', motivo => {
      if (tele.socket === socket && !tele.corte) incidencia('fallo', `La tele perdió la conexión sin motivo (${motivo})`)
    })
    const pedido = tele.sala ? { sala: tele.sala, tokenTele: tele.tokenTele } : {}
    const respuesta = await pedir(socket, EV.HOST_CREAR_SALA, pedido)
    if (!respuesta?.ok) return false
    if (tele.sala && respuesta.sala !== tele.sala) incidencia('fallo', `La tele volvió a otra sala (${respuesta.sala} en vez de ${tele.sala})`)
    tele.sala = respuesta.sala
    tele.tokenTele = respuesta.tokenTele
    return true
  }

  function crearMando(perfilId, indice) {
    const mando = {
      perfilId, indice, socket: null, token: null, conectado: false, corte: false, estado: null,
      contador: crearContador(), ocio: crearOcio(),
    }
    mando.bot = crearBot({
      indice, semilla: opciones.semilla, azar, app: () => noche.app,
      programar: (funcion, tiempo) => setTimeout(() => { if (!noche.terminada) funcion() }, tiempo),
      cancelar: clearTimeout,
      emitir: (evento, datos) => { if (mando.socket?.connected) mando.socket.emit(evento, datos) },
      // Los clips van por HTTP con el token del dispositivo, igual que el móvil real.
      subirAudio: clip => fetch(origen + '/api/audio', {
        method: 'POST',
        headers: { 'Content-Type': 'audio/wav', 'X-Sala': tele.sala, 'X-Jugador': perfilId, 'X-Token': mando.token },
        body: clip,
      }).catch(() => {}),
      fallo: error => incidencia('fallo', `Estado inválido para ${perfilId}: ${error.message}`),
    })
    return mando
  }

  async function conectarMando(mando) {
    let socket
    try {
      socket = await abrir()
    } catch {
      return false
    }
    mando.socket = socket
    mando.corte = false
    socket.onAny((evento, datos) => {
      mando.contador.sumar((JSON.stringify(datos) ?? '').length, ahora())
    })
    socket.on(EV.JUGADOR_ESTADO, estado => {
      mando.estado = estado
      if (estado) mando.ocio.observar(estado, ahora())
      mando.bot.recibirEstado(estado)
    })
    socket.on('disconnect', motivo => {
      if (mando.socket !== socket) return
      mando.conectado = false
      mando.bot.olvidar()
      // Desconectado no cuenta como "sin poder hacer nada": no está mirando la tele.
      mando.ocio.cerrar(ahora())
      if (!mando.corte) incidencia('fallo', `${mando.perfilId} perdió la conexión sin motivo (${motivo})`)
    })
    const credencial = mando.token ? { tokenDispositivo: mando.token } : {}
    const respuesta = await pedir(socket, EV.JUGADOR_UNIRSE, { sala: tele.sala, perfilId: mando.perfilId, ...credencial })
    if (!respuesta?.ok) {
      mando.corte = true
      socket.disconnect()
      return false
    }
    mando.token = respuesta.tokenDispositivo
    mando.conectado = true
    return true
  }

  function cortar(mando) {
    mando.corte = true
    mando.socket?.disconnect()
  }

  async function reconectar(mando) {
    const t = ahora()
    mando.estado = null
    if (!await conectarMando(mando)) return incidencia('fallo', `${mando.perfilId} no pudo volver a entrar con su token`)
    if (!await esperar(() => mando.estado, 3000)) incidencia('fallo', `${mando.perfilId} no recibió su estado al volver`)
    noche.etapa?.fallos.reconexiones.push(ahora() - t)
  }

  // ----- Director: hace de anfitrión (y de teclado de la tele si no hay anfitrión) -----

  function dirigir(accion, datos) {
    const anfitrion = mandos.find(mando => mando.conectado && mando.perfilId === tele.estado?.anfitrionId)
    if (anfitrion) anfitrion.socket.emit(EV.ANFITRION_ACCION, { accion, datos })
    else if (tele.socket?.connected) tele.socket.emit(EV.HOST_ACCION, { accion, datos })
  }

  // No repite la misma orden para el mismo estado salvo que pasen 3 s sin efecto (orden perdida en un corte).
  function unaVez(clave, accion, datos) {
    const t = ahora()
    if (clave === ultima.clave && t - ultima.t < 3000) return
    ultima = { clave, t }
    dirigir(accion, datos)
  }

  function abandonar(etapa, motivo) {
    incidencia('fallo', motivo)
    etapa.abandonada = true
    ultima = { clave: 'abandonar', t: ahora() }
    if (tele.socket?.connected) tele.socket.emit(EV.HOST_ACCION, { accion: ACCION.VOLVER_MENU })
    else dirigir(ACCION.VOLVER_MENU)
  }

  function prepararEtapa(estado, etapa) {
    if (estado.errorPreparacion) return abandonar(etapa, `No se pudo preparar ${etapa.nombre}: ${estado.errorPreparacion}`)
    for (const [clave, valor] of Object.entries(etapa.opciones ?? {})) {
      if (estado.opciones?.[clave] !== valor) return unaVez('opcion:' + clave, ACCION.OPCIONES_APP, { [clave]: valor })
    }
    // Karts es para dos: juegan los primeros y los demás miran, como en casa.
    const plazas = Math.min(5, estado.app?.jugadores_max ?? 5)
    const humanos = estado.jugadores.filter(jugador => jugador.conectado && !jugador.cpu).map(({ id }) => id).slice(0, plazas)
    const cpus = plazas - humanos.length
    const mismos = estado.participantes.length === humanos.length && humanos.every(id => estado.participantes.includes(id))
    if (!mismos || estado.cpu.length !== cpus) {
      return unaVez('jugadores:' + humanos.join() + cpus, ACCION.ELEGIR_JUGADORES, {
        perfiles: humanos, cpu: Array.from({ length: cpus }, () => ({ dificultad: 'normal' })),
      })
    }
    etapa.humanos = humanos.length
    etapa.cpus = cpus
    if (etapa.app === 'buzzi') etapa.compatibles = estado.planBuzzi?.cantidad
    unaVez('empezar', ACCION.MENU_OK)
  }

  function pasoDirector() {
    const estado = tele.estado
    const etapa = noche.etapa
    if (!estado || !etapa?.app || noche.pausa || etapa.terminada) return
    if (ahora() - tele.cambio > LIMITE_ESPERA && tele.socket?.connected && !etapa.abandonada) {
      tele.cambio = ahora()
      return abandonar(etapa, `Atascado 30 s en ${estado.fase}/${estado.faseJuego ?? '-'}/${estado.juego?.id ?? '-'}`)
    }
    switch (estado.fase) {
      case FASE.SALA:
        return unaVez('sala', ACCION.EMPEZAR)
      case FASE.MENU:
        if (etapa.resultados || etapa.abandonada) {
          etapa.terminada = true
          return
        }
        if (estado.seleccion === etapa.app) return unaVez('entrar', ACCION.MENU_OK)
        return unaVez('mover:' + estado.seleccion, ACCION.MENU_MOVER, { dx: 1, dy: 0 })
      case FASE.PREPARAR:
        return etapa.abandonada ? unaVez('abandonar', ACCION.VOLVER_MENU) : prepararEtapa(estado, etapa)
      case FASE.JUGANDO:
        etapa.tJugando ??= ahora()
        if (etapa.app === 'bingo' && !etapa.velocidad) {
          etapa.velocidad = true
          dirigir(ACCION.OPCIONES_APP, { velocidad: 'rapida' })
        }
        if (estado.faseJuego !== FASE.MARCADOR) {
          etapa.marcadorDesde = null
          return
        }
        etapa.marcadorDesde ??= ahora()
        if (ahora() - etapa.marcadorDesde >= 500) unaVez('marcador:' + estado.juego?.numero, ACCION.SIGUIENTE)
        return
      case FASE.RESULTADOS:
        if (!etapa.resultados) {
          etapa.resultados = estado.marcador
          etapa.tResultados = ahora()
        }
        return unaVez('resultados', ACCION.SIGUIENTE)
    }
  }

  // ----- Fallos inyectados -----

  const jugando = etapa => !etapa.terminada && !noche.pausa && tele.estado?.fase === FASE.JUGANDO
  const conectados = () => mandos.filter(mando => mando.conectado)
  const esAnfitrion = mando => tele.estado?.anfitrionId === mando.perfilId

  async function corteDeMando(etapa, mando) {
    etapa.fallos.cortes++
    const eraAnfitrion = esAnfitrion(mando)
    const participaba = tele.estado.participantes.includes(mando.perfilId)
    cortar(mando)
    // Con los atriles llenos (5 entre jugadores y CPU) la tele no muestra a los espectadores.
    const visto = await esperar(() => tele.estado.jugadores.find(({ id }) => id === mando.perfilId)?.conectado !== true, 2000)
    if (!visto) incidencia('fallo', `La tele no marcó como desconectado a ${mando.perfilId}`)
    if (eraAnfitrion && conectados().length) {
      const heredado = await esperar(() => tele.estado.anfitrionId && tele.estado.anfitrionId !== mando.perfilId, 2000)
      if (!heredado) incidencia('fallo', 'Nadie heredó el papel de anfitrión al caerse su mando')
    }
    await dormir(1500)
    const seguia = jugando(etapa)
    await reconectar(mando)
    if (seguia && jugando(etapa) && participaba && mando.estado?.espectador) {
      incidencia('fallo', `${mando.perfilId} volvió de espectador a una partida en la que jugaba`)
    }
  }

  async function enviarBasura(etapa, mando, conEnorme) {
    etapa.fallos.basura++
    const otro = mandos.find(candidato => candidato !== mando).perfilId
    const mensajes = mensajesBasura(otro)
    for (const [evento, datos] of mensajes) mando.socket.emit(evento, datos)
    // Un desconocido conectado a la wifi, sin perfil, prueba lo mismo.
    const intruso = await abrir()
    for (const [evento, datos] of mensajes) intruso.emit(evento, datos)
    // Votos con forma válida pero valores que no existen: el juego debe ignorarlos (y el límite de 30/s, frenarlos).
    for (let i = 0; i < 60; i++) mando.socket.emit(EV.JUGADOR_INPUT, { tipo: INPUT.VOTO, valor: 'no-existe-' + i })
    const robo = await pedir(mando.socket, EV.JUGADOR_UNIRSE, { sala: tele.sala, perfilId: otro })
    if (robo?.ok) incidencia('fallo', `${mando.perfilId} pudo ocupar el perfil de ${otro}`)
    const roboIntruso = await pedir(intruso, EV.JUGADOR_UNIRSE, { sala: tele.sala, perfilId: otro, tokenDispositivo: 'f'.repeat(32) })
    if (roboIntruso?.ok) incidencia('fallo', `Un intruso entró como ${otro} con un token falso`)
    const comoTele = await pedir(mando.socket, EV.HOST_CREAR_SALA, {})
    if (comoTele?.ok) incidencia('fallo', `${mando.perfilId} pudo hacerse pasar por la tele`)
    const foto = await pedir(mando.socket, EV.JUGADOR_FOTO, { datos: 'esto no es una foto' })
    if (foto?.ok) incidencia('fallo', 'El servidor aceptó una foto que no es una foto')
    if (!esAnfitrion(mando)) {
      const borrado = await pedir(mando.socket, EV.ANFITRION_BORRAR_FOTO, { perfilId: otro })
      if (borrado?.ok) incidencia('fallo', `${mando.perfilId} pudo borrar la foto de ${otro} sin ser anfitrión`)
    }
    intruso.disconnect()
    // Por HTTP: audio sin permiso y audio gigante.
    const cabeceras = { 'Content-Type': 'audio/wav', 'X-Sala': tele.sala, 'X-Jugador': otro, 'X-Token': 'f'.repeat(32) }
    const ajeno = await fetch(origen + '/api/audio', { method: 'POST', headers: cabeceras, body: Buffer.alloc(64) }).catch(() => null)
    if (!ajeno || ajeno.ok) incidencia('fallo', 'El servidor aceptó audio con un token falso')
    const gigante = await fetch(origen + '/api/audio', {
      method: 'POST', body: Buffer.alloc(600 * 1024),
      headers: { ...cabeceras, 'X-Jugador': mando.perfilId, 'X-Token': mando.token },
    }).catch(() => null)
    if (gigante?.ok) incidencia('fallo', 'El servidor aceptó un audio de 600 KB')
    await dormir(300)
    if (!await salud()) incidencia('fallo', 'El servidor dejó de responder tras los mensajes basura')
    if (!mando.conectado) incidencia('fallo', `${mando.perfilId} fue expulsado por mensajes pequeños no válidos`)
    if (tele.estado.fase === FASE.MENU && !etapa.resultados && !etapa.abandonada) {
      incidencia('fallo', 'Una orden sin permiso devolvió la sala al menú')
    }
    if (!conEnorme || !mando.conectado) return
    // Más de 64 KB en un solo mensaje: el servidor corta esa conexión y el mando vuelve a entrar.
    mando.corte = true
    mando.socket.emit(EV.JUGADOR_INPUT, { tipo: INPUT.TEXTO, valor: 'x'.repeat(70_000) })
    if (!await esperar(() => !mando.conectado, 2000)) {
      mando.corte = false
      return incidencia('aviso', 'El servidor no cortó a un mando que envió 70 KB en un mensaje')
    }
    await reconectar(mando)
  }

  // La wifi se cae un momento: todos los mandos se van a la vez y vuelven juntos.
  async function apagonDeWifi(etapa) {
    etapa.fallos.cortes += conectados().length
    const afectados = conectados()
    for (const mando of afectados) cortar(mando)
    const vacia = await esperar(() => tele.estado.jugadores.every(jugador => jugador.cpu || !jugador.conectado), 2000)
    if (!vacia) incidencia('fallo', 'La tele no vio que se fueron todos los mandos')
    await dormir(2000)
    for (const mando of afectados) await reconectar(mando)
    if (!await esperar(() => conectados().some(esAnfitrion), 2000)) incidencia('fallo', 'Tras el apagón de wifi no hay anfitrión')
  }

  async function recargarTele(etapa) {
    etapa.fallos.teles++
    tele.corte = true
    tele.socket.disconnect()
    await dormir(800)
    tele.estado = null
    if (!await conectarTele()) return incidencia('fallo', 'La tele no pudo recuperar su sala al recargar')
    if (!await esperar(() => tele.estado, 3000)) incidencia('fallo', 'La tele no recibió el estado al recargar')
    tele.cambio = ahora()
  }

  async function unirTardio(etapa) {
    const mando = crearMando(TARDIO, mandos.length)
    if (!await conectarMando(mando)) return incidencia('fallo', `${TARDIO} no pudo unirse tarde`)
    mandos.push(mando)
    etapa.fallos.tardio = true
    await esperar(() => mando.estado, 3000)
    if (!mando.estado) return incidencia('fallo', `${TARDIO} se unió tarde pero no recibió estado`)
    if (jugando(etapa) && !mando.estado.espectador) incidencia('fallo', `${TARDIO} entró a mitad de partida sin ser espectador`)
    decir(`  ${TARDIO} se une tarde (espectador: ${mando.estado.espectador})`)
  }

  async function reconectarTodo() {
    tele.estado = null
    if (!await conectarTele()) incidencia('fallo', 'La tele no recuperó la sala tras volver el servidor')
    for (const mando of mandos) await reconectar(mando)
    await esperar(() => tele.estado?.fase === FASE.MENU && tele.estado.jugadores.filter(j => j.conectado).length === mandos.length, 3000)
    tele.cambio = ahora()
  }

  function marcarCortes() {
    tele.corte = true
    for (const mando of mandos) mando.corte = true
  }

  // Mata el servidor a mitad de partida, como si se colgara: el supervisor lo relanzaría.
  async function caidaDelServidor(etapa) {
    const puntos = JSON.stringify(tele.estado.puntosNoche)
    noche.pausa = true
    paradaEsperada = true
    marcarCortes()
    const salida = once(hijo, 'exit')
    hijo.kill('SIGKILL')
    await salida
    const arranque = await lanzar()
    await reconectarTodo()
    etapa.caida = {
      arranqueMs: arranque.ms, checkpoint: arranque.salud.checkpoint === true,
      fase: tele.estado?.fase, puntosIguales: JSON.stringify(tele.estado?.puntosNoche) === puntos,
    }
    if (!etapa.caida.checkpoint) incidencia('fallo', 'Tras la caída el servidor no cargó el checkpoint')
    if (etapa.caida.fase !== FASE.MENU) incidencia('fallo', `Tras la caída la sala no volvió al menú (${etapa.caida.fase})`)
    if (!etapa.caida.puntosIguales) incidencia('fallo', 'Tras la caída se perdieron puntos de la noche')
    decir(`  caída y relanzamiento en ${segundos(arranque.ms)} s; la partida se repite desde el menú`)
    etapa.tJugando = null
    etapa.velocidad = false
    noche.pausa = false
  }

  async function inyectarFallos(etapa) {
    await esperar(() => jugando(etapa) || etapa.terminada, 60_000)
    const pausa = async ms => {
      await dormir(ms)
      return jugando(etapa)
    }
    if (etapa.caida) {
      if (await pausa(5000)) await caidaDelServidor(etapa)
      return
    }
    // Sin batería: se va a los 8 s y jugarEtapa lo devuelve cuando el juego ha terminado.
    let ausente
    if (opciones.ausente) {
      if (!await pausa(8000)) return
      ausente = conectados().filter(mando => !esAnfitrion(mando)).at(-1)
      if (ausente) cortar(ausente)
      etapa.fallos.ausente = ausente?.perfilId
    }
    for (let vuelta = 0; await pausa(vuelta ? 20_000 : 3000); vuelta++) {
      const invitados = conectados().filter(mando => !esAnfitrion(mando))
      if (invitados.length) await corteDeMando(etapa, invitados[vuelta % invitados.length])
      if (etapa.tardio && !mandos.some(mando => mando.perfilId === TARDIO)) await unirTardio(etapa)
      if (!await pausa(2000)) break
      const travieso = conectados().filter(mando => !esAnfitrion(mando)).at(-1 - vuelta % 2) ?? conectados()[0]
      if (travieso) await enviarBasura(etapa, travieso, vuelta === 0)
      if (!await pausa(2000)) break
      const anfitrion = conectados().find(esAnfitrion)
      if (anfitrion) await corteDeMando(etapa, anfitrion)
      if (!await pausa(2000)) break
      await recargarTele(etapa)
      if (!await pausa(2000)) break
      // Con un ausente el apagón lo devolvería: se deja para las noches sin ausente.
      if (!ausente) await apagonDeWifi(etapa)
    }
  }

  // ----- Datos persistentes -----

  async function huellas() {
    const resultado = {}
    for (const nombre of (await readdir(dirDatos)).sort()) {
      if (!/^(historial-.*|recuerdos|perfiles)\.json$/.test(nombre)) continue
      resultado[nombre] = createHash('sha1').update(await readFile(join(dirDatos, nombre))).digest('hex')
    }
    return resultado
  }

  async function leerJson(nombre) {
    try {
      return JSON.parse(await readFile(join(dirDatos, nombre), 'utf8'))
    } catch {
      return null
    }
  }

  // En cada punto seguro el checkpoint del disco debe coincidir con lo que ve la tele.
  async function comprobarCheckpoint() {
    const sesion = await leerJson('sesion.json')
    if (!sesion) return incidencia('fallo', 'No hay checkpoint de sesión (sesion.json) en el punto seguro')
    if (JSON.stringify(sesion.puntosNoche) !== JSON.stringify(tele.estado.puntosNoche)) {
      incidencia('fallo', 'El checkpoint no guarda los mismos puntos de la noche que muestra la tele')
    }
  }

  // La memoria de la noche (apps jugadas, memoria de las apps y del presentador) debe sobrevivir al reinicio:
  // se pide otro checkpoint al servidor nuevo y tiene que guardar lo mismo que guardó el anterior.
  async function comprobarMemoria(antes) {
    const confirmado = esperarIPC('checkpoint-ok', 3000)
    hijo.send({ tipo: 'checkpoint', intento: 2 })
    if (!await confirmado) incidencia('fallo', 'El servidor nuevo no confirmó el checkpoint')
    const despues = await leerJson('sesion.json')
    if (!antes?.copa || !antes.presentador) return incidencia('fallo', 'El checkpoint no guarda la memoria de la noche (copa y presentador)')
    for (const campo of ['copa', 'presentador']) {
      if (JSON.stringify(despues?.[campo]) !== JSON.stringify(antes[campo])) {
        incidencia('fallo', `El servidor nuevo no recuerda lo mismo de la noche (${campo}) que el anterior`)
      }
    }
    noche.recordadas = new Set(antes.copa.appsJugadas)
    const partidas = antes.presentador.generador?.noche?.partidas ?? 0
    decir(`  memoria de la noche: apps jugadas ${antes.copa.appsJugadas.join(', ') || 'ninguna'}; el presentador recuerda ${partidas} partidas`)
  }

  // Reinicio como lo hace el supervisor: espera punto seguro, pide checkpoint, manda salir y relanza.
  async function reiniciarEnPuntoSeguro(etapa) {
    noche.pausa = true
    const antes = { puntos: JSON.stringify(tele.estado.puntosNoche), archivos: await huellas() }
    if (!await esperar(() => seguro === true, 5000)) incidencia('fallo', 'El servidor no avisó de que el menú es un punto seguro')
    const confirmado = esperarIPC('checkpoint-ok', 3000)
    hijo.send({ tipo: 'checkpoint', intento: 1 })
    if (!await confirmado) incidencia('fallo', 'El servidor no confirmó el checkpoint')
    const memoriaAntes = await leerJson('sesion.json')
    paradaEsperada = true
    marcarCortes()
    const salida = once(hijo, 'exit')
    hijo.send({ tipo: 'salir' })
    const [codigo] = await salida
    if (codigo !== 0) incidencia('fallo', `El servidor salió con código ${codigo} al pedirle parar`)
    const arranque = await lanzar()
    if (arranque.salud.checkpoint !== true) incidencia('fallo', 'El servidor nuevo no cargó el checkpoint')
    await reconectarTodo()
    const despues = { puntos: JSON.stringify(tele.estado?.puntosNoche), archivos: await huellas() }
    if (tele.estado?.fase !== FASE.MENU) incidencia('fallo', `Tras el reinicio la sala no está en el menú (${tele.estado?.fase})`)
    if (despues.puntos !== antes.puntos) incidencia('fallo', `Los puntos de la noche cambiaron con el reinicio: ${antes.puntos} → ${despues.puntos}`)
    for (const nombre of new Set([...Object.keys(antes.archivos), ...Object.keys(despues.archivos)])) {
      if (antes.archivos[nombre] !== despues.archivos[nombre]) incidencia('fallo', `${nombre} cambió o se perdió con el reinicio`)
    }
    const recuerdos = (await leerJson('recuerdos.json'))?.recuerdos?.ultimaRapida
    const primera = noche.rapidas[0]
    if (primera && (!Array.isArray(recuerdos) || !primera.every(id => recuerdos.includes(id)))) {
      incidencia('fallo', 'recuerdos.json no conserva los minijuegos de la primera rápida')
    }
    await comprobarMemoria(memoriaAntes)
    etapa.reinicio = { arranqueMs: arranque.ms, archivos: Object.keys(despues.archivos), puntos: despues.puntos }
    decir(`  reinicio completo en ${segundos(arranque.ms)} s; puntos de la noche ${despues.puntos}`)
    noche.pausa = false
  }

  // ----- Etapas -----

  function comprobarRapida(etapa) {
    const ids = etapa.minijuegos.map(({ id }) => id)
    noche.rapidas.push(ids)
    decir(`  minijuegos: ${ids.join(', ')}`)
    if (!etapa.abandonada && ids.length !== Math.min(MINIJUEGOS_RAPIDA, etapa.compatibles ?? MINIJUEGOS_RAPIDA)) {
      incidencia('fallo', `La rápida jugó ${ids.length} minijuegos (compatibles: ${etapa.compatibles})`)
    }
    if (noche.rapidas.length < 2) return
    const repetidos = ids.filter(id => noche.rapidas[0].includes(id))
    etapa.repetidos = repetidos
    const maximo = repeticionesMaximas(etapa.compatibles ?? 0)
    if (repetidos.length > maximo) {
      incidencia('fallo', `La segunda rápida repite ${repetidos.length} minijuegos (${repetidos.join(', ')}); como mucho debían ser ${maximo} con ${etapa.compatibles} compatibles`)
    }
  }

  async function jugarEtapa(definicion) {
    const etapa = {
      ...definicion, incidencias: [], minijuegos: [], voces: [], picoRss: 0,
      fallos: { cortes: 0, basura: 0, teles: 0, reconexiones: [] },
    }
    noche.etapa = etapa
    noche.app = definicion.app
    etapas.push(etapa)
    decir(`▶ ${etapa.nombre}`)
    const t0 = ahora()
    if (etapa.reinicio === true) {
      await reiniciarEnPuntoSeguro(etapa)
      etapa.total = ahora() - t0
      return
    }
    etapa.memoriaAntes = await medir()
    tele.contador.extraer()
    for (const mando of mandos) {
      mando.contador.extraer()
      mando.ocio.extraer(ahora())
    }
    tele.cambio = ahora()
    ultima = { clave: null, t: 0 }
    const muestreo = setInterval(async () => {
      const medida = await medir(false)
      if (medida) etapa.picoRss = Math.max(etapa.picoRss, medida.memoria.rss)
    }, 5000)
    const fallos = opciones.fallos ? inyectarFallos(etapa) : Promise.resolve()
    const acabada = await esperar(() => etapa.terminada, LIMITE_ETAPA, 100)
    clearInterval(muestreo)
    if (!acabada) {
      incidencia('fallo', `${etapa.nombre} no terminó en ${LIMITE_ETAPA / 60_000} minutos`)
      etapa.terminada = true
    }
    await fallos
    // Antes de la etapa siguiente todo el mundo vuelve a estar conectado.
    if (!tele.socket?.connected) await recargarTele(etapa)
    for (const mando of mandos) if (!mando.conectado) await reconectar(mando)
    etapa.total = ahora() - t0
    etapa.jugando = etapa.tJugando ? (etapa.tResultados ?? ahora()) - etapa.tJugando : 0
    etapa.memoriaDespues = await medir()
    etapa.picoRss = Math.max(etapa.picoRss, etapa.memoriaDespues?.memoria.rss ?? 0)
    etapa.red = { tele: tele.contador.extraer(), mandos: mandos.map(mando => ({ perfil: mando.perfilId, ...mando.contador.extraer() })) }
    const esperas = mandos.map(mando => ({ perfil: mando.perfilId, ...mando.ocio.extraer(ahora()) }))
    etapa.ocio = esperas.reduce((mayor, espera) => espera.ms > mayor.ms ? espera : mayor, { ms: 0 })
    if (etapa.ocio.ms > LIMITE_ESPERA) {
      incidencia('aviso', `${etapa.ocio.perfil} pasó ${segundos(etapa.ocio.ms)} s sin poder hacer nada (${etapa.ocio.donde})`)
    }
    etapa.puntosNoche = { ...tele.estado?.puntosNoche }
    if (tele.estado?.fase === FASE.MENU) await comprobarCheckpoint()
    if (etapa.app === 'buzzi') comprobarRapida(etapa)
    if (etapa.tJugando) decir(`  presentador: ${resumenVoces(etapa)}`)
    decir(`■ ${etapa.nombre}: ${segundos(etapa.jugando)} s jugando, ${etapa.humanos ?? '?'} mandos + ${etapa.cpus ?? '?'} CPU, heap ${mb(etapa.memoriaDespues?.memoria.heapUsed ?? 0)} MB, espera máx. ${segundos(etapa.ocio.ms)} s, ${etapa.incidencias.length} incidencias`)
  }

  function redactarInforme() {
    const lineas = [
      `# Simulacro de la noche (${new Date().toISOString().slice(0, 16)}, semilla ${opciones.semilla}, fallos ${opciones.fallos ? 'sí' : 'no'})`,
      '',
      `Duración total: ${segundos(ahora() - inicio)} s. Incidencias: ${incidencias.filter(i => i.gravedad === 'fallo').length} fallos y ${incidencias.filter(i => i.gravedad === 'aviso').length} avisos.`,
      '',
      tablaInforme(etapas),
      '',
    ]
    for (const etapa of etapas) {
      if (etapa.minijuegos?.length) {
        const fin = etapa.tResultados ?? etapa.minijuegos.at(-1).t
        const tiempos = etapa.minijuegos.map(({ id, t }, i) => `${id} ${segundos((etapa.minijuegos[i + 1]?.t ?? fin) - t)} s`)
        lineas.push(`- ${etapa.nombre} (${etapa.compatibles} compatibles): ${tiempos.join(', ')}` +
          (etapa.repetidos ? `. Repetidos de la primera: ${etapa.repetidos.length} (${etapa.repetidos.join(', ') || 'ninguno'})` : ''))
      }
      if (etapa.reinicio?.arranqueMs) lineas.push(`- Reinicio: servidor listo en ${segundos(etapa.reinicio.arranqueMs)} s; puntos ${etapa.reinicio.puntos}; archivos intactos: ${etapa.reinicio.archivos.join(', ')}`)
      if (etapa.caida?.arranqueMs) lineas.push(`- Caída: relanzado en ${segundos(etapa.caida.arranqueMs)} s; checkpoint ${etapa.caida.checkpoint}; fase ${etapa.caida.fase}; puntos conservados ${etapa.caida.puntosIguales}`)
      const reconexiones = etapa.fallos.reconexiones
      if (reconexiones.length) lineas.push(`- ${etapa.nombre}: ${reconexiones.length} reconexiones, la más lenta ${Math.round(Math.max(...reconexiones))} ms`)
    }
    lineas.push('', '## Incidencias', '')
    if (!incidencias.length) lineas.push('Ninguna.')
    for (const { etapa, gravedad, texto, veces } of incidencias) lineas.push(`- [${gravedad}] ${etapa}: ${texto}${veces > 1 ? ` (×${veces})` : ''}`)
    return lineas.join('\n')
  }

  let director
  try {
    const arranque = await lanzar()
    decir(`Servidor listo en ${segundos(arranque.ms)} s (puerto ${opciones.puerto}, datos en ${dirDatos})`)
    if (!await conectarTele()) throw new Error('La tele no pudo crear la sala')
    for (const [indice, perfilId] of INICIALES.entries()) {
      const mando = crearMando(perfilId, indice)
      if (!await conectarMando(mando)) throw new Error('No se pudo unir ' + perfilId)
      mandos.push(mando)
    }
    director = setInterval(pasoDirector, 250)
    for (const definicion of NOCHE) {
      if (!opciones.solo || opciones.solo.includes(definicion.id)) await jugarEtapa(definicion)
    }
    noche.etapa = null
    const informe = redactarInforme()
    console.log('\n' + informe)
    if (opciones.informe) await writeFile(opciones.informe, informe + '\n')
    return { ok: !incidencias.some(({ gravedad }) => gravedad === 'fallo'), etapas, incidencias, informe }
  } finally {
    noche.terminada = true
    clearInterval(director)
    marcarCortes()
    for (const mando of mandos) {
      mando.bot.olvidar()
      mando.socket?.disconnect()
    }
    tele.socket?.disconnect()
    paradaEsperada = true
    if (hijo && hijo.exitCode === null && hijo.signalCode === null) {
      const salida = once(hijo, 'exit')
      hijo.kill()
      await salida
    }
    await rm(dirDatos, { recursive: true, force: true })
  }
}

const directo = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href
if (directo && process.env.SIMULACRO_SERVIDOR === '1') {
  await servidorHijo()
} else if (directo) {
  try {
    const resultado = await simular(leerOpciones(process.argv.slice(2)))
    process.exitCode = resultado.ok ? 0 : 1
  } catch (error) {
    console.error(`✖ ${error.message}`)
    process.exitCode = 1
  }
  // Los temporizadores de los bots ya no importan: se cierra sin esperarlos.
  process.exit()
}
