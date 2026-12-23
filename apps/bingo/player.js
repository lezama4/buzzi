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
    actualizar({ mando, yo }) {
      const idPropio = yo?.id
      if (!mando?.carton) return
      titulo.textContent = mando.totalPartidas > 1 ? `TU CARTÓN · PARTIDA ${mando.partida}/${mando.totalPartidas}` : 'TU CARTÓN'
      const parado = Boolean(mando.ganador) || mando.pausa
      if (mando.ganador) aviso.textContent = mando.ganador === idPropio ? '¡Has cantado bingo!' : '¡Han cantado bingo!'
      else if (mando.pausa) aviso.textContent = 'Partida en pausa'
      else if (mando.bloqueo) aviso.textContent = 'Aún no lo tenías: espera a la siguiente bola'
      else aviso.textContent = mando.aviso || (mando.automatico ? 'Tus números se marcan solos' : 'Marca los números que salgan')
      carton.style.setProperty('--columnas', mando.carton[0].length)
      carton.replaceChildren(...mando.carton.flat().map(numero => {
        if (numero === null) return document.createElement('span')
        const marcado = mando.marcados.includes(numero)
        const elemento = boton(String(numero), numero, marcado ? 'bingo-casilla marcada' : 'bingo-casilla', parado || !mando.salidos.includes(numero))
        elemento.setAttribute('aria-pressed', String(marcado))
        return elemento
      }))
      // Con marcado automático solo se pulsa LÍNEA y BINGO: botones más grandes.
      controles.className = mando.automatico ? 'bingo-controles sencillo' : 'bingo-controles'
      controles.replaceChildren(
        boton('¡LÍNEA!', 'linea', 'bingo-linea', parado || mando.bloqueo || mando.lineaCantada),
        boton('¡BINGO!', 'bingo', 'bingo-cantar', parado || mando.bloqueo),
        boton(`Marcado automático: ${mando.automatico ? 'sí' : 'no'}`, 'auto', 'bingo-auto', parado),
      )
    },
    desmontar() { contenedor.replaceChildren() },
  }
}
