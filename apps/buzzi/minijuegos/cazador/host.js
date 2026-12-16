const COLORES = ['Azul', 'Naranja', 'Verde', 'Amarillo']

export function montar(contenedor) {
  const estado = document.createElement('p')
  estado.className = 'cazador-estado'
  estado.setAttribute('role', 'status')
  const campo = document.createElement('div')
  campo.className = 'cazador-campo'
  const casillas = COLORES.map((nombre, i) => {
    const casilla = document.createElement('div')
    const luz = document.createElement('span')
    luz.textContent = '✦'
    luz.setAttribute('aria-hidden', 'true')
    casilla.dataset.color = i
    casilla.append(luz, nombre)
    return casilla
  })
  campo.append(...casillas)
  const resumen = document.createElement('p')
  resumen.className = 'cazador-resumen'
  contenedor.replaceChildren(estado, campo, resumen)
  return {
    actualizar({ fase, ronda, totalRondas, objetivo, resultados }) {
      const instruccion = fase === 'luz' ? '¡Atrapa la luz ' + COLORES[objetivo].toLowerCase() + '!'
        : fase === 'marcas' ? 'Luz ' + COLORES[objetivo].toLowerCase() : 'Busca la luz'
      estado.textContent = ronda + '/' + totalRondas + ' · ' + instruccion
      for (const [i, casilla] of casillas.entries()) casilla.dataset.activa = objetivo === i
      resumen.hidden = fase !== 'marcas'
      resumen.textContent = resultados.map(({ nombre, puntos }) => nombre + ' +' + puntos).join(' · ') || 'Nadie atrapó esta luz.'
    },
    desmontar() { contenedor.replaceChildren() },
  }
}

export function demo(contenedor) {
  const vista = montar(contenedor)
  const ejemplo = { ronda: 1, totalRondas: 1, fase: 'espera', objetivo: null, resultados: [] }
  vista.actualizar(ejemplo)
  const tareas = [
    setTimeout(() => vista.actualizar({ ...ejemplo, fase: 'luz', objetivo: 1 }), 1500),
    setTimeout(() => vista.actualizar({ ...ejemplo, fase: 'marcas', objetivo: 1,
      resultados: [{ nombre: 'Ejemplo', puntos: 85 }] }), 3500),
  ]
  return {
    desmontar() {
      tareas.forEach(clearTimeout)
      vista.desmontar()
    },
  }
}
