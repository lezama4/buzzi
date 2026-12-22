const INTERPOLAR_MS = 100
const ANCHO = 880
const ALTO = 580
const LIMITES = [-1, 0, 1]

function nodo(tipo, clase, texto) {
  const pieza = document.createElement(tipo)
  pieza.className = clase
  if (texto !== undefined) pieza.textContent = texto
  return pieza
}

function rumbo(puntos, indice) {
  const anterior = puntos.at(indice - 1)
  const siguiente = puntos[(indice + 1) % puntos.length]
  return Math.atan2(siguiente.y - anterior.y, siguiente.x - anterior.x)
}

export function posicionEnPista(circuito, distancia, lateral = 0) {
  const local = (distancia % circuito.longitud + circuito.longitud) % circuito.longitud
  const indice = circuito.tramos.findIndex(({ inicio, largo }) => local < inicio + largo)
  const tramo = circuito.tramos[indice]
  const origen = circuito.puntos[indice]
  const siguiente = circuito.puntos[(indice + 1) % circuito.puntos.length]
  const fraccion = (local - tramo.inicio) / tramo.largo
  const dx = siguiente.x - origen.x
  const dy = siguiente.y - origen.y
  const rumboInicial = rumbo(circuito.puntos, indice)
  const giro = rumbo(circuito.puntos, (indice + 1) % circuito.puntos.length) - rumboInicial
  const angulo = rumboInicial + Math.atan2(Math.sin(giro), Math.cos(giro)) * fraccion
  return {
    x: origen.x + dx * fraccion + Math.sin(angulo) * lateral * 21,
    y: origen.y + dy * fraccion - Math.cos(angulo) * lateral * 21,
    angulo,
  }
}

function dibujarCircuito(ctx, circuito) {
  const { ancho, alto, puntos, elementos } = circuito
  ctx.fillStyle = '#16413d'
  ctx.fillRect(0, 0, ancho, alto)
  for (let x = 20; x < ancho; x += 38) {
    for (let y = 16; y < alto; y += 33) {
      ctx.fillStyle = (x + y) % 4 < 2 ? '#225048' : '#1a4842'
      ctx.fillRect(x, y, 4, 3)
    }
  }

  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(puntos[0].x, puntos[0].y)
  for (const { x, y } of puntos.slice(1)) ctx.lineTo(x, y)
  ctx.closePath()
  for (const [color, anchoLinea, guion] of [
    ['#0b292b', 87, []], ['#f3d9b3', 77, []], ['#c95751', 77, [12, 12]],
    ['#213842', 66, []], ['#758e97', 1.7, [10, 12]],
  ]) {
    ctx.strokeStyle = color
    ctx.lineWidth = anchoLinea
    ctx.setLineDash(guion)
    ctx.stroke()
  }
  ctx.setLineDash([])
  const salida = posicionEnPista(circuito, 0)
  ctx.save()
  ctx.translate(salida.x, salida.y)
  ctx.rotate(salida.angulo)
  for (let fila = 0; fila < 10; fila++) {
    for (let columna = 0; columna < 2; columna++) {
      ctx.fillStyle = (fila + columna) % 2 ? '#091828' : '#edf9f7'
      ctx.fillRect(columna * 6 - 6, fila * 6 - 30, 6, 6)
    }
  }
  ctx.restore()

  for (const elemento of elementos) {
    const { x, y, angulo } = posicionEnPista(circuito, elemento.distancia, elemento.lateral)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angulo)
    if (elemento.tipo === 'charco') {
      ctx.fillStyle = '#205a81'
      ctx.beginPath()
      ctx.ellipse(0, 0, 13, 8, 0, 0, 2 * Math.PI)
      ctx.fill()
      ctx.fillStyle = '#739dc2'
      ctx.fillRect(-6, -2, 8, 2)
    } else if (elemento.tipo === 'rampa') {
      ctx.fillStyle = '#f2b964'
      ctx.fillRect(-9, -9, 18, 18)
      ctx.fillStyle = '#623e30'
      ctx.fillRect(-4, -9, 2, 18)
      ctx.fillRect(3, -9, 2, 18)
    } else {
      ctx.rotate(Math.PI / 4)
      ctx.fillStyle = '#6edef1'
      ctx.fillRect(-8, -8, 16, 16)
      ctx.fillStyle = '#2089a9'
      ctx.fillRect(-5, -5, 10, 10)
      ctx.fillStyle = '#eaffff'
      ctx.fillRect(-3, -3, 6, 6)
    }
    ctx.restore()
  }
}

function dibujarKart(ctx, circuito, kart, indice) {
  const { x, y, angulo } = posicionEnPista(circuito, kart.distancia, kart.lateral)
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angulo)
  ctx.fillStyle = '#0b152a95'
  ctx.fillRect(-13, -7, 26, 18)
  if (kart.aire) ctx.translate(0, -4)
  ctx.fillStyle = '#0a1424'
  for (const lado of [-1, 1]) {
    ctx.fillRect(-10, lado * 7 - 3, 7, 6)
    ctx.fillRect(4, lado * 7 - 3, 7, 6)
  }
  ctx.fillStyle = kart.color
  ctx.fillRect(-12, -6, 23, 12)
  ctx.fillRect(9, -4, 6, 8)
  ctx.fillStyle = '#f5ffff'
  ctx.fillRect(-3, -3, 6, 6)
  if (kart.escudo) {
    ctx.strokeStyle = '#b7fbff'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.ellipse(0, 0, 16, 12, 0, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
  ctx.fillStyle = '#102335'
  ctx.fillRect(x - 7, y - 22, 14, 14)
  ctx.fillStyle = '#e8ffff'
  ctx.font = 'bold 12px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(String((kart.plaza ?? indice) + 1), x, y - 11)
}

function crono(ms) {
  const segundos = Math.floor(ms / 1000)
  return Math.floor(segundos / 60) + ':' + String(segundos % 60).padStart(2, '0')
}

function montar2d(contenedor) {
  const plato = nodo('section', 'karts-plato')
  const cabecera = nodo('header', 'karts-cabecera')
  const titulo = nodo('strong', 'karts-titulo', 'Karts')
  const subtitulo = nodo('span', 'karts-rotulo', 'Vista cenital 2D')
  const reloj = nodo('span', 'karts-reloj')
  cabecera.append(titulo, subtitulo, reloj)
  const escena = nodo('div', 'karts-escena')
  const mapa = nodo('figure', 'karts-mapa')
  const lienzo = nodo('canvas', 'karts-lienzo')
  lienzo.width = ANCHO
  lienzo.height = ALTO
  lienzo.setAttribute('aria-label', 'Circuito y posición de los karts')
  const anuncio = nodo('div', 'karts-anuncio')
  mapa.append(lienzo, anuncio)
  const panel = nodo('aside', 'karts-panel')
  const marcador = nodo('h2', 'karts-posiciones', 'POSICIONES')
  const lista = nodo('ol', 'karts-lista')
  const leyenda = nodo('p', 'karts-leyenda', '◇ Caja · ▰ Rampa · ● Charco')
  panel.append(marcador, lista, leyenda)
  escena.append(mapa, panel)
  plato.append(cabecera, escena)
  contenedor.replaceChildren(plato)

  const ctx = lienzo.getContext('2d')
  const fondo = document.createElement('canvas')
  fondo.width = ANCHO
  fondo.height = ALTO
  let estado
  let clave
  let cuadro
  let desde
  let previos = new Map()
  const reducir = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  function kartsEn(ahora) {
    const parte = reducir ? 1 : Math.max(0, Math.min(1, (ahora - desde) / INTERPOLAR_MS))
    return estado.clasificacion.map(kart => {
      const anterior = previos.get(kart.id) ?? kart
      return {
        ...kart, distancia: anterior.distancia + (kart.distancia - anterior.distancia) * parte,
        lateral: anterior.lateral + (kart.lateral - anterior.lateral) * parte,
      }
    })
  }

  function pintar(ahora) {
    ctx.drawImage(fondo, 0, 0)
    for (const peligro of estado.peligros) {
      const { x, y } = posicionEnPista(estado.circuito, peligro.distancia, peligro.lateral)
      ctx.fillStyle = peligro.tipo === 'platano' ? '#ffd95b' : '#e5faff'
      ctx.beginPath()
      ctx.arc(x, y, 5, 0, 2 * Math.PI)
      ctx.fill()
    }
    kartsEn(ahora).forEach((kart, indice) => dibujarKart(ctx, estado.circuito, kart, indice))
    cuadro = !reducir && ahora - desde < INTERPOLAR_MS ? requestAnimationFrame(pintar) : undefined
  }

  return {
    actualizar(nuevo) {
      if (!nuevo?.circuito) return
      const ahora = performance.now()
      if (!estado || estado.circuito.id !== nuevo.circuito.id) {
        dibujarCircuito(fondo.getContext('2d'), nuevo.circuito)
        previos.clear()
      } else previos = new Map(kartsEn(ahora).map(kart => [kart.id, kart]))
      estado = nuevo
      desde = ahora
      if (cuadro === undefined) cuadro = requestAnimationFrame(pintar)
      reloj.textContent = crono(estado.cronometro)
      anuncio.hidden = estado.etapa === 'carrera'
      anuncio.textContent = estado.etapa === 'salida' ? String(estado.salida) : '¡META!'
      const posiciones = estado.clasificacion.map(({ id, vuelta, llegada }) => [id, vuelta, llegada])
      const siguienteClave = JSON.stringify([posiciones, estado.resultados, estado.etapa, estado.vueltas])
      if (siguienteClave === clave) return
      clave = siguienteClave
      lista.replaceChildren(...estado.clasificacion.map((kart, i) => {
        const fila = nodo('li', 'karts-fila')
        const puesto = estado.resultados.find(resultado => resultado.jugadorId === kart.id)?.puesto ?? i + 1
        const meta = kart.llegada != null ? ' · Meta' : estado.etapa === 'meta' ? ' · Sin meta' : ''
        const vuelta = 'Vuelta ' + kart.vuelta + '/' + estado.vueltas + meta
        const plaza = Number.isInteger(kart.plaza) ? 'Plaza ' + (kart.plaza + 1) + ' · ' : ''
        fila.append(nodo('strong', 'karts-puesto', 'Puesto ' + puesto + 'º'),
          nodo('span', 'karts-nombre', plaza + (kart.avatar || '●') + ' ' + kart.nombre),
          nodo('small', 'karts-vuelta', vuelta))
        fila.style.borderLeftColor = kart.color
        return fila
      }))
    },
    desmontar() {
      if (cuadro !== undefined) cancelAnimationFrame(cuadro)
      contenedor.replaceChildren()
    },
  }
}

// Vista 3D con selector de calidad y caída a 2D (core/cliente/comun/carreras-vista.js). En Node
// (pruebas) solo existe la vista 2D. Si el módulo no carga, se queda la 2D: la partida no se corta.
export function montar(contenedor, api) {
  if (typeof window === 'undefined') return montar2d(contenedor, api)
  let vista
  let ultimo
  let cerrado = false
  import('/core/cliente/comun/carreras-vista.js').then((comun) => {
    if (cerrado) return
    vista = comun.montarCarrera(contenedor, api, {
      nombre: 'Karts', montar2d,
      cargar3d: () => import('/apps/karts/escena3d.js').then(modulo =>
        (caja, apiJuego, calidad, alPerder) => modulo.default(caja, apiJuego, calidad, alPerder, posicionEnPista)),
    })
    if (ultimo) vista.actualizar(ultimo)
  }).catch(() => {
    if (cerrado) return
    vista = montar2d(contenedor, api)
    if (ultimo) vista.actualizar(ultimo)
  })
  return {
    actualizar(estado) { ultimo = estado; vista?.actualizar(estado) },
    evento(tipo, datos) { vista?.evento?.(tipo, datos) },
    desmontar() { cerrado = true; vista?.desmontar() },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('karts-demo')
  const vista = montar2d(contenedor)
  const puntos = [
    { x: 700, y: 300 }, { x: 620, y: 440 }, { x: 415, y: 480 }, { x: 220, y: 420 },
    { x: 155, y: 290 }, { x: 235, y: 150 }, { x: 445, y: 110 }, { x: 640, y: 160 },
  ]
  let longitud = 0
  const tramos = puntos.map(({ x, y }, i) => {
    const siguiente = puntos[(i + 1) % puntos.length]
    const largo = Math.hypot(siguiente.x - x, siguiente.y - y)
    const tramo = { inicio: longitud, largo }
    longitud += largo
    return tramo
  })
  const elementos = tramos.slice(0, 6).map(({ inicio, largo }, i) => ({
    distancia: inicio + largo * .53, tipo: ['caja', 'rampa', 'charco'][i % 3], lateral: LIMITES[i % 3],
  }))
  const circuito = { id: 'demo-karts', ancho: ANCHO, alto: ALTO, longitud, puntos, tramos, elementos }
  let reloj = 0
  const avanzar = () => {
    reloj += 100
    vista.actualizar({
      circuito, etapa: reloj < 1000 ? 'salida' : 'carrera', salida: 1, cronometro: Math.max(0, reloj - 1000),
      vueltas: 3, peligros: [], resultados: [],
      clasificacion: ['#ffbd68', '#8eeedb'].map((color, i) => ({
        id: 'demo-' + i, nombre: i ? 'Luna' : 'Sol', color, distancia: Math.max(0, reloj - 1000) * (.07 - i * .007),
        lateral: i ? -.65 : .55, llegada: null, vuelta: 1,
      })),
    })
  }
  avanzar()
  const ciclo = setInterval(avanzar, 100)
  return { desmontar() {
    clearInterval(ciclo)
    contenedor.classList.remove('karts-demo')
    vista.desmontar()
  } }
}
