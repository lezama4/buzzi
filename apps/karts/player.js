import { INPUT } from '../../core/compartido/eventos.js'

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
  const giro = nodo('div', 'karts-mando-giro')
  const orden = valor => enviar({ tipo: INPUT.VOTO, valor })
  const izquierda = boton('← Izquierda', () => orden('izquierda'))
  const derecha = boton('Derecha →', () => orden('derecha'))
  giro.append(izquierda, derecha)
  const objeto = boton('', () => orden('objeto'))
  objeto.classList.add('karts-boton-objeto')
  vista.append(vuelta, aviso, giro, objeto)
  contenedor.replaceChildren(vista)

  return {
    actualizar({ estado, mando }) {
      if (!estado) return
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
    desmontar() { contenedor.replaceChildren() },
  }
}
