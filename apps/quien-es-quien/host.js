function nodo(tipo, clase, texto) {
  const pieza = document.createElement(tipo)
  pieza.className = clase
  if (texto !== undefined) pieza.textContent = texto
  return pieza
}

function bando() {
  const zona = nodo('section', 'quien-bando')
  const nombre = nodo('h3', 'quien-bando-nombre')
  const personas = nodo('p', 'quien-personas')
  const contador = nodo('strong', 'quien-contador')
  const rejilla = nodo('div', 'quien-siluetas')
  rejilla.setAttribute('aria-hidden', 'true')
  const siluetas = Array.from({ length: 24 }, () => nodo('span', 'quien-silueta'))
  rejilla.append(...siluetas)
  zona.append(nombre, personas, contador, rejilla)
  return {
    zona,
    actualizar(equipo, activo, ganador, total = 24) {
      zona.dataset.activo = activo
      zona.dataset.ganador = ganador
      nombre.textContent = equipo.nombre
      personas.textContent = equipo.jugadores.length > 1 ? equipo.jugadores.join(' · ') : ''
      contador.textContent = equipo.levantadas + ' de ' + total + ' en pie'
      // Solo se representa la cantidad; ninguna posición corresponde a una ficha real.
      siluetas.forEach((silueta, indice) => {
        silueta.dataset.levantada = indice < equipo.levantadas
        // Con fotos de familia el tablero puede tener menos de 24 caras.
        silueta.hidden = indice >= total
      })
    },
  }
}

const MOTIVOS = {
  acierto: '¡Personaje adivinado!',
  fallo: 'El rival falló al adivinar.',
  caras: 'Se acabaron los turnos: gana quien tenía menos caras en pie.',
  sorteo: 'Empate a caras en pie: se decide a suertes.',
  ausente: 'El rival ha salido de la partida.',
}

// Un duelo: quién pregunta o responde, la última respuesta y las caras en pie de cada lado.
// En el torneo hay uno o dos a la vez, cada uno con su turno y su reloj.
function panelDuelo() {
  const caja = nodo('article', 'quien-duelo')
  const marcha = nodo('p', 'quien-marcha')
  const anuncio = nodo('h2', 'quien-anuncio')
  const detalle = nodo('p', 'quien-detalle')
  const ultima = nodo('p', 'quien-publica-ultima')
  const lados = [bando(), bando()]
  const mesas = nodo('div', 'quien-mesas')
  mesas.append(...lados.map(({ zona }) => zona))
  caja.append(marcha, anuncio, detalle, ultima, mesas)
  return {
    caja,
    actualizar(estado) {
      const ganador = estado.equipos.find(equipo => equipo.id === estado.ganador)
      const resuelto = estado.etapa === 'resolver'
      // Solo los duelos cortos del torneo tienen un número fijo de turnos.
      marcha.textContent = !estado.turnos ? '' : resuelto ? 'Duelo terminado'
        : 'Turno ' + estado.turno + ' de ' + estado.turnos
      if (resuelto) {
        anuncio.textContent = ganador ? '¡Gana ' + ganador.nombre + '!' : '¡Empate!'
        detalle.textContent = MOTIVOS[estado.motivo] ?? 'Se acabaron los turnos.'
      } else {
        const accion = estado.etapa === 'responder' ? 'responde' : 'pregunta'
        anuncio.textContent = estado.jugador ? estado.jugador + ' ' + accion : 'Esperando al equipo'
        detalle.textContent = estado.pregunta ?? 'Haz una pregunta de sí o no o intenta adivinar.'
      }
      if (estado.ultima) {
        const respuesta = estado.ultima.respuesta === null ? 'Sin respuesta' : estado.ultima.respuesta ? 'SÍ' : 'NO'
        const { tumbadas } = estado.ultima
        ultima.textContent = 'Última: ' + estado.ultima.pregunta + ' · ' + respuesta +
          (tumbadas ? ' · ' + (tumbadas === 1 ? 'cae 1 cara' : 'caen ' + tumbadas + ' caras') : '')
      } else ultima.textContent = ''
      estado.equipos.forEach((equipo, indice) => {
        lados[indice].actualizar(equipo, !resuelto && estado.equipoActivo === equipo.id, equipo === ganador, estado.total)
      })
    },
  }
}

// El cuadro del torneo: una columna por ronda, con sus duelos, el pase directo y quién ha ganado.
function pintarCuadro(cuadro, rondas) {
  cuadro.replaceChildren(...rondas.map(ronda => {
    const columna = nodo('section', 'quien-ronda')
    columna.append(nodo('h3', 'quien-ronda-nombre', ronda.nombre))
    for (const { jugadores, ganador } of ronda.duelos) {
      const cruce = nodo('p', 'quien-cruce')
      jugadores.forEach((jugador, indice) => {
        if (indice) cruce.append(' contra ')
        const nombre = nodo('span', 'quien-cruce-nombre', jugador)
        nombre.dataset.ganador = jugador === ganador
        nombre.dataset.eliminado = Boolean(ganador) && jugador !== ganador
        cruce.append(nombre)
      })
      columna.append(cruce)
    }
    if (ronda.pase) columna.append(nodo('p', 'quien-pase', ronda.pase + ' pasa directo'))
    return columna
  }))
}

function vistaTorneo(plato, turno, reloj) {
  const anuncio = nodo('h2', 'quien-anuncio')
  const detalle = nodo('p', 'quien-detalle')
  const cuadro = nodo('div', 'quien-cuadro')
  const apuestas = nodo('p', 'quien-apuestas')
  const zona = nodo('div', 'quien-duelos')
  const paneles = [panelDuelo(), panelDuelo()]
  plato.classList.add('quien-torneo')
  plato.append(anuncio, detalle, cuadro, apuestas, zona)
  let claveCuadro
  return estado => {
    plato.dataset.etapa = estado.etapa
    turno.textContent = 'Torneo · ' + estado.ronda
    const presentando = estado.etapa === 'cuadro'
    reloj.textContent = presentando ? estado.segundos + ' s' : ''
    reloj.hidden = !presentando
    anuncio.hidden = detalle.hidden = !presentando
    anuncio.textContent = estado.final ? '¡La gran final!' : estado.ronda
    detalle.textContent = 'Duelos cortos: 5 turnos por jugador. Si nadie acierta, gana quien tenga menos caras en pie.'
    const clave = JSON.stringify(estado.cuadro)
    if (clave !== claveCuadro) {
      claveCuadro = clave
      pintarCuadro(cuadro, estado.cuadro)
    }
    const lista = estado.apuestas.map(({ jugador, por }) => jugador + ' apuesta por ' + por).join(' · ')
    apuestas.textContent = lista || (estado.apuestasAbiertas && estado.cuadro.length > 1 || estado.pase
      ? 'Los que miran pueden apostar en su mando quién gana: +10 puntos.' : '')
    zona.dataset.cantidad = estado.duelos.length
    zona.replaceChildren(...estado.duelos.map((duelo, indice) => {
      paneles[indice].actualizar(duelo)
      return paneles[indice].caja
    }))
  }
}

export function montar(contenedor) {
  const plato = nodo('section', 'quien-plato')
  const cabeza = nodo('header', 'quien-cabeza')
  const turno = nodo('span', 'quien-turno')
  const reloj = nodo('span', 'quien-reloj')
  cabeza.append(turno, reloj)
  plato.append(cabeza)
  contenedor.replaceChildren(plato)
  let duelo
  let torneo

  return {
    actualizar(estado) {
      if (!estado) return
      if (estado.torneo) {
        torneo ??= vistaTorneo(plato, turno, reloj)
        return torneo(estado)
      }
      if (!duelo) {
        duelo = panelDuelo()
        plato.append(duelo.caja)
      }
      turno.textContent = 'Turno ' + estado.turno
      reloj.hidden = true
      duelo.actualizar(estado)
    },
    desmontar() { contenedor.replaceChildren() },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('quien-demo')
  const vista = montar(contenedor)
  const estado = {
    etapa: 'responder', turno: 1, segundos: 8, jugador: 'Luna', equipoActivo: 'faro', pregunta: '¿Lleva gafas?',
    equipos: [
      { id: 'lupa', nombre: 'Sol', jugadores: ['Sol'], levantadas: 24 },
      { id: 'faro', nombre: 'Luna', jugadores: ['Luna'], levantadas: 24 },
    ],
  }
  vista.actualizar(estado)
  const corte = setTimeout(() => vista.actualizar({
    ...estado, etapa: 'preguntar', turno: 2, segundos: 4, pregunta: null,
    ultima: { pregunta: '¿Lleva gafas?', respuesta: true },
    equipos: [{ ...estado.equipos[0], levantadas: 12 }, estado.equipos[1]],
  }), 4000)
  return { desmontar() {
    clearTimeout(corte)
    contenedor.classList.remove('quien-demo')
    vista.desmontar()
  } }
}
