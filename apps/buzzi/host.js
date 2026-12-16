const DURACION_MARCADOR = 1500

export function animarPuntosMarcador(lista, marcador) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const celdas = lista.querySelectorAll('.puntos')
  const cambios = marcador.flatMap(({ puntosAntes, puntos }, indice) => {
    const celda = celdas[indice]
    return celda && Number.isFinite(puntosAntes) && Number.isFinite(puntos) && puntosAntes !== puntos
      ? [{ celda, desde: puntosAntes, hasta: puntos }] : []
  })
  if (!cambios.length) return

  const inicio = performance.now()
  function pintar(ahora) {
    if (!cambios[0].celda.isConnected || lista.closest('[hidden]')) return
    const avance = Math.min(1, (ahora - inicio) / DURACION_MARCADOR)
    for (const { celda, desde, hasta } of cambios) {
      const puntos = avance === 1 ? hasta : Math.round(desde + (hasta - desde) * avance)
      const texto = puntos + ' pts'
      if (celda.textContent !== texto) celda.textContent = texto
    }
    if (avance < 1) requestAnimationFrame(pintar)
  }
  // El contador arranca en el valor anterior, a la vez que las barras del marcador.
  pintar(inicio)
}

export function textoPlanBuzzi(plan, rapida) {
  if (!plan) return ''
  const etiquetas = { reto: 'Reto', duelo: 'Duelo', normal: 'Normal' }
  const mensajes = ['Modo ' + etiquetas[plan.modo] + '.']
  for (const { nombre, restante } of plan.avisos) {
    if (restante > 1) mensajes.push(nombre + ': quedan ' + restante + ' elementos nuevos, menos de dos partidas completas.')
    else if (restante === 1) mensajes.push(nombre + ': queda un solo elemento nuevo.')
    else mensajes.push(nombre + ': Sin contenido nuevo.' + (rapida ? ' Se omite en partida rápida.' : ' Elige otro minijuego.'))
  }
  return mensajes.join(' ')
}
