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
      contador.textContent = equipo.levantadas + ' de ' + total + ' levantadas'
      // Solo se representa la cantidad; ninguna posición corresponde a una ficha real.
      siluetas.forEach((silueta, indice) => {
        silueta.dataset.levantada = indice < equipo.levantadas
        // Con fotos de familia el tablero puede tener menos de 24 caras.
        silueta.hidden = indice >= total
      })
    },
  }
}

export function montar(contenedor) {
  const plato = nodo('section', 'quien-plato')
  const cabeza = nodo('header', 'quien-cabeza')
  const marca = nodo('strong', 'quien-marca', 'Quién es quién')
  const turno = nodo('span', 'quien-turno')
  const reloj = nodo('span', 'quien-reloj')
  cabeza.append(marca, turno, reloj)
  const anuncio = nodo('h2', 'quien-anuncio')
  const detalle = nodo('p', 'quien-detalle')
  const ultima = nodo('p', 'quien-publica-ultima')
  const lados = [bando(), bando()]
  const mesas = nodo('div', 'quien-mesas')
  mesas.append(...lados.map(({ zona }) => zona))
  plato.append(cabeza, anuncio, detalle, ultima, mesas)
  contenedor.replaceChildren(plato)

  return {
    actualizar(estado) {
      if (!estado) return
      const ganador = estado.equipos.find(equipo => equipo.id === estado.ganador)
      turno.textContent = 'Turno ' + estado.turno
      reloj.textContent = estado.segundos + ' s'
      if (estado.etapa === 'resolver') {
        anuncio.textContent = ganador ? '¡Gana ' + ganador.nombre + '!' : '¡Empate!'
        detalle.textContent = estado.motivo === 'acierto' ? '¡Personaje adivinado!' :
          estado.motivo === 'fallo' ? 'El otro lado falló su intento.' : 'Se acabaron los turnos.'
      } else {
        const accion = estado.etapa === 'responder' ? 'responde' : 'pregunta'
        anuncio.textContent = estado.jugador ? estado.jugador + ' ' + accion : 'Esperando al equipo'
        detalle.textContent = estado.pregunta ?? 'Haz una pregunta de sí o no o intenta adivinar.'
      }
      if (estado.ultima) {
        const respuesta = estado.ultima.respuesta === null ? 'Sin respuesta' : estado.ultima.respuesta ? 'SÍ' : 'NO'
        ultima.textContent = 'Última: ' + estado.ultima.pregunta + ' · ' + respuesta
      } else ultima.textContent = ''
      estado.equipos.forEach((equipo, indice) => {
        lados[indice].actualizar(equipo, estado.etapa !== 'resolver' && estado.equipoActivo === equipo.id, equipo === ganador, estado.total)
      })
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
