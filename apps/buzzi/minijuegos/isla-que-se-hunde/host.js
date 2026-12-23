const COLORES = ['Azul', 'Naranja', 'Verde', 'Amarillo']

function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

export function montar(contenedor) {
  const escena = nodo('section', 'isla-escena')
  const cabecera = nodo('header', 'isla-cabecera')
  const ronda = nodo('span', 'isla-ronda')
  const mensaje = nodo('strong', 'isla-mensaje')
  const reloj = nodo('span', 'isla-reloj')
  mensaje.setAttribute('role', 'status')
  cabecera.append(ronda, mensaje, reloj)

  const contenido = nodo('div', 'isla-contenido')
  const mar = nodo('div', 'isla-mar')
  const islas = COLORES.map((nombre, indice) => {
    const isla = nodo('article', `isla-plataforma isla-color-${indice}`)
    const ocupantes = nodo('div', 'isla-ocupantes')
    const tierra = nodo('div', 'isla-tierra')
    const decoracion = nodo('span', 'isla-palmera', '🌴')
    // color-N pone la misma forma que el botón del mando (estilo.css), por si los colores se confunden.
    const etiqueta = nodo('strong', `isla-etiqueta color-${indice}`, nombre)
    tierra.append(decoracion, etiqueta)
    isla.append(ocupantes, tierra)
    mar.append(isla)
    return { isla, ocupantes }
  })
  const lateral = nodo('aside', 'isla-lateral')
  const tituloFantasmas = nodo('h3', 'isla-fantasmas-titulo', '👻 FANTASMAS')
  const fantasmas = nodo('div', 'isla-fantasmas')
  const detalle = nodo('p', 'isla-detalle')
  lateral.append(tituloFantasmas, fantasmas, detalle)
  contenido.append(mar, lateral)
  escena.append(cabecera, contenido)
  contenedor.replaceChildren(escena)
  let claveAnterior

  function ficha(jugador, eliminado) {
    const fichaJugador = nodo('div', `isla-jugador${eliminado ? ' isla-jugador-cae' : ''}`)
    const avatar = nodo('span', 'isla-avatar', jugador.avatar || '🙂')
    avatar.setAttribute('aria-hidden', 'true')
    const nombre = nodo('span', 'isla-nombre', jugador.nombre || 'Jugador')
    fichaJugador.append(avatar, nombre)
    // En el duelo (2 participantes) se ven las vidas que quedan.
    if (jugador.vidasMax > 1) {
      const vidas = nodo('span', 'isla-vidas', '❤️'.repeat(Math.max(0, jugador.vidas)) + '🖤'.repeat(jugador.vidasMax - Math.max(0, jugador.vidas)))
      fichaJugador.append(vidas)
    }
    return fichaJugador
  }

  return {
    actualizar(estado) {
      if (!estado) return
      const jugadores = Array.isArray(estado.jugadores) ? estado.jugadores : []
      const nombre = id => jugadores.find(jugador => jugador.id === id)?.nombre || 'Un fantasma'
      const vivos = jugadores.filter(jugador => !jugador.fantasma && jugador.id !== estado.eliminadoId)
      // En el duelo, caer una vez no es perder: solo hay ganador si el que cae se queda sin vidas.
      const quedaFuera = jugadores.find(jugador => jugador.id === estado.eliminadoId)?.fantasma
      const ganador = estado.fase === 'caida' && quedaFuera && vivos.length === 1 ? vivos[0] : null
      ronda.textContent = `RONDA ${estado.ronda}`
      reloj.textContent = Number.isFinite(estado.segundos) ? `${Math.max(0, Math.ceil(estado.segundos))} s` : ''
      if (ganador) mensaje.textContent = `🏆 ¡${ganador.nombre || 'Jugador'} gana!`
      else if (estado.fase === 'elegir') mensaje.textContent = '¡ELIGE TU PLATAFORMA!'
      else if (estado.fase === 'trampa') {
        // En el duelo no hay fantasmas, pero el herido tiene el mismo botón: tampoco es un sorteo.
        const aviso = jugadores.some(j => j.trampa ?? j.fantasma) ? '👻 Trampa' : 'A suertes'
        mensaje.textContent = aviso + ' · ' + COLORES[estado.objetivo]
      }
      else if (estado.fase === 'caida') mensaje.textContent = estado.eliminadoId ? `💦 ¡${nombre(estado.eliminadoId)} ${quedaFuera ? 'cae al agua' : 'pierde una vida'}!` : '💦 ¡UNA PLATAFORMA SE HUNDE!'
      else mensaje.textContent = '¡PREPARADOS PARA LA ISLA!'

      const clave = JSON.stringify([estado.fase, estado.ronda, estado.objetivo, estado.caida,
        estado.eliminadoId, estado.autorTrampaId, jugadores])
      if (clave === claveAnterior) return
      claveAnterior = clave
      for (let indice = 0; indice < islas.length; indice++) {
        const { isla, ocupantes } = islas[indice]
        isla.classList.toggle('isla-objetivo', estado.fase === 'trampa' && estado.objetivo === indice)
        isla.classList.toggle('isla-hundida', estado.fase === 'caida' && estado.caida === indice)
        const presentes = jugadores.filter(jugador => jugador.plataforma === indice &&
          (!jugador.fantasma || (estado.fase === 'caida' && jugador.id === estado.eliminadoId)))
        ocupantes.replaceChildren(...presentes.map(jugador => ficha(jugador, estado.fase === 'caida' && jugador.id === estado.eliminadoId)))
      }
      // La lista enseña a todo el que tiene la trampa: fantasmas y, en el duelo, heridos.
      const duelo = jugadores.some(jugador => jugador.vidasMax > 1)
      const eliminados = jugadores.filter(jugador => jugador.trampa ?? jugador.fantasma)
      tituloFantasmas.textContent = duelo ? '🩹 TIENEN LA TRAMPA' : '👻 FANTASMAS'
      fantasmas.replaceChildren(...(eliminados.length
        ? eliminados.map(jugador => nodo('span', 'isla-fantasma', `${jugador.fantasma ? '👻' : '🩹'} ${jugador.nombre || 'Jugador'}`))
        : [nodo('span', 'isla-sin-fantasmas', duelo ? 'Quien caiga tendrá la trampa' : 'Aún no hay fantasmas')]))
      if (estado.autorTrampaId) detalle.textContent = `${nombre(estado.autorTrampaId)} hundió la plataforma de color ${COLORES[estado.caida].toLowerCase()}`
      else if (estado.fase === 'trampa') detalle.textContent = '¡La plataforma iluminada está en peligro!'
      else if (estado.fase === 'caida' && estado.caida !== null && COLORES[estado.caida]) detalle.textContent = `Se hunde la plataforma de color ${COLORES[estado.caida].toLowerCase()}`
      else detalle.textContent = '¡Sobrevive y no te mojes!'
    },
    desmontar() { contenedor.replaceChildren() },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('isla-demo')
  const vista = montar(contenedor)
  const jugadores = [
    { id: 'mara', nombre: 'Mara', avatar: '🦊', color: '#f16a5e', plataforma: 0, fantasma: false },
    { id: 'dani', nombre: 'Dani', avatar: '🐼', color: '#86a9ed', plataforma: 1, fantasma: false },
    { id: 'nora', nombre: 'Nora', avatar: '🐙', color: '#d887ed', plataforma: 2, fantasma: true },
  ]
  const estado = { fase: 'elegir', ronda: 2, segundos: 8, jugadores, objetivo: null, caida: null,
    eliminadoId: null, autorTrampaId: null }
  vista.actualizar(estado)
  const pasos = [
    [2000, () => { estado.fase = 'trampa'; estado.objetivo = 1; estado.segundos = 4; vista.actualizar(estado) }],
    [4500, () => { estado.fase = 'caida'; estado.caida = 1; estado.eliminadoId = 'dani'; estado.autorTrampaId = 'nora'; estado.segundos = 0; vista.actualizar(estado) }],
  ]
  const temporizadores = pasos.map(([ms, paso]) => setTimeout(paso, ms))
  return {
    desmontar() {
      temporizadores.forEach(clearTimeout)
      contenedor.classList.remove('isla-demo')
      vista.desmontar()
    },
  }
}
