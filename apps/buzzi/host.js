const DURACION_MARCADOR = 1500

// Cartel sobre el marcador cuando la ronda final vale doble o ha estallado La bomba.
function pintarAvisosFinales(lista, marcador) {
  lista.parentElement?.querySelector('.aviso-final')?.remove()
  const mensajes = []
  if (marcador.some(fila => fila.doble)) mensajes.push('✨ Ronda final: puntos dobles')
  const bomba = marcador.find(fila => fila.bomba)
  if (bomba) mensajes.push('💣 ¡La bomba estalla en confeti sobre ' + (bomba.bombaNombre ?? 'alguien') + '! +' + bomba.bomba)
  if (!mensajes.length) return
  const aviso = pieza('p', 'aviso-final', mensajes.join(' · '))
  lista.before(aviso)
}

export function animarPuntosMarcador(lista, marcador) {
  pintarAvisosFinales(lista, marcador)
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
  const mensajes = [plan.porEquipos ? 'Equipos · ' + plan.cantidad + (plan.cantidad === 1 ? ' juego' : ' juegos') : 'Modo ' + etiquetas[plan.modo] + '.']
  const repetidos = Object.values(plan.veces ?? {}).filter(veces => veces > 1).length
  if (rapida && repetidos) {
    mensajes.push(repetidos === 1 ? 'Hay un juego que se repite si sale.' : 'Hay ' + repetidos + ' juegos que se repiten si salen.')
  }
  for (const { nombre, restante, motivo } of plan.avisos) {
    // Un juego que espera fotos de familia no es un aviso de cada noche: solo se explica si se elige a mano.
    if (motivo) {
      if (!rapida) mensajes.push(nombre + ': ' + motivo)
      continue
    }
    if (restante > 1) mensajes.push(nombre + ': quedan ' + restante + ' cosas nuevas: no llega para dos partidas.')
    else if (restante === 1) mensajes.push(nombre + ': solo le queda una cosa nueva.')
    else mensajes.push(nombre + ': ya no le quedan cosas nuevas.' + (rapida ? ' No saldrá en la partida rápida.' : ' Elige otro minijuego.'))
  }
  return mensajes.join(' ')
}

function pieza(tipo, clase, texto) {
  const nodo = document.createElement(tipo)
  nodo.className = clase
  if (texto !== undefined) nodo.textContent = texto
  return nodo
}

export function pintarEquipos(contenedor, equipos, jugadores, sorteo) {
  const escena = pieza('div', sorteo ? 'reparto' : 'reparto balance')
  for (const equipo of equipos) {
    const tarjeta = pieza('section', 'grupo ' + equipo.id)
    const insignia = equipo.id === 'pareja' ? '★' : equipo.id === 'sol' ? '☀' : '☾'
    tarjeta.append(pieza('h3', 'insignia', insignia + ' ' + equipo.nombre))
    if (!sorteo) {
      tarjeta.append(pieza('strong', 'media', equipo.media.toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' pts'))
    }
    const lista = pieza('ul', 'integrantes')
    for (const id of equipo.miembros) {
      const jugador = jugadores.find(j => j.id === id)
      if (!jugador) continue
      lista.append(pieza('li', '', jugador.avatar + ' ' + jugador.nombre))
    }
    tarjeta.append(lista)
    escena.append(tarjeta)
  }
  if (sorteo) {
    const rueda = pieza('div', 'rueda')
    rueda.setAttribute('aria-hidden', 'true')
    const disco = pieza('div', 'disco')
    // Los sectores muestran el reparto recibido; la animación nunca decide el resultado.
    const miembros = equipos.flatMap(e => e.miembros.map(id => ({ id, equipo: e.id })))
    const paso = 360 / miembros.length
    const sectores = miembros.map(({ equipo }, i) => {
      const color = equipo === 'sol' ? '#ffc04e' : '#8d94ff'
      return color + ' ' + (i * paso) + 'deg ' + ((i + 1) * paso - 1) + 'deg, #191842 0 ' + (i + 1) * paso + 'deg'
    })
    disco.style.background = 'conic-gradient(' + sectores.join(',') + ')'
    miembros.forEach(({ id }, i) => {
      const avatar = pieza('span', '', jugadores.find(j => j.id === id)?.avatar ?? '★')
      avatar.style.setProperty('--angulo', (i + 0.5) * paso + 'deg')
      disco.append(avatar)
    })
    rueda.append(disco, pieza('span', 'centro', '★'))
    escena.append(rueda)
    contenedor.replaceChildren(escena)
  } else {
    const lider = equipos.find(e => e.lider)
    const resultado = lider ? 'Gana el ' + lider.nombre : '¡Empate!'
    const texto = equipos.length === 1 ? 'Puntos compartidos de esta ronda' : resultado + ' · Puntos de media por jugador'
    contenedor.replaceChildren(escena, pieza('p', 'ganador', texto))
  }
}
