// Mando de ¡Ponlo así!: detecta con el sensor de gravedad cómo está puesto el móvil y avisa
// solo cuando cambia de postura. Sin sensores (o si el jugador lo prefiere) quedan los cuatro
// botones de colores de siempre. Con el mando sencillo este archivo no se carga.
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { POSTURA, POSTURAS, posturaDe } from '../../../../core/compartido/calibracion.js'

// La detección de postura y su umbral viven en core/compartido/calibracion.js (se prueban en /play/prueba).
export const { GRAVEDAD_MINIMA } = POSTURA
export { POSTURAS, posturaDe }
export const INTERVALO_MS = 100 // se mira la postura 10 veces por segundo
export const REENVIO_MS = 300 // si el servidor no se ha enterado, se repite pasado este rato
const ESPERA_SENSORES_MS = 1500

// Lógica pura: con la postura detectada y la que conoce el servidor decide si hay que avisar.
export function crearAvisador(enviar) {
  let ultimo = -Infinity
  return function avisar(postura, mando, ahora) {
    if (postura === null || !Array.isArray(mando?.orden) || postura === mando.postura) return false
    if (ahora - ultimo < REENVIO_MS) return false
    const valor = mando.orden.indexOf(postura)
    if (valor < 0) return false
    ultimo = ahora
    enviar({ tipo: INPUT.COLOR, valor })
    return true
  }
}

export function montar(contenedor, api) {
  const panel = document.createElement('div')
  panel.className = 'ponlo-panel'
  const aviso = document.createElement('p')
  aviso.className = 'ponlo-estado'
  aviso.setAttribute('role', 'status')
  const cambiar = document.createElement('button')
  cambiar.type = 'button'
  cambiar.className = 'ponlo-cambiar'
  panel.append(aviso, cambiar)
  const avisar = crearAvisador(api.enviar)
  let gravedad = null
  let hayDatos = false
  let sensores = false
  let mando
  let reloj
  let espera

  function alMover(evento) {
    const lectura = evento.accelerationIncludingGravity
    if (!Number.isFinite(lectura?.z)) return
    gravedad = lectura
    hayDatos = true
  }

  function apagar() {
    sensores = false
    window.removeEventListener('devicemotion', alMover)
    clearInterval(reloj)
    clearTimeout(espera)
    reloj = undefined
  }

  function encender() {
    // Chrome solo da sensores con HTTPS; sin él no llegan lecturas y se pasa a los botones.
    if (!window.isSecureContext || !window.DeviceMotionEvent) return
    sensores = true
    hayDatos = false
    gravedad = null
    window.addEventListener('devicemotion', alMover)
    reloj = setInterval(() => {
      if (!gravedad) return
      const postura = posturaDe(gravedad.x, gravedad.y, gravedad.z)
      avisar(postura, mando, performance.now())
      const texto = '📱 Tu móvil está: ' + (postura === null ? 'a medias' : POSTURAS[postura])
      if (aviso.textContent !== texto) aviso.textContent = texto
    }, INTERVALO_MS)
    espera = setTimeout(() => {
      if (hayDatos) return
      apagar()
      pintar()
    }, ESPERA_SENSORES_MS)
  }

  function pintar() {
    if (!mando) return
    cambiar.textContent = sensores ? 'Prefiero los botones' : '📱 Jugar moviendo el móvil'
    // Sin sensores basta el mensaje del mando: el aviso solo cuenta cómo está puesto el móvil.
    aviso.hidden = !sensores
    // Con sensores no hacen falta los botones de colores: queda solo el mensaje.
    const quieto = sensores && mando.modo === MANDO.COLORES
    api.mando(quieto ? { modo: MANDO.ESPERA, texto: mando.texto } : mando)
    if (!panel.isConnected) contenedor.prepend(panel)
    panel.hidden = !Array.isArray(mando.orden) || Boolean(mando.hecho)
    cambiar.hidden = !window.isSecureContext || !window.DeviceMotionEvent
  }

  cambiar.addEventListener('click', () => {
    if (sensores) apagar()
    else encender()
    pintar()
  })
  encender()
  return {
    actualizar(estado) {
      mando = estado.mando
      pintar()
    },
    desmontar() {
      apagar()
    },
  }
}
