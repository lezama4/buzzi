const NOMBRES_CALOR = ['Helado 🧊', 'Frío', 'Tibio', '¡Caliente! 🔥', '¡Se quema! 🔥🔥']

function elemento(tag, clase, texto = '') {
  const nodo = document.createElement(tag)
  if (clase) nodo.className = clase
  nodo.textContent = texto
  return nodo
}

// Coloca un nodo en el mapa con porcentajes: la isla mide `ancho` x 1.
function colocar(nodo, { x, y }, ancho) {
  nodo.style.left = (x / ancho * 100).toFixed(1) + '%'
  nodo.style.top = (y * 100).toFixed(1) + '%'
}

function crearVista(contenedor) {
  const aviso = elemento('p', 'brujula-aviso')
  aviso.setAttribute('role', 'status')
  const cuerpo = elemento('div', 'brujula-cuerpo')
  const mapa = elemento('div', 'brujula-mapa')
  const adornos = elemento('div', 'brujula-capa')
  const marcas = elemento('div', 'brujula-capa')
  const fichas = elemento('div', 'brujula-capa')
  mapa.append(adornos, marcas, fichas)
  const panel = elemento('ul', 'brujula-panel')
  cuerpo.append(mapa, panel)
  contenedor.replaceChildren(aviso, cuerpo)
  const exploradores = new Map()
  let islaPintada = 0

  function crearExplorador(id) {
    const ficha = elemento('div', 'brujula-ficha')
    const flecha = elemento('span', 'brujula-flecha', '➤')
    const cara = elemento('span', 'brujula-cara')
    ficha.append(flecha, cara)
    fichas.append(ficha)
    const fila = elemento('li')
    const nombre = elemento('strong')
    const pista = elemento('span')
    fila.append(nombre, pista)
    panel.append(fila)
    const explorador = { ficha, flecha, cara, fila, nombre, pista }
    exploradores.set(id, explorador)
    return explorador
  }

  function textoPista({ encontrado, puesto, puntos, calor, tendencia }, revela) {
    if (encontrado) return '💰 Puesto ' + puesto + ' · +' + puntos + ' pts'
    if (revela) return 'Se le escapó…'
    return NOMBRES_CALOR[calor] + (tendencia > 0 ? ' · se acerca' : tendencia < 0 ? ' · se aleja' : '')
  }

  return {
    actualizar({ tesoro, totalTesoros, fase, restante, ancho, decorados, jugadores }, mensaje) {
      const revela = fase === 'revela'
      const texto = mensaje ?? ('Tesoro ' + tesoro + ' de ' + totalTesoros + (revela ? ' · ¡Aquí estaban!' : ' · quedan ' + restante + ' s'))
      if (aviso.textContent !== texto) aviso.textContent = texto
      mapa.style.aspectRatio = ancho + ' / 1'
      // Los adornos de la isla solo se pintan al cambiar de tesoro.
      if (islaPintada !== tesoro) {
        islaPintada = tesoro
        adornos.replaceChildren(...decorados.map(decorado => {
          const nodo = elemento('span', 'brujula-adorno', decorado.icono)
          colocar(nodo, decorado, ancho)
          return nodo
        }))
      }
      const nuevasMarcas = []
      for (const jugador of jugadores) {
        const { jugadorId, nombre, avatar, color, angulo, hoyos, calor, encontrado, cofre } = jugador
        const explorador = exploradores.get(jugadorId) ?? crearExplorador(jugadorId)
        colocar(explorador.ficha, jugador, ancho)
        explorador.ficha.dataset.calor = calor
        explorador.ficha.dataset.encontrado = encontrado
        explorador.flecha.style.transform = 'rotate(' + angulo + 'rad) translateX(1.25em)'
        explorador.cara.textContent = avatar || nombre.slice(0, 1)
        if (color) {
          explorador.ficha.style.setProperty('--color-jugador', color)
          explorador.fila.style.setProperty('--color-jugador', color)
        }
        explorador.fila.dataset.calor = calor
        explorador.nombre.textContent = (avatar ? avatar + ' ' : '') + nombre
        explorador.pista.textContent = textoPista(jugador, revela)
        for (const hoyo of hoyos) {
          const marca = elemento('span', 'brujula-hoyo', '✖')
          if (color) marca.style.color = color
          colocar(marca, hoyo, ancho)
          nuevasMarcas.push(marca)
        }
        if (cofre) {
          const tesoroVisto = elemento('span', 'brujula-cofre', '💰')
          if (color) tesoroVisto.style.setProperty('--color-jugador', color)
          // El avatar de su dueño en una esquina: el aro de color no basta para saber de quién es.
          tesoroVisto.dataset.de = avatar || nombre.slice(0, 1)
          colocar(tesoroVisto, cofre, ancho)
          nuevasMarcas.push(tesoroVisto)
        }
      }
      marcas.replaceChildren(...nuevasMarcas)
    },
    desmontar() {
      contenedor.replaceChildren()
    },
  }
}

export function montar(contenedor) {
  return crearVista(contenedor)
}

// Demostración: una exploradora que apunta, cava tres veces y encuentra su tesoro.
export function demo(contenedor) {
  contenedor.classList.add('brujula-demo')
  const vista = crearVista(contenedor)
  let t = 0
  const pintar = () => {
    t = (t + 1) % 80
    const paladas = Math.min(Math.floor(t / 18), 3)
    const hoyos = [0, 1, 2].slice(0, paladas).map(i => ({ x: 0.55 + i * 0.15, y: 0.6 - i * 0.08 }))
    vista.actualizar({
      tesoro: 1, totalTesoros: 3, fase: 'jugando', restante: 30, ancho: 1.6,
      decorados: [{ x: 0.3, y: 0.25, icono: '🌴' }, { x: 1.3, y: 0.75, icono: '🪨' }, { x: 1.2, y: 0.2, icono: '🦀' }],
      jugadores: [{
        jugadorId: 'a', nombre: 'Ana', avatar: '🦊', color: '#73b9ff',
        x: 0.4 + paladas * 0.15, y: 0.68 - paladas * 0.08,
        // Primero gira la flecha y luego la deja quieta apuntando al tesoro.
        angulo: Math.min(t / 12, 1) * 1.1 - 1.6,
        hoyos, calor: Math.min(paladas + 1, 4), tendencia: paladas ? 1 : 0,
        encontrado: paladas === 3, puesto: 1, puntos: 100,
        ...(paladas === 3 ? { cofre: { x: 0.85, y: 0.44 } } : {}),
      }],
    }, 'Apunta la flecha y pulsa ¡Cavar!')
  }
  pintar()
  const intervalo = setInterval(pintar, 100)
  return {
    desmontar() {
      clearInterval(intervalo)
      contenedor.classList.remove('brujula-demo')
      vista.desmontar()
    },
  }
}
