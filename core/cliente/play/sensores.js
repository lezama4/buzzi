// Capa de sensores del mando: convierte la inclinación del móvil en acciones MOVER / GIRAR.
// Solo se enciende mientras el minijuego pide un mando de movimiento (batería) y se apaga al salir.
// Chrome únicamente da sensores en contexto seguro (HTTPS o localhost): si no hay, avisa para
// que el mando pinte flechas.
import { INPUT } from '../../compartido/eventos.js'
import { INCLINAR, LANZAMIENTO, normalizarInclinacion } from '../../compartido/calibracion.js'

// Los valores que dependen del móvil viven en core/compartido/calibracion.js (los enseña /play/prueba).
export const { GRADOS_MAXIMOS, ZONA_MUERTA, SUAVIZADO, UMBRAL } = INCLINAR
export const normalizar = normalizarInclinacion
export const INTERVALO_MS = 50 // 20 Hz como máximo (el servidor admite 30 acciones por segundo)
export const ESPERA_SENSORES_MS = 1500

const redondear = valor => Math.round(valor * 100) / 100

// Lógica pura (sin DOM): recibe lecturas y decide qué enviar. eje: 'mover' | 'girar'.
export function crearSeguidor({ eje, enviar }) {
  let calma = null // la primera lectura es la posición cómoda del jugador
  let lectura = null
  const suave = { x: 0, y: 0 }
  const enviado = { x: 0, y: 0 }
  let ultimoEnvio = -Infinity

  return {
    leer(beta, gamma) {
      if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return false
      calma ??= { beta, gamma }
      lectura = { beta, gamma }
      return true
    },
    // Se llama con un reloj; no envía más de una vez por INTERVALO_MS ni sin cambio real.
    muestrear(ahora) {
      if (!lectura || ahora - ultimoEnvio < INTERVALO_MS) return false
      // Inclinar a la derecha (gamma+) = x+; subir el borde de arriba (beta+) = y+ (hacia el jugador).
      const objetivo = { x: normalizar(lectura.gamma - calma.gamma), y: eje === 'girar' ? 0 : normalizar(lectura.beta - calma.beta) }
      for (const campo of ['x', 'y']) {
        suave[campo] += (objetivo[campo] - suave[campo]) * SUAVIZADO
        if (objetivo[campo] === 0 && Math.abs(suave[campo]) < 0.02) suave[campo] = 0
      }
      const cambio = Math.max(Math.abs(suave.x - enviado.x), Math.abs(suave.y - enviado.y))
      const vuelveACero = suave.x === 0 && suave.y === 0 && (enviado.x !== 0 || enviado.y !== 0)
      if (cambio < UMBRAL && !vuelveACero) return false
      enviado.x = suave.x
      enviado.y = suave.y
      ultimoEnvio = ahora
      enviar(eje === 'girar'
        ? { tipo: INPUT.GIRAR, valor: redondear(suave.x) }
        : { tipo: INPUT.MOVER, x: redondear(suave.x), y: redondear(suave.y) })
      return true
    },
  }
}

// Conecta el seguidor con el navegador. Devuelve { parar }. Si no hay sensores llama a alFallar().
export function activarSensores({ eje, enviar, alFallar, ventana = window, reloj = () => performance.now() }) {
  const seguidor = crearSeguidor({ eje, enviar })
  let temporizador
  let espera
  let activo = true
  let recibido = false

  function parar() {
    activo = false
    ventana.removeEventListener('deviceorientation', alMover)
    clearInterval(temporizador)
    clearTimeout(espera)
  }

  function fallar() {
    if (!activo) return
    parar()
    alFallar()
  }

  function alMover(evento) {
    if (!seguidor.leer(evento.beta, evento.gamma)) return
    recibido = true
  }

  function empezar() {
    if (!activo) return
    ventana.addEventListener('deviceorientation', alMover)
    temporizador = setInterval(() => seguidor.muestrear(reloj()), INTERVALO_MS)
    // Chrome sin contexto seguro no da error: simplemente no llegan eventos con datos.
    espera = setTimeout(() => { if (!recibido) fallar() }, ESPERA_SENSORES_MS)
  }

  const Orientacion = ventana.DeviceOrientationEvent
  if (!ventana.isSecureContext || !Orientacion) {
    queueMicrotask(fallar)
  } else if (typeof Orientacion.requestPermission === 'function') {
    Orientacion.requestPermission().then(
      respuesta => (respuesta === 'granted' ? empezar() : fallar()),
      fallar,
    )
  } else {
    empezar()
  }
  return { parar }
}

const acotar = (n, min, max) => Math.min(max, Math.max(min, n))
const modulo = v => Math.hypot(v?.x ?? NaN, v?.y ?? NaN, v?.z ?? NaN)

// Lógica pura del gesto de lanzar: la fuerza es el tirón más fuerte del gesto, y la dirección, hacia dónde
// estaba inclinado el móvil justo antes de empezarlo.
export function crearDetectorLanzamiento(alLanzar) {
  let lateral = 0
  let inicio = null
  let pico = 0
  let descansa = -Infinity
  return {
    get lateral() { return lateral },
    leer({ acceleration, accelerationIncludingGravity }, ahora) {
      const conGravedad = modulo(accelerationIncludingGravity)
      const limpia = modulo(acceleration)
      // Un móvil sin giroscopio no separa la gravedad: se resta a mano.
      const fuerza = Number.isFinite(limpia) ? limpia : Math.abs(conGravedad - 9.81)
      if (!Number.isFinite(fuerza)) return false
      if (inicio !== null) {
        pico = Math.max(pico, fuerza)
        if (ahora - inicio < LANZAMIENTO.VENTANA_MS) return true
        inicio = null
        descansa = ahora + LANZAMIENTO.DESCANSO_MS
        alLanzar({ x: redondear(lateral),
          intensidad: redondear(acotar((pico - LANZAMIENTO.UMBRAL) / (LANZAMIENTO.TOPE - LANZAMIENTO.UMBRAL), .05, 1)) })
      } else if (ahora >= descansa && fuerza >= LANZAMIENTO.UMBRAL) {
        inicio = ahora
        pico = fuerza
      } else if (Number.isFinite(conGravedad) && fuerza < 3) {
        const objetivo = acotar(-accelerationIncludingGravity.x / 9.81 * LANZAMIENTO.LATERAL, -1, 1)
        lateral += (objetivo - lateral) * .2
      }
      return true
    },
  }
}

// Conecta el gesto con el navegador. alMover avisa con la dirección, para pintarla. Devuelve { parar }.
export function activarLanzamiento({ alLanzar, alEmpezar, alMover, ventana = globalThis, reloj = () => performance.now() }) {
  const detector = crearDetectorLanzamiento(alLanzar)
  let recibido = false
  let ultimoAviso = -Infinity
  function leer(evento) {
    const ahora = reloj()
    if (!detector.leer(evento, ahora)) return
    if (!recibido) alEmpezar()
    recibido = true
    if (ahora - ultimoAviso < 100) return
    ultimoAviso = ahora
    alMover(detector.lateral)
  }
  // Sin HTTPS Chrome no da lecturas: simplemente no empieza nunca y queda el gesto con el dedo.
  if (ventana.isSecureContext) ventana.addEventListener('devicemotion', leer)
  return { parar() { ventana.removeEventListener?.('devicemotion', leer) } }
}
