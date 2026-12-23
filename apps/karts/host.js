const INTERPOLAR_MS = 100
const ANCHO = 880
const ALTO = 580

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

function trazarAnillo(ctx, puntos) {
  ctx.beginPath()
  ctx.moveTo(puntos[0].x, puntos[0].y)
  for (const { x, y } of puntos.slice(1)) ctx.lineTo(x, y)
  ctx.closePath()
}

function encuadrar(circuito, ancho, alto) {
  const xs = circuito.puntos.map(punto => punto.x)
  const ys = circuito.puntos.map(punto => punto.y)
  const izquierda = Math.min(...xs)
  const derecha = Math.max(...xs)
  const arriba = Math.min(...ys)
  const abajo = Math.max(...ys)
  const escala = Math.min(ancho / (derecha - izquierda + 134), alto / (abajo - arriba + 134))
  return [escala, 0, 0, escala, (ancho - escala * (izquierda + derecha)) / 2, (alto - escala * (arriba + abajo)) / 2]
}

function encuadrarCaja(circuito, ancho, alto) {
  const caja = circuito.elementos[0]
  const { x, y, angulo } = posicionEnPista(circuito, caja.distancia, caja.lateral)
  const escala = Math.min(ancho / 190, alto / 105)
  const a = escala * Math.cos(angulo)
  const c = escala * Math.sin(angulo)
  return [a, -c, c, a, ancho * .64 - a * x - c * y, alto / 2 + c * x - a * y]
}

function dibujarCircuito(ctx, circuito, enDemo) {
  const { puntos, elementos } = circuito
  const centro = puntos.reduce((suma, p) => ({ x: suma.x + p.x / puntos.length, y: suma.y + p.y / puntos.length }), { x: 0, y: 0 })
  ctx.lineJoin = 'round'
  trazarAnillo(ctx, puntos)
  ctx.fillStyle = '#81b38a'
  ctx.fill()
  for (const [color, anchoLinea, guion] of [
    ['#75bac3', 105, []], ['#f0d99e', 97, []], ['#1e4751', 85, []],
    ['#f8e9ca', 81, []], ['#d66c87', 81, [12, 12]],
    ['#344b63', 71, []], ['#9bb2bf', 1.4, [9, 13]],
  ]) {
    ctx.strokeStyle = color
    ctx.lineWidth = anchoLinea
    ctx.setLineDash(guion)
    ctx.stroke()
  }
  ctx.setLineDash([])
  // El paseo y sus referencias quedan dentro de la isla, nunca sobre la calzada.
  ctx.save()
  ctx.translate(centro.x, centro.y)
  ctx.fillStyle = '#e7cd99'
  ctx.beginPath()
  ctx.ellipse(0, 0, 95, 50, -.12, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#316969'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '800 31px system-ui, sans-serif'
  if (!enDemo) ctx.fillText('Costa mediterránea', 0, 0)
  for (const [x, y] of [[-126, -38], [126, 28], [-123, 40], [129, -35]]) {
    ctx.fillStyle = '#66564b'
    ctx.fillRect(x - 2, y, 4, 18)
    for (let hoja = 0; hoja < 5; hoja++) {
      ctx.fillStyle = hoja % 2 ? '#3d9870' : '#277866'
      ctx.beginPath()
      ctx.ellipse(x, y, 17, 4, hoja * Math.PI / 5, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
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
      if (enDemo) {
        ctx.strokeStyle = '#fff0bd'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.arc(0, 0, 17, 0, 2 * Math.PI)
        ctx.stroke()
      }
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

function dibujarKart(ctx, kart, numero, punto, desplazamiento = 0) {
  const { x, y, angulo } = punto
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angulo)
  if (desplazamiento) {
    ctx.strokeStyle = '#faffff'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(0, desplazamiento)
    ctx.stroke()
    ctx.translate(0, desplazamiento)
  }
  ctx.fillStyle = '#0b152aac'
  ctx.beginPath()
  ctx.ellipse(0, 4, 26, 13, 0, 0, 2 * Math.PI)
  ctx.fill()
  if (kart.aire) ctx.translate(0, -3)
  ctx.fillStyle = '#0a1424'
  for (const lado of [-1, 1]) {
    ctx.fillRect(-19, lado * 13 - 5, 12, 10)
    ctx.fillRect(9, lado * 13 - 5, 11, 10)
  }
  ctx.fillStyle = kart.color || '#f4b942'
  ctx.strokeStyle = '#fbf2da'
  ctx.lineWidth = 2.4
  ctx.beginPath()
  ctx.roundRect(-23, -12, 48, 24, [7, 12, 12, 7])
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#152c43'
  ctx.fillRect(12, -8, 6, 16)
  ctx.fillStyle = '#ffedb9'
  ctx.fillRect(-22, -9, 5, 5)
  ctx.fillRect(-22, 4, 5, 5)
  if (kart.turbo) {
    ctx.fillStyle = '#ffd45d'
    ctx.beginPath()
    ctx.moveTo(-23, -5)
    ctx.lineTo(-38, 0)
    ctx.lineTo(-23, 5)
    ctx.fill()
  }
  if (kart.escudo) {
    ctx.strokeStyle = '#b7fbff'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.ellipse(0, 0, 29, 21, 0, 0, Math.PI * 2)
    ctx.stroke()
  }
  if (numero !== null) {
    ctx.rotate(-angulo)
    ctx.fillStyle = '#102335'
    ctx.beginPath()
    ctx.arc(0, 0, 13, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#fff6db'
    ctx.font = '900 23px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(numero), 0, 0)
  }
  ctx.restore()
}

function crono(ms) {
  const segundos = Math.floor(ms / 1000)
  return Math.floor(segundos / 60) + ':' + String(segundos % 60).padStart(2, '0')
}

function montar2d(contenedor) {
  const enDemo = contenedor.classList.contains('karts-demo')
  const plato = nodo('section', 'karts-plato karts-plato-2d')
  const cabecera = nodo('header', 'karts-cabecera')
  const titulo = nodo('strong', 'karts-titulo', enDemo ? 'Pasa por la caja' : 'Karts')
  const subtitulo = nodo('span', 'karts-rotulo', 'Vista de pista')
  const reloj = nodo('span', 'karts-reloj')
  cabecera.append(titulo)
  if (!enDemo) cabecera.append(subtitulo, reloj)
  const escena = nodo('div', 'karts-escena')
  const mapa = nodo('figure', 'karts-mapa')
  const lienzo = nodo('canvas', 'karts-lienzo')
  lienzo.setAttribute('aria-label', enDemo ? 'Un kart se acerca a una caja' : 'Circuito y posición de los karts')
  const anuncio = nodo('div', 'karts-anuncio')
  mapa.append(lienzo)
  if (!enDemo) mapa.append(anuncio)
  const panel = nodo('aside', 'karts-panel')
  const marcador = nodo('h2', 'karts-posiciones', 'Clasificación')
  const lista = nodo('ol', 'karts-lista')
  const leyenda = nodo('p', 'karts-leyenda', '◇ Caja · ▰ Rampa · ● Charco')
  panel.append(marcador, lista, leyenda)
  escena.append(mapa)
  if (!enDemo) escena.append(panel)
  plato.append(cabecera, escena)
  contenedor.replaceChildren(plato)

  const ctx = lienzo.getContext('2d')
  const fondo = document.createElement('canvas')
  const fondoCtx = fondo.getContext('2d')
  let proyeccion
  let estado
  let clave
  let cuadro
  let desde
  let previos = new Map()
  const movimiento = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')

  function kartsEn(ahora) {
    const parte = movimiento?.matches ? 1 : Math.max(0, Math.min(1, (ahora - desde) / INTERPOLAR_MS))
    return estado.clasificacion.map(kart => {
      const anterior = previos.get(kart.id) ?? kart
      return {
        ...kart, distancia: anterior.distancia + (kart.distancia - anterior.distancia) * parte,
        lateral: anterior.lateral + (kart.lateral - anterior.lateral) * parte,
      }
    })
  }

  function dibujarFondo() {
    const ancho = mapa.clientWidth || ANCHO
    const alto = mapa.clientHeight || ALTO
    lienzo.width = fondo.width = ancho
    lienzo.height = fondo.height = alto
    const encuadre = enDemo ? encuadrarCaja : encuadrar
    proyeccion = encuadre(estado.circuito, ancho, alto)
    const agua = fondoCtx.createLinearGradient(0, 0, ancho, alto)
    agua.addColorStop(0, '#26778d')
    agua.addColorStop(1, '#164963')
    fondoCtx.fillStyle = agua
    fondoCtx.fillRect(0, 0, ancho, alto)
    fondoCtx.strokeStyle = '#a9e3e52c'
    fondoCtx.lineWidth = 2
    for (let y = 18; y < alto; y += 26) {
      for (let x = 12 + y % 31; x < ancho; x += 64) {
        fondoCtx.beginPath()
        fondoCtx.moveTo(x, y)
        fondoCtx.quadraticCurveTo(x + 9, y - 4, x + 19, y)
        fondoCtx.stroke()
      }
    }
    fondoCtx.setTransform(...proyeccion)
    dibujarCircuito(fondoCtx, estado.circuito, enDemo)
  }

  function pintar(ahora) {
    ctx.resetTransform()
    ctx.drawImage(fondo, 0, 0)
    ctx.setTransform(...proyeccion)
    for (const peligro of estado.peligros) {
      const { x, y } = posicionEnPista(estado.circuito, peligro.distancia, peligro.lateral)
      ctx.fillStyle = peligro.tipo === 'platano' ? '#ffd95b' : '#e5faff'
      ctx.beginPath()
      ctx.arc(x, y, 5, 0, 2 * Math.PI)
      ctx.fill()
    }
    const karts = kartsEn(ahora).sort((a, b) => (a.plaza ?? 0) - (b.plaza ?? 0))
    const puntos = karts.map(kart => posicionEnPista(estado.circuito, kart.distancia, kart.lateral))
    const cerca = puntos.length === 2 && Math.hypot(puntos[0].x - puntos[1].x, puntos[0].y - puntos[1].y) < 52
    let lado = 1
    if (cerca) {
      const { x, y, angulo } = puntos[0]
      const lateral = (puntos[1].y - y) * Math.cos(angulo) - (puntos[1].x - x) * Math.sin(angulo)
      if (lateral < 0) lado = -1
    }
    karts.forEach((kart, i) => {
      // Si coinciden, las líneas unen las dos fichas desplazadas a sus posiciones reales.
      const punto = cerca ? { ...puntos[i], angulo: puntos[0].angulo } : puntos[i]
      dibujarKart(ctx, kart, enDemo ? null : (kart.plaza ?? i) + 1, punto, cerca ? (i ? 24 : -24) * lado : 0)
    })
  }

  function avanzar(ahora) {
    pintar(ahora)
    cuadro = !movimiento?.matches && ahora - desde < INTERPOLAR_MS ? requestAnimationFrame(avanzar) : undefined
  }

  const observador = globalThis.ResizeObserver ? new ResizeObserver(() => {
    if (!estado || (mapa.clientWidth === lienzo.width && mapa.clientHeight === lienzo.height)) return
    dibujarFondo()
    pintar(performance.now())
  }) : null
  observador?.observe(mapa)

  return {
    actualizar(nuevo) {
      if (!nuevo?.circuito) return
      const ahora = performance.now()
      const cambiaCircuito = estado?.circuito.id !== nuevo.circuito.id
      previos = cambiaCircuito ? new Map() : new Map(kartsEn(ahora).map(kart => [kart.id, kart]))
      estado = nuevo
      desde = ahora
      if (cambiaCircuito) dibujarFondo()
      const seMueve = estado.clasificacion.some(kart => {
        const anterior = previos.get(kart.id)
        return anterior && (kart.distancia !== anterior.distancia || kart.lateral !== anterior.lateral)
      })
      if (!movimiento?.matches && seMueve) {
        if (cuadro === undefined) cuadro = requestAnimationFrame(avanzar)
      } else {
        if (cuadro !== undefined) cancelAnimationFrame(cuadro)
        cuadro = undefined
        pintar(ahora)
      }
      if (enDemo) return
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
      observador?.disconnect()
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
  const caja = tramos[2].inicio + tramos[2].largo * .58
  const elementos = [{ distancia: caja, tipo: 'caja', lateral: .1 }]
  const circuito = { id: 'demo-karts', ancho: ANCHO, alto: ALTO, longitud, puntos, tramos, elementos }
  vista.actualizar({
    circuito, peligros: [],
    clasificacion: [{ id: 'demo-kart', plaza: 0, color: '#ff6568', distancia: caja - 56, lateral: .1 }],
  })
  return { desmontar() {
    contenedor.classList.remove('karts-demo')
    vista.desmontar()
  } }
}
