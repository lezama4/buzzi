// Página «Probar mi móvil» (/play/prueba): enseña en grande lo que miden el micro, los sensores
// y la cámara, con las mismas rayas (umbrales) que usan los minijuegos. Es para calibrar en casa
// sin tocar código ni leer consolas. No abre ninguna conexión con la sala: nada sale del móvil.
// Los sensores y el micro solo están encendidos entre «Empezar» y «Parar», y se apagan solos al
// salir de la página o bloquear el móvil (batería).
import {
  COLOR, COLORES, INCLINAR, POSTURA, POSTURAS, SOPLIDO,
  colorDeFoto, factorParaSoplido, guardarFactorMicro, intensidadSoplido, leerFactorMicro,
  normalizarInclinacion, parecido, posturaDe, tonoDeColor, volumenDe,
} from '../../compartido/calibracion.js'

const INTERVALO_MS = 100 // se pinta 10 veces por segundo: de sobra para leer y gasta poco
const ESPERA_SENSORES_MS = 1500 // Chrome no da error si no hay sensor: simplemente no llegan datos
export const TEXTO_ESTADO = {
  parado: 'Parado',
  esperando: 'Esperando…',
  funciona: '✅ Funciona',
  'sin-permiso': '⛔ Sin permiso',
  'sin-https': '🔓 No hay HTTPS',
  'no-disponible': '❌ No disponible',
}

// Lógica pura: qué decir de un sensor. seguro = HTTPS (o localhost); soportado = el navegador lo
// tiene; permiso = 'granted' | 'denied' | otro; datos = ya ha llegado una lectura; agotado = ha
// pasado el tiempo de espera sin lecturas.
export function estadoSensor({ seguro, soportado, permiso, datos, agotado }) {
  if (!seguro) return 'sin-https'
  if (!soportado) return 'no-disponible'
  if (permiso === 'denied') return 'sin-permiso'
  if (datos) return 'funciona'
  return agotado ? 'no-disponible' : 'esperando'
}

// El color del juego al que más se parece una foto, con su parecido (0..100).
export function colorMasParecido(color) {
  let mejor = { nombre: COLORES[0].nombre, parecido: -1 }
  for (const { nombre, tono } of COLORES) {
    const valor = parecido(color, tono)
    if (valor > mejor.parecido) mejor = { nombre, parecido: valor }
  }
  return mejor
}

// Posición (0..100 %) de un valor dentro de una barra que va de minimo a maximo.
export function porcentaje(valor, minimo, maximo) {
  const recortado = Math.min(maximo, Math.max(minimo, valor))
  return (recortado - minimo) / (maximo - minimo) * 100
}

const porId = id => document.getElementById(id)

// Barra con rayas. Si minimo es negativo, el relleno sale del centro (valores con signo).
function crearBarra(contenedor, { titulo, minimo, maximo, rayas }) {
  const caja = document.createElement('div')
  caja.className = 'prueba-barra'
  const cabecera = document.createElement('div')
  cabecera.className = 'prueba-barra-titulo'
  const nombre = document.createElement('span')
  nombre.textContent = titulo
  const numero = document.createElement('b')
  numero.textContent = '–'
  cabecera.append(nombre, numero)
  const pista = document.createElement('div')
  pista.className = 'prueba-barra-pista'
  const relleno = document.createElement('div')
  relleno.className = 'prueba-barra-relleno'
  pista.append(relleno)
  for (const raya of rayas) {
    const marca = document.createElement('div')
    marca.className = 'prueba-barra-raya'
    marca.style.left = porcentaje(raya.valor, minimo, maximo) + '%'
    const texto = document.createElement('span')
    texto.textContent = raya.texto
    marca.append(texto)
    pista.append(marca)
  }
  caja.append(cabecera, pista)
  contenedor.append(caja)
  const origen = porcentaje(Math.max(0, minimo), minimo, maximo)
  return function poner(valor, texto, pasa = false) {
    const punto = porcentaje(valor, minimo, maximo)
    relleno.style.left = Math.min(origen, punto) + '%'
    relleno.style.width = Math.abs(punto - origen) + '%'
    relleno.dataset.pasa = pasa ? 'si' : 'no'
    if (numero.textContent !== texto) numero.textContent = texto
  }
}

function ponerEstado(seccion, estado) {
  const chapa = seccion.querySelector('.prueba-estado')
  chapa.dataset.estado = estado
  chapa.textContent = TEXTO_ESTADO[estado]
}

// 'granted' | 'denied' | 'prompt' | undefined (si el navegador no sabe de ese permiso).
async function permisoDe(nombre) {
  try {
    return (await navigator.permissions.query({ name: nombre })).state
  } catch {
    return undefined
  }
}

const dos = valor => valor.toFixed(2)
const conSigno = valor => (valor > 0 ? '+' : '') + valor.toFixed(1)

function montarMicro() {
  const seccion = porId('micro')
  const poner = crearBarra(porId('micro-barra'), {
    titulo: 'Volumen (0 a 1)',
    minimo: 0,
    maximo: 0.7,
    rayas: [
      { valor: SOPLIDO.UMBRAL, texto: 'empieza ' + SOPLIDO.UMBRAL },
      { valor: SOPLIDO.TOPE, texto: 'máximo ' + SOPLIDO.TOPE },
    ],
  })
  const aviso = porId('micro-aviso')
  let factor = leerFactorMicro()
  let maximoCrudo = 0
  let flujo
  let audio
  let analizador
  let muestras
  let reloj
  let vivo = false

  function pintarFactor() {
    porId('micro-factor').textContent = '×' + factor
    porId('micro-quitar').hidden = factor === 1
  }

  function pintarMaximo() {
    porId('micro-maximo').textContent = maximoCrudo ? dos(maximoCrudo * factor) : '–'
    porId('micro-crudo').textContent = maximoCrudo && factor !== 1 ? '(sin ajuste ' + dos(maximoCrudo) + ')' : ''
  }

  function medir() {
    analizador.getFloatTimeDomainData(muestras)
    const crudo = volumenDe(muestras)
    maximoCrudo = Math.max(maximoCrudo, crudo)
    // Lo mismo que hace Infla el globo: volumen por el ajuste del móvil.
    const volumen = crudo * factor
    const intensidad = intensidadSoplido(volumen)
    poner(volumen, dos(volumen), intensidad > 0)
    porId('micro-nivel').textContent = dos(volumen)
    porId('micro-infla').textContent = Math.round(intensidad * 100) + ' %'
    pintarMaximo()
  }

  function apagar() {
    vivo = false
    clearInterval(reloj)
    flujo?.getTracks().forEach(pista => pista.stop())
    audio?.close().catch(() => {})
    flujo = audio = analizador = undefined
  }

  async function encender() {
    vivo = true
    const soportado = Boolean(navigator.mediaDevices?.getUserMedia && window.AudioContext)
    const base = { seguro: window.isSecureContext, soportado }
    ponerEstado(seccion, estadoSensor(base))
    if (!window.isSecureContext || !soportado) return
    try {
      // Mismos ajustes del micro que el juego: sin filtros de llamada.
      flujo = await navigator.mediaDevices.getUserMedia({ audio: SOPLIDO.MICRO })
    } catch (error) {
      const denegado = error?.name === 'NotAllowedError' || error?.name === 'SecurityError'
      ponerEstado(seccion, estadoSensor({ ...base, permiso: denegado ? 'denied' : undefined, agotado: true }))
      return
    }
    if (!vivo) return apagar()
    audio = new AudioContext()
    // El navegador puede dejar el audio en pausa hasta el primer toque.
    if (audio.state === 'suspended') audio.resume().catch(() => {})
    analizador = audio.createAnalyser()
    analizador.fftSize = SOPLIDO.TAMANO_FFT
    audio.createMediaStreamSource(flujo).connect(analizador)
    muestras = new Float32Array(analizador.fftSize)
    ponerEstado(seccion, estadoSensor({ ...base, datos: true }))
    reloj = setInterval(medir, INTERVALO_MS)
  }

  porId('micro-borrar').addEventListener('click', () => {
    maximoCrudo = 0
    pintarMaximo()
  })
  porId('micro-guardar').addEventListener('click', () => {
    if (!maximoCrudo) {
      aviso.textContent = 'Primero pulsa «Empezar la prueba» y sopla fuerte.'
      return
    }
    const nuevo = factorParaSoplido(maximoCrudo)
    if (!guardarFactorMicro(nuevo)) {
      aviso.textContent = 'Este móvil no deja guardar el ajuste.'
      return
    }
    factor = nuevo
    aviso.textContent = 'Guardado: ×' + factor + '. Infla el globo ya lo usa en este móvil.'
    pintarFactor()
    pintarMaximo()
  })
  porId('micro-quitar').addEventListener('click', () => {
    guardarFactorMicro(1)
    factor = 1
    aviso.textContent = 'Ajuste quitado: el micro vuelve a contar tal cual.'
    pintarFactor()
    pintarMaximo()
  })
  pintarFactor()
  return { encender, apagar }
}

// Postura (gravedad, evento devicemotion) e inclinación (grados, evento deviceorientation).
function montarMovimiento() {
  const seccionPostura = porId('postura')
  const seccionInclinacion = porId('inclinacion')
  const limite = POSTURA.GRAVEDAD_MINIMA
  const rayasGravedad = [{ valor: -limite, texto: '-' + limite }, { valor: limite, texto: String(limite) }]
  const ejes = [
    ['x', 'Tumbado de lado (eje X)'],
    ['y', 'De pie (eje Y)'],
    ['z', 'Boca arriba / boca abajo (eje Z)'],
  ].map(([eje, titulo]) => [eje, crearBarra(porId('postura-barras'), { titulo, minimo: -10, maximo: 10, rayas: rayasGravedad })])
  const tope = INCLINAR.GRADOS_MAXIMOS
  const muerta = Math.round(INCLINAR.ZONA_MUERTA * tope * 10) / 10
  const rayasGrados = [
    { valor: -tope, texto: '-' + tope + '° máx.' },
    { valor: -muerta, texto: '' },
    { valor: muerta, texto: '±' + muerta + '° quieto' },
    { valor: tope, texto: tope + '° máx.' },
  ]
  const lados = crearBarra(porId('inclinacion-barras'), { titulo: 'Izquierda ↔ derecha', minimo: -30, maximo: 30, rayas: rayasGrados })
  const frente = crearBarra(porId('inclinacion-barras'), { titulo: 'Adelante ↕ atrás', minimo: -30, maximo: 30, rayas: rayasGrados })
  let gravedad = null
  let giro = null
  let calma = null
  let reloj
  let espera

  function alMover(evento) {
    const lectura = evento.accelerationIncludingGravity
    if (Number.isFinite(lectura?.z)) gravedad = lectura
  }

  function alGirar(evento) {
    if (!Number.isFinite(evento.beta) || !Number.isFinite(evento.gamma)) return
    giro = { beta: evento.beta, gamma: evento.gamma }
    // Como en los juegos: la primera lectura es la postura cómoda del jugador.
    calma ??= giro
  }

  function pintar() {
    if (gravedad) {
      const postura = posturaDe(gravedad.x, gravedad.y, gravedad.z)
      porId('postura-nombre').textContent = postura === null ? 'a medias' : POSTURAS[postura]
      for (const [eje, poner] of ejes) poner(gravedad[eje], conSigno(gravedad[eje]), Math.abs(gravedad[eje]) > limite)
    }
    if (giro) {
      const grados = { lados: giro.gamma - calma.gamma, frente: giro.beta - calma.beta }
      for (const [poner, valor] of [[lados, grados.lados], [frente, grados.frente]]) {
        const mando = normalizarInclinacion(valor)
        poner(valor, conSigno(valor) + '° → mando ' + Math.round(mando * 100) + ' %', mando !== 0)
      }
    }
  }

  function apagar() {
    window.removeEventListener('devicemotion', alMover)
    window.removeEventListener('deviceorientation', alGirar)
    clearInterval(reloj)
    clearTimeout(espera)
  }

  async function encender() {
    gravedad = giro = calma = null
    const seguro = window.isSecureContext
    const basePostura = { seguro, soportado: Boolean(window.DeviceMotionEvent), permiso: await permisoDe('accelerometer') }
    const baseGiro = { seguro, soportado: Boolean(window.DeviceOrientationEvent), permiso: await permisoDe('gyroscope') }
    const estados = agotado => {
      ponerEstado(seccionPostura, estadoSensor({ ...basePostura, datos: Boolean(gravedad), agotado }))
      ponerEstado(seccionInclinacion, estadoSensor({ ...baseGiro, datos: Boolean(giro), agotado }))
    }
    estados(false)
    if (!seguro) return
    window.addEventListener('devicemotion', alMover)
    window.addEventListener('deviceorientation', alGirar)
    let ciclos = 0
    reloj = setInterval(() => {
      pintar()
      // El estado se repasa cada segundo: un sensor puede tardar en dar la primera lectura.
      if (++ciclos % 10 === 0) estados(ciclos * INTERVALO_MS >= ESPERA_SENSORES_MS)
    }, INTERVALO_MS)
    espera = setTimeout(() => estados(true), ESPERA_SENSORES_MS)
  }

  porId('inclinacion-cero').addEventListener('click', () => { calma = giro })
  return { encender, apagar }
}

// La cámara se prueba como en Caza el color: foto con la cámara del sistema (vale sin HTTPS).
function montarCamara() {
  const seccion = porId('camara')
  const archivo = porId('camara-archivo')
  const viveza = crearBarra(porId('camara-barras'), {
    titulo: 'Viveza (0 a 1)',
    minimo: 0,
    maximo: 1,
    rayas: [{ valor: COLOR.VIVEZA_PLENA, texto: 'vale todo desde ' + COLOR.VIVEZA_PLENA }],
  })
  const brillo = crearBarra(porId('camara-barras'), {
    titulo: 'Brillo (0 a 1)',
    minimo: 0,
    maximo: 1,
    rayas: [{ valor: COLOR.BRILLO_PLENO, texto: 'vale todo desde ' + COLOR.BRILLO_PLENO }],
  })
  porId('camara-foto').addEventListener('click', () => archivo.click())
  archivo.addEventListener('change', async () => {
    const elegido = archivo.files[0]
    archivo.value = ''
    if (!elegido) return
    try {
      const color = await colorDeFoto(elegido)
      const medida = tonoDeColor(color)
      const mejor = colorMasParecido(color)
      porId('camara-muestra').style.background = '#' + color.toString(16).padStart(6, '0')
      porId('camara-nombre').textContent = `${mejor.nombre} ${mejor.parecido} % · tono ${Math.round(medida.tono)}°`
      viveza(medida.viveza, dos(medida.viveza), medida.viveza >= COLOR.VIVEZA_PLENA)
      brillo(medida.brillo, dos(medida.brillo), medida.brillo >= COLOR.BRILLO_PLENO)
      ponerEstado(seccion, 'funciona')
    } catch {
      ponerEstado(seccion, 'no-disponible')
      porId('camara-nombre').textContent = 'No se pudo leer la foto'
    }
  })
}

function montar() {
  const contexto = porId('contexto')
  contexto.dataset.seguro = window.isSecureContext ? 'si' : 'no'
  contexto.textContent = window.isSecureContext
    ? '🔒 Conexión segura (HTTPS): el micro y los sensores se pueden usar.'
    : '🔓 Sin HTTPS: Chrome no da micro ni sensores. Los juegos usan los botones. La cámara sí se puede probar.'
  const partes = [montarMicro(), montarMovimiento()]
  montarCamara()
  const boton = porId('empezar')
  let encendido = false

  function cambiar(valor) {
    if (encendido === valor) return
    encendido = valor
    boton.textContent = encendido ? '⏹ Parar la prueba' : '▶ Empezar la prueba'
    for (const parte of partes) {
      if (encendido) parte.encender()
      else parte.apagar()
    }
    if (encendido) return
    for (const id of ['micro', 'postura', 'inclinacion']) ponerEstado(porId(id), 'parado')
  }

  boton.addEventListener('click', () => cambiar(!encendido))
  // Al bloquear el móvil o cambiar de pestaña se apaga todo: hay que volver a pulsar Empezar.
  document.addEventListener('visibilitychange', () => { if (document.hidden) cambiar(false) })
  window.addEventListener('pagehide', () => cambiar(false))
}

// En los tests se importa solo la lógica pura: sin documento no se monta nada.
if (typeof document !== 'undefined') montar()
