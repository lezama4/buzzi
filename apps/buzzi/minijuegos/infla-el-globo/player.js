// Mando de Infla el globo: el pulsador de siempre y, además, el micro para inflar soplando.
// El audio se mide en el móvil y solo viaja un número (cuánto se sopla, 0..1). El micro se
// enciende al empezar este minijuego y se suelta al salir. Con el mando sencillo este archivo
// no se carga: queda solo el botón.
import { INPUT } from '../../../../core/compartido/eventos.js'
import { SOPLIDO, intensidadSoplido, leerFactorMicro, volumenDe } from '../../../../core/compartido/calibracion.js'

// Calibración del soplido: vive en core/compartido/calibracion.js y se prueba en /play/prueba.
export const { UMBRAL, TOPE } = SOPLIDO
export { volumenDe }
export const INTERVALO_MS = 100 // 10 medidas por segundo como mucho
export const LATIDO_MS = 300 // mientras se sopla se repite el valor: el servidor lo caduca a los 500 ms
export const CAMBIO = 0.1 // cambio mínimo para volver a enviar

// Lógica pura: recibe el volumen medido y decide si hay que enviarlo.
export function crearMedidor(enviar) {
  let enviado = 0
  let ultimo = -Infinity
  return function medir(volumen, ahora) {
    const intensidad = intensidadSoplido(volumen)
    const cambia = Math.abs(intensidad - enviado) >= CAMBIO || (intensidad === 0) !== (enviado === 0)
    const latido = intensidad > 0 && ahora - ultimo >= LATIDO_MS
    if (!cambia && !latido) return false
    enviado = intensidad
    ultimo = ahora
    enviar({ tipo: INPUT.LANZAR, intensidad })
    return true
  }
}

export function montar(contenedor, api) {
  const aviso = document.createElement('p')
  aviso.className = 'globo-micro'
  aviso.setAttribute('role', 'status')
  aviso.hidden = true
  const medir = crearMedidor(api.enviar)
  // Ajuste de sensibilidad guardado en este móvil desde «Probar mi móvil» (1 si no hay).
  const factor = leerFactorMicro()
  let flujo
  let audio
  let analizador
  let muestras
  let reloj
  let vivo = true
  let listo = false

  function apagar() {
    clearInterval(reloj)
    reloj = undefined
    flujo?.getTracks().forEach(pista => pista.stop())
    audio?.close().catch(() => {})
    flujo = audio = analizador = undefined
  }

  async function encender() {
    // Sin HTTPS el navegador no da micro: se juega con el botón.
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.AudioContext) return
    try {
      flujo = await navigator.mediaDevices.getUserMedia({ audio: SOPLIDO.MICRO })
      if (!vivo) return apagar()
      audio = new AudioContext()
      analizador = audio.createAnalyser()
      analizador.fftSize = SOPLIDO.TAMANO_FFT
      audio.createMediaStreamSource(flujo).connect(analizador)
      muestras = new Float32Array(analizador.fftSize)
      listo = true
    } catch {
      // Permiso denegado o sin micro: el botón sigue valiendo.
      apagar()
    }
  }

  function escuchar(activo) {
    aviso.hidden = !activo
    aviso.textContent = listo ? '🎤 Sopla al micro… o toca el botón' : 'Toca el botón para inflar'
    if (!activo || !listo) {
      clearInterval(reloj)
      reloj = undefined
      return
    }
    // El navegador puede dejar el audio en pausa hasta el primer toque.
    if (audio.state === 'suspended') audio.resume().catch(() => {})
    reloj ??= setInterval(() => {
      analizador.getFloatTimeDomainData(muestras)
      medir(volumenDe(muestras) * factor, performance.now())
    }, INTERVALO_MS)
  }

  encender()
  return {
    actualizar({ mando }) {
      api.mando(mando)
      // El pintor del mando rehace su contenido al cambiar de modo: el aviso vuelve arriba.
      if (!aviso.isConnected) contenedor.prepend(aviso)
      escuchar(mando.soplar === true && !mando.hecho)
    },
    desmontar() {
      vivo = false
      apagar()
    },
  }
}
