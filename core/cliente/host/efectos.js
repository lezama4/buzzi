// Efectos de sonido de la tele, hechos con Web Audio: sin archivos ni Internet.
//
// Tres piezas: la receta de cada efecto (EFECTOS), cómo suena en cada juego lo que el servidor ya manda
// («acierto», «fallo»…: PROPIOS) y qué suena cuando cambia algo que se ve en la tele (efectosDelCambio).
// Regla: un sonido nunca cuenta nada que la tele no esté enseñando ya.

// Cada capa: [onda o 'ruido', frecuencia al empezar, al acabar, cuándo empieza, cuánto dura, volumen].
const nota = (onda, f, t, d, v) => [onda, f, f, t, d, v]
const golpes = (veces, cada, f, v) => Array.from({ length: veces }, (_, i) => ['ruido', f, f * .8, i * cada, .035, v])

export const EFECTOS = {
  // Los de siempre
  pulsar: [nota('sine', 440, 0, .11, .14)],
  tic: [nota('sine', 660, 0, .08, .1)],
  acierto: [nota('sine', 523, 0, .11, .14), nota('sine', 659, .12, .2, .14), nota('triangle', 1318, .12, .2, .03)],
  fallo: [nota('triangle', 220, 0, .11, .14), ['triangle', 165, 150, .12, .2, .14]],
  eliminacion: [nota('sine', 330, 0, .11, .14), nota('sine', 220, .12, .11, .14), nota('sine', 165, .24, .2, .14)],
  fanfarria: [nota('triangle', 392, 0, .11, .14), nota('triangle', 523, .12, .11, .14), nota('triangle', 659, .24, .11, .14),
    nota('triangle', 784, .36, .34, .14), nota('triangle', 523, .36, .34, .07)],
  // Comunes a muchos juegos
  listo: [['sine', 880, 1175, 0, .08, .07]],
  papel: [['ruido', 2600, 5200, 0, .13, .09]],
  tachan: [nota('triangle', 392, 0, .1, .1), nota('triangle', 523, .13, .4, .1), nota('triangle', 659, .13, .4, .08), nota('triangle', 784, .13, .4, .07)],
  burbuja: [['sine', 420, 880, 0, .07, .08]],
  monedas: [nota('sine', 1976, 0, .07, .08), nota('sine', 2637, .07, .25, .08)],
  // De cada juego
  toque: [['sine', 260, 110, 0, .06, .2], ['ruido', 1800, 1200, 0, .02, .05]],
  // Corto y grave: el soplido se mide con el micro del móvil y un golpe de aire largo inflaría otros globos.
  pum: [['triangle', 420, 55, 0, .13, .3], ['square', 900, 200, 0, .025, .08]],
  claxon: [nota('square', 392, 0, .12, .045), nota('square', 494, 0, .12, .045)],
  frenazo: [['sawtooth', 1150, 760, 0, .28, .08], ['ruido', 3200, 2200, 0, .26, .05]],
  verde: [nota('sine', 784, 0, .09, .14), nota('sine', 1047, .09, .22, .14)],
  rojo: [nota('triangle', 196, 0, .22, .1)],
  ruedecilla: [['square', 2100, 1700, 0, .012, .02]],
  cerrojo: [['ruido', 900, 500, 0, .05, .2], nota('square', 130, .06, .16, .06)],
  puerta: [['sine', 130, 60, 0, .3, .25], ['ruido', 700, 260, 0, .16, .14], nota('sine', 1568, .3, .08, .07), nota('sine', 2093, .38, .28, .07)],
  pala: [['ruido', 620, 240, 0, .13, .25]],
  cofre: [['ruido', 500, 900, 0, .1, .1], nota('sine', 784, .1, .09, .1), nota('sine', 988, .19, .09, .1), nota('sine', 1319, .28, .3, .1), nota('sine', 2637, .28, .3, .04)],
  chispa: [['sawtooth', 95, 80, 0, .2, .09], ['ruido', 4200, 6000, 0, .18, .07]],
  bandeja: [nota('triangle', 1210, 0, .32, .06), nota('triangle', 1733, .02, .26, .05), nota('triangle', 2310, .05, .2, .04), ['ruido', 3000, 1500, 0, .07, .1]],
  blando: [['sine', 240, 150, 0, .09, .2]],
  perfecta: [['sine', 240, 150, 0, .08, .16], nota('sine', 1047, .08, .08, .1), nota('sine', 1568, .16, .22, .1)],
  plaf: [['sine', 520, 110, 0, .2, .16], ['ruido', 900, 300, .16, .12, .2]],
  atencion: [nota('triangle', 988, 0, .07, .12), nota('triangle', 988, .11, .1, .12)],
  luz: [['sine', 1175, 1760, 0, .13, .12], nota('sine', 2637, .1, .2, .04)],
  color0: [nota('triangle', 330, 0, .34, .15)],
  color1: [nota('triangle', 392, 0, .34, .15)],
  color2: [nota('triangle', 494, 0, .34, .15)],
  color3: [nota('triangle', 659, 0, .34, .15)],
  boing: [['sine', 170, 430, 0, .1, .18], ['sine', 430, 210, .1, .14, .14]],
  alarma: [nota('square', 587, 0, .13, .07), nota('square', 440, .15, .13, .07), nota('square', 587, .3, .13, .07), nota('square', 440, .45, .13, .07)],
  hundir: [['sine', 320, 55, 0, .7, .18], ['ruido', 500, 160, .1, .6, .12]],
  chapoteo: [['ruido', 1700, 420, .35, .4, .24], ['sine', 300, 700, .55, .1, .07], ['sine', 260, 620, .7, .1, .05]],
  camara: [['ruido', 3600, 3600, 0, .02, .16], ['ruido', 2200, 2200, .08, .03, .16]],
  dado: [...golpes(3, .08, 1500, .2), ['ruido', 1200, 1000, .27, .03, .16], ['ruido', 1000, 800, .4, .04, .18]],
  paso: [['triangle', 620, 520, 0, .035, .09]],
  comida: [['sawtooth', 330, 140, 0, .12, .07], ['sawtooth', 300, 120, .16, .14, .07], nota('sine', 1047, .34, .2, .1)],
  meta: [nota('sine', 659, 0, .1, .12), nota('sine', 880, .1, .1, .12), nota('sine', 1319, .2, .3, .12)],
  bola: [...golpes(3, .05, 2300, .1), ['sine', 700, 1050, .17, .12, .1]],
  carta: [['ruido', 1500, 700, 0, .05, .16]],
}

// Cómo suena en cada juego lo que manda el servidor.
const PROPIOS = {
  semaforo: { pulsar: 'claxon', fallo: 'frenazo' },
  equilibrio: { fallo: 'bandeja' },
  'caja-fuerte': { fallo: 'cerrojo', acierto: 'puerta' },
  'infla-el-globo': { fallo: 'pum' },
  chivatazo: { acierto: 'cofre', fallo: 'cerrojo' },
  'torre-de-tortitas': { pulsar: 'blando', acierto: 'perfecta', fallo: 'plaf' },
  'ponlo-asi': { tic: 'atencion' },
  'pulso-firme': { fallo: 'chispa' },
  'brujula-del-tesoro': { pulsar: 'pala', acierto: 'cofre' },
}

export function efectoEn(juego, nombre) {
  return PROPIOS[juego]?.[nombre] ?? nombre
}

// Juegos en los que se escucha, se cuenta por dentro o se calla: solo suena lo que mande el propio juego.
const CALLADOS = ['que-suena', 'tararea', 'voces-locas', 'ritmo-loco', 'cuenta-a-ciegas', 'cosquillas', 'infla-el-globo']
// Rondas de pocos segundos: con la cuenta atrás sonarían a despertador de principio a fin.
const SIN_CUENTA_ATRAS = ['ponlo-asi', 'isla-que-se-hunde']
const FASES_FINALES = ['resultado', 'resultados', 'revelar', 'revela', 'revelacion', 'final', 'fin', 'marcas', 'resolver']
const FASES_VOTAR = ['votando', 'votar', 'titulos', 'galeria']
// Estos ya mandan su propio sonido al terminar la ronda.
const FINAL_PROPIO = ['equilibrio', 'infla-el-globo', 'caza-el-color', 'caja-fuerte', 'brujula-del-tesoro', 'ponlo-asi',
  'pulso-firme', 'torre-de-tortitas', 'chivatazo', 'cazador']

const contar = valor => Array.isArray(valor) ? valor.length : Number.isFinite(valor) ? valor : 0
const sumar = (lista, campo) => (lista ?? []).reduce((total, entrada) => total + (Number(entrada[campo]) || 0), 0)

// Cuánta gente ha contestado ya, lo cuente como lo cuente cada juego.
function contestados({ listos, votados, respondidos, participantes }) {
  return contar(listos) + contar(votados) + contar(respondidos) + (participantes ?? []).filter(({ listo }) => listo).length
}

const ESPECIALES = {
  'machaca-boton': (antes, ahora) => sumar(ahora.jugadores, 'toques') > sumar(antes.jugadores, 'toques') && 'toque',
  'simon-dice': (antes, ahora) => Number.isInteger(ahora.color) && (ahora.color !== antes.color || ahora.paso !== antes.paso) && 'color' + ahora.color,
  cazador: (antes, ahora) => ahora.fase === 'luz' && antes.fase !== 'luz' ? 'luz'
    : ahora.fase === 'marcas' && antes.fase === 'luz' && (ahora.resultados.some(({ acierto }) => acierto) ? 'acierto' : 'fallo'),
  semaforo: (antes, ahora) => ahora.luz !== antes.luz && ({ verde: 'verde', rojo: 'rojo' })[ahora.luz],
  'caja-fuerte': (antes, ahora) => ahora.fase === antes.fase &&
    ahora.jugadores.some(({ rueda }, i) => rueda !== antes.jugadores[i]?.rueda) && 'ruedecilla',
  // Al enseñar el dato suena si acertó; al pasar, un bote; y el globo hace «pum» al estallar.
  'pasa-la-bomba': (antes, ahora) => ahora.fase !== antes.fase && (ahora.fase === 'estallido' ? ['pum', 'plaf']
    : ahora.fase === 'dato' ? (ahora.revelado?.acierto ? 'acierto' : 'fallo')
      : ahora.fase === 'pregunta' && antes.fase === 'pasar' && 'boing'),
  'isla-que-se-hunde': (antes, ahora) => ahora.fase !== antes.fase && (ahora.fase === 'trampa' ? 'alarma'
    : ahora.fase === 'caida' && (ahora.eliminadoId ? ['hundir', 'chapoteo'] : 'hundir')),
  'que-es-esto': (antes, ahora) => ahora.ronda === antes.ronda && ahora.visibles > antes.visibles && 'burbuja',
  'zoom-extremo': (antes, ahora) => ahora.ronda === antes.ronda && ahora.fase === antes.fase && ahora.zoom < antes.zoom && 'burbuja',
  'quien-es-el-bebe': (antes, ahora) => ahora.ronda === antes.ronda && ahora.fase === antes.fase && ahora.nitidez > antes.nitidez && 'burbuja',
  'foto-reto': (antes, ahora) => ahora.fase === 'foto' && antes.fase === 'foto' && contestados(ahora) > contestados(antes) && 'camara',
  'telefono-escacharrado': (antes, ahora) => (ahora.paso !== antes.paso || ahora.pagina !== antes.pagina) && 'papel',
  bingo: (antes, ahora) => ahora.ultima && ahora.ultima !== antes.ultima && 'bola',
  'quien-es-quien': (antes, ahora) => {
    const duelos = estado => estado.torneo ? estado.duelos : [estado]
    const enPie = estado => duelos(estado).reduce((total, { equipos }) => total + sumar(equipos, 'levantadas'), 0)
    const ganados = estado => duelos(estado).filter(({ ganador }) => ganador).length
    if (duelos(ahora).length !== duelos(antes).length) return 'papel'
    if (ganados(ahora) > ganados(antes)) return 'tachan'
    return enPie(ahora) < enPie(antes) && 'carta'
  },
}

// Compara lo que enseñaba la tele con lo que enseña ahora y dice qué suena.
export function efectosDelCambio(juego, antes, ahora) {
  if (!antes || !ahora) return []
  let especial
  try {
    especial = ESPECIALES[juego]?.(antes, ahora)
  } catch (error) {
    // Un sonido nunca puede parar la tele por un dato que falte.
    console.warn('Efecto de sonido:', error)
  }
  if (especial) return [especial].flat()
  if (CALLADOS.includes(juego)) return []
  const cambia = ahora.fase !== antes.fase
  if (cambia && FASES_FINALES.includes(ahora.fase)) {
    return FINAL_PROPIO.includes(juego) || ahora.fase === 'fin' ? [] : ['tachan']
  }
  if (cambia && FASES_VOTAR.includes(ahora.fase)) return ['papel']
  if (cambia || FASES_FINALES.includes(ahora.fase)) return []
  if (contestados(ahora) > contestados(antes)) return ['listo']
  if (SIN_CUENTA_ATRAS.includes(juego)) return []
  const quedan = segundosDe(ahora)
  return quedan !== segundosDe(antes) && quedan >= 1 && quedan <= 3 ? ['tic'] : []
}

const segundosDe = estado => estado.segundos ?? estado.restante ?? estado.restantes

// ¿Se acaba el tiempo? La música aprieta el paso.
export function hayPrisa(estado, juego) {
  if (SIN_CUENTA_ATRAS.includes(juego)) return false
  const quedan = segundosDe(estado ?? {})
  return Number.isFinite(quedan) && quedan >= 1 && quedan <= 5 && !FASES_FINALES.includes(estado.fase) &&
    !['preparacion', 'cuenta', 'anuncio', 'cuadro'].includes(estado.fase ?? estado.etapa)
}

let ruido

function ruidoDe(contexto) {
  if (ruido?.sampleRate === contexto.sampleRate) return ruido
  ruido = contexto.createBuffer(1, contexto.sampleRate, contexto.sampleRate)
  const muestras = ruido.getChannelData(0)
  let semilla = 98765
  for (let i = 0; i < muestras.length; i++) {
    semilla = (semilla * 1103515245 + 12345) & 0x7fffffff
    muestras[i] = semilla / 0x3fffffff - 1
  }
  return ruido
}

// El filtro se come buena parte del ruido: sin esto el papel, la pala o el dado quedan bajo la música.
const REFUERZO_RUIDO = 2

export function tocarEfecto(contexto, destino, nombre, cuando = contexto.currentTime) {
  for (const [tipo, desde, hasta, retraso, dura, fuerza] of EFECTOS[nombre] ?? []) {
    const inicio = cuando + retraso
    const fin = inicio + dura
    const volumen = contexto.createGain()
    volumen.gain.setValueAtTime(.0001, inicio)
    volumen.gain.exponentialRampToValueAtTime(tipo === 'ruido' ? fuerza * REFUERZO_RUIDO : fuerza, inicio + Math.min(.01, dura / 3))
    volumen.gain.exponentialRampToValueAtTime(.0001, fin)
    volumen.connect(destino)
    let fuente
    let afinado
    if (tipo === 'ruido') {
      fuente = contexto.createBufferSource()
      fuente.buffer = ruidoDe(contexto)
      const filtro = contexto.createBiquadFilter()
      filtro.type = 'bandpass'
      filtro.Q.value = .9
      afinado = filtro.frequency
      fuente.connect(filtro).connect(volumen)
    } else {
      fuente = contexto.createOscillator()
      fuente.type = tipo
      afinado = fuente.frequency
      fuente.connect(volumen)
    }
    afinado.setValueAtTime(desde, inicio)
    if (hasta !== desde) afinado.exponentialRampToValueAtTime(hasta, fin)
    fuente.start(inicio)
    fuente.stop(fin + .02)
    fuente.onended = () => volumen.disconnect()
  }
}

// El mismo efecto no se repite pegado: cinco ruedas girando a la vez serían una metralleta.
const SEPARACION_MS = { ruedecilla: 240, toque: 70, listo: 120, chispa: 150 }

export function crearEfectos({ salida, ahora = () => performance.now() }) {
  const ultimos = new Map()
  return {
    tocar(nombre, retraso = 0) {
      const nodo = salida()
      if (!nodo || !EFECTOS[nombre]) return
      const t = ahora() + retraso * 1000
      if (t - (ultimos.get(nombre) ?? -Infinity) < (SEPARACION_MS[nombre] ?? 40)) return
      ultimos.set(nombre, t)
      tocarEfecto(nodo.context, nodo, nombre, nodo.context.currentTime + retraso)
    },
  }
}
