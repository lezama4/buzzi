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
    // La misma forma que el botón del mando (estilo.css).
    casilla.dataset.forma = i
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
    // La escena puede estar ampliada (zoom): los rectángulos vienen ya escalados y --dx/--dy no.
    const escala = marco.width / campo.offsetWidth || 1
    objeto.style.setProperty('--dx', (casilla.left + casilla.width / 2 - marco.left) / escala + 'px')
    // La patata se posa en la parte baja de la casilla para no tapar el nombre.
    objeto.style.setProperty('--dy', (casilla.top + casilla.height * 0.68 - marco.top) / escala + 'px')
  }
  const resize = new ResizeObserver(colocarObjeto)
  resize.observe(campo)

  return {
    actualizar({ casilla, estrella, turno, totalTurnos, titular, ultimo: pase, vecinas = [] }) {
      posicion = casilla
      aviso.textContent = 'Turno ' + turno + '/' + totalTurnos + ' · ' + (titular ?? 'Jugador') +
        ', pásala desde ' + COLORES[casilla].toLowerCase()
      for (const [i, nodo] of casillas.entries()) {
        nodo.dataset.estrella = i === estrella
        nodo.dataset.actual = i === casilla
        nodo.dataset.vecina = vecinas.includes(i)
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
  const ejemplo = { casilla: 0, estrella: 1, turno: 1, totalTurnos: 2, titular: 'Ejemplo', vecinas: [1, 3] }
  vista.actualizar(ejemplo)
  const tarea = setTimeout(() => vista.actualizar({ ...ejemplo, casilla: 1, estrella: 2, turno: 2, vecinas: [0, 2],
    ultimo: { nombre: 'Ejemplo', puntos: 60 } }), 1900)
  return {
    desmontar() {
      clearTimeout(tarea)
      vista.desmontar()
    },
  }
}
