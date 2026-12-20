function elemento(tag, clase, texto = '') {
  const nodo = document.createElement(tag)
  if (clase) nodo.className = clase
  nodo.textContent = texto
  return nodo
}

function crearVista(contenedor) {
  const aviso = elemento('p', 'globo-aviso')
  aviso.setAttribute('role', 'status')
  const fila = elemento('div', 'globo-fila')
  contenedor.replaceChildren(aviso, fila)
  const puestos = new Map()

  function crearPuesto(id) {
    const caja = elemento('div', 'globo-puesto')
    const aire = elemento('div', 'globo-aire')
    const globo = elemento('div', 'globo-globo')
    aire.append(globo)
    const nombre = elemento('strong', 'globo-nombre')
    const marca = elemento('span', 'globo-marca')
    caja.append(aire, nombre, marca)
    fila.append(caja)
    const puesto = { caja, globo, nombre, marca }
    puestos.set(id, puesto)
    return puesto
  }

  return {
    actualizar({ fase, ronda, rondas, restante, globos, resultados }, mensaje) {
      const texto = mensaje ?? ('Globo ' + ronda + ' de ' + rondas + ' · ' + (fase === 'preparacion' ? 'Coged aire… ' + restante
        : fase === 'inflando' ? '¡A inflar! Quedan ' + restante + ' s' : '¡Se acabó el aire!'))
      if (aviso.textContent !== texto) aviso.textContent = texto
      for (const { jugadorId, nombre, avatar, color, aire, tiembla, explotado } of globos) {
        const puesto = puestos.get(jugadorId) ?? crearPuesto(jugadorId)
        if (color) puesto.caja.style.setProperty('--color-jugador', color)
        // El globo crece con el aire; el tamaño no dice cuánto le falta para explotar.
        puesto.globo.style.setProperty('--aire', aire)
        puesto.globo.textContent = explotado ? '💥' : ''
        puesto.caja.dataset.estado = explotado ? 'explotado' : tiembla && fase === 'inflando' ? 'tiembla' : 'normal'
        puesto.nombre.textContent = (avatar ? avatar + ' ' : '') + nombre
        const resultado = resultados.find(fila => fila.jugadorId === jugadorId)
        puesto.marca.textContent = !resultado ? (explotado ? '¡PUM!' : tiembla ? '¡Tiembla!' : ' ')
          : resultado.explotado ? '¡PUM!\n0 pts' : 'Lleno al ' + resultado.lleno + ' %\n+' + resultado.puntos + ' pts'
      }
    },
    desmontar() {
      contenedor.replaceChildren()
    },
  }
}

export function montar(contenedor) {
  return crearVista(contenedor)
}

// Demostración: Ana para cuando su globo tiembla; Leo sigue soplando y le explota.
export function demo(contenedor) {
  contenedor.classList.add('globo-demo')
  const vista = crearVista(contenedor)
  const jugadores = [{ jugadorId: 'a', nombre: 'Ana', avatar: '🦊', color: '#73b9ff' }, { jugadorId: 'b', nombre: 'Leo', avatar: '🐼', color: '#ffaf73' }]
  let paso = 0
  const pintar = () => {
    paso = (paso + 1) % 28
    const aire = Math.min(paso * 4, 64)
    const explotado = paso >= 20
    vista.actualizar({
      fase: 'inflando', ronda: 1, rondas: 3, restante: 8, resultados: [],
      globos: [
        { ...jugadores[0], aire, tiembla: aire >= 60, explotado: false },
        { ...jugadores[1], aire: Math.min(paso * 4, 80), tiembla: paso >= 15 && !explotado, explotado },
      ],
    }, explotado ? 'Ana paró a tiempo. A Leo… ¡PUM!' : 'Sopla o toca el botón. Si tiembla, ¡cuidado!')
  }
  pintar()
  const intervalo = setInterval(pintar, 280)
  return {
    desmontar() {
      clearInterval(intervalo)
      contenedor.classList.remove('globo-demo')
      vista.desmontar()
    },
  }
}
