const SVG = 'http://www.w3.org/2000/svg'
const ANCHO = 1000 // unidades del dibujo de cada carril
const ESCALA_X = 100 // unidades de dibujo por unidad de cable
const ARO_X = 220 // el aro se queda quieto aquí y el cable pasa por él
const COLORES_TRAMO = ['#7ee081', '#ffc857', '#ff6b6b']

function elemento(tag, clase, texto = '') {
  const nodo = document.createElement(tag)
  if (clase) nodo.className = clase
  nodo.textContent = texto
  return nodo
}

function dibujo(tag, atributos = {}) {
  const nodo = document.createElementNS(SVG, tag)
  for (const [nombre, valor] of Object.entries(atributos)) nodo.setAttribute(nombre, valor)
  return nodo
}

// La misma curva suave que calcula el servidor entre dos puntos de control.
function altura(puntos, x) {
  const i = Math.min(Math.max(Math.floor(x), 0), puntos.length - 2)
  const mezcla = (1 - Math.cos(Math.min(Math.max(x - i, 0), 1) * Math.PI)) / 2
  return puntos[i] + (puntos[i + 1] - puntos[i]) * mezcla
}

function crearVista(contenedor) {
  const aviso = elemento('p', 'pulso-aviso')
  aviso.setAttribute('role', 'status')
  const pista = elemento('div', 'pulso-pista')
  const lista = elemento('ol', 'pulso-resultados')
  lista.hidden = true
  contenedor.replaceChildren(aviso, pista, lista)
  const carriles = new Map()
  let alto = 0

  // El cable se dibuja una sola vez por carril; después solo se desliza.
  function crearCarril(id, { cable, puntosTramo, holgura }) {
    // El aro llega a ±1 y el cable a ±0.8: con 2.2 de alto se aprovecha casi todo el carril.
    const escalaY = alto / 2.2
    const caja = elemento('div', 'pulso-carril')
    const nombre = elemento('strong', 'pulso-nombre')
    const marcador = elemento('span', 'pulso-marcador')
    const lienzo = dibujo('svg', { viewBox: '0 0 ' + ANCHO + ' ' + alto, 'aria-hidden': 'true' })
    const mundo = dibujo('g', { class: 'pulso-mundo' })
    const largo = cable.length - 1
    for (let inicio = 0; inicio < largo; inicio += puntosTramo) {
      const trazo = []
      for (let x = inicio; x <= inicio + puntosTramo + 1e-9; x += 0.125) {
        trazo.push((x * ESCALA_X).toFixed(1) + ',' + (alto / 2 + altura(cable, x) * escalaY).toFixed(1))
      }
      const color = COLORES_TRAMO[Math.min(inicio / puntosTramo, COLORES_TRAMO.length - 1)]
      mundo.append(dibujo('polyline', { points: trazo.join(' '), class: 'pulso-cable', stroke: color }))
    }
    const meta = dibujo('text', { x: largo * ESCALA_X + 20, y: alto / 2, class: 'pulso-meta' })
    meta.textContent = '🏁'
    mundo.append(meta)
    const aro = dibujo('g', { class: 'pulso-aro' })
    aro.append(dibujo('ellipse', { cx: ARO_X, cy: alto / 2, rx: 10, ry: holgura * escalaY }))
    const chispa = dibujo('text', { x: ARO_X + 22, y: alto / 2, class: 'pulso-chispa' })
    chispa.textContent = '⚡'
    aro.append(chispa)
    lienzo.append(mundo, aro)
    caja.append(nombre, marcador, lienzo)
    pista.append(caja)
    const carril = { caja, nombre, marcador, mundo, aro, escalaY }
    carriles.set(id, carril)
    return carril
  }

  return {
    actualizar(estado, mensaje) {
      const { fase, restante, aros, resultados, puntosTramo, cable } = estado
      const texto = mensaje ?? (fase === 'resultados' ? '¡Fin del cable!'
        : fase === 'preparacion' ? 'Preparados… ' + restante : '¡No toques el cable! Quedan ' + restante + ' s')
      if (aviso.textContent !== texto) aviso.textContent = texto
      pista.hidden = fase === 'resultados'
      lista.hidden = fase !== 'resultados'
      // Con más jugadores, carriles más bajitos para que quepan todos sin scroll.
      alto ||= Math.round(Math.min(200, 360 / Math.max(aros.length, 1)))
      const tramos = Math.round((cable.length - 1) / puntosTramo)
      for (const { jugadorId, nombre, avatar, color, x, y, toques, chispa, puesto } of aros) {
        const carril = carriles.get(jugadorId) ?? crearCarril(jugadorId, estado)
        carril.mundo.style.transform = 'translateX(' + (ARO_X - x * ESCALA_X).toFixed(1) + 'px)'
        carril.aro.style.transform = 'translateY(' + (y * carril.escalaY).toFixed(1) + 'px)'
        carril.caja.dataset.chispa = chispa
        if (color) carril.caja.style.setProperty('--color-jugador', color)
        carril.nombre.textContent = (avatar ? avatar + ' ' : '') + nombre
        const tramo = Math.min(Math.floor(x / puntosTramo) + 1, tramos)
        carril.marcador.textContent = puesto ? '🏁 Puesto ' + puesto : 'Tramo ' + tramo + '/' + tramos + ' · ⚡ ' + toques
      }
      lista.replaceChildren(...resultados.map(({ nombre, avatar, toques, tiempo, limpio, puntos }) => {
        const fila = elemento('li')
        const marca = tiempo === null ? 'No llegó' : tiempo.toFixed(1) + ' s'
        fila.append(elemento('span', '', (avatar ? avatar + ' ' : '') + nombre), elemento('span', '', marca),
          elemento('span', '', limpio ? '¡Sin tocar! ✨' : '⚡ ' + toques), elemento('strong', '', '+' + puntos + ' pts'))
        return fila
      }))
    },
    desmontar() {
      contenedor.replaceChildren()
    },
  }
}

export function montar(contenedor) {
  return crearVista(contenedor)
}

// Demostración: un aro que sigue bien el cable y otro que se despista y se lleva un chispazo.
export function demo(contenedor) {
  contenedor.classList.add('pulso-demo')
  const vista = crearVista(contenedor)
  const cable = [0, 0, 0.2, -0.1, 0.25, 0, -0.3, -0.05, 0.3, 0.1, -0.2]
  const jugadores = [{ jugadorId: 'a', nombre: 'Ana', avatar: '🦊', color: '#73b9ff' }, { jugadorId: 'b', nombre: 'Leo', avatar: '🐼', color: '#ffaf73' }]
  let t = 0
  const pintar = () => {
    t = (t + 0.1) % 9
    const chispa = t > 4 && t < 5
    vista.actualizar({
      fase: 'jugando', restante: 30, cable, puntosTramo: 10, holgura: 0.2, resultados: [],
      aros: jugadores.map((jugador, i) => {
        // Leo se queda parado un segundo tras tocar el cable.
        const x = i ? Math.min(t, 4) + Math.max(0, t - 5) : t
        return { ...jugador, x, y: altura(cable, x) + (i && chispa ? 0.25 : 0), toques: i && t > 4 ? 1 : 0, chispa: Boolean(i) && chispa, puesto: 0 }
      }),
    }, 'Sube y baja el aro: ¡no toques el cable!')
  }
  pintar()
  const intervalo = setInterval(pintar, 100)
  return {
    desmontar() {
      clearInterval(intervalo)
      contenedor.classList.remove('pulso-demo')
      vista.desmontar()
    },
  }
}
