// Reacciones de quien espera: emojis que suben flotando por la tele con el avatar de quien los manda.
// Bloque aislado: host.js solo llama a pintarReaccion al recibir el evento EV.REACCION.
import { REACCIONES } from '/core/compartido/reacciones.js'

const MAXIMO_EN_PANTALLA = 12
const DURACION = 2600
let capa

function crearCapa() {
  capa = document.createElement('div')
  capa.className = 'reacciones-tele'
  capa.setAttribute('aria-hidden', 'true')
  document.body.append(capa)
}

// `jugador` es la ficha del estado de la tele ({ avatar, color }); puede faltar si acaba de irse.
// `atril` es su atril en la tele: si está a la vista, el emoji sale de encima de él.
export function pintarReaccion(datos, jugador, atril) {
  if (!REACCIONES.includes(datos?.emoji)) return
  if (!capa) crearCapa()
  // Con muchos mandos a la vez se descartan las más viejas: nunca se llena la pantalla.
  while (capa.childElementCount >= MAXIMO_EN_PANTALLA) capa.firstElementChild.remove()
  const globo = document.createElement('span')
  globo.className = 'reaccion-tele'
  const caja = atril?.offsetParent ? atril.getBoundingClientRect() : null
  if (caja) {
    // Un pequeño desvío al azar para que dos seguidas no salgan una encima de otra.
    globo.style.left = caja.left + caja.width * (0.3 + Math.random() * 0.4) + 'px'
    globo.style.bottom = window.innerHeight - caja.top + 'px'
  } else {
    // Sin atriles a la vista: franja izquierda y central (la derecha es del presentador).
    globo.style.left = 4 + Math.random() * 56 + '%'
  }
  if (jugador?.color) globo.style.setProperty('--color-jugador', jugador.color)
  const emoji = document.createElement('b')
  emoji.textContent = datos.emoji
  const quien = document.createElement('i')
  // Con foto de perfil el avatar es una imagen: en el globo basta la inicial.
  quien.textContent = jugador?.foto ? (jugador.nombre ?? '').slice(0, 1) : jugador?.avatar ?? ''
  globo.append(emoji, quien)
  capa.append(globo)
  if (caja) esquivarPresentador(globo, caja)
  setTimeout(() => globo.remove(), DURACION)
}

// Los atriles de la derecha quedan debajo del presentador: ahí el globo subiría por encima del micro
// y de su bocadillo. Sube solo hasta donde hay sitio y, si no lo hay, se queda sobre su propio atril.
function esquivarPresentador(globo, caja) {
  const ancho = globo.offsetWidth
  const alto = globo.offsetHeight
  const izquierda = parseFloat(globo.style.left)
  // El globo crece un 15 % al aparecer: ese margen cuenta como suyo.
  const margen = ancho * 0.15
  let techo = 0
  for (const pieza of document.querySelectorAll('#presentador .micro, #presentador .bocadillo')) {
    if (!pieza.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
    const zona = pieza.getBoundingClientRect()
    if (zona.width === 0 || zona.right < izquierda - margen || zona.left > izquierda + ancho + margen) continue
    techo = Math.max(techo, zona.bottom)
  }
  if (techo === 0) return
  // Mismo margen en vertical, y algo más porque el micro se mueve al hablar.
  const libre = caja.top - alto - techo - alto * 0.15
  // Con sitio de sobra sube lo normal (24vh, como en reacciones.css).
  if (libre >= window.innerHeight * 0.24) return
  globo.style.setProperty('--subida', Math.max(0, libre) + 'px')
  if (libre < 0) globo.style.bottom = window.innerHeight - caja.top + libre + 'px'
}
