function elemento(tag, texto = '') {
  const nodo = document.createElement(tag)
  nodo.textContent = texto
  return nodo
}

function crearVista(contenedor, nombre, todos = () => []) {
  const ronda = elemento('h3')
  ronda.className = 'ronda-semaforo'
  const indicacion = elemento('p')
  indicacion.className = 'indicacion-semaforo'
  indicacion.setAttribute('role', 'status')

  const semaforo = elemento('div')
  semaforo.className = 'luces-semaforo'
  semaforo.setAttribute('aria-hidden', 'true')
  for (const color of ['rojo', 'ambar', 'verde']) {
    const luz = elemento('span')
    luz.dataset.color = color
    semaforo.append(luz)
  }

  const lista = elemento('ol')
  lista.className = 'resultados-semaforo'
  lista.setAttribute('aria-label', 'Clasificación de la ronda')
  contenedor.replaceChildren(ronda, indicacion, semaforo, lista)

  return {
    actualizar({ ronda: numero, totalRondas, luz, resultados, orden }, mensaje) {
      const titulo = 'Ronda ' + numero + ' de ' + totalRondas
      if (ronda.textContent !== titulo) ronda.textContent = titulo
      const mostrarResultados = luz === 'resultados'
      const ganador = orden[0]
      const texto = mensaje ?? (mostrarResultados
        ? ganador ? 'Gana ' + nombre(ganador) : 'Nadie pulsó en verde'
        : luz === 'verde' ? 'Verde: ¡pulsa!' : 'Rojo: espera')
      if (indicacion.textContent !== texto) indicacion.textContent = texto
      semaforo.hidden = mostrarResultados
      semaforo.dataset.luz = luz
      lista.hidden = !mostrarResultados
      // Quien no pulsó en toda la ronda también sale, para que nadie piense que falla algo.
      const sinPulsar = mostrarResultados ? todos().filter(id => !resultados.some(({ jugadorId }) => jugadorId === id)) : []
      lista.replaceChildren(...(mostrarResultados ? [...resultados.map(({ jugadorId, ms, puntos, enRojo, empate }) => {
        // En segundos con coma, igual que el mando: «ms» no lo entiende un niño.
        const segundos = (ms / 1000).toFixed(2).replace('.', ',') + ' s'
        const tiempo = enRojo ? 'Pulsó en rojo' : empate ? '¡Empate! · ' + segundos : segundos
        const fila = elemento('li')
        fila.append(
          elemento('span', nombre(jugadorId)),
          elemento('span', tiempo),
          elemento('strong', (puntos > 0 ? '+' : '') + puntos + ' pts'),
        )
        return fila
      }), ...sinPulsar.map(id => {
        const fila = elemento('li')
        fila.append(elemento('span', nombre(id)), elemento('span', 'No pulsó'), elemento('strong', '0 pts'))
        return fila
      })] : []))
    },
    desmontar() {
      contenedor.replaceChildren()
    },
  }
}

export function montar(contenedor, api = {}) {
  const { atriles } = api
  // shortcut: los atriles solo exponen texto, usar datos de jugador si el shell los expone.
  const nombre = id => atriles?.get(id)?.textContent
    .replace(/ · -?\d+(?:\.\d+)? pts(?: · Anfitrión)?(?: · Sin conexión)?$/, '') || 'Jugador'
  const vista = crearVista(contenedor, nombre, () => [...(atriles?.keys() ?? [])])
  let ronda
  function limpiarAtriles() {
    for (const atril of atriles?.values() ?? []) delete atril.dataset.efecto
  }
  return {
    actualizar(estado) {
      if (ronda !== undefined && ronda !== estado.ronda) limpiarAtriles()
      ronda = estado.ronda
      vista.actualizar(estado)
    },
    desmontar() {
      limpiarAtriles()
      vista.desmontar()
    },
  }
}

export function demo(contenedor, api = {}) {
  contenedor.classList.add('semaforo-demo')
  const nombres = { ana: '🦊 Ana', leo: '🐼 Leo', luz: '🐙 Luz' }
  const vista = crearVista(contenedor, id => nombres[id])
  const estado = { ronda: 1, totalRondas: 1, luz: 'rojo', resultados: [], orden: [] }
  vista.actualizar(estado, 'Rojo: Ana, Leo y Luz esperan el verde')
  const pasos = [
    [1200, () => {
      vista.actualizar(estado, 'Rojo: Ana pulsó antes de tiempo (−50 pts)')
      api.sonido?.('fallo')
      api.presentador?.('burlarse')
    }],
    [3300, () => {
      estado.luz = 'verde'
      vista.actualizar(estado)
    }],
    [3520, () => {
      vista.actualizar(estado, 'Verde: Leo pulsa en 0,22 s')
      api.sonido?.('pulsar')
    }],
    [3720, () => {
      estado.luz = 'resultados'
      estado.orden = ['leo', 'luz']
      estado.resultados = [
        { jugadorId: 'leo', ms: 220, puntos: 100, enRojo: false },
        { jugadorId: 'luz', ms: 420, puntos: 70, enRojo: false },
        { jugadorId: 'ana', ms: null, puntos: -50, enRojo: true },
      ]
      vista.actualizar(estado)
      api.sonido?.('acierto')
      api.presentador?.('celebrar')
    }],
    [8000, () => vista.actualizar(estado, 'Fin del ejemplo: ganó Leo')],
  ]
  const temporizadores = pasos.map(([ms, paso]) => setTimeout(paso, ms))
  return {
    desmontar() {
      temporizadores.forEach(clearTimeout)
      contenedor.classList.remove('semaforo-demo')
      vista.desmontar()
    },
  }
}
