import { ACCION } from '../../core/compartido/eventos.js'

const SVG = 'http://www.w3.org/2000/svg'
const ICONOS = { globos: '🎈', diana: '🎯', camellos: '🐪' }
const COLORES = ['#fa826a', '#8dd8f5', '#ffcf70', '#a8eab9', '#d2adff']
const RANGO = Math.PI * 2
const aSvg = x => 50 + x * 50
const MELODIA_FERIA = [67, 72, 76, 79, 76, 74, 69, 74, 77, 81, 77, 74, 71, 74, 79, 83, 81, 77, 76, 72, 69, 67, 72, 0]
const BAJOS_FERIA = [48, 55, 50, 57, 55, 50, 48, 55]
const PULSO_FERIA = .18

export function crearAudioFeria(salidaAudio) {
  const activos = new Map()
  let salida
  let etapa
  let proximaFrase = 0
  let jugadas = new Map()

  function liberar(tono) {
    const ganancia = activos.get(tono)
    if (!ganancia) return
    activos.delete(tono)
    tono.onended = null
    tono.disconnect()
    ganancia.disconnect()
  }

  function detener() {
    for (const tono of activos.keys()) {
      tono.stop()
      liberar(tono)
    }
    proximaFrase = 0
  }

  function tocar(nota, inicio, duracion, volumen, tipo = 'triangle') {
    if (!salida || !nota) return
    const contexto = salida.context
    const tono = contexto.createOscillator()
    const ganancia = contexto.createGain()
    tono.type = tipo
    tono.frequency.value = 440 * 2 ** ((nota - 69) / 12)
    ganancia.gain.setValueAtTime(0.001, inicio)
    ganancia.gain.exponentialRampToValueAtTime(volumen, inicio + .012)
    ganancia.gain.exponentialRampToValueAtTime(0.001, inicio + duracion)
    tono.connect(ganancia).connect(salida)
    activos.set(tono, ganancia)
    tono.onended = () => liberar(tono)
    tono.start(inicio)
    tono.stop(inicio + duracion)
  }

  function sincronizar() {
    const actual = salidaAudio?.() ?? null
    if (actual !== salida) {
      detener()
      salida = actual
    }
    if (!salida || etapa !== 'feria') return
    const ahora = salida.context.currentTime
    if (ahora < proximaFrase) return
    const inicio = ahora + .025
    // Motivo propio en compás ternario, a volumen de fondo.
    MELODIA_FERIA.forEach((nota, i) => tocar(nota, inicio + i * PULSO_FERIA, .135, .033))
    BAJOS_FERIA.forEach((nota, i) => tocar(nota, inicio + i * 3 * PULSO_FERIA, .16, .025, 'sine'))
    proximaFrase = inicio + MELODIA_FERIA.length * PULSO_FERIA + .72
  }

  function efecto(notas, espera = 0, tipo) {
    if (!salida) return
    const inicio = salida.context.currentTime + .015 + espera
    notas.forEach((nota, i) => tocar(nota, inicio + i * .075, .095, .065, tipo))
  }

  return {
    sincronizar,
    actualizar(estado) {
      const anterior = etapa
      etapa = estado.etapa
      if (anterior === 'feria' && etapa !== 'feria') detener()
      sincronizar()
      const nuevas = new Map((estado.jugadores ?? []).map(jugador => [jugador.id, jugador]))
      // La primera instantánea, también tras reconectar, no reproduce tiros pasados.
      for (const [id, jugador] of nuevas) {
        const previa = jugadas.get(id)
        if (!previa) continue
        if (etapa === 'camellos' && jugador.rodando && jugador.disparos > previa.disparos) efecto([49, 45], 0, 'sine')
        const tiro = jugador.ultimo
        if (!tiro || tiro.disparo === undefined || tiro.disparo === previa.ultimo?.disparo || tiro.x === null) continue
        if (estado.atraccion === 'globos' && tiro.puntos > 0) efecto([88, 75])
        else if (tiro.puntos > 0 || tiro.valor > 0) efecto([72, 79])
        else efecto([52], 0, 'sine')
      }
      jugadas = nuevas
      if (etapa === 'tickets' && anterior && anterior !== 'tickets') efecto([72, 76, 79, 84], .24)
    },
    desmontar() {
      detener()
      salida = null
      etapa = null
      jugadas.clear()
    },
  }
}

function nodo(tipo, clase, texto) {
  const pieza = document.createElement(tipo)
  pieza.className = clase
  if (texto !== undefined) pieza.textContent = texto
  return pieza
}

function figura(tipo, atributos, texto) {
  const pieza = document.createElementNS(SVG, tipo)
  for (const [clave, valor] of Object.entries(atributos)) pieza.setAttribute(clave, valor)
  if (texto !== undefined) pieza.textContent = texto
  return pieza
}

function boton(texto, accion) {
  const pieza = nodo('button', 'barracas-boton', texto)
  pieza.type = 'button'
  pieza.addEventListener('click', accion)
  return pieza
}

function anillo(piso, techo, desde, hasta, fill) {
  const punto = (r, t) => [50 + Math.cos(t) * r, 50 + Math.sin(t) * r].join(' ')
  const d = 'M ' + punto(techo, desde) + ' A ' + techo + ' ' + techo + ' 0 0 1 ' + punto(techo, hasta) +
    ' L ' + punto(piso, hasta) + (piso ? ' A ' + piso + ' ' + piso + ' 0 0 0 ' + punto(piso, desde) : '') + ' Z'
  return figura('path', { d, fill })
}

function dibujarDiana(diana, cifrasTele = false) {
  const grupos = []
  for (const [i, valor] of diana.sectores.entries()) {
    const ancho = RANGO / diana.sectores.length
    const desde = diana.giro + i * ancho
    const hasta = desde + ancho
    const centro = desde + ancho / 2
    const tono = i % 2 ? '#f5e5c1' : '#253c5c'
    const premio = i % 2 ? '#c65868' : '#3f987c'
    grupos.push(anillo(0, 46.5, desde, hasta, tono),
      anillo(24, 28.5, desde, hasta, premio), anillo(42, 46.5, desde, hasta, premio),
      figura('text', { x: 50 + Math.cos(centro) * 35, y: 50 + Math.sin(centro) * 35,
        fill: i % 2 ? '#102236' : '#fff1db', 'text-anchor': 'middle', 'dominant-baseline': 'central',
        'font-size': 6, 'font-weight': 750,
        ...(cifrasTele && String(valor).length > 1 ? { textLength: 10, lengthAdjust: 'spacingAndGlyphs' } : {}) }, valor))
  }
  grupos.push(figura('circle', { cx: 50, cy: 50, r: 7.5, fill: '#3e9877' }),
    figura('circle', { cx: 50, cy: 50, r: 4, fill: '#ef8280' }))
  return grupos
}

export function crearTablero(marquesina = false, cifrasTele = false) {
  const svg = figura('svg', { viewBox: '0 0 100 100', class: 'barracas-tablero', 'aria-hidden': 'true',
    ...(cifrasTele ? { 'data-cifras-tele': 'true' } : {}) })
  const base = figura('g', {})
  const marcas = figura('g', {})
  svg.append(base, marcas)
  let anterior
  let anterioresMarcas
  let globos
  return {
    svg,
    actualizar(disposicion, { rotos = [], ultimo, mira, rodando = false } = {}) {
      if (!disposicion) return
      const clave = JSON.stringify(disposicion)
      const claveMarcas = JSON.stringify([rotos, ultimo, mira, rodando])
      if (clave === anterior && claveMarcas === anterioresMarcas) return
      if (clave !== anterior) {
        anterior = clave
        globos = new Map()
        const fondo = figura('rect', { width: 100, height: 100, rx: 5, fill: '#122743' })
        let elementos
        if (disposicion.tipo === 'diana') elementos = dibujarDiana(disposicion, cifrasTele)
        else if (disposicion.tipo === 'globos') {
          elementos = disposicion.globos.map(globo => {
            const grupo = figura('g', {})
            const x = aSvg(globo.x)
            const y = aSvg(globo.y)
            grupo.append(figura('path', { d: 'M ' + x + ' ' + y + ' v 12', stroke: '#cde4e4' }),
              figura('circle', { cx: x, cy: y, r: globo.radio * 50, fill: COLORES[globo.puntos / 10 - 1] }),
              figura('text', { x, y, 'dominant-baseline': 'central', 'text-anchor': 'middle', 'font-size': 7,
                fill: '#142139', 'font-weight': 750,
                ...(cifrasTele ? { textLength: globo.radio * 100 * .64, lengthAdjust: 'spacingAndGlyphs' } : {}) }, globo.puntos))
            globos.set(globo.id, grupo)
            return grupo
          })
        } else {
          elementos = disposicion.agujeros.flatMap(hoyo => {
            const x = aSvg(hoyo.x)
            const y = 100 - hoyo.fuerza * 100
            const boca = { cx: x, cy: y, rx: hoyo.radio * 50, ry: hoyo.radio * 100 }
            const fila = [figura('ellipse', { ...boca, fill: COLORES[hoyo.valor] })]
            if (marquesina) {
              fila.unshift(figura('ellipse', { ...boca, cy: y + .8, fill: '#080f25', stroke: '#ffc85e', 'stroke-width': 1.2 }))
              fila.push(figura('ellipse', { ...boca, ry: hoyo.radio * 82, fill: '#122743' }))
            }
            return [...fila,
              figura('text', { x, y, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': marquesina ? 8.2 : 7,
                fill: marquesina ? '#fff7dc' : '#142139', 'font-weight': 750 }, '+' + hoyo.valor)]
          })
        }
        base.replaceChildren(fondo, ...elementos)
      }
      anterioresMarcas = claveMarcas

      for (const [id, globo] of globos) globo.setAttribute('opacity', rotos.includes(id) ? '.19' : '1')
      const resultado = Number.isFinite(ultimo?.x) ? figura('circle', {
        cx: aSvg(ultimo.x), cy: Number.isFinite(ultimo.y) ? aSvg(ultimo.y) : 100 - ultimo.fuerza * 100,
        r: marquesina ? 4.9 : 2.4, fill: marquesina ? 'none' : '#fff',
        stroke: marquesina ? '#fff' : '#141729', 'stroke-width': 1,
      }) : null
      const cursor = mira ? figura('g', { stroke: '#fff', 'stroke-width': 1.3, fill: 'none' }) : null
      if (cursor) {
        const x = aSvg(mira.x)
        const y = aSvg(mira.y)
        cursor.append(figura('circle', { cx: x, cy: y, r: 4.5 }),
          figura('path', { d: 'M ' + (x - 7) + ' ' + y + ' h 14 M ' + x + ' ' + (y - 7) + ' v 14' }))
      }
      const bola = rodando ? figura('circle', { class: 'barracas-bola-rodando', cx: 50, cy: 92, r: 3, fill: '#fff' }) : null
      marcas.replaceChildren(...[resultado, cursor, bola].filter(Boolean))
    },
  }
}

function resumenTickets(visitantes) {
  return visitantes.map(({ nombre, tickets }) => nombre + ' ' + tickets).join(' · ')
}

function montarFeria(estado, api, motor) {
  const panel = nodo('section', 'barracas-feria')
  const paseo = motor ? nodo('div', 'barracas-paseo') : null
  if (paseo) panel.append(paseo)
  const vista3d = motor?.recinto(estado, paseo)
  const tarjetas = nodo('div', 'barracas-posters')
  const anteriores = boton('← Anterior', () => api.enviarAccion(ACCION.MENU_MOVER, { dx: -1 }))
  const siguientes = boton('Siguiente →', () => api.enviarAccion(ACCION.MENU_MOVER, { dx: 1 }))
  const entrar = boton('Jugar esta atracción', () => api.enviarAccion(ACCION.MENU_OK))
  const controles = nodo('div', 'barracas-controles-feria')
  const visita = nodo('p', 'barracas-cuenta barracas-visita')
  panel.append(tarjetas, controles, visita)
  controles.append(anteriores, entrar, siguientes)
  const tarjetasPorId = new Map()
  for (const atraccion of estado.atracciones) {
    const tarjeta = nodo('article', 'barracas-poster')
    tarjeta.append(nodo('span', 'barracas-gran-icono', atraccion.icono), nodo('strong', 'barracas-cartel', atraccion.nombre))
    tarjetasPorId.set(atraccion.id, tarjeta)
    tarjetas.append(tarjeta)
  }
  panel.addEventListener('keydown', evento => {
    if (!['ArrowLeft', 'ArrowRight'].includes(evento.key) || evento.repeat) return
    evento.preventDefault()
    api.enviarAccion(ACCION.MENU_MOVER, { dx: evento.key === 'ArrowLeft' ? -1 : 1 })
  })
  return { panel, actualizar(dato) {
    vista3d?.actualizar(dato)
    for (const [id, tarjeta] of tarjetasPorId) tarjeta.dataset.elegida = dato.seleccion === id
    const elegida = dato.atracciones.find(({ id }) => id === dato.seleccion)
    entrar.textContent = (elegida?.id === 'tombola' ? 'Ir a ' : 'Jugar · ') + (elegida?.nombre ?? '')
    visita.textContent = dato.visitantes?.length ? 'Tickets: ' + resumenTickets(dato.visitantes) : ''
  } }
}

function colorJugador(api, jugador, indice) {
  return api.atriles?.get(jugador.id)?.style.getPropertyValue('--color-jugador') || COLORES[indice % COLORES.length]
}

function montarDardos(estado, api, motor, cifrasTele) {
  const panel = nodo('section', 'barracas-puestos')
  const huecos = new Map()
  const puestos = new Map(estado.jugadores.map((jugador, i) => {
    const puesto = nodo('article', 'barracas-puesto')
    if (motor) puesto.style.setProperty('--tono', colorJugador(api, jugador, i))
    const tablero = crearTablero(false, cifrasTele)
    const cuenta = nodo('p', 'barracas-cuenta')
    // Con 3D el hueco vacío es donde el lienzo pinta el tablero.
    const hueco = motor ? nodo('div', 'barracas-tablero3d') : tablero.svg
    huecos.set(jugador.id, hueco)
    puesto.append(nodo('strong', 'barracas-jugador', (jugador.avatar || '●') + ' ' + jugador.nombre), hueco, cuenta)
    panel.append(puesto)
    return [jugador.id, { tablero, cuenta }]
  }))
  const vista3d = motor?.dardos(huecos, estado)
  return { panel, actualizar(dato) {
    vista3d?.actualizar(dato)
    for (const jugador of dato.jugadores) {
      const puesto = puestos.get(jugador.id)
      if (!vista3d) puesto.tablero.actualizar(dato.disposicion, jugador)
      const reloj = jugador.disparos < 3 ? ' · ' + jugador.segundos + ' s' : ''
      puesto.cuenta.textContent = jugador.puntos + ' pts · ' + jugador.disparos + '/3' + reloj
    }
  } }
}

function montarCamellos(estado, api, motor) {
  const panel = nodo('section', 'barracas-carrera')
  const tablero = crearTablero(Boolean(motor))
  tablero.actualizar(estado.disposicion)
  const circuito = nodo('div', 'barracas-calles')
  circuito.dataset.plazas = String(estado.jugadores.length)
  const caseta = nodo('div', 'barracas-caseta-camellos')
  const titulo = nodo('div', 'barracas-caseta-titulo', motor
    ? `Meta: ${estado.disposicion.meta} pasos` : 'Carrera de camellos')
  caseta.append(titulo, circuito)
  if (motor) {
    const puntos = nodo('section', 'barracas-agujeros')
    puntos.append(nodo('strong', '', 'Pasos por bola'), tablero.svg)
    panel.append(caseta, puntos)
  } else panel.append(tablero.svg, caseta)
  const calles = new Map(estado.jugadores.map((jugador, i) => {
    const zona = nodo('div', 'barracas-calle')
    zona.dataset.plaza = String(i)
    const avance = nodo('div', 'barracas-avance')
    const camello = nodo('span', 'barracas-camello')
    camello.setAttribute('aria-hidden', 'true')
    for (const pieza of ['cuerpo', 'joroba', 'cuello', 'cabeza', 'pata-delantera', 'pata-trasera']) {
      camello.append(nodo('i', 'barracas-camello-' + pieza))
    }
    const cuenta = nodo('span', 'barracas-cuenta')
    avance.append(camello)
    const color = colorJugador(api, jugador, i)
    zona.style.setProperty('--acento-calle', color)
    zona.append(nodo('strong', 'barracas-jugador', jugador.nombre), avance, cuenta)
    circuito.append(zona)
    return [jugador.id, { zona, camello, cuenta, avance, color }]
  }))
  const vista3d = motor?.camellos(caseta, calles, estado)
  const vistos = new Map(estado.jugadores.map(j => [j.id, j.ultimo?.disparo ?? 0]))
  return { panel, actualizar(dato) {
    vista3d?.actualizar(dato)
    if (vista3d) {
      const activos = dato.jugadores.filter(j => j.rodando)
      const resueltos = dato.jugadores.filter(j => (j.ultimo?.disparo ?? 0) > (vistos.get(j.id) ?? 0))
      if (activos.length === 1) tablero.actualizar(dato.disposicion, { rodando: true })
      else if (activos.length > 1 || resueltos.length > 1) tablero.actualizar(dato.disposicion)
      else if (resueltos.length === 1) tablero.actualizar(dato.disposicion, { ultimo: resueltos[0].ultimo })
      for (const jugador of dato.jugadores) vistos.set(jugador.id, jugador.ultimo?.disparo ?? 0)
    }
    for (const jugador of dato.jugadores) {
      const calle = calles.get(jugador.id)
      calle.camello.style.left = 100 * jugador.pasos / dato.disposicion.meta + '%'
      calle.zona.dataset.ganador = dato.ganadores.includes(jugador.id)
      calle.zona.dataset.rodando = jugador.rodando
      const ultimo = jugador.ultimo?.valor ? ' · +' + jugador.ultimo.valor : ''
      calle.cuenta.textContent = jugador.pasos + '/' + dato.disposicion.meta + (vista3d ? '' : ' pasos') + ultimo
      if (vista3d) calle.cuenta.setAttribute('aria-label', jugador.pasos + ' de ' + dato.disposicion.meta + ' pasos' +
        (jugador.ultimo?.valor ? ' · última bola: +' + jugador.ultimo.valor : ''))
    }
  } }
}

function montarTickets(estado, api, motor) {
  const vista3d = motor?.recinto(estado)
  const panel = nodo('section', 'barracas-resumen')
  const nombres = new Map(estado.jugadores.map(({ id, nombre }) => [id, nombre]))
  if (estado.atraccion === 'camellos') {
    const resumen = estado.ganadores.length ? 'Clasificación por tickets'
      : 'Clasificación por tickets · Sin victoria: nadie llegó a la meta'
    panel.append(nodo('p', 'barracas-cuenta', resumen))
  }
  const lista = nodo('ol', 'barracas-tickets')
  lista.append(...estado.tickets.map(({ jugadorId, tickets, puesto, victoriaCarrera }) => {
    const fila = nodo('li', 'barracas-ticket')
    const total = estado.visitantes?.find(({ id }) => id === jugadorId)?.tickets
    const cuenta = tickets + ' tickets' + (victoriaCarrera ? ' · Victoria en carrera' : '') +
      (estado.visitas > 1 && total !== undefined ? ' · Llevas ' + total : '')
    fila.append(nodo('span', 'barracas-puesto', puesto + 'º'),
      nodo('strong', 'barracas-jugador', nombres.get(jugadorId)), nodo('span', 'barracas-cuenta', cuenta))
    return fila
  }))
  panel.append(lista, boton('Volver a la feria', () => api.enviarAccion(ACCION.SIGUIENTE)))
  return { panel, actualizar(dato) { vista3d?.actualizar(dato) } }
}

function montarTombola(estado, api, motor) {
  const panel = nodo('section', 'barracas-tombola')
  const premios = nodo('div', 'barracas-posters')
  for (const { icono, nombre, coste } of estado.premios) {
    const tarjeta = nodo('article', 'barracas-poster')
    tarjeta.append(nodo('span', 'barracas-gran-icono', icono), nodo('strong', 'barracas-cartel', nombre),
      nodo('span', 'barracas-cuenta', coste + ' tickets'))
    premios.append(tarjeta)
  }
  const jugadores = nodo('ul', 'barracas-visitantes')
  const filas = new Map(estado.visitantes.map(({ id, nombre, avatar }) => {
    const fila = nodo('li', 'barracas-visitante')
    jugadores.append(fila)
    return [id, { fila, nombre: (avatar || '●') + ' ' + nombre }]
  }))
  // Con 3D, el hueco entre premios y jugadores es la estantería.
  const estante = motor ? nodo('div', 'barracas-estante3d') : null
  panel.append(premios, ...(estante ? [estante] : []), jugadores)
  const vista3d = motor?.recinto(estado, estante)
  return { panel, actualizar(dato) {
    vista3d?.actualizar(dato)
    for (const { id, tickets } of dato.visitantes) {
      const { fila, nombre } = filas.get(id)
      fila.textContent = nombre + ' · ' + tickets + ' tickets · ' + (dato.decididos.includes(id) ? '¡ya eligió!' : 'eligiendo…')
    }
  } }
}

function montarCelebracion(estado, api, motor) {
  motor?.recinto(estado)
  const panel = nodo('section', 'barracas-resumen')
  const nombres = new Map(estado.visitantes.map(({ id, nombre }) => [id, nombre]))
  const lista = nodo('ol', 'barracas-tickets')
  lista.append(...estado.entregas.map(({ jugadorId, puesto, tickets, premio, premioIcono }) => {
    const fila = nodo('li', 'barracas-ticket barracas-entrega')
    fila.dataset.ganador = puesto === 1
    fila.append(nodo('span', 'barracas-puesto', puesto + 'º'),
      nodo('strong', 'barracas-jugador', nombres.get(jugadorId)),
      nodo('span', 'barracas-cuenta', premio ? premioIcono + ' ' + premio : 'Guarda sus tickets'),
      nodo('span', 'barracas-cuenta', tickets + ' tickets' + (puesto === 1 ? ' · ¡Gana la noche!' : '')))
    return fila
  }))
  panel.append(lista)
  return { panel, actualizar() {} }
}

const ROTULOS = {
  feria: 'La selección de la tele no cambia la del móvil',
  tickets: 'Tu visita en tickets',
  tombola: 'La tómbola',
  celebracion: '¡Entrega de premios!',
}

const CLAVE_CALIDAD = 'kabi.tele3d.calidad'
const CALIDADES = ['alta', 'media', 'baja', '2d']
const NOMBRE_CALIDAD = { alta: 'Alta', media: 'Media', baja: 'Baja', '2d': '2D' }

function leerCalidad() {
  try {
    const guardada = localStorage.getItem(CLAVE_CALIDAD)
    return CALIDADES.includes(guardada) ? guardada : 'alta'
  } catch {
    return 'alta'
  }
}

export function montar(contenedor, api) {
  const audio = crearAudioFeria(api.salidaAudio)
  const plato = nodo('section', 'barracas-plato')
  const cabecera = nodo('header', 'barracas-cabecera')
  const titulo = nodo('strong', 'barracas-marca', 'Barracas')
  const rotulo = nodo('span', 'barracas-rotulo')
  const zona = nodo('div', 'barracas-zona')
  // Sin navegador (pruebas en Node) no hay WebGL ni selector: solo vista 2D.
  const hay3d = typeof window !== 'undefined' && typeof localStorage !== 'undefined'
  let calidad = hay3d ? leerCalidad() : '2d'
  let motor = null
  let fallo = false
  let ultimoEstado
  let generacion = 0
  let ajuste
  let manual = false
  const botonCalidad = hay3d ? boton('', () => cambiarCalidad(CALIDADES[(CALIDADES.indexOf(calidad) + 1) % CALIDADES.length])) : null
  if (botonCalidad) botonCalidad.className = 'barracas-boton barracas-calidad'
  cabecera.append(titulo, rotulo, ...(botonCalidad ? [botonCalidad] : []))
  plato.append(cabecera, zona)
  contenedor.replaceChildren(plato)
  let etapa
  let vista
  let pulsoAudio
  let temporizadorLlegada

  function etiquetaCalidad() {
    if (botonCalidad) botonCalidad.textContent = 'Gráficos: ' + NOMBRE_CALIDAD[calidad] + (fallo ? ' (sin WebGL)' : '')
  }
  // Vuelve a montar la etapa actual sin tocar el estado del servidor.
  function remontar() {
    clearTimeout(temporizadorLlegada)
    temporizadorLlegada = undefined
    etiquetaCalidad()
    plato.classList.toggle('barracas-3d', Boolean(motor))
    etapa = undefined
    if (ultimoEstado) api_actualizar(ultimoEstado)
  }
  async function arrancar3d() {
    const mia = ++generacion
    motor?.destruir()
    motor = null
    fallo = false
    if (calidad !== '2d') {
      try {
        const [modulo, comun] = await Promise.all([
          import('./escena3d.js'), import('/core/cliente/comun/carreras-vista.js'),
        ])
        if (mia !== generacion) return
        if (!manual) {
          ajuste ??= comun.crearAjusteCalidad(plato, calidad, siguiente => {
            calidad = siguiente
            arrancar3d()
          })
        }
        motor = modulo.crearMotor(plato, calidad, () => {
          if (mia !== generacion) return
          ajuste?.detener()
          fallo = true
          motor?.destruir()
          motor = null
          remontar()
        }, ajuste?.alPintar)
      } catch {
        if (mia !== generacion) return
        motor = null
      }
      fallo = !motor
      if (fallo) ajuste?.detener()
    }
    remontar()
  }
  function cambiarCalidad(nueva) {
    manual = true
    ajuste?.detener()
    calidad = nueva
    try { localStorage.setItem(CLAVE_CALIDAD, nueva) } catch { /* sin almacenamiento: no se recuerda */ }
    arrancar3d()
  }
  const teclaCalidad = evento => {
    if (evento.key.toLowerCase() === 'g' && !evento.repeat) botonCalidad.click()
  }
  if (hay3d) {
    window.addEventListener('keydown', teclaCalidad)
    etiquetaCalidad()
    if (calidad !== '2d') arrancar3d()
  }

  const api_actualizar = estado => resultado.actualizar(estado)
  const resultado = {
    actualizar(estado) {
      if (!estado) return
      ultimoEstado = estado
      ajuste?.actualizar(estado)
      audio.actualizar(estado)
      rotulo.className = 'barracas-rotulo' + (estado.etapa === 'camellos' ? ' barracas-rotulo-camellos' : '')
      rotulo.textContent = ROTULOS[estado.etapa] ?? estado.nombreAtraccion +
        (estado.etapa === 'camellos' ? ' · ' + estado.segundos + ' s restantes' : '')
      if (estado.etapa === 'tombola') rotulo.textContent += ' · ' + estado.segundos + ' s'
      if (etapa !== estado.etapa) {
        const llegadaCamellos = etapa === 'camellos' && estado.etapa === 'tickets' &&
          estado.atraccion === 'camellos' && estado.ganadores?.length > 0 && motor && vista
        clearTimeout(temporizadorLlegada)
        temporizadorLlegada = undefined
        etapa = estado.etapa
        if (llegadaCamellos) {
          // El servidor ya cerró la carrera; solo se conserva un instante su imagen final.
          vista.actualizar(estado)
          temporizadorLlegada = setTimeout(() => {
            temporizadorLlegada = undefined
            if (etapa !== 'tickets') return
            motor?.limpiar()
            vista = montarTickets(ultimoEstado, api, motor)
            zona.replaceChildren(vista.panel)
            vista.actualizar(ultimoEstado)
          }, 1400)
          return
        }
        clearInterval(pulsoAudio)
        pulsoAudio = etapa === 'feria' ? setInterval(audio.sincronizar, 180) : undefined
        motor?.limpiar()
        vista = etapa === 'feria' ? montarFeria(estado, api, motor) : etapa === 'dardos' ? montarDardos(estado, api, motor,
            !motor && !contenedor.classList?.contains?.('barracas-demo'))
          : etapa === 'camellos' ? montarCamellos(estado, api, motor) : etapa === 'tombola' ? montarTombola(estado, api, motor)
            : etapa === 'celebracion' ? montarCelebracion(estado, api, motor) : montarTickets(estado, api, motor)
        zona.replaceChildren(vista.panel)
      }
      vista.actualizar(estado)
    },
    desmontar() {
      generacion++
      ajuste?.detener()
      if (hay3d) window.removeEventListener('keydown', teclaCalidad)
      motor?.destruir()
      motor = null
      clearTimeout(temporizadorLlegada)
      clearInterval(pulsoAudio)
      audio.desmontar()
      contenedor.replaceChildren()
    },
  }
  return resultado
}

export function demo(contenedor) {
  contenedor.classList.add('barracas-demo')
  const escena = nodo('section', 'barracas-demo-accion')
  escena.setAttribute('role', 'img')
  escena.setAttribute('aria-label', 'Diana de feria con un dardo cerca del centro')
  const titulo = nodo('strong', 'barracas-demo-titulo', '¡A LA DIANA!')
  const tablero = crearTablero()
  tablero.actualizar({ tipo: 'diana', giro: 0, sectores: [12, 1, 8, 3, 10, 5, 11, 2, 9, 4, 7, 6] },
    { ultimo: { x: .08, y: -.08 } })
  escena.append(titulo, tablero.svg)
  contenedor.replaceChildren(escena)
  return { desmontar() {
    contenedor.classList.remove('barracas-demo')
    contenedor.replaceChildren()
  } }
}
