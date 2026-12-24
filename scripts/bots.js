// Simulador de jugadores para probar sin móviles.
import { io } from 'socket.io-client'
import { EV, ACCION, FASE, FASE_CARGA, INPUT, MANDO } from '../core/compartido/eventos.js'
import { normalizarAccion } from '../core/entrada/acciones.js'
import { INTERVALO_REACCION, puedeReaccionar, REACCIONES } from '../core/compartido/reacciones.js'
import { coincide, PREGUNTAS, PREGUNTAS_FAMILIA } from '../apps/quien-es-quien/personajes.js'
import { RASGOS_FAMILIA } from '../core/compartido/familia.js'
import { caraSintetica } from './jpeg-sintetico.js'
import { arrancar } from '../core/servidor/index.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const OPCIONES_PREDETERMINADAS = { jugadores: 4, cpu: 0, app: 'buzzi', minijuego: 'rapida', semilla: 42, prueba: false, lento: false, dormido: false }
const ESPERAS_PULSADOR = [[1400, 3000], [3650, 4050], [6250, 6500]]

// Lee y valida las opciones de la línea de comandos.
export function leerArgumentos(argv) {
  const opciones = { ...OPCIONES_PREDETERMINADAS }
  const campos = {
    '--jugadores': 'jugadores', '--cpu': 'cpu', '--app': 'app', '--minijuego': 'minijuego', '--juego': 'minijuego',
    '--url': 'url', '--semilla': 'semilla', '--juegos-dir': 'juegosDir', '--bolas': 'bolas', '--atraccion': 'atraccion',
  }
  for (let indice = 0; indice < argv.length; indice++) {
    const argumento = argv[indice]
    if (['--prueba', '--lento', '--equipos', '--dormido', '--familia'].includes(argumento)) {
      opciones[argumento.slice(2)] = true
      continue
    }
    const campo = campos[argumento]
    if (!campo || !argv[indice + 1] || argv[indice + 1].startsWith('--')) throw new Error(`Argumento inválido: ${argumento}`)
    const valor = argv[++indice]
    opciones[campo] = ['jugadores', 'cpu', 'semilla', 'bolas'].includes(campo) ? Number(valor) : valor
  }
  validarOpciones(opciones)
  return opciones
}

function validarOpciones({ jugadores, cpu, app, minijuego, semilla, bolas, equipos, familia, url }) {
  if (familia && app !== 'quien-es-quien') throw new Error('--familia solo vale para Quién es quién')
  // Las fotos de prueba se suben a un directorio de datos temporal, nunca al de una casa de verdad.
  if (url && (familia || minijuego === 'quien-es-el-bebe')) {
    throw new Error('Las fotos de familia de prueba no se suben a un servidor ya arrancado (--url)')
  }
  if (equipos && (app !== 'buzzi' || jugadores + cpu < 2)) {
    throw new Error('El modo por equipos necesita al menos dos participantes de KabiBuzzi')
  }
  if (bolas !== undefined && (app !== 'bingo' || ![30, 60, 90].includes(bolas))) {
    throw new Error('Bingo admite 30, 60 o 90 bolas')
  }
  if (app === 'bingo' && cpu > 3) throw new Error('Bingo admite hasta tres CPU')
  if (!Number.isInteger(jugadores) || jugadores < 1 || jugadores > 5) throw new Error('jugadores debe estar entre 1 y 5')
  if (!Number.isInteger(cpu) || cpu < 0 || cpu > 4) throw new Error('cpu debe estar entre 0 y 4')
  if (jugadores + cpu > 5) throw new Error('El total de jugadores y CPU no puede superar 5')
  if (!Number.isInteger(semilla)) throw new Error('semilla debe ser un entero')
  if (app !== 'buzzi' && minijuego !== 'rapida') throw new Error('Solo BUZZI admite elegir un minijuego')
}

// Genera una secuencia reproducible.
export function crearAzar(semilla) {
  return () => {
    semilla = (semilla + 0x6d2b79f5) | 0
    let valor = Math.imul(semilla ^ semilla >>> 15, 1 | semilla)
    valor ^= valor + Math.imul(valor ^ valor >>> 7, 61 | valor)
    return ((valor ^ valor >>> 14) >>> 0) / 4294967296
  }
}

// Reparte ritmos para que incluso una sala pequeña tenga bots impacientes y pacientes.
export function crearReaccion(semilla, indice) {
  const giro = Math.floor(crearAzar(semilla)() * ESPERAS_PULSADOR.length)
  const esperaInicial = ESPERAS_PULSADOR[(indice + giro) % ESPERAS_PULSADOR.length]
  const azar = crearAzar(semilla + indice + 1)
  return (reintento = false) => {
    const [minimo, maximo] = reintento ? [300, 900] : esperaInicial
    return minimo + Math.floor(azar() * (maximo - minimo + 1))
  }
}

// JPEG diminuto (4x4) para que los bots cubran el flujo de la cámara sin imágenes reales.
export const FOTO_DE_PRUEBA = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABQODxIPDRQSEBIXFRQYHjIhHhwcHj0sLiQySUBMS0dARkVQWnNiUFVtVkVGZIhlbXd7gYKBTmCNl4x9lnN+gXz/2wBDARUXFx4aHjshITt8U0ZTfHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHz/wAARCAAEAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCSiiivPPRP/9k='

// En la feria elige atracción, apunta, lanza o carga la potencia según el mando.
// La visita completa son dos atracciones y la tómbola: la primera es la pedida, la segunda otra distinta.
export function entradaBarracas(mando, azar, atraccion = 'globos', visitas = 0) {
  if (mando.hecho || mando.puedeTirar === false) return null
  if (mando.modo === MANDO.VOTAR) {
    const hayTombola = mando.opciones.some(o => o.valor === 'tombola')
    const destino = visitas === 0 ? atraccion : visitas === 1 ? (atraccion === 'camellos' ? 'globos' : 'camellos') : 'tombola'
    // En la tómbola (sin 'terminar' ni 'tombola' entre las opciones) elige un premio al azar.
    if (!mando.opciones.some(o => o.valor === 'terminar') && !hayTombola && !mando.opciones.some(o => o.valor === atraccion)) {
      return { tipo: INPUT.VOTO, valor: mando.opciones[Math.floor(azar() * mando.opciones.length)].valor }
    }
    // Tras una atracción solo queda «terminar»: la tele vuelve sola a la feria.
    if (mando.opciones.length === 1 && mando.opciones[0].valor === 'terminar') return null
    const opcion = mando.opciones.find(o => o.valor === destino) ?? mando.opciones.find(o => o.valor === 'terminar')
    return opcion ? { tipo: INPUT.VOTO, valor: opcion.valor } : null
  }
  if (mando.modo === MANDO.POTENCIA) {
    return { tipo: INPUT.CARGAR, fase: mando.cargando ? FASE_CARGA.FIN : FASE_CARGA.INICIO }
  }
  if (mando.modo === MANDO.APUNTAR) {
    if (mando.apuntado) return { tipo: INPUT.LANZAR, intensidad: .6 + .4 * azar() }
    return { tipo: INPUT.APUNTAR, x: .15 + azar() * .7, y: .15 + azar() * .7 }
  }
  return elegirInput(mando, azar)
}

// Elige una respuesta compatible con el mando.
export function elegirInput(mando, azar) {
  if (!mando || mando.hecho) return null
  const elegir = lista => Array.isArray(lista) && lista.length ? lista[Math.floor(azar() * lista.length)] : undefined
  if (mando.modo === MANDO.PULSADOR) return { tipo: INPUT.PULSAR }
  if (mando.modo === MANDO.APUNTAR) {
    // Penaltis: primero apunta, luego carga y suelta (tirador) o confirma (portero y espectadores).
    if (mando.rol === 'espectador') return { tipo: INPUT.CONFIRMAR }
    if (mando.rol === 'tirador' && mando.cargando) return { tipo: INPUT.CARGAR, fase: FASE_CARGA.FIN }
    if (mando.objetivo?.x === .5 && mando.objetivo.y === .5) {
      return { tipo: INPUT.APUNTAR, x: elegir([.02, .25, .75, .98]), y: elegir([.2, .5, .8]) }
    }
    if (mando.rol === 'portero') return { tipo: INPUT.CONFIRMAR }
    if (mando.rol === 'tirador') return { tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO }
    return null
  }
  if (mando.modo === MANDO.CRUCETA && Number.isInteger(mando.carril)) {
    if (mando.control !== 'sencillo' && azar() < .25) return { tipo: INPUT.SALTAR }
    const x = mando.carril === 0 ? 1 : mando.carril === 2 ? -1 : elegir([-1, 1])
    return { tipo: INPUT.MOVER, x, y: 0 }
  }
  if (mando.modo === MANDO.CARTON) {
    if (mando.pausa || mando.bloqueo || !mando.carton?.length) return null
    const numeros = mando.carton.flat().filter(Number.isInteger)
    const falta = numeros.find(n => mando.salidos.includes(n) && !mando.marcados.includes(n))
    if (falta !== undefined) return { tipo: INPUT.ELEGIR, valor: falta }
    const completa = fila => fila.filter(Number.isInteger).every(n => mando.marcados.includes(n))
    if (mando.carton.every(completa)) return { tipo: INPUT.ELEGIR, valor: 'bingo' }
    if (!mando.lineaCantada && mando.carton.some(completa)) return { tipo: INPUT.ELEGIR, valor: 'linea' }
    return null
  }
  if (mando.modo === MANDO.COLORES) {
    const colores = [0, 1, 2, 3].filter(color => !(mando.deshabilitados || []).includes(color))
    return colores.length ? { tipo: INPUT.COLOR, valor: elegir(colores) } : null
  }
  if (mando.modo === MANDO.ESCRIBIR) {
    const sugerencias = mando.sugerencias || []
    const frases = ['Un pato con gafas', 'Trescientos', 'Una nube de queso']
    const valor = sugerencias.length && azar() < 0.5 ? elegir(sugerencias) : elegir(frases)
    if (typeof valor !== 'string') return null
    return normalizarAccion({ tipo: INPUT.TEXTO, valor: valor.slice(0, mando.maxLength ?? valor.length) })
  }
  if (mando.modo === MANDO.VOTAR || mando.modo === MANDO.REJILLA) {
    const tipo = mando.modo === MANDO.VOTAR ? INPUT.VOTO : INPUT.ELEGIR
    return normalizarAccion({ tipo, valor: elegir(mando.opciones)?.valor })
  }
  if (mando.modo === MANDO.FOTO) return normalizarAccion({ tipo: INPUT.FOTO, datos: FOTO_DE_PRUEBA })
  if (mando.modo === MANDO.INCLINAR) {
    // Los bots mandan directamente MOVER/GIRAR; con botón, de vez en cuando lo pulsan.
    if (mando.boton && azar() < 0.15) return { tipo: INPUT.ACCION }
    const eje = () => Math.round((azar() * 2 - 1) * 100) / 100
    return mando.eje === 'girar' ? { tipo: INPUT.GIRAR, valor: eje() } : { tipo: INPUT.MOVER, x: eje(), y: eje() }
  }
  if (mando.modo === MANDO.FANTASMA) {
    return normalizarAccion({ tipo: INPUT.SABOTAJE, valor: elegir(mando.sabotajes)?.valor })
  }
  // El dibujo viaja por su propio evento, no por una acción de pulsación.
  return null
}

// WAV mono de 0,1 s (un tono suave): el clip más pequeño que acepta POST /api/audio.
export function wavDePrueba(frecuencia = 440) {
  const muestras = 800
  const datos = Buffer.alloc(44 + muestras)
  datos.write('RIFF', 0)
  datos.writeUInt32LE(36 + muestras, 4)
  datos.write('WAVEfmt ', 8)
  datos.writeUInt32LE(16, 16)
  datos.writeUInt16LE(1, 20)
  datos.writeUInt16LE(1, 22)
  datos.writeUInt32LE(8000, 24)
  datos.writeUInt32LE(8000, 28)
  datos.writeUInt16LE(1, 32)
  datos.writeUInt16LE(8, 34)
  datos.write('data', 36)
  datos.writeUInt32LE(muestras, 40)
  for (let i = 0; i < muestras; i++) datos[44 + i] = 128 + Math.round(40 * Math.sin(2 * Math.PI * frecuencia * i / 8000))
  return datos
}

function trazoDePrueba(indice, ronda) {
  return [{
    id: 'bot-' + indice + '-' + ronda.toString(36),
    puntos: [{ x: 0.2, y: 0.68 }, { x: 0.38, y: 0.35 }, { x: 0.53, y: 0.57 }, { x: 0.75, y: 0.25 }],
  }]
}

// En el duelo solo usamos la información que ha recibido este mando.
export function elegirCara({ mando, estado }, azar) {
  if (!estado?.tablero || mando.modo !== MANDO.VOTAR || mando.hecho) return null
  if (estado.puedeAdivinar) {
    if (!estado.ultima) return { tipo: INPUT.VOTO, valor: 'pregunta:gafas' }
    const visibles = estado.tablero.filter(p => !p.descartado && p.id !== estado.secreto)
    if (!visibles.length) return null
    const carta = visibles[Math.floor(azar() * visibles.length)]
    return { tipo: INPUT.VOTO, valor: 'adivinar:' + carta.id }
  }
  const pregunta = [...PREGUNTAS, ...PREGUNTAS_FAMILIA].find(p => p.etiqueta === mando.texto)
  const propio = estado.tablero.find(p => p.id === estado.secreto)
  if (!pregunta || !propio) return null
  return { tipo: INPUT.VOTO, valor: coincide(propio, pregunta) ? 'respuesta:si' : 'respuesta:no' }
}

// Fotos de familia de PRUEBA (caras de dibujo generadas aquí): diez caras con rasgos y una de bebé por perfil.
export function fotosDePrueba(perfiles) {
  const rasgos = numero => Object.fromEntries(Object.entries(RASGOS_FAMILIA).map(([campo, valores], indice) =>
    [campo, valores === true ? Boolean((numero >> indice) & 1) : valores[(numero + indice) % valores.length]]))
  const caras = Array.from({ length: 10 }, (_, numero) => (
    { datos: caraSintetica(numero), nombre: 'Prueba ' + (numero + 1), rasgos: rasgos(numero) }))
  const bebes = perfiles.map((perfilId, numero) => (
    { datos: caraSintetica(numero + 3, { bebe: true }), nombre: 'Bebé de prueba ' + (numero + 1), bebeDe: perfilId }))
  return [...caras, ...bebes]
}

// Comprueba el contrato recibido por cada jugador.
export function comprobarEstadoJugador(estado) {
  const errores = []
  if (!estado?.yo?.id) errores.push('Falta yo.id')
  if (!Object.values(FASE).includes(estado?.fase)) errores.push('Fase desconocida')
  if (!Object.values(MANDO).includes(estado?.mando?.modo)) errores.push('Mando desconocido o ausente')
  return errores
}

// ¿Puede hacer algo este jugador ahora mismo? Fuera de la explicación y del juego manda el anfitrión.
export function puedeActuar(estado) {
  if (![FASE.EXPLICACION, FASE.JUGANDO].includes(estado.fase) || estado.espectador) return true
  const { modo, hecho, sabotajes } = estado.mando
  // Un fantasma sin trampas que activar solo mira: cuenta como espera.
  if (modo === MANDO.FANTASMA && !sabotajes?.length) return false
  return ![MANDO.ESPERA, MANDO.BLOQUEADO, MANDO.REACCIONES].includes(modo) && !hecho
}

// Mide el rato seguido más largo que un mando pasa sin poder hacer nada.
// `ocupado` decide qué cuenta como tener algo que hacer: por defecto, una acción del juego.
export function crearOcio(ocupado = puedeActuar) {
  let desde = null
  let donde = null
  let maximo = { ms: 0, donde: null }
  function cerrar(t) {
    if (desde === null) return
    if (t - desde > maximo.ms) maximo = { ms: t - desde, donde }
    desde = null
  }
  return {
    observar(estado, t) {
      if (ocupado(estado)) return cerrar(t)
      if (desde !== null) return
      desde = t
      donde = [estado.juego?.id ?? estado.app?.id, estado.faseJuego ?? estado.fase, estado.mando.texto].filter(Boolean).join(' · ')
    },
    cerrar,
    extraer(t) {
      cerrar(t)
      const resumen = maximo
      maximo = { ms: 0, donde: null }
      return resumen
    },
  }
}

// En Patata caliente el globo solo se hincha mientras se piensa: el bot tarda lo que tardaría una persona en leer el dato.
const pensando = mando => mando.modo === MANDO.VOTAR && mando.opciones?.some(opcion => opcion.valor === 'mayor')

// Cerebro de un mando simulado: con cada estado decide qué enviar y cuándo.
// Lo comparten `jugarPartida` y el simulacro de la noche (scripts/simulacro.js).
// `app` es una función porque en una noche completa la app cambia sin cambiar de bot.
export function crearBot({ indice, semilla, azar, lento = false, dormido = false, app, atraccion, programar, cancelar, emitir, subirAudio, fallo }) {
  const bot = { pendiente: null, estado: null, recibirEstado, olvidar }
  const reaccion = crearReaccion(semilla, indice)
  let secuencia = 0
  let dibujoEnviado
  let audioEnviado

  // Al perder la conexión se suelta lo programado: el estado nuevo decidirá otra vez.
  function olvidar() {
    if (!bot.pendiente) return
    cancelar(bot.pendiente)
    bot.pendiente = null
  }

  function recibirEstado(estado) {
    const errores = comprobarEstadoJugador(estado)
    if (errores.length) return fallo(new Error(errores.join(', ')))
    const anterior = bot.estado
    bot.estado = estado
    // El barrido y la barra de potencia se redibujan sin cambiar de acción.
    const feria = app() === 'barracas' && anterior?.mando.apuntado === estado.mando.apuntado &&
      anterior?.mando.cargando === estado.mando.cargando && anterior?.mando.barrido === estado.mando.barrido &&
      anterior?.mando.disparos === estado.mando.disparos && estado.mando.puedeTirar === true
    const continuo = [MANDO.PULSADOR, MANDO.DIBUJAR, MANDO.INCLINAR, MANDO.CRUCETA, MANDO.FANTASMA].includes(estado.mando.modo)
      || (app() === 'karts' && estado.mando.modo === MANDO.VOTAR)
    // Los cambios de otros mandos no reinician un pulso o un dibujo ya programado.
    if (bot.pendiente && anterior.fase === estado.fase && anterior.faseJuego === estado.faseJuego &&
        anterior.ronda === estado.ronda &&
        anterior.mando.modo === estado.mando.modo && (feria || continuo) &&
        !estado.mando.hecho) return
    olvidar()
    evaluar()
  }

  function evaluar(reintento = false) {
    const { mando, ronda } = bot.estado
    if (mando.hecho) return
    // El dormido tiene el móvil en la mano pero no juega: obliga a los demás a esperar cada plazo entero.
    if (dormido && bot.estado.mando.modo !== MANDO.ENTENDIDO) return
    const pulsador = mando.modo === MANDO.PULSADOR
    const entendido = mando.modo === MANDO.ENTENDIDO
    // Un minijuego con varios dibujos en la misma ronda de sesión los distingue con mando.clave.
    const marcaDibujo = ronda + ':' + (mando.clave ?? '')
    const dibujo = mando.modo === MANDO.DIBUJAR && Number.isSafeInteger(ronda) && dibujoEnviado !== marcaDibujo
    const grabacion = mando.modo === MANDO.GRABAR && audioEnviado !== mando.clave
    let input = elegirInput(mando, azar)
    // En el torneo, quien no juega un duelo no tiene tablero: vota su apuesta como cualquier otra lista.
    if (app() === 'quien-es-quien' && mando.modo === MANDO.VOTAR && bot.estado.estado?.tablero) input = elegirCara(bot.estado, azar)
    if (app() === 'barracas') input = entradaBarracas(mando, azar, atraccion, bot.estado.estado?.visitas)
    if (!entendido && !dibujo && !grabacion && !input) return
    const espera = input?.tipo === INPUT.CARGAR && input.fase === FASE_CARGA.FIN ? 400 + Math.floor(azar() * 800)
      : pulsador ? reaccion(reintento) + (lento ? 200 : 0)
      : lento ? 300 + Math.floor(azar() * 1701) : pensando(mando) ? 1500 + Math.floor(azar() * 2501) : 50 + Math.floor(azar() * 351)
    bot.pendiente = programar(() => {
      bot.pendiente = null
      if (entendido) emitir(EV.JUGADOR_ENTENDIDO, {})
      else if (grabacion) {
        audioEnviado = mando.clave
        subirAudio(wavDePrueba(300 + 80 * indice))
      } else if (dibujo) {
        dibujoEnviado = marcaDibujo
        emitir(EV.DIBUJO_TRAZOS, { trazos: trazoDePrueba(indice, ronda), ronda, seq: ++secuencia })
      }
      else emitir(EV.JUGADOR_INPUT, { ...input, ronda, seq: ++secuencia })
      // Algunos juegos aceptan varias pulsaciones sin cambiar el modo del mando.
      if (pulsador || mando.modo === MANDO.INCLINAR) evaluar(true)
    }, espera)
  }
  return bot
}

// Ejecuta la partida y cierra conexiones y servidor incluso si falla.
export async function jugarPartida(opciones = {}) {
  const config = { ...OPCIONES_PREDETERMINADAS, ...opciones }
  const azar = crearAzar(config.semilla)
  const sockets = []
  const temporizadores = new Set()
  let app
  let dirDatos
  let terminado = false
  let fase = 'sin conexión'
  let cambio = Date.now()
  let anterior = ''
  let resolver
  let rechazar
  // Disponible también si la partida falla o no acaba: la espera medida hasta ese momento.
  let medirEspera
  const resultado = new Promise((ok, error) => { resolver = ok; rechazar = error })
  resultado.catch(() => {})
  const programar = (funcion, tiempo) => {
    const timer = setTimeout(() => { temporizadores.delete(timer); if (!terminado) funcion() }, tiempo)
    temporizadores.add(timer)
    return timer
  }
  try {
    validarOpciones(config)
    if (!config.url) {
      dirDatos = await mkdtemp(join(tmpdir(), 'buzzi-bots-'))
      app = await arrancar({ puerto: 0, dirDatos, dirJuegos: config.juegosDir || 'apps/buzzi/minijuegos' })
    }
    const origen = config.url || `http://127.0.0.1:${app.puerto}`
    const conectar = () => new Promise((ok, error) => {
      const socket = io(origen, { reconnection: false, transports: ['websocket'], timeout: 5000 })
      sockets.push(socket)
      socket.once('connect', () => ok(socket))
      socket.once('connect_error', error)
      socket.on('disconnect', motivo => { if (!terminado) rechazar(new Error(`Conexión cerrada: ${motivo}`)) })
    })
    const tele = await conectar()
    const sala = await tele.timeout(5000).emitWithAck(EV.HOST_CREAR_SALA, {})
    if (!sala.ok) throw new Error(`No se pudo crear la sala: ${sala.error}`)
    const bots = []
    let iniciado = false
    // Con fotos de familia, el anfitrión las sube antes de abrir el menú (como haría en casa).
    let fotosListas = !config.familia && config.minijuego !== 'quien-es-el-bebe'
    let pruebaPedida = false
    let estabaEnMarcador = false
    let faseAnterior
    let cpuSolicitadas = false
    let preparacionCompleta = false
    let clasificacion
    let estadoTele
    const dirigir = (accion, datos) => bots[0].socket.emit(EV.ANFITRION_ACCION, { accion, datos })
    // El rato más largo que un mando ha pasado sin poder hacer nada (regla de la casa: 30 s).
    medirEspera = esperaMaxima
    function esperaMaxima() {
      const t = performance.now()
      const mayor = medida => bots.map(bot => ({ perfil: bot.perfilId, ...bot[medida].extraer(t) }))
        .reduce((maxima, espera) => espera.ms > maxima.ms ? espera : maxima, { ms: 0, donde: null })
      return { ...mayor('ocio'), sinNada: mayor('ocioTotal'), reacciones }
    }
    let reacciones = 0
    tele.on(EV.HOST_EVENTO, ({ tipo }) => { if (tipo === EV.REACCION) reacciones++ })

    // La última conexión puede confirmarse después de llegar el estado de sala.
    function empezar() {
      if (!fotosListas || iniciado || bots.length !== config.jugadores || estadoTele?.jugadores?.length !== config.jugadores) return
      iniciado = true
      dirigir(ACCION.EMPEZAR)
    }

    function preparar(estado, cambioFase) {
      if (estado.errorPreparacion) return rechazar(new Error(estado.errorPreparacion))
      const manual = config.minijuego !== 'rapida'
      if (cambioFase && config.equipos) dirigir(ACCION.OPCIONES_APP, { porEquipos: true })
      if (cambioFase && config.bolas) dirigir(ACCION.OPCIONES_APP, { bolas: config.bolas })
      if (cambioFase && config.familia) dirigir(ACCION.OPCIONES_APP, { coleccion: 'familia' })
      if (cambioFase && manual) dirigir(ACCION.OPCIONES_APP, { modo: 'manual', juegos: [config.minijuego] })
      if (!config.cpu) {
        if (cambioFase) dirigir(ACCION.MENU_OK)
        return
      }

      // La capacidad de CPU depende del minijuego confirmado por el servidor.
      if (manual && (cambioFase || estado.opciones.modo !== 'manual')) return
      if (manual && !estado.opciones.juegos.includes(config.minijuego)) {
        return rechazar(new Error('Minijuego no disponible: ' + config.minijuego))
      }
      if (preparacionCompleta) return
      const perfiles = bots.map(({ perfilId }) => perfilId)
      if (!cpuSolicitadas) {
        // El indicador solo anticipa una CPU.
        if (config.cpu === 1 && !estado.admiteCpu) return rechazar(new Error('La selección no admite CPU'))
        cpuSolicitadas = true
        dirigir(ACCION.ELEGIR_JUGADORES, { perfiles, cpu: Array.from({ length: config.cpu }, () => ({ dificultad: 'normal' })) })
        return
      }

      if (estado.cpu?.length !== config.cpu || !estado.cpu.every(({ dificultad }) => dificultad === 'normal') ||
          estado.participantes.length !== perfiles.length || !perfiles.every(id => estado.participantes.includes(id))) return
      preparacionCompleta = true
      dirigir(ACCION.MENU_OK)
    }

    tele.on(EV.HOST_ESTADO, estado => {
      estadoTele = estado
      const serializado = JSON.stringify(estado)
      if (serializado !== anterior) cambio = Date.now()
      anterior = serializado
      fase = estado.faseJuego ?? estado.fase
      const cambioFase = faseAnterior !== estado.fase
      faseAnterior = estado.fase
      empezar()

      if (estado.fase === FASE.MENU) {
        if (clasificacion) return resolver({ ok: true, clasificacion, faseFinal: estado.fase, errores: [], espera: esperaMaxima() })
        const elegida = estado.apps?.find(app => app.id === config.app)
        if (elegida?.estado !== 'disponible') return rechazar(new Error('App no disponible: ' + config.app))
        if (estado.seleccion === config.app) dirigir(ACCION.MENU_OK)
        else dirigir(ACCION.MENU_MOVER, { dx: 1, dy: 0 })
      }

      if (estado.fase === FASE.PREPARAR) preparar(estado, cambioFase)
      if (config.equipos && estado.fase === FASE.EXPLICACION && !estado.opciones.porEquipos) {
        return rechazar(new Error('El servidor no activó los equipos'))
      }
      if (config.app === 'bingo' && cambioFase && estado.fase === FASE.JUGANDO) {
        if (estado.juego?.estado?.bolas !== (config.bolas ?? 30)) return rechazar(new Error('Formato de Bingo incorrecto'))
        dirigir(ACCION.OPCIONES_APP, { velocidad: 'rapida' })
      }

      if (estado.faseJuego === FASE.EXPLICACION && config.prueba && !pruebaPedida) {
        pruebaPedida = true
        dirigir(ACCION.RONDA_PRUEBA)
      }

      const enMarcador = estado.faseJuego === FASE.MARCADOR
      if (enMarcador && !estabaEnMarcador) {
        programar(() => {
          if (estadoTele.faseJuego === FASE.MARCADOR) dirigir(ACCION.SIGUIENTE)
        }, 500)
      }
      estabaEnMarcador = enMarcador

      if (estado.fase === FASE.RESULTADOS && !clasificacion) {
        if (config.cpu) {
          const cpuEnPodio = estado.marcador.filter(({ jugadorId }) =>
            estado.jugadores.some(({ id, cpu }) => id === jugadorId && cpu)).length
          if (estado.marcador.length !== config.jugadores + config.cpu || cpuEnPodio !== config.cpu) {
            return rechazar(new Error('El podio no incluye a todos los participantes y CPU'))
          }
        }
        clasificacion = estado.marcador.map(({ jugadorId, puntos }) => ({
          nombre: estado.jugadores.find(jugador => jugador.id === jugadorId)?.nombre ?? jugadorId,
          puntos,
        })).sort((primero, segundo) => segundo.puntos - primero.puntos)
        // No cerrar los sockets hasta confirmar que la sesión vuelve al menú.
        dirigir(ACCION.SIGUIENTE)
      }
    })
    for (let indice = 0; indice < config.jugadores; indice++) {
      const socket = await conectar()
      const tarjetas = await socket.timeout(5000).emitWithAck(EV.JUGADOR_PERFILES, { sala: sala.sala })
      const perfil = tarjetas.ok && tarjetas.perfiles.find(({ ocupado }) => !ocupado)
      if (!perfil) throw new Error('No quedan perfiles libres en la sala')
      let token
      const bot = crearBot({
        indice, semilla: config.semilla, azar, lento: config.lento, app: () => config.app, atraccion: config.atraccion,
        // Nunca duerme el anfitrión (índice 0): es quien dirige la partida.
        dormido: config.dormido === true && indice > 0 && indice === config.jugadores - 1,
        programar, cancelar: timer => { clearTimeout(timer); temporizadores.delete(timer) },
        emitir: (evento, datos) => socket.emit(evento, datos),
        // Los clips van por HTTP, no por Socket.IO: igual que el móvil real.
        subirAudio: clip => fetch(origen + '/api/audio', {
          method: 'POST',
          headers: { 'Content-Type': 'audio/wav', 'X-Sala': sala.sala, 'X-Jugador': perfil.id, 'X-Token': token },
          body: clip,
        }).catch(() => {}),
        fallo: rechazar,
      })
      bot.socket = socket
      bot.perfilId = perfil.id
      bots.push(bot)
      bot.ocio = crearOcio()
      // Segunda medida: ratos sin acción de juego NI reacciones que lanzar a la tele.
      bot.ocioTotal = crearOcio(estado => puedeActuar(estado) || puedeReaccionar(estado))
      let ultimaReaccion = -Infinity
      socket.on(EV.JUGADOR_ESTADO, estado => {
        const t = performance.now()
        bot.ocio.observar(estado, t)
        bot.ocioTotal.observar(estado, t)
        // Quien espera anima la tele; el servidor descarta las que lleguen demasiado seguidas.
        if (puedeReaccionar(estado) && t - ultimaReaccion >= INTERVALO_REACCION + 100) {
          ultimaReaccion = t
          socket.emit(EV.JUGADOR_REACCION, { emoji: REACCIONES[indice % REACCIONES.length] })
        }
        bot.recibirEstado(estado)
      })
      const ack = await socket.timeout(5000).emitWithAck(EV.JUGADOR_UNIRSE, {
        sala: sala.sala, perfilId: perfil.id,
      })
      if (!ack.ok) throw new Error(`No se pudo unir ${perfil.nombre}: ${ack.error}`)
      token = ack.tokenDispositivo
      empezar()
    }
    if (!fotosListas) {
      const anfitrion = bots[0].socket
      const tarjetas = await anfitrion.timeout(5000).emitWithAck(EV.JUGADOR_PERFILES, { sala: sala.sala })
      for (const foto of fotosDePrueba(tarjetas.perfiles.slice(0, 4).map(({ id }) => id))) {
        const subida = await anfitrion.timeout(5000).emitWithAck(EV.FAMILIA_GUARDAR, foto)
        if (!subida.ok) throw new Error('No se pudo subir la foto de prueba: ' + subida.error)
      }
      fotosListas = true
      empezar()
    }
    const vigilancia = setInterval(() => {
      if (Date.now() - cambio >= 30000) rechazar(new Error(`Atascado en fase ${fase} durante 30 s (vuelta al menú)`))
    }, 1000)
    temporizadores.add(vigilancia)
    // Un Parchís de 4 casas con varias CPU dura de verdad más de 10 min (la CPU va al ritmo de la tele).
    programar(() => rechazar(new Error('La partida superó 20 minutos')), 1200000)
    return await resultado
  } catch (error) {
    return { ok: false, clasificacion: [], errores: [error.message], espera: medirEspera?.() }
  } finally {
    terminado = true
    for (const timer of temporizadores) { clearTimeout(timer); clearInterval(timer) }
    for (const socket of sockets) socket.disconnect()
    try {
      if (app) await app.cerrar()
    } finally {
      if (dirDatos) await rm(dirDatos, { recursive: true, force: true })
    }
  }
}

// Ejecuta la simulación solo al invocar el archivo directamente.
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const opciones = leerArgumentos(process.argv.slice(2))
    const inicio = Date.now()
    const resultado = await jugarPartida(opciones)
    if (resultado.espera) {
      console.log(`⏳ Espera máx. ${(resultado.espera.ms / 1000).toFixed(1)} s (${resultado.espera.perfil ?? '-'}: ${resultado.espera.donde ?? '-'})`)
      console.log(`⏳ Sin nada que hacer (ni reaccionar): ${(resultado.espera.sinNada.ms / 1000).toFixed(1)} s (${resultado.espera.sinNada.donde ?? '-'}) · ${resultado.espera.reacciones} reacciones en la tele`)
    }
    if (!resultado.ok) throw new Error(resultado.errores.join(', '))
    console.log('🏆 Clasificación')
    resultado.clasificacion.forEach((jugador, indice) => console.log(`${indice + 1}. ${jugador.nombre}  ${jugador.puntos}`))
    console.log(`✔ Partida completa en ${((Date.now() - inicio) / 1000).toFixed(1)} s (vuelta al menú)`)
  } catch (error) {
    console.error(`✖ ${error.message}`)
    process.exitCode = 1
  }
}
