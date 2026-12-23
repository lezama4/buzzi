import { INPUT } from '../../core/compartido/eventos.js'
import { posicionEnPista } from './host.js'

const OBJETOS = { turbo: '⚡ Turbo', escudo: '🛡 Escudo', platano: '🍌 Plátano', nieve: '❄ Bola de nieve' }

function nodo(tipo, clase, texto) {
  const pieza = document.createElement(tipo)
  pieza.className = clase
  if (texto !== undefined) pieza.textContent = texto
  return pieza
}

function boton(texto, accion) {
  const pieza = nodo('button', 'karts-boton', texto)
  pieza.type = 'button'
  pieza.addEventListener('click', accion)
  return pieza
}

export function montar(contenedor, { enviar }) {
  const vista = nodo('section', 'karts-mando')
  const vuelta = nodo('strong', 'karts-mando-vuelta')
  const aviso = nodo('p', 'karts-mando-aviso')
  const vistaCarrera = nodo('div', 'karts-mando-3d')
  const estado3d = nodo('p', 'karts-mando-3d-estado', 'Preparando la vista de carrera…')
  estado3d.setAttribute?.('role', 'status')
  const giro = nodo('div', 'karts-mando-giro')
  const orden = valor => enviar({ tipo: INPUT.VOTO, valor })
  const izquierda = boton('← Izquierda', () => orden('izquierda'))
  const derecha = boton('Derecha →', () => orden('derecha'))
  giro.append(izquierda, derecha)
  const objeto = boton('', () => orden('objeto'))
  objeto.classList.add('karts-boton-objeto')
  vista.append(vuelta, aviso, giro, objeto, vistaCarrera, estado3d)
  contenedor.replaceChildren(vista)
  let vision
  let carrera
  let intentado = false
  let desmontado = false
  function sin3d() {
    if (desmontado) return
    const anterior = vision
    vision = null
    anterior?.desmontar()
    vistaCarrera.replaceChildren()
    estado3d.textContent = 'Vista 3D no disponible; controles activos.'
  }
  function iniciar3d(id) {
    if (intentado || !id) return
    intentado = true
    import('/apps/karts/escena3d.js').then(modulo => {
      if (desmontado) return
      try {
        vision = modulo.montarMando3d(vistaCarrera, id, posicionEnPista, sin3d)
        estado3d.textContent = ''
        if (carrera) vision.actualizar(carrera)
      } catch { sin3d() }
    }).catch(sin3d)
  }

  return {
    actualizar({ estado, mando, yo }) {
      if (!estado) return
      carrera = estado.carrera
      if (carrera && yo?.id) iniciar3d(yo.id)
      if (carrera && vision) vision.actualizar(carrera)
      const sencilla = estado.sencillo
      vista.dataset.sencillo = sencilla
      const opciones = new Set((mando?.opciones ?? []).map(({ valor }) => valor))
      vuelta.textContent = 'Vuelta ' + estado.vuelta + ' / ' + estado.vueltas
      const carril = estado.objetivo > 0 ? 'Izquierda' : estado.objetivo < 0 ? 'Derecha' : 'Centro'
      aviso.textContent = sencilla || !opciones.has('izquierda') ? mando.texto : 'Trazada: ' + carril
      giro.hidden = sencilla
      izquierda.disabled = !opciones.has('izquierda')
      derecha.disabled = !opciones.has('derecha')
      objeto.disabled = !opciones.has('objeto')
      objeto.textContent = estado.objeto ? 'Usar ' + OBJETOS[estado.objeto] : 'Sin objeto'
    },
    desmontar() { desmontado = true; vision?.desmontar(); contenedor.replaceChildren() },
  }
}
