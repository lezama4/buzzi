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

// ---- Geometría del tablero clásico ----
// Un brazo por color, de tres columnas y ocho filas, alrededor de la meta. Cada brazo aporta 17 casillas:
// la del extremo (el seguro por el que se entra al pasillo) y ocho a cada lado. Vale igual para la cruz
// de cuatro brazos y para la estrella de seis (cinco jugadores).
const CENTRO = 500
const FILAS = 8
const MEDIDAS = { 4: { ancho: 94, alto: 41, ficha: 19 }, 6: { ancho: 72, alto: 34.5, ficha: 16.5 } }
// La casilla 0 del servidor es la salida del amarillo, que en el tablero lleva el número 5.
const SALIDA = 5

function medidas(colores) {
  const { ancho, alto, ficha } = MEDIDAS[colores]
  // Distancia del centro a la base de los brazos: la meta es un polígono con un lado por color.
  const base = 1.5 * ancho / Math.tan(Math.PI / colores)
  return { ancho, alto, ficha, base, final: base + FILAS * alto }
}

// `lejos` se mide desde el centro por el eje del brazo y `lado`, a su derecha mirando hacia fuera del centro
// en el de abajo. Los brazos giran como se juega: en sentido contrario al reloj.
function enBrazo(colores, brazo, lejos, lado) {
  const giro = brazo * 2 * Math.PI / colores
  return [CENTRO + Math.sin(giro) * lejos + Math.cos(giro) * lado, CENTRO + Math.cos(giro) * lejos - Math.sin(giro) * lado]
}

function lugarCasilla(colores, casilla) {
  const { ancho, alto, final } = medidas(colores)
  const n = casilla + SALIDA + FILAS
  const brazo = Math.floor(n / 17) % colores
  const puesto = n % 17 - FILAS
  const fila = puesto ? Math.abs(puesto) - 1 : 0
  return { brazo, lejos: final - (fila + .5) * alto, lado: Math.sign(puesto) * ancho }
}

const lugarPasillo = (colores, jugador, paso) => {
  const { alto, final } = medidas(colores)
  return { brazo: jugador, lejos: final - (paso + 1.5) * alto, lado: 0 }
}

// La casa queda entre el brazo del jugador y el siguiente, junto a su salida.
function casa(colores, jugador) {
  const { ancho, base, final } = medidas(colores)
  const hueco = 7
  const cuadrada = colores === 4
  const giro = (jugador + .5) * 2 * Math.PI / colores
  const lejos = cuadrada ? (base + final) / 2 * Math.SQRT2 : Math.hypot(base, 1.5 * ancho) + (final - base) / Math.sqrt(3)
  const esquinas = [enBrazo(colores, jugador, base + hueco, 1.5 * ancho + hueco), enBrazo(colores, jugador, final, 1.5 * ancho + hueco)]
  if (cuadrada) esquinas.push(enBrazo(colores, jugador, final, final))
  const siguiente = (jugador + 1) % colores
  esquinas.push(enBrazo(colores, siguiente, final, -1.5 * ancho - hueco))
  if (cuadrada) esquinas.push(enBrazo(colores, siguiente, base + hueco, -1.5 * ancho - hueco))
  return { x: CENTRO + Math.sin(giro) * lejos, y: CENTRO + Math.cos(giro) * lejos, radio: (final - base) * (cuadrada ? .4 : .24), esquinas }
}

// Centro de una ficha. `puesto` y `total` reparten las que comparten casilla.
function fichaPunto(jugador, ficha, posicion, estado, puesto = 0, total = 1) {
  const { colores } = estado
  const { ancho, base, ficha: radio } = medidas(colores)
  if (posicion < 0) {
    const { x, y } = casa(colores, jugador)
    const paso = radio * (colores === 4 ? 2 : 1.3)
    return [x + (ficha % 2 ? paso : -paso), y + (ficha > 1 ? paso : -paso)]
  }
  if (posicion >= estado.meta) {
    // Las que han llegado se ponen en fila dentro del triángulo de su color.
    return enBrazo(colores, jugador, base * .8, (ficha - 1.5) * radio * 2.08)
  }
  const { brazo, lejos, lado } = posicion < estado.pasillo
    ? lugarCasilla(colores, (jugador * 17 + posicion) % estado.anillo) : lugarPasillo(colores, jugador, posicion - estado.pasillo)
  const separacion = Math.max(2 * radio + 1, ancho / 2)
  return enBrazo(colores, brazo, lejos, lado + (puesto - (total - 1) / 2) * separacion)
}

const lista = puntos => puntos.map(punto => punto.map(n => n.toFixed(1)).join(',')).join(' ')

function pintarCasilla(mesa, colores, { brazo, lejos, lado }, relleno) {
  const { ancho, alto } = medidas(colores)
  const [a, b] = [ancho / 2, alto / 2]
  const esquinas = [[-b, -a], [b, -a], [b, a], [-b, a]].map(([dl, dv]) => enBrazo(colores, brazo, lejos + dl, lado + dv))
  mesa.append(svg('polygon', { points: lista(esquinas), fill: relleno, stroke: LINEA, 'stroke-width': 2.5 }))
}

const LINEA = '#4a3b2c'

// La mesa no cambia durante la partida: se dibuja una vez y encima solo se mueven las fichas.
function dibujarMesa(estado) {
  const { colores, anillo } = estado
  const { ancho, base, final, ficha } = medidas(colores)
  const mesa = svg('g', { class: 'parchis-mesa' })
  if (colores === 4) {
    mesa.append(svg('rect', { x: 6, y: 6, width: 988, height: 988, rx: 34, fill: '#8a5a34' }),
      svg('rect', { x: 20, y: 20, width: 960, height: 960, rx: 22, fill: '#fdf6e6' }))
  } else {
    mesa.append(svg('circle', { cx: CENTRO, cy: CENTRO, r: 496, fill: '#8a5a34' }), svg('circle', { cx: CENTRO, cy: CENTRO, r: 484, fill: '#fdf6e6' }))
  }
  for (let color = 0; color < colores; color++) {
    const { x, y, radio, esquinas } = casa(colores, color)
    mesa.append(svg('polygon', { points: lista(esquinas), fill: COLORES[color], stroke: LINEA, 'stroke-width': 3, 'stroke-linejoin': 'round' }),
      svg('circle', { cx: x, cy: y, r: radio, fill: '#fdf6e6', stroke: LINEA, 'stroke-width': 3 }),
      forma(color, x, y, radio / 12.5, COLORES[color] + '66', 5))
    // La meta: un triángulo por color.
    mesa.append(svg('polygon', { points: lista([[CENTRO, CENTRO], enBrazo(colores, color, base, -1.5 * ancho), enBrazo(colores, color, base, 1.5 * ancho)]),
      fill: COLORES[color], stroke: LINEA, 'stroke-width': 3, 'stroke-linejoin': 'round', class: 'parchis-llegada' }))
  }
  for (let i = 0; i < anillo; i++) {
    const lugar = lugarCasilla(colores, i)
    const propia = i % 17 === 0
    const segura = estado.reglas?.seguras !== false && [0, 7, 12].includes(i % 17)
    pintarCasilla(mesa, colores, lugar, propia ? COLORES[i / 17] : '#fffdf7')
    const [x, y] = enBrazo(colores, lugar.brazo, lugar.lejos, lugar.lado)
    if (segura) mesa.append(svg('circle', { cx: x, cy: y, r: ficha * .92, fill: propia ? '#ffffff66' : '#d9d2c5', stroke: '#8d8069', 'stroke-width': 2, class: 'parchis-seguro' }))
    const numero = svg('text', { x: x.toFixed(1), y: (y + 6).toFixed(1), 'text-anchor': 'middle', 'font-size': 17, 'font-weight': 700, fill: '#5b4c3a' })
    numero.textContent = String((i + SALIDA - 1) % anillo + 1)
    mesa.append(numero)
  }
  for (let color = 0; color < colores; color++) {
    for (let paso = 0; paso < FILAS - 1; paso++) pintarCasilla(mesa, colores, lugarPasillo(colores, color, paso), COLORES[color])
  }
  return mesa
}

function pintarFicha(capa, jugador, ficha, [x, y], radio, propietario) {
  // Canto oscuro debajo: parece una ficha de verdad y se separa de su propia casilla de color.
  capa.append(svg('circle', { cx: x, cy: y + radio * .2, r: radio, fill: '#0b102066' }),
    svg('circle', { cx: x, cy: y, r: radio, fill: COLORES[jugador], stroke: '#1d1a26', 'stroke-width': 2.5,
      role: 'img', 'aria-label': `${propietario}, ficha ${ficha + 1}, ${FORMAS[jugador].nombre}` }),
    forma(jugador, x, y, radio / 11.5, '#fff', 2))
  const numero = svg('text', { x, y: y + radio * .36, 'text-anchor': 'middle', 'font-size': radio, 'font-weight': 900, fill: '#142039' })
  numero.textContent = String(ficha + 1)
  capa.append(numero)
}

function pintarTablero(contenedor, estado) {
  const clave = [estado.colores, estado.reglas?.seguras].join()
  let tablero = contenedor.children[0]
  if (contenedor.dataset.clave !== clave || !tablero) {
    contenedor.dataset.clave = clave
    tablero = svg('svg', { viewBox: '0 0 1000 1000', role: 'img', 'aria-label': 'Tablero de Parchís' })
    tablero.append(dibujarMesa(estado), svg('g', { class: 'parchis-fichas' }))
    contenedor.replaceChildren(tablero)
  }
  const capa = tablero.children[1]
  capa.replaceChildren()
  const { ficha: radio } = medidas(estado.colores)
  const agrupadas = new Map()
  estado.jugadores.forEach(({ fichas }, jugador) => fichas.forEach((posicion, ficha) => {
    const clave = posicion < 0 || posicion >= estado.meta ? `suelta-${jugador}-${ficha}` : posicion < estado.pasillo
      ? `casilla-${(jugador * 17 + posicion) % estado.anillo}` : `pasillo-${jugador}-${posicion}`
    if (!agrupadas.has(clave)) agrupadas.set(clave, [])
    agrupadas.get(clave).push({ jugador, ficha, posicion })
  }))
  for (const fichas of agrupadas.values()) {
    fichas.forEach(({ jugador, ficha, posicion }, puesto) => {
      const propietario = estado.jugadores[jugador].nombre || 'Jugador ' + (jugador + 1)
      pintarFicha(capa, jugador, ficha, fichaPunto(jugador, ficha, posicion, estado, puesto, fichas.length), radio, propietario)
    })
  }
}

const PUNTOS_DADO = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }
function pintarDado(contenedor, valor) {
  contenedor.setAttribute('role', 'img')
  contenedor.setAttribute('aria-label', valor ? 'Dado: ' + valor : 'Sin tirar')
  const cara = svg('svg', { viewBox: '0 0 60 60' })
  for (const i of PUNTOS_DADO[valor] ?? []) {
    cara.append(svg('circle', { cx: 14 + i % 3 * 16, cy: 14 + Math.floor(i / 3) * 16, r: 5.6, fill: valor === 1 ? '#c8323c' : '#22213a' }))
  }
  contenedor.replaceChildren(cara)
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
      pintarDado(dado, estado.dado)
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
  vista.actualizar({ colores: 4, anillo: 68, pasillo: 64, meta: 71, turno: 0, fase: 'elegir', dado: 5, bono: 0, ganador: null,
    jugadores: [{ nombre: 'Jugador', avatar: '⭐', fichas: [0, -1, -1, -1] }, { nombre: 'Rival', avatar: '🤖', fichas: [-1, -1, -1, -1] }] })
  return { desmontar() { contenedor.classList.remove('parchis-demo'); vista.desmontar() } }
}
