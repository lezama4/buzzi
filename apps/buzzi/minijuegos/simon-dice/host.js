const COLORES = ['Azul', 'Naranja', 'Verde', 'Amarillo']

export function montar(contenedor) {
  const estado = document.createElement('p')
  estado.className = 'simon-estado'
  estado.setAttribute('role', 'status')
  const tablero = document.createElement('div')
  tablero.className = 'simon-tablero'
  const casillas = COLORES.map((nombre, i) => {
    const casilla = document.createElement('div')
    casilla.className = 'simon-casilla'
    casilla.dataset.color = i
    // La forma la pone estilo.css: la misma que lleva el botón del mando.
    casilla.dataset.forma = i
    casilla.textContent = nombre
    return casilla
  })
  tablero.append(...casillas)
  contenedor.replaceChildren(estado, tablero)
  return {
    actualizar({ fase, ronda, totalRondas, paso, longitud, color, secuencia }) {
      const mensaje = fase === 'mirar' ? (color === null ? 'Memoriza el orden' : COLORES[color] + ' · ' + (paso + 1) + '/' + longitud)
        : fase === 'responder' ? '¡Te toca! Repite los colores' : 'Orden: ' + (secuencia ?? []).map(i => COLORES[i]).join(' · ')
      estado.textContent = 'Ronda ' + ronda + '/' + totalRondas + ' · ' + mensaje
      for (const [i, casilla] of casillas.entries()) casilla.dataset.activa = color === i
    },
    desmontar() { contenedor.replaceChildren() },
  }
}

export function demo(contenedor) {
  const vista = montar(contenedor)
  const ejemplo = { ronda: 1, totalRondas: 1, longitud: 2, fase: 'mirar', paso: 0, color: 0 }
  vista.actualizar(ejemplo)
  const tareas = [
    setTimeout(() => vista.actualizar({ ...ejemplo, paso: 1, color: 2 }), 1400),
    setTimeout(() => vista.actualizar({ ...ejemplo, fase: 'responder', color: null }), 2800),
    setTimeout(() => vista.actualizar({ ...ejemplo, fase: 'repaso', color: null, secuencia: [0, 2] }), 4600),
  ]
  return {
    desmontar() {
      tareas.forEach(clearTimeout)
      vista.desmontar()
    },
  }
}
