import { EV } from '/core/compartido/eventos.js'

const NS = 'http://www.w3.org/2000/svg'
const COLORES = ['#e7bd30', '#328ce0', '#e75250', '#43a869', '#9d71d3', '#ef8b38']
const NOMBRES = ['Amarillo', 'Azul', 'Rojo', 'Verde', 'Morado', 'Naranja']
const FORMAS = [
  { nombre: 'círculo', puntos: null },
  { nombre: 'cuadrado', puntos: '-7,-7 7,-7 7,7 -7,7' },
  { nombre: 'rombo', puntos: '0,-9 9,0 0,9 -9,0' },
  { nombre: 'triángulo', puntos: '0,-9 9,7 -9,7' },
  { nombre: 'pentágono', puntos: '0,-9 9,-3 6,8 -6,8 -9,-3' },
  { nombre: 'triángulo invertido', puntos: '-9,-7 9,-7 0,9' },
]

function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

function svg(tipo, atributos = {}) {
  const elemento = document.createElementNS(NS, tipo)
  for (const [clave, valor] of Object.entries(atributos)) elemento.setAttribute(clave, String(valor))
  return elemento
}

// `escala`, `trazo` y `grosor` sirven para repetir la forma en la casa y en el pasillo del jugador.
function forma(jugador, x, y, escala = 1, trazo = '#fff', grosor = 1.25) {
  const { nombre, puntos } = FORMAS[jugador]
  const comun = { fill: 'none', stroke: trazo, 'stroke-width': grosor, 'data-forma': nombre, 'vector-effect': 'non-scaling-stroke' }
  return puntos
    ? svg('polygon', { ...comun, points: puntos, transform: `translate(${x} ${y}) scale(${escala})` })
    : svg('circle', { ...comun, cx: x, cy: y, r: 7.5 * escala })
}

function marcaJugador(jugador) {
  const icono = svg('svg', { viewBox: '0 0 24 24', class: 'parchis-color', role: 'img',
    'aria-label': `Forma: ${FORMAS[jugador].nombre}` })
  icono.append(svg('circle', { cx: 12, cy: 12, r: 10, fill: COLORES[jugador], stroke: '#fff', 'stroke-width': 1 }),
    forma(jugador, 12, 12))
  return icono
}

// H27 · Chapa con el nombre del color de SUS fichas: el atril de abajo lleva el color del perfil, que es otro.
function chapaColor(jugador) {
  const chapa = nodo('span', 'parchis-chapa', NOMBRES[jugador])
  chapa.style.background = COLORES[jugador]
  return chapa
}

function punto(anillo, indice) {
  if (anillo === 68) {
    const lado = Math.floor(indice / 17)
    const avance = (indice % 17) / 17
    if (lado === 0) return [50 + avance * 380, 50]
    if (lado === 1) return [430, 50 + avance * 380]
    if (lado === 2) return [430 - avance * 380, 430]
    return [50, 430 - avance * 380]
  }
  const angulo = -Math.PI / 2 + indice * Math.PI * 2 / anillo
  return [240 + Math.cos(angulo) * 188, 240 + Math.sin(angulo) * 188]
}

function centroJugador(indice, colores) {
  if (colores === 4) return [[125, 125], [355, 125], [355, 355], [125, 355]][indice]
  const angulo = -Math.PI / 2 + indice * Math.PI * 2 / colores
  return [240 + Math.cos(angulo) * 115, 240 + Math.sin(angulo) * 115]
}

function fichaPunto(jugador, ficha, posicion, estado) {
  const centro = centroJugador(jugador, estado.colores)
  if (posicion < 0) return [centro[0] + (ficha % 2 ? 18 : -18), centro[1] + (ficha > 1 ? 18 : -18)]
  if (posicion < estado.anillo) {
    const base = punto(estado.anillo, (jugador * 17 + posicion) % estado.anillo)
    return [base[0] + (ficha % 2 ? 4 : -4), base[1] + (ficha > 1 ? 4 : -4)]
  }
  const entrada = punto(estado.anillo, (jugador * 17 + estado.anillo - 1) % estado.anillo)
  if (posicion >= estado.meta) {
    // Las llegadas de cada jugador quedan entre dos pasillos, sin tapar la meta central.
    const angulo = Math.atan2(entrada[1] - 240, entrada[0] - 240) + Math.PI / estado.colores
    const radio = 64 + 24 * ficha
    return [240 + Math.cos(angulo) * radio, 240 + Math.sin(angulo) * radio]
  }
  const proporcion = (posicion - estado.anillo + 1) / 8
  return [entrada[0] + (240 - entrada[0]) * proporcion, entrada[1] + (240 - entrada[1]) * proporcion]
}

function pintarTablero(contenedor, estado) {
  const tablero = svg('svg', { viewBox: '0 0 480 480', role: 'img', 'aria-label': 'Tablero de Parchís' })
  tablero.append(svg('rect', { x: 8, y: 8, width: 464, height: 464, rx: 30, fill: '#f7e7c7', stroke: '#c4a372', 'stroke-width': 5 }))
  for (let i = 0; i < estado.colores; i++) {
    const [x, y] = centroJugador(i, estado.colores)
    tablero.append(svg('circle', { cx: x, cy: y, r: estado.colores === 4 ? 55 : 36, fill: COLORES[i], opacity: '.2', stroke: COLORES[i], 'stroke-width': 4 }))
    // La casa lleva dibujada la forma del jugador: no se reconoce solo por el color.
    tablero.append(forma(i, x, y, estado.colores === 4 ? 5 : 3.3, '#5e4937', 2.5))
  }
  for (let i = 0; i < estado.anillo; i++) {
    const [x, y] = punto(estado.anillo, i)
    const segura = estado.reglas?.seguras !== false && [0, 7, 12].includes(i % 17)
    tablero.append(svg('circle', { cx: x, cy: y, r: estado.colores === 4 ? 9 : 6, fill: segura ? '#f5cb6b' : '#fffaf0', stroke: '#b9a784', 'stroke-width': 1.5 }))
  }
  for (let jugador = 0; jugador < estado.colores; jugador++) {
    for (let avance = 0; avance < 7; avance++) {
      const [x, y] = fichaPunto(jugador, 0, estado.anillo + avance, estado)
      tablero.append(svg('circle', { cx: x, cy: y, r: 8, fill: COLORES[jugador], opacity: '.45', stroke: '#fffaf0', 'stroke-width': 1 }))
      // El pasillo de cada jugador también lleva su forma.
      tablero.append(forma(jugador, x, y, 0.6, '#5e4937', 1.5))
    }
  }
  // Vincular las llegadas con META incluso si la primera en llegar es la ficha más alejada.
  estado.jugadores.forEach(({ fichas }, jugador) => {
    const ultima = fichas.lastIndexOf(estado.meta)
    if (ultima < 0) return
    const [x2, y2] = fichaPunto(jugador, ultima, estado.meta, estado)
    tablero.append(svg('line', { x1: 240, y1: 240, x2, y2, stroke: '#aa8154', 'stroke-width': 3 }))
  })
  tablero.append(svg('circle', { cx: 240, cy: 240, r: 32, fill: '#fff2ca', stroke: '#aa8154', 'stroke-width': 3 }))
  const meta = svg('text', { x: 240, y: 245, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 900, fill: '#5e4937' })
  meta.textContent = 'META'
  tablero.append(meta)
  const agrupadas = new Map()
  for (let jugador = 0; jugador < estado.jugadores.length; jugador++) {
    estado.jugadores[jugador].fichas.forEach((posicion, ficha) => {
      const clave = posicion < 0 ? `casa-${jugador}-${ficha}` : posicion < estado.anillo
        ? `casilla-${(jugador * 17 + posicion) % estado.anillo}` : `pasillo-${jugador}-${posicion}`
      if (!agrupadas.has(clave)) agrupadas.set(clave, [])
      agrupadas.get(clave).push({ jugador, ficha, posicion })
    })
  }
  for (const fichas of agrupadas.values()) {
    fichas.forEach(({ jugador, ficha, posicion }, indice) => {
      let [x, y] = fichaPunto(jugador, ficha, posicion, estado)
      if (fichas.length > 1 && posicion < estado.meta) {
        if (posicion < estado.anillo) [x, y] = punto(estado.anillo, (jugador * 17 + posicion) % estado.anillo)
        x += (indice - (fichas.length - 1) / 2) * 21
      }
      const propietario = estado.jugadores[jugador].nombre || 'Jugador ' + (jugador + 1)
      tablero.append(svg('circle', { cx: x, cy: y, r: 10, fill: COLORES[jugador], stroke: '#fff', 'stroke-width': 2,
        role: 'img', 'aria-label': `${propietario}, ficha ${ficha + 1}, ${FORMAS[jugador].nombre}` }))
      tablero.append(forma(jugador, x, y))
      const numero = svg('text', { x, y: y + 4, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 900, fill: '#142039' })
      numero.textContent = String(ficha + 1)
      tablero.append(numero)
    })
  }
  contenedor.replaceChildren(tablero)
}

export function montar(contenedor) {
  contenedor.classList.add('app-parchis')
  const escena = nodo('section', 'parchis-escena')
  const tablero = nodo('div', 'parchis-tablero')
  const panel = nodo('aside', 'parchis-panel')
  const etiqueta = nodo('p', 'parchis-etiqueta', 'EL TURNO ES DE')
  const turno = nodo('h3', 'parchis-turno')
  const dado = nodo('div', 'parchis-dado')
  const mensaje = nodo('p', 'parchis-mensaje')
  const jugadores = nodo('div', 'parchis-jugadores')
  panel.append(etiqueta, turno, dado, mensaje, jugadores)
  escena.append(tablero, panel)
  contenedor.replaceChildren(escena)
  let ultimoEstado
  let pendiente
  let temporizador
  let animando = false
  let animacion
  const cola = []
  function avanzar() {
    while (cola.length && !cola[0].pasos.length) cola.shift()
    const movimiento = cola[0]
    if (!movimiento) {
      animando = false
      if (pendiente) pintarTablero(tablero, pendiente)
      pendiente = undefined
      return
    }
    animacion.jugadores[movimiento.jugador].fichas[movimiento.ficha] = movimiento.pasos.shift()
    pintarTablero(tablero, animacion)
    temporizador = setTimeout(avanzar, 80)
  }
  return {
    evento(tipo, datos) {
      if (tipo === EV.PARCHIS_DADO) {
        dado.animate?.([{ transform: 'rotate(-18deg) scale(.8)' }, { transform: 'rotate(0) scale(1)' }], { duration: 450 })
        return
      }
      if (tipo !== EV.PARCHIS_MOVIMIENTO || !ultimoEstado ||
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
      const jugador = ultimoEstado.jugadores.findIndex(entrada => entrada.id === datos.jugadorId)
      if (jugador < 0 || !Array.isArray(datos.pasos)) return
      // Los movimientos hacen cola: antes, el premio de veinte casillas llegaba con la ficha aún andando
      // y se perdía (la ficha saltaba de golpe a su sitio).
      cola.push({ jugador, ficha: datos.ficha, pasos: [...datos.pasos] })
      if (animando) return
      animacion = structuredClone(ultimoEstado)
      animando = true
      avanzar()
    },
    actualizar(estado) {
      if (!estado) return
      if (animando) pendiente = estado
      else pintarTablero(tablero, estado)
      ultimoEstado = estado
      const activo = estado.jugadores[estado.turno]
      // El nombre va en blanco (el color del jugador no daba contraste: 2,7:1) junto a su ficha con forma.
      turno.replaceChildren(...(FORMAS[estado.turno] ? [marcaJugador(estado.turno), ' '] : []), activo?.nombre || 'Jugador',
        ...(FORMAS[estado.turno] ? [' ', chapaColor(estado.turno)] : []))
      dado.textContent = estado.dado ?? '🎲'
      mensaje.textContent = estado.ganador !== null ? `¡${estado.jugadores[estado.ganador]?.nombre || 'Jugador'} gana!`
        : estado.bono ? `Premio: avanza ${estado.bono}` : estado.fase === 'tirar' ? '¡Tira el dado!' : 'Elige una ficha'
      jugadores.replaceChildren(...estado.jugadores.map((jugador, i) => {
        const fila = nodo('div', 'parchis-jugador')
        // La fila de quien tiene el turno se marca con el color de sus fichas.
        fila.style.borderColor = i === estado.turno ? COLORES[i] : 'transparent'
        const marca = marcaJugador(i)
        const llegadas = jugador.fichas.filter(posicion => posicion === estado.meta).length
        fila.append(marca, nodo('span', 'parchis-nombre', `${jugador.avatar || '●'} ${jugador.nombre || 'Jugador'}`),
          chapaColor(i), nodo('strong', '', `${llegadas}/${jugador.fichas.length}`))
        return fila
      }))
    },
    desmontar() { clearTimeout(temporizador); contenedor.replaceChildren() },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('parchis-demo')
  const vista = montar(contenedor)
  vista.actualizar({ colores: 4, anillo: 68, meta: 75, turno: 0, fase: 'elegir', dado: 5, bono: 0, ganador: null,
    jugadores: [{ nombre: 'Jugador', avatar: '⭐', fichas: [0, -1, -1, -1] }, { nombre: 'Rival', avatar: '🤖', fichas: [-1, -1, -1, -1] }] })
  return { desmontar() { contenedor.classList.remove('parchis-demo'); vista.desmontar() } }
}
