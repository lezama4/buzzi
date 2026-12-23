function crear(tag, clase, texto = '') {
  const nodo = document.createElement(tag)
  nodo.className = clase
  nodo.textContent = texto
  return nodo
}

// Cosas que salen en la ronda con distracciones: números falsos y bichos para despistar.
const DISTRACCIONES = ['🐔', '3…', '¡12!', '🦄', '¿Ya?', '7, 8, 2…', '🍕', '¡Todavía no!', '🐸', '99', '¡Uy!', '🚀', '4 y medio', '🙃']
const DISTRACCION_MS = 800
const GIRO_MAXIMO = 150 // Grados a cada lado de las doce para las marcas muy alejadas.

const decimales = numero => numero.toFixed(2).replace('.', ',')

function crearVista(contenedor) {
  const titulo = crear('h3', 'cuenta-ronda')
  const aviso = crear('p', 'cuenta-aviso')
  aviso.setAttribute('role', 'status')
  const cuerpo = crear('div', 'cuenta-cuerpo')
  contenedor.replaceChildren(titulo, aviso, cuerpo)
  let clave = ''
  let relojes = []

  function parar() {
    relojes.forEach(clearInterval)
    relojes = []
  }

  const etiqueta = ({ avatar, nombre }) => (avatar ? avatar + ' ' : '') + nombre

  function pintarCuenta({ visibleMs, distracciones }) {
    const reloj = crear('p', 'cuenta-reloj', '0,0 s')
    const circo = crear('p', 'cuenta-circo')
    const lista = crear('ul', 'cuenta-listos')
    cuerpo.replaceChildren(reloj, circo, lista)
    const inicio = performance.now()
    // El reloj corre a la vista solo al principio; después cada uno cuenta por dentro.
    const marcha = setInterval(() => {
      const pasado = performance.now() - inicio
      if (pasado < visibleMs) {
        reloj.textContent = (pasado / 1000).toFixed(1).replace('.', ',') + ' s'
        return
      }
      reloj.textContent = '🙈'
      clearInterval(marcha)
    }, 100)
    relojes.push(marcha)
    if (distracciones) {
      let turno = 0
      relojes.push(setInterval(() => {
        circo.textContent = DISTRACCIONES[turno++ % DISTRACCIONES.length]
        // Cada cosa sale en un sitio distinto para que moleste más.
        circo.style.setProperty('--lado', (turno * 37) % 70 - 35 + '%')
      }, DISTRACCION_MS))
    }
    return jugadoresListos => lista.replaceChildren(...jugadoresListos.map(jugador =>
      crear('li', jugador.listo ? 'listo' : '', etiqueta(jugador) + (jugador.listo ? ' ✔' : ' …'))))
  }

  function pintarResultados({ objetivo, jugadores, resultados }) {
    const esfera = crear('div', 'cuenta-esfera')
    esfera.append(crear('span', 'cuenta-meta', objetivo + ' s'))
    const lista = crear('ol', 'cuenta-marcas')
    for (const { jugadorId, segundos, puntos } of resultados) {
      const jugador = jugadores.find(({ id }) => id === jugadorId) ?? { nombre: 'Jugador' }
      const fila = crear('li', '')
      if (segundos === null) {
        fila.append(crear('span', '', etiqueta(jugador)), crear('span', '', 'No pulsó'), crear('strong', '', '0 pts'))
        lista.append(fila)
        continue
      }
      const diferencia = segundos - objetivo
      // Las doce en punto son el tiempo exacto: a la izquierda se quedó corto, a la derecha se pasó.
      const giro = Math.max(-GIRO_MAXIMO, Math.min(GIRO_MAXIMO, diferencia / objetivo * 360))
      const aguja = crear('span', 'cuenta-aguja')
      aguja.style.setProperty('--giro', giro + 'deg')
      aguja.style.setProperty('--tinta', jugador.color || '#fdd835')
      aguja.append(crear('span', 'cuenta-cara', jugador.avatar || jugador.nombre.slice(0, 1)))
      esfera.append(aguja)
      const signo = diferencia > 0 ? '+' : diferencia < 0 ? '−' : ''
      fila.append(
        crear('span', '', etiqueta(jugador)),
        crear('span', '', decimales(segundos) + ' s (' + signo + decimales(Math.abs(diferencia)) + ')'),
        crear('strong', '', '+' + puntos + ' pts'),
      )
      lista.append(fila)
    }
    const pie = crear('p', 'cuenta-pie', '← se quedó corto · se pasó →')
    const reloj = crear('div', 'cuenta-reloj-final')
    reloj.append(esfera, pie)
    cuerpo.replaceChildren(reloj, lista)
  }

  let ponerListos
  return {
    actualizar(estado) {
      const { ronda, totalRondas, fase, objetivo, distracciones, jugadores } = estado
      titulo.textContent = 'Ronda ' + ronda + ' de ' + totalRondas + (distracciones ? ' · ¡con distracciones! 🤪' : '')
      contenedor.dataset.fase = fase
      const nueva = ronda + fase
      if (nueva !== clave) {
        clave = nueva
        parar()
        ponerListos = undefined
        if (fase === 'anuncio') {
          aviso.textContent = 'Hay que contar…'
          const numero = crear('p', 'cuenta-objetivo', objetivo + ' segundos')
          const pista = crear('p', 'cuenta-pista', distracciones
            ? 'Esta vez la tele va a intentar despistaros. ¡No le hagáis caso!'
            : 'El reloj se esconde enseguida. ¡Seguid contando por dentro!')
          cuerpo.replaceChildren(numero, pista)
        } else if (fase === 'cuenta') {
          aviso.textContent = 'Pulsad a los ' + objetivo + ' segundos justos'
          ponerListos = pintarCuenta(estado)
        } else {
          const ganador = jugadores.find(({ id }) => id === estado.resultados[0]?.jugadorId)
          aviso.textContent = estado.resultados[0]?.segundos === null || !ganador
            ? 'Nadie pulsó' : 'El más fino: ' + etiqueta(ganador)
          pintarResultados(estado)
        }
      }
      ponerListos?.(jugadores)
    },
    desmontar() {
      parar()
      delete contenedor.dataset.fase
      contenedor.replaceChildren()
    },
  }
}

export function montar(contenedor) {
  return crearVista(contenedor)
}

export function demo(contenedor) {
  const vista = crearVista(contenedor)
  const jugadores = [
    { id: 'ana', nombre: 'Ana', avatar: '🦊', color: '#e53935', listo: false },
    { id: 'leo', nombre: 'Leo', avatar: '🐼', color: '#1e88e5', listo: false },
  ]
  const base = { ronda: 1, totalRondas: 1, objetivo: 5, distracciones: false, visibleMs: 2000, jugadores, resultados: [] }
  vista.actualizar({ ...base, fase: 'cuenta' })
  const pasos = [
    [4300, () => {
      jugadores[1].listo = true
      vista.actualizar({ ...base, fase: 'cuenta' })
    }],
    [5200, () => vista.actualizar({
      ...base, fase: 'resultados',
      resultados: [
        { jugadorId: 'ana', segundos: 5.2, puntos: 93 },
        { jugadorId: 'leo', segundos: 4.3, puntos: 77 },
      ],
    })],
  ]
  const temporizadores = pasos.map(([ms, paso]) => setTimeout(paso, ms))
  return {
    desmontar() {
      temporizadores.forEach(clearTimeout)
      vista.desmontar()
    },
  }
}
