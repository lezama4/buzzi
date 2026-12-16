const COLORES = ['Azul', 'Naranja', 'Verde', 'Amarillo']
const POSICIONES = [[1, 1], [1, 2], [2, 2], [2, 1]]

export function montar(contenedor) {
  const aviso = document.createElement('p')
  aviso.className = 'pasa-aviso'
  aviso.setAttribute('role', 'status')
  const campo = document.createElement('div')
  campo.className = 'pasa-campo'
  const casillas = COLORES.map((nombre, i) => {
    const casilla = document.createElement('div')
    casilla.dataset.color = i
    casilla.style.gridRow = POSICIONES[i][0]
    casilla.style.gridColumn = POSICIONES[i][1]
    casilla.textContent = nombre
    return casilla
  })
  const objeto = document.createElement('span')
  objeto.className = 'objeto-pasa'
  objeto.setAttribute('aria-hidden', 'true')
  objeto.textContent = '🥔'
  campo.append(...casillas, objeto)
  const ultimo = document.createElement('p')
  ultimo.className = 'pasa-ultimo'
  contenedor.replaceChildren(aviso, campo, ultimo)

  let posicion = 0
  function colocarObjeto() {
    const marco = campo.getBoundingClientRect()
    const casilla = casillas[posicion].getBoundingClientRect()
    objeto.style.setProperty('--dx', (casilla.left + casilla.width / 2 - marco.left) + 'px')
    objeto.style.setProperty('--dy', (casilla.top + casilla.height / 2 - marco.top) + 'px')
  }
  const resize = new ResizeObserver(colocarObjeto)
  resize.observe(campo)

  return {
    actualizar({ casilla, estrella, turno, totalTurnos, titular, ultimo: pase }) {
      posicion = casilla
      aviso.textContent = 'Turno ' + turno + '/' + totalTurnos + ' · ' + (titular ?? 'Jugador') +
        ', pásala desde ' + COLORES[casilla].toLowerCase()
      for (const [i, nodo] of casillas.entries()) {
        nodo.dataset.estrella = i === estrella
        nodo.textContent = COLORES[i] + (i === estrella ? ' ★' : '')
      }
      ultimo.textContent = !pase ? 'La estrella vale más puntos.' : pase.sinPase
        ? 'El turno anterior pasó sin que se moviera la patata.'
        : pase.nombre + ' +' + pase.puntos
      colocarObjeto()
    },
    desmontar() {
      resize.disconnect()
      contenedor.replaceChildren()
    },
  }
}

export function demo(contenedor) {
  const vista = montar(contenedor)
  const ejemplo = { casilla: 0, estrella: 1, turno: 1, totalTurnos: 2, titular: 'Ejemplo' }
  vista.actualizar(ejemplo)
  const tarea = setTimeout(() => vista.actualizar({ ...ejemplo, casilla: 1, estrella: 2, turno: 2,
    ultimo: { nombre: 'Ejemplo', puntos: 60 } }), 1900)
  return {
    desmontar() {
      clearTimeout(tarea)
      vista.desmontar()
    },
  }
}
