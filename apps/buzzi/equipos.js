function desequilibrio(sol, luna) {
  const humanos = equipo => equipo.filter(jugador => !jugador.cpu)
  const ninos = equipo => humanos(equipo).filter(jugador => jugador.nivel === 'nino').length
  const adultos = equipo => humanos(equipo).length - ninos(equipo)
  const cpu = equipo => equipo.length - humanos(equipo).length
  // Primero garantiza personas en ambos equipos; después reparte CPU y niveles.
  return 100 * Math.abs(humanos(sol).length - humanos(luna).length) +
    10 * Math.abs(cpu(sol) - cpu(luna)) +
    Math.abs(ninos(sol) - ninos(luna)) + Math.abs(adultos(sol) - adultos(luna))
}

export function repartirEquipos(jugadores, aleatorio = () => 0) {
  const mejores = []
  let minimo = Infinity
  // Con cinco perfiles como máximo se pueden comparar todos los equipos equilibrados.
  for (let mascara = 0; mascara < 2 ** jugadores.length; mascara++) {
    const sol = []
    const luna = []
    jugadores.forEach((jugador, indice) => {
      if (mascara & (1 << indice)) sol.push(jugador)
      else luna.push(jugador)
    })
    if (Math.abs(sol.length - luna.length) > 1) continue
    const diferencia = desequilibrio(sol, luna)
    if (diferencia > minimo) continue
    if (diferencia < minimo) {
      mejores.length = 0
      minimo = diferencia
    }
    mejores.push([sol, luna])
  }
  const indice = Math.floor(aleatorio() * mejores.length)
  const [sol, luna] = mejores[indice] ?? mejores[0]
  return [
    { id: 'sol', nombre: 'Equipo Sol', miembros: sol.map(({ id }) => id) },
    { id: 'luna', nombre: 'Equipo Luna', miembros: luna.map(({ id }) => id) },
  ]
}
