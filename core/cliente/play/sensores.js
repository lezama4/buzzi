// Capa de sensores del mando: convierte la inclinación del móvil en acciones MOVER / GIRAR.
// Solo se enciende mientras el minijuego pide un mando de movimiento (batería) y se apaga al salir.
// Chrome únicamente da sensores en contexto seguro (HTTPS o localhost): si no hay, avisa para
// que el mando pinte flechas.
import { INPUT } from '../../compartido/eventos.js'

export const GRADOS_MAXIMOS = 15 // con ±15° de muñeca se alcanza el máximo: se juega sentado
export const ZONA_MUERTA = 0.12 // temblor de la mano: no cuenta
export const SUAVIZADO = 0.35 // 0..1: cuánto avanza el valor suave hacia la lectura en cada muestra
export const UMBRAL = 0.04 // cambio mínimo para volver a enviar
export const INTERVALO_MS = 50 // 20 Hz como máximo (el servidor admite 30 acciones por segundo)
export const ESPERA_SENSORES_MS = 1500

const recortar = (valor, minimo, maximo) => Math.min(maximo, Math.max(minimo, valor))
const redondear = valor => Math.round(valor * 100) / 100

// Grados respecto a la posición de calma -> -1..1, con zona muerta que no deja un salto al salir de ella.
export function normalizar(grados) {
  const valor = recortar(grados / GRADOS_MAXIMOS, -1, 1)
  const magnitud = Math.abs(valor)
  if (magnitud <= ZONA_MUERTA) return 0
  return Math.sign(valor) * (magnitud - ZONA_MUERTA) / (1 - ZONA_MUERTA)
}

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
