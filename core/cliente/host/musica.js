// Música de fondo de la tele: compuesta aquí y tocada con Web Audio, sin archivos ni Internet.
//
// Cada tema son 16 compases que se repiten: acordes, bajo, acompañamiento, melodía y percusión. La melodía
// calla en parte de la vuelta para que tarde más en cansar. Se programa a trozos cortos por delante del reloj
// de audio, así que un tirón de la tele no la descompasa.
import { FASE } from '../../compartido/eventos.js'

const PASOS = 16 // semicorcheas por compás
const ADELANTO_S = 0.35
const CADA_MS = 100
const VOLUMEN = 0.32
// Mientras habla el presentador la música se queda casi en nada: lo primero es entenderle.
const VOLUMEN_HABLANDO = 0.07
const FUNDIDO_S = 0.35
// Con el tiempo a punto de acabarse la música corre un poco más.
const AIRE_CON_PRISA = 1.14

// Juegos en los que hay que oír, contar por dentro, estar en silencio o usar el micrófono.
const SIN_MUSICA = ['que-suena', 'tararea', 'voces-locas', 'ritmo-loco', 'cuenta-a-ciegas', 'cosquillas', 'infla-el-globo']
const TIPOS_MOVIDOS = ['reflejos', 'eliminacion', 'equipos']
const APPS_TRANQUILAS = ['parchis', 'quien-es-quien']

// Un acorde es [bajo, notas…] en números MIDI (60 = do central).
const DO = [36, 60, 64, 67, 72], LAM = [33, 57, 60, 64, 69], FA = [41, 57, 60, 65, 69], SOL = [43, 59, 62, 67, 71]
const MIM = [40, 59, 64, 67, 71], REM = [38, 57, 62, 65, 69], MI7 = [40, 56, 62, 64, 71]
const REM7 = [38, 60, 62, 65, 69], SOL7 = [43, 59, 62, 65, 67], DO7M = [36, 59, 60, 64, 67], LA7 = [33, 55, 61, 64, 69]
const SIB = [34, 58, 62, 65, 70], FAM = [41, 57, 60, 65, 69], DO_F = [36, 55, 60, 64, 67], RE_F = [38, 57, 62, 65, 69]

// Melodía: por compás, lista de [paso, nota MIDI, duración en pasos].
export const TEMAS = {
  // Sala, menú y explicación: paseo alegre y ligero.
  sala: {
    ppm: 104,
    acordes: [DO, LAM, FA, SOL, DO, MIM, FA, SOL, LAM, FA, DO, SOL, LAM, FA, SOL, SOL],
    bajo: [[0, 0, 5], [8, 7, 3], [12, 0, 3]],
    arpegio: { pasos: [2, 4, 6, 10, 12, 14], orden: [0, 1, 2, 3, 2, 1], instrumento: 'marimba' },
    melodia: {
      0: [[0, 76, 3], [4, 79, 3], [8, 84, 6]], 1: [[0, 81, 3], [4, 79, 3], [8, 76, 6]],
      2: [[0, 77, 3], [4, 81, 3], [8, 79, 3], [12, 77, 3]], 3: [[0, 79, 6], [8, 74, 6]],
      8: [[0, 84, 5], [6, 83, 2], [8, 81, 6]], 9: [[0, 81, 5], [6, 79, 2], [8, 77, 6]],
      10: [[0, 79, 3], [4, 76, 3], [8, 72, 6]], 11: [[0, 74, 3], [4, 76, 3], [8, 79, 6]],
    },
    percusion: { bombo: [0, 8], palma: [], platillo: [4, 12] },
  },
  // Juegos de dibujar, votar o pensar: de puntillas, con mucho aire.
  tranquilo: {
    ppm: 88,
    acordes: [REM7, SOL7, DO7M, LA7, REM7, SOL7, DO7M, DO7M, FA, MIM, REM7, SOL7, FA, MIM, REM7, SOL7],
    bajo: [[0, 0, 4], [6, 7, 2], [8, 12, 4]],
    arpegio: { pasos: [4, 7, 10, 14], orden: [1, 3, 2, 0], instrumento: 'pizzicato' },
    melodia: {
      2: [[0, 76, 3], [3, 79, 3], [8, 83, 6]], 3: [[0, 81, 3], [3, 79, 3], [8, 76, 6]],
      6: [[4, 79, 2], [6, 81, 2], [8, 84, 6]], 10: [[0, 81, 3], [3, 77, 3], [8, 74, 6]], 14: [[0, 77, 3], [3, 81, 3], [8, 86, 6]],
    },
    percusion: { bombo: [0], palma: [], platillo: [8] },
  },
  // Juegos de reflejos: trote rápido en menor.
  movido: {
    ppm: 132,
    acordes: [LAM, LAM, FA, SOL, LAM, LAM, FA, MI7, FA, SOL, LAM, LAM, REM, FA, MI7, MI7],
    bajo: [[0, 0, 2], [3, 0, 1], [4, 12, 2], [8, 0, 2], [11, 0, 1], [12, 7, 2]],
    arpegio: { pasos: [2, 6, 10, 14], orden: [2, 3, 2, 3], instrumento: 'pizzicato' },
    melodia: {
      0: [[0, 81, 2], [3, 81, 2], [6, 84, 2], [8, 83, 2], [12, 81, 3]], 1: [[0, 76, 4], [8, 79, 2], [10, 81, 4]],
      2: [[0, 81, 2], [3, 81, 2], [6, 84, 2], [8, 86, 2], [12, 84, 3]], 3: [[0, 83, 4], [8, 79, 6]],
      8: [[0, 84, 2], [4, 81, 2], [8, 77, 2], [12, 81, 2]], 9: [[0, 86, 2], [4, 83, 2], [8, 79, 2], [12, 83, 2]],
      10: [[0, 88, 6], [8, 84, 3], [12, 81, 3]],
    },
    percusion: { bombo: [0, 4, 8, 12], palma: [4, 12], platillo: [2, 6, 10, 14] },
  },
  // Marcador y podio: fiesta de final de concurso.
  final: {
    ppm: 120,
    acordes: [FAM, FAM, SIB, DO_F, FAM, RE_F, SIB, DO_F, SIB, DO_F, FAM, RE_F, SIB, DO_F, FAM, DO_F],
    bajo: [[0, 0, 3], [4, 7, 3], [8, 12, 3], [12, 7, 3]],
    arpegio: { pasos: [2, 6, 7, 10, 14], orden: [3, 2, 3, 1, 2], instrumento: 'metal' },
    melodia: {
      0: [[0, 77, 2], [3, 77, 1], [4, 81, 3], [8, 84, 6]], 1: [[0, 81, 3], [4, 84, 3], [8, 89, 6]],
      2: [[0, 86, 3], [4, 82, 3], [8, 86, 6]], 3: [[0, 84, 3], [4, 88, 3], [8, 84, 6]],
      8: [[0, 86, 6], [8, 89, 6]], 9: [[0, 88, 6], [8, 84, 6]], 10: [[0, 89, 3], [4, 84, 3], [8, 81, 6]],
    },
    percusion: { bombo: [0, 8], palma: [4, 12], platillo: [2, 6, 10, 14] },
  },
}

// Qué suena en cada pantalla; null es silencio.
export function temaPara(escena, app, juego) {
  if ([FASE.SALA, FASE.MENU, FASE.PREPARAR].includes(escena)) return 'sala'
  if ([FASE.MARCADOR, FASE.PODIO].includes(escena)) return 'final'
  if (SIN_MUSICA.includes(juego?.id)) return null
  if ([FASE.CORTINILLA, FASE.EXPLICACION].includes(escena)) return 'sala'
  if (escena !== FASE.JUGANDO) return null
  if (app === 'buzzi') return TIPOS_MOVIDOS.includes(juego?.meta?.tipo) ? 'movido' : 'tranquilo'
  // El bingo canta números sin parar y los juegos 3D llevarán su propio sonido.
  return APPS_TRANQUILAS.includes(app) ? 'tranquilo' : null
}

// Cada juego toca el mismo tema a su manera: otro tono, otro aire y otros instrumentos. Sale del nombre del
// juego, así que cada uno suena siempre igual y se acaba reconociendo.
const VOCES_MELODIA = ['campana', 'flauta', 'organillo', 'marimba']
const VOCES_ARPEGIO = [null, 'pizzicato', 'marimba', 'metal'] // null: el del tema
const NORMAL = { tono: 0, aire: 1, melodia: 0, arpegio: 0 }

export function variacionDe(juego) {
  if (!juego) return NORMAL
  let numero = 7
  for (const letra of juego) numero = (numero * 31 + letra.charCodeAt(0)) >>> 0
  return {
    tono: numero % 8 - 3, // de tres semitonos por debajo a cuatro por encima
    aire: [.94, 1, 1.06][Math.floor(numero / 8) % 3],
    melodia: Math.floor(numero / 24) % VOCES_MELODIA.length,
    arpegio: Math.floor(numero / 96) % VOCES_ARPEGIO.length,
  }
}

// Notas que empiezan en un paso (contado desde el principio del tema): [{ instrumento, midi, pasos }].
// Las vueltas tampoco son iguales: la segunda cambia la voz de la melodía y la tercera va sin percusión.
export function notasEn(tema, paso, variacion = NORMAL) {
  const base = notasDelTema(tema, paso)
  const vuelta = Math.floor(paso / (PASOS * TEMAS[tema].acordes.length)) % 3
  const melodia = VOCES_MELODIA[(variacion.melodia + vuelta) % VOCES_MELODIA.length]
  const arpegio = VOCES_ARPEGIO[variacion.arpegio]
  return base.filter(({ midi }) => midi !== undefined || vuelta !== 2).map(nota => nota.midi === undefined ? nota : {
    ...nota,
    midi: nota.midi + variacion.tono,
    instrumento: nota.instrumento === 'campana' ? melodia : nota.instrumento === 'bajo' ? 'bajo' : arpegio ?? nota.instrumento,
  })
}

function notasDelTema(tema, paso) {
  const { acordes, bajo, arpegio, melodia, percusion } = TEMAS[tema]
  const compas = Math.floor(paso / PASOS) % acordes.length
  const dentro = paso % PASOS
  const acorde = acordes[compas]
  const notas = []
  for (const [cuando, intervalo, pasos] of bajo) if (cuando === dentro) notas.push({ instrumento: 'bajo', midi: acorde[0] + intervalo, pasos })
  const indice = arpegio.pasos.indexOf(dentro)
  if (indice >= 0) notas.push({ instrumento: arpegio.instrumento, midi: acorde[1 + arpegio.orden[indice]], pasos: 2 })
  for (const [cuando, midi, pasos] of melodia[compas] ?? []) if (cuando === dentro) notas.push({ instrumento: 'campana', midi, pasos })
  for (const [instrumento, golpes] of Object.entries(percusion)) if (golpes.includes(dentro)) notas.push({ instrumento, pasos: 1 })
  return notas
}

export const duracionPaso = tema => 60 / TEMAS[tema].ppm / 4

const INSTRUMENTOS = {
  bajo: { onda: 'triangle', volumen: 0.2, cola: 0.12, filtro: 700 },
  marimba: { onda: 'sine', volumen: 0.1, cola: 0.22, golpe: true },
  pizzicato: { onda: 'triangle', volumen: 0.085, cola: 0.14, golpe: true },
  metal: { onda: 'sawtooth', volumen: 0.03, cola: 0.1, filtro: 1500 },
  campana: { onda: 'triangle', volumen: 0.075, cola: 0.35 },
  flauta: { onda: 'sine', volumen: 0.085, cola: 0.18 },
  organillo: { onda: 'square', volumen: 0.022, cola: 0.12, filtro: 2200 },
}

let ruido // un cuarto de segundo de ruido, igual siempre

function ruidoDe(contexto) {
  if (ruido?.sampleRate === contexto.sampleRate) return ruido
  ruido = contexto.createBuffer(1, contexto.sampleRate / 4, contexto.sampleRate)
  const muestras = ruido.getChannelData(0)
  let semilla = 12345
  for (let i = 0; i < muestras.length; i++) {
    semilla = (semilla * 1103515245 + 12345) & 0x7fffffff
    muestras[i] = semilla / 0x3fffffff - 1
  }
  return ruido
}

// Toca una nota en `cuando` (segundos del reloj de audio) y devuelve la fuente para poder pararla.
export function tocarNota(contexto, destino, { instrumento, midi, pasos }, cuando, paso) {
  const volumen = contexto.createGain()
  volumen.connect(destino)
  const caer = (desde, hasta, cola) => {
    volumen.gain.setValueAtTime(0.0001, cuando)
    volumen.gain.exponentialRampToValueAtTime(desde, cuando + 0.008)
    volumen.gain.setValueAtTime(desde, hasta)
    volumen.gain.exponentialRampToValueAtTime(0.0001, hasta + cola)
  }
  let fuente
  let fin
  if (instrumento === 'bombo') {
    fuente = contexto.createOscillator()
    fuente.frequency.setValueAtTime(120, cuando)
    fuente.frequency.exponentialRampToValueAtTime(45, cuando + 0.09)
    caer(0.26, cuando + 0.02, 0.13)
    fin = cuando + 0.2
    fuente.connect(volumen)
  } else if (instrumento === 'palma' || instrumento === 'platillo') {
    fuente = contexto.createBufferSource()
    fuente.buffer = ruidoDe(contexto)
    const filtro = contexto.createBiquadFilter()
    filtro.type = instrumento === 'palma' ? 'bandpass' : 'highpass'
    filtro.frequency.value = instrumento === 'palma' ? 1500 : 7500
    caer(instrumento === 'palma' ? 0.07 : 0.022, cuando + 0.01, instrumento === 'palma' ? 0.1 : 0.04)
    fin = cuando + 0.2
    fuente.connect(filtro).connect(volumen)
  } else {
    const { onda, volumen: fuerza, cola, filtro: corte, golpe } = INSTRUMENTOS[instrumento]
    fuente = contexto.createOscillator()
    fuente.type = onda
    fuente.frequency.value = 440 * 2 ** ((midi - 69) / 12)
    // Los golpeados suenan y se apagan; los demás aguantan lo que dura la nota.
    const hasta = cuando + (golpe ? 0.02 : Math.max(0.03, pasos * paso * 0.8))
    caer(fuerza, hasta, cola)
    fin = hasta + cola + 0.02
    if (corte) {
      const filtro = contexto.createBiquadFilter()
      filtro.type = 'lowpass'
      filtro.frequency.value = corte
      fuente.connect(filtro).connect(volumen)
    } else fuente.connect(volumen)
  }
  fuente.start(cuando)
  fuente.stop(fin)
  return fuente
}

// `salida()` da el nodo de volumen general de la tele (o null sin audio); `hablando()`, si suena la voz.
export function crearMusica({ salida, hablando }) {
  let tema = null
  let juego = null
  let variacion = NORMAL
  let prisa = false
  let bus // volumen del tema que suena; al cambiar de tema se funde y se estrena otro
  let paso = 0
  let siguiente = 0
  let volumen

  function soltarBus() {
    if (!bus) return
    const viejo = bus
    const { context } = viejo
    bus = undefined
    viejo.gain.cancelScheduledValues(context.currentTime)
    viejo.gain.setTargetAtTime(0, context.currentTime, FUNDIDO_S / 3)
    setTimeout(() => viejo.disconnect(), FUNDIDO_S * 3000)
  }

  function avanzar() {
    const nodo = tema && salida()
    if (!nodo) return soltarBus()
    const { context } = nodo
    if (!bus) {
      bus = context.createGain()
      bus.gain.value = 0
      bus.connect(nodo)
      volumen = undefined
      paso = 0
      siguiente = context.currentTime + 0.05
    }
    const deseado = hablando() ? VOLUMEN_HABLANDO : VOLUMEN
    if (deseado !== volumen) {
      volumen = deseado
      bus.gain.setTargetAtTime(deseado, context.currentTime, FUNDIDO_S / 2)
    }
    const dura = duracionPaso(tema) / variacion.aire / (prisa ? AIRE_CON_PRISA : 1)
    // Tras un parón largo no se tocan de golpe las notas atrasadas: se sigue desde ahora.
    if (siguiente < context.currentTime) siguiente = context.currentTime + 0.05
    while (siguiente < context.currentTime + ADELANTO_S) {
      for (const nota of notasEn(tema, paso, variacion)) tocarNota(context, bus, nota, siguiente, dura)
      siguiente += dura
      paso++
    }
  }

  setInterval(avanzar, CADA_MS)
  return {
    poner(nuevo, nuevoJuego = null) {
      if (nuevo === tema && nuevoJuego === juego) return
      tema = nuevo
      juego = nuevoJuego
      variacion = variacionDe(juego)
      prisa = false
      soltarBus()
    },
    correr(si) { prisa = si },
  }
}
