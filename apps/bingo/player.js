import { INPUT } from '../../core/compartido/eventos.js'

export function montar(contenedor, api) {
  contenedor.classList.add('app-bingo')
  const titulo = document.createElement('h2')
  titulo.className = 'bingo-mando-titulo'
  titulo.textContent = 'TU CARTÓN'
  const aviso = document.createElement('p')
  aviso.className = 'bingo-mando-aviso'
  aviso.setAttribute('role', 'status')
  const carton = document.createElement('div')
  carton.className = 'bingo-carton'
  const controles = document.createElement('div')
  controles.className = 'bingo-controles'
  contenedor.replaceChildren(titulo, aviso, carton, controles)
  function boton(texto, valor, clase, deshabilitado = false) {
    const elemento = document.createElement('button')
    elemento.type = 'button'
    elemento.className = clase
    elemento.textContent = texto
    elemento.disabled = deshabilitado
    elemento.addEventListener('click', () => api.enviar({ tipo: INPUT.ELEGIR, valor }))
    return elemento
  }
  return {
    actualizar({ mando }) {
      if (!mando?.carton) return
      aviso.textContent = mando.bloqueo ? 'Cante falso: espera a la siguiente bola' : mando.pausa ? 'Partida en pausa' : mando.aviso || 'Marca los números que salgan'
      carton.style.setProperty('--columnas', mando.carton[0].length)
      carton.replaceChildren(...mando.carton.flat().map(numero => {
        if (numero === null) return document.createElement('span')
        const marcado = mando.marcados.includes(numero)
        const elemento = boton(String(numero), numero, marcado ? 'bingo-casilla marcada' : 'bingo-casilla', !mando.salidos.includes(numero))
        elemento.setAttribute('aria-pressed', String(marcado))
        return elemento
      }))
      controles.replaceChildren(
        boton('¡LÍNEA!', 'linea', 'bingo-linea', mando.bloqueo || mando.lineaCantada),
        boton('¡BINGO!', 'bingo', 'bingo-cantar', mando.bloqueo),
        boton(`Marcado automático: ${mando.automatico ? 'sí' : 'no'}`, 'auto', 'bingo-auto'),
      )
    },
    desmontar() { contenedor.replaceChildren() },
  }
}
