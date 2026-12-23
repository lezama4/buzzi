const PAUSA_AUDIO_MS = 150
const RESULTADOS_CON_TIRO = new Set(['gol', 'poste', 'larguero', 'parada', 'fuera'])
const VUELO_MS = 850
const REBOTE_MS = 360
const RESULTADOS_CON_REBOTE = new Set(['poste', 'larguero', 'parada'])
const CLAVE_CALIDAD = 'kabigames.penaltis.calidad'
const VISTAS = [['alta', 'Alta'], ['media', 'Media'], ['baja', 'Baja'], ['2d', '2D']]

function crearRuido(contexto) {
  const longitud = Math.round(contexto.sampleRate * 2.4)
  const buffer = contexto.createBuffer(1, longitud, contexto.sampleRate)
  const muestras = buffer.getChannelData(0)
  let semilla = 82471
  let grave = 0
  for (let i = 0; i < longitud; i++) {
    semilla = (Math.imul(1664525, semilla) + 1013904223) >>> 0
    const aire = semilla / 2147483648 - 1
    grave = grave * .82 + aire * .18
    const coro = .71 + .19 * Math.sin(i / longitud * 2 * Math.PI) + .1 * Math.sin(i / longitud * 6 * Math.PI)
    const borde = Math.min(1, i / 480, (longitud - 1 - i) / 480)
    muestras[i] = (grave * 1.6 + aire * .33) * coro * borde
  }
  return buffer
}

export function crearAudioEstadio(salidaAudio, enDirecto = () => false) {
  const fuentes = new Map()
  let salida
  let ambiente
  let buffer
  let contextoRuido
  let enCancha = false
  let enEspera = false
  let proximoAire = 0
  let rondaVista = null
  let resultadoVisto = false
  let desmontado = false

  function liberar(fuente) {
    const nodos = fuentes.get(fuente)
    if (!nodos) return
    fuentes.delete(fuente)
    fuente.onended = null
    fuente.disconnect()
    for (const nodo of nodos) nodo.disconnect()
    if (fuente === ambiente) ambiente = null
  }

  function detener() {
    for (const fuente of fuentes.keys()) {
      fuente.stop()
      liberar(fuente)
    }
  }

  function conectar(fuente, { inicio, volumen, ataque, duracion, filtro }) {
    const ganancia = salida.context.createGain()
    const nodos = filtro ? [filtro, ganancia] : [ganancia]
    let anterior = fuente
    for (const nodo of nodos) {
      anterior.connect(nodo)
      anterior = nodo
    }
    ganancia.connect(salida)
    ganancia.gain.setValueAtTime(.001, inicio)
    ganancia.gain.exponentialRampToValueAtTime(volumen, inicio + ataque)
    if (duracion) ganancia.gain.exponentialRampToValueAtTime(.001, inicio + duracion)
    fuentes.set(fuente, nodos)
    fuente.onended = () => liberar(fuente)
    fuente.start(inicio)
    if (duracion) fuente.stop(inicio + duracion)
    return fuente
  }

  function ruido(inicio, frecuencia, volumen, duracion, ataque = .035) {
    const contexto = salida.context
    if (contexto !== contextoRuido) {
      contextoRuido = contexto
      buffer = crearRuido(contexto)
    }
    const fuente = contexto.createBufferSource()
    fuente.buffer = buffer
    fuente.loop = !duracion
    const filtro = contexto.createBiquadFilter()
    filtro.type = 'bandpass'
    filtro.frequency.value = frecuencia
    filtro.Q.value = .8
    return conectar(fuente, { inicio, volumen, duracion, ataque, filtro })
  }

  function tono(inicio, grave, agudo, volumen, duracion) {
    const fuente = salida.context.createOscillator()
    fuente.type = 'sine'
    fuente.frequency.setValueAtTime(grave, inicio)
    fuente.frequency.exponentialRampToValueAtTime(agudo, inicio + duracion)
    conectar(fuente, { inicio, volumen, duracion, ataque: .012 })
  }

  function sincronizar() {
    if (desmontado) return
    const actual = enCancha && !globalThis.document?.hidden ? salidaAudio?.() ?? null : null
    if (actual !== salida) {
      detener()
      salida = actual
    }
    if (!salida) return
    const t = salida.context.currentTime
    if (!ambiente) {
      ambiente = ruido(t, 520, enDirecto() ? .022 : .075, null, .35)
      proximoAire = t
    }
    if (enEspera && enDirecto() && t >= proximoAire) {
      // La grada baja y vuelve a tomar aire. Sin micrófono, grabaciones ni pista del rival.
      const [filtro, volumen] = fuentes.get(ambiente)
      const g = volumen.gain
      g.cancelScheduledValues?.(t)
      g.setValueAtTime(.006, t)
      g.exponentialRampToValueAtTime(.055, t + .52)
      g.exponentialRampToValueAtTime(.003, t + .99)
      g.exponentialRampToValueAtTime(.046, t + 1.3)
      g.exponentialRampToValueAtTime(.002, t + 2.15)
      filtro.frequency.setValueAtTime?.(420, t)
      filtro.frequency.exponentialRampToValueAtTime?.(910, t + .52)
      filtro.frequency.exponentialRampToValueAtTime?.(350, t + 1.94)
      proximoAire = t + 2.85
    }
  }

  function silbato() {
    const inicio = salida.context.currentTime + .025
    tono(inicio, 1180, 1440, .068, .18)
    tono(inicio + .024, 1770, 2020, .022, .152)
  }

  function reaccion(resultado, demora) {
    if (!RESULTADOS_CON_TIRO.has(resultado)) return
    // El golpe y la grada acompañan la animación pública, no las miras privadas.
    const estadio = enDirecto()
    const ahora = salida.context.currentTime
    if (estadio && ambiente) {
      const [, volumen] = fuentes.get(ambiente)
      volumen.gain.cancelScheduledValues?.(ahora)
      volumen.gain.setValueAtTime(.002, ahora)
      proximoAire = 0
    }
    const inicio = ahora + (demora === 0 ? 0 : estadio ? .47 : .12)
    ruido(inicio, 510, .15, .12, .012)
    tono(inicio, 121, 57, .085, .105)
    const llegada = ahora + demora / 1000
    if (resultado === 'gol') {
      if (estadio) {
        ruido(llegada + .14, 1470, .13, 1.08, .04)
        ruido(llegada + .21, 390, .19, 1.14, .09)
      }
      ruido(llegada, 960, .23, .95, .19)
      ruido(llegada + .14, 510, .14, .75, .15)
    } else if (resultado === 'poste' || resultado === 'larguero') {
      tono(llegada, 1120, 1080, .105, .21)
      tono(llegada + .012, 1670, 1590, .062, .155)
      ruido(llegada + .13, 420, .13, .57, .14)
    } else if (resultado === 'parada') {
      tono(llegada, 155, 74, .11, .13)
      if (estadio) ruido(llegada + .04, 1030, .19, .88, .14)
      ruido(llegada, 680, .15, .19, .018)
      ruido(llegada + .12, 700, .10, .45, .11)
    } else ruido(llegada, 420, .115, .49, .15)
  }

  return {
    sincronizar,
    actualizar(estado, demora = enDirecto() ? 1110 : VUELO_MS) {
      if (desmontado) return
      const { ronda, fase, ultimo } = estado ?? {}
      if (Number.isSafeInteger(ronda) && rondaVista !== null && ronda < rondaVista) return
      enEspera = fase === 'preparar'
      enCancha = enEspera || fase === 'resultado'
      sincronizar()
      if (!enCancha || !Number.isSafeInteger(ronda)) return
      const primera = rondaVista === null
      if (ronda !== rondaVista) {
        rondaVista = ronda
        resultadoVisto = false
        if (!primera && fase === 'preparar' && salida) silbato()
      }
      if (fase === 'resultado' && ultimo && !resultadoVisto) {
        resultadoVisto = true
        // Rehidratar un resultado no reproduce el tiro, ni se aplazan los sonidos silenciados.
        if (!primera && salida) reaccion(ultimo.resultado, demora)
      }
    },
    desmontar() {
      desmontado = true
      detener()
      salida = null
      buffer = null
      contextoRuido = null
    },
  }
}

function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

function animarBalon(balon, porteria, tiro, rebote, reposo) {
  const duracion = VUELO_MS + (rebote ? REBOTE_MS : 0)
  const paso = (punto, ms) => ({
    offset: ms / duracion,
    transform: `translate(calc(-50% + ${(punto.x - reposo.x) * porteria.clientWidth}px), calc(-50% + ${(punto.y - reposo.y) * porteria.clientHeight}px))`,
  })
  const pasos = tiro.trayectoria.map((punto, i) => paso(punto, VUELO_MS * i / (tiro.trayectoria.length - 1)))
  if (rebote) {
    // El primer punto de rebote ya es el último del vuelo; no se repite.
    rebote.slice(1).forEach((punto, i) => pasos.push(paso(punto, VUELO_MS + REBOTE_MS * (i + 1) / (rebote.length - 1))))
  }
  return balon.animate?.(pasos, { duration: duracion, easing: 'linear' })
}

const SITUACIONES = { juega: 'Juega', espera: 'Espera', fuera: 'Ya jugó' }

function tablaLiguilla() {
  const panel = nodo('section', 'penal-liguilla')
  const tabla = nodo('table', 'penal-clasificacion')
  const leyenda = nodo('caption', 'penal-clasificacion-titulo', 'El ganador se queda')
  const cabeza = nodo('thead')
  const columnas = nodo('tr')
  for (const [texto, descripcion] of [
    ['Pos.', 'Posición'], ['Jugador', 'Jugador'], ['GF', 'Goles a favor'], ['GC', 'Goles en contra'], ['Duelos', 'Duelos ganados'],
  ]) {
    const casilla = nodo('th', '', texto)
    casilla.setAttribute('scope', 'col')
    casilla.setAttribute('aria-label', descripcion)
    columnas.append(casilla)
  }
  cabeza.append(columnas)
  const cuerpo = nodo('tbody')
  tabla.append(leyenda, cabeza, cuerpo)
  const compacto = nodo('div', 'penal-liguilla-compacta')
  const listaCompacta = nodo('ol', 'penal-liguilla-compacta-lista')
  listaCompacta.setAttribute('aria-label', 'Quién juega, quién espera y quién ya ha terminado')
  compacto.append(listaCompacta)
  panel.append(tabla, compacto)
  let anterior
  return {
    panel,
    actualizar(filas) {
      const clave = JSON.stringify(filas)
      if (clave === anterior) return
      anterior = clave
      cuerpo.replaceChildren(...filas.map(({ puesto, nombre, favor, contra, victorias }) => {
        const fila = nodo('tr')
        const jugador = nodo('th', 'penal-clasificacion-nombre', nombre || 'Jugador')
        jugador.setAttribute('scope', 'row')
        fila.append(nodo('td', 'penal-clasificacion-puesto', puesto + 'º'), jugador,
          nodo('td', '', String(favor)), nodo('td', '', String(contra)),
          nodo('td', 'penal-clasificacion-puntos', String(victorias)))
        return fila
      }))
      listaCompacta.replaceChildren(...filas.map(({ nombre, enPie, situacion, victorias }) => {
        const fila = nodo('li', 'penal-liguilla-compacta-fila')
        const alias = nombre || 'Jugador'
        fila.setAttribute('aria-label', `${alias}: ${SITUACIONES[situacion] ?? ''}, ${victorias} duelos ganados`)
        fila.dataset.situacion = situacion
        fila.append(nodo('strong', 'penal-liguilla-compacta-nombre', enPie ? '👑 ' + alias : alias),
          nodo('span', 'penal-liguilla-compacta-puntos', SITUACIONES[situacion] ?? ''))
        return fila
      }))
    },
  }
}

function calidadGuardada() {
  try {
    const guardada = globalThis.localStorage?.getItem(CLAVE_CALIDAD)
    return VISTAS.some(([clave]) => clave === guardada) ? guardada : 'media'
  } catch {
    return 'media'
  }
}

// WebGL solo se intenta si el navegador tiene canvas; en pruebas sin DOM real se queda en 2D.
function hayCanvas() {
  try {
    return typeof globalThis.document?.createElement('canvas').getContext === 'function'
  } catch {
    return false
  }
}

// Gráfica local y estática. Solo cambia el color de la equipación y la pose pública.
function estadioPlano() {
  const cerchas = Array.from({ length: 19 }, (_, i) => {
    const x = i * 80
    const y = 12 + 67 * (1 - ((x - 720) / 720) ** 2)
    return `<path d="M${x} 165 L${x + (720 - x) * .14} ${y} L${x + (720 - x) * .07} 165" fill="none" stroke="#516279" stroke-width="6"/>`
  }).join('')
  return `<svg viewBox="0 0 1440 460" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="penal-cielo" x2="0" y2="1"><stop stop-color="#293b79"/><stop offset="1" stop-color="#fa9a91"/></linearGradient>
      <linearGradient id="penal-hierba" x2="0" y2="1"><stop stop-color="#31975f"/><stop offset="1" stop-color="#096451"/></linearGradient>
      <pattern id="penal-aficion" width="82" height="38" patternUnits="userSpaceOnUse">
        <path fill="#651731" d="M0 0h82v38H0z"/>
        <path stroke="#b73346" stroke-width="12" stroke-dasharray="12 4" d="M0 12h82M6 31h82"/>
        <path stroke="#f95b51" stroke-width="12" d="M16 12h12M54 31h12"/>
        <path stroke="#ffedcd" stroke-width="12" d="M48 12h12M6 31h12"/>
        <path stroke="#301c35" stroke-width="7" stroke-linecap="round" stroke-dasharray="1 15" d="M6 5h82M12 24h82"/>
      </pattern>
    </defs>
    <path fill="url(#penal-cielo)" d="M0 0h1440v180H0z"/>
    <path fill="#9db0ca" d="M0 0Q720 147 1440 0v162H0z"/>
    ${cerchas}
    <path fill="none" stroke="#fff5db" stroke-width="18" d="M0 0Q720 149 1440 0"/>
    <path fill="url(#penal-aficion)" d="M0 72Q720 182 1440 72v225H0z"/>
    <path d="M0 65Q720 173 1440 65M0 168Q720 205 1440 168" fill="none" stroke="#191d39" stroke-width="22"/>
    <path fill="none" stroke="#ffffdb" stroke-width="10" stroke-dasharray="22 8" d="M0 65Q720 173 1440 65"/>
    <path fill="#112442" d="M0 260h1440v37H0z"/>
    <path stroke="#fa4959" stroke-width="9" stroke-dasharray="147 9" d="M0 287h1440"/>
    <path fill="url(#penal-hierba)" d="M0 297h1440v163H0z"/>
    <path fill="#b9fdac" opacity=".14" d="M0 297h190L53 460H0zM350 297h155L433 460H223zM640 297h160l35 163H605zM935 297h155l127 163h-210zM1250 297h190v163h-53z"/>
    <path fill="none" stroke="#f0ffde" stroke-width="4" d="M0 309H1440M298 309l-72 66h988l-72-66M154 309L0 422M1286 309l154 113"/>
    <ellipse cx="720" cy="419" rx="28" ry="6" fill="#16293a" opacity=".52"/>
  </svg>`
}

function figuraPlana(portero) {
  const cara = portero ? `<circle cy="35" r="26" fill="#d58c60"/>
    <path fill="#321f31" d="M-25 34Q-37 21-26 13Q-21-1-8 7Q0-3 10 6Q35 4 26 34L19 24L-16 22Z"/>
    <path stroke="#17142a" stroke-width="6" stroke-linecap="round" d="M-10 34v4M10 34v4"/>
    <path d="M-7 47q7 6 14 0" fill="none" stroke="#431d2a" stroke-width="3"/>`
    : `<circle cy="35" r="27" fill="#ffb675"/>
      <path d="M-26 44Q-41 20-26 12Q-15-1-6 7Q2-3 10 6Q29 5 31 25L24 48Q0 61-26 44" fill="#43212d"/>
      <path d="M-23 23Q-18 10 2 14M-1 23Q8 10 19 14" stroke="#784032" stroke-width="6" fill="none"/>`
  return `<svg viewBox="-110 0 220 234" aria-hidden="true">
    <ellipse cy="221" rx="63" ry="9" fill="#102037" opacity=".42"/>
    ${[-1,1].map(lado => `<g transform="scale(${lado} 1)">
      <path d="M15 140L${portero ? 40 : 24} 208" stroke="#dc9160" stroke-width="20"/>
      <path d="M${portero ? 26 : 19} 171L${portero ? 40 : 24} 208" stroke="#fff4dd" stroke-width="21"/>
      <path d="M${portero ? 33 : 17} 213h23" stroke="#16223b" stroke-width="15" stroke-linecap="round"/>
      <g transform="translate(30 77)"><g class="penal-brazo-plano">
        <path d="M0 0v54" stroke="${portero ? 'currentColor' : '#febf8a'}" stroke-linecap="round" stroke-width="18"/>
        <path d="M0 0v24" stroke="currentColor" stroke-width="25" stroke-linecap="round"/>
        <path d="M-12 26h24" stroke="#fff6de" stroke-width="6"/>
        <ellipse cy="58" rx="${portero ? 16 : 11}" ry="14" fill="${portero ? '#ffe464' : '#ffc694'}" stroke="#3b2630" stroke-width="2"/>
      </g></g></g>`).join('')}
    <path d="M-30 120h60l7 42H5l-5-16-5 16h-32z" fill="#182648"/>
    <path d="M-36 71Q0 46 36 71L30 132H-30z" fill="currentColor" stroke="#172842" stroke-width="3"/>
    <path class="penal-rayas-planas" d="M-19 65v65M19 65v65" stroke="#fff8e2" stroke-width="12"/>
    <path d="M-14 60Q0 82 14 60" fill="none" stroke="#fff6d8" stroke-width="6"/>
    ${portero ? '<path d="M-22 86L0 97l22-11M-22 98l22 11 22-11" fill="none" stroke="#192744" stroke-width="6"/>'
      : '<text x="0" y="118" fill="#fffcf4" stroke="#181932" stroke-width="8" paint-order="stroke" text-anchor="middle" font-family="sans-serif" font-size="47" font-weight="900">9</text>'}
    ${cara}
  </svg>`
}

const PELOTA = `<svg viewBox="-25 -25 50 50" aria-hidden="true">
  <circle r="23" fill="#fffdf3" stroke="#132443" stroke-width="3"/>
  <path fill="#182035" d="M0-10L10-3L6 8H-6L-10-3ZM-8-22L8-22L0-17ZM-23-8L-16-5L-18 4L-23 5ZM23-8L16-5L18 4L23 5ZM-16 16L-8 14L-5 22ZM16 16L8 14L5 22Z"/>
</svg>`

export function montar(contenedor, { salidaAudio, sin3d = false } = {}) {
  contenedor.classList.add('app-penaltis')
  const escena = nodo('section', 'penal-escena')
  const cabecera = nodo('header', 'penal-cabecera')
  const directo = nodo('span', 'penal-directo', '⚽ TANDA DE PENALTIS')
  const prototipo = nodo('span', 'penal-prototipo', 'San Mamés · Tanda de penaltis')
  cabecera.append(directo, prototipo)
  const marcador = nodo('div', 'penal-marcador')
  const campo = nodo('div', 'penal-campo')
  const area = nodo('div', 'penal-area')
  const porteria = nodo('div', 'penal-porteria')
  const red = nodo('div', 'penal-red')
  const portero = nodo('span', 'penal-portero')
  const balon = nodo('span', 'penal-balon')
  const tiradorPlano = nodo('span', 'penal-tirador-plano')
  const punto = nodo('span', 'penal-punto-plano')
  // Solo SVG propio. Ningún texto, nombre ni dato del servidor se interpola como HTML.
  area.innerHTML = estadioPlano()
  tiradorPlano.innerHTML = figuraPlana(false)
  const dorsal = tiradorPlano.querySelector?.('text')
  portero.innerHTML = figuraPlana(true)
  balon.innerHTML = punto.innerHTML = PELOTA
  area.append(tiradorPlano, punto)
  porteria.append(red, portero, balon)
  campo.append(area, porteria)
  const mensaje = nodo('p', 'penal-mensaje')
  escena.append(cabecera, marcador, campo, mensaje)
  contenedor.replaceChildren(escena)
  // --- vista 3D (opcional): si algo falla se vuelve a la vista 2D sin tocar la partida ---
  let vista3d = null
  let version = 0
  let ajuste
  let manual = false
  let calidad = calidadGuardada()
  let ultimoEstado = null
  let llegada = null
  let aviso2d = null
  let desmontado = false
  let rotulo = null
  let chips = null
  let liguilla
  // La demo del menú es pequeña: se queda en 2D para no abrir un contexto WebGL de adorno.
  const selector = !sin3d && hayCanvas() ? nodo('select', 'penal-calidad') : null
  selector?.setAttribute('aria-label', 'Calidad de la vista')
  for (const [clave, texto] of VISTAS) {
    const opcion = nodo('option', '', texto)
    opcion.value = clave
    selector?.append(opcion)
  }
  if (selector) {
    selector.value = calidad
    cabecera.append(selector)
  }

  function quitar3d() {
    // La tabla debe sobrevivir al desmontaje del lienzo al volver a 2D.
    if (liguilla?.panel.parentNode && liguilla.panel.parentNode !== escena) escena.append(liguilla.panel)
    vista3d?.desmontar()
    vista3d = null
    rotulo?.remove()
    chips?.remove()
    rotulo = chips = null
    if (escena.dataset) delete escena.dataset.vista
  }

  async function activar3d() {
    const actual = ++version
    quitar3d()
    if (selector) selector.value = calidad
    if (calidad === '2d' || !selector) return
    try {
      const [{ crearEscena3d }, comun] = await Promise.all([
        import('/apps/penaltis/escena3d.js'), import('/core/cliente/comun/carreras-vista.js'),
      ])
      if (desmontado || actual !== version) return
      if (!manual) {
        ajuste ??= comun.crearAjusteCalidad(campo, calidad, siguiente => {
          calidad = siguiente
          activar3d()
        })
        ajuste.actualizar(ultimoEstado)
      }
      vista3d = crearEscena3d(campo, calidad, {
        alPintar(ahora, lienzo) {
          // El mismo fotograma entrega el balón y el marcador, también si se saltan cuadros.
          if (llegada !== null && ahora >= llegada) revelar()
          ajuste?.alPintar(ahora, lienzo)
        },
        alFallar() {
          if (desmontado || actual !== version) return
          ajuste?.detener()
          calidad = '2d'
          activar3d()
        },
      })
      rotulo = nodo('div', 'penal-rotulo')
      chips = nodo('div', 'penal-chips')
      campo.append(rotulo, chips)
      escena.dataset.vista = '3d'
      if (ultimoEstado) refrescar3d(ultimoEstado)
    } catch (error) {
      if (desmontado || actual !== version) return
      ajuste?.detener()
      console.warn('Penaltis: sin 3D, se usa la vista 2D.', error)
      quitar3d()
      calidad = '2d'
      if (selector) selector.value = '2d'
    }
  }

  function refrescar3d(estado) {
    if (!vista3d) return
    vista3d.actualizar(estado, llegada)
    // La liguilla permanece fuera del campo único.
    if (liguilla && liguilla.panel.parentNode !== escena) escena.append(liguilla.panel)
    chips.hidden = Boolean(estado.plazas?.length)
    const jugadores = estado.jugadores || []
    const tirador = jugadores.find(j => j.id === estado.tiradorId)
    const porteroActual = jugadores.find(j => j.id === estado.porteroId)
    chips.replaceChildren(...[['⚽', tirador], ['🧤', porteroActual]].map(([icono, jugador]) => {
      const chip = nodo('span', 'penal-chip', `${icono} ${jugador?.nombre || 'Jugador'}`)
      chip.style.background = jugador?.color || '#445'
      return chip
    }))
    if (llegada === null) pintarRotulo(estado)
  }

  function pintarRotulo(estado) {
    if (!rotulo) return
    const tiro = estado.fase === 'resultado' ? estado.ultimo : null
    const textos = { gol: '¡GOOOL!', parada: '¡PARADA!', fuera: '¡FUERA!', poste: '¡AL POSTE!', larguero: '¡AL LARGUERO!', tiempo: '¡TIEMPO!' }
    const texto = tiro ? textos[tiro.resultado] || '' : ''
    if (rotulo.dataset.clave !== `${estado.ronda}-${texto}`) {
      rotulo.dataset.clave = `${estado.ronda}-${texto}`
      rotulo.textContent = texto
      rotulo.dataset.resultado = tiro?.resultado || ''
    }
  }

  selector?.addEventListener('change', () => {
    manual = true
    ajuste?.detener()
    calidad = selector.value
    try { globalThis.localStorage?.setItem(CLAVE_CALIDAD, calidad) } catch { /* sin almacenamiento: no pasa nada */ }
    activar3d()
  })
  activar3d()

  function pintarTanteo(estado) {
    const jugadores = estado.jugadores || []
    marcador.replaceChildren(...jugadores.map((jugador, i) => {
      const bloque = nodo('div', 'penal-equipo')
      if (bloque.dataset) bloque.dataset.papel = estado.tiradorId === jugador.id ? 'tirador' : 'portero'
      bloque.style?.setProperty?.('--perfil', jugador.color || '#c3d6e2')
      const futbolista = jugador.futbolista
      const elegido = futbolista ? `${futbolista.dorsal == null ? '' : futbolista.dorsal + ' · '}${futbolista.nombre}` : ''
      const nombre = nodo('strong', '', `${jugador.nombre || 'Jugador'}${elegido ? ' · ' + elegido : ''}`)
      const goles = nodo('span', 'penal-goles', String(estado.goles?.[i] ?? 0))
      const intentos = nodo('span', 'penal-intentos', (estado.historial?.[i] || []).map(gol => gol ? '●' : '○').join(' '))
      bloque.append(nombre, goles, intentos)
      return bloque
    }))
    const tirador = jugadores.find(j => j.id === estado.tiradorId)
    const porteroActual = jugadores.find(j => j.id === estado.porteroId)
    const tiro = estado.fase === 'resultado' ? estado.ultimo : null
    if (estado.fase === 'seleccion') mensaje.textContent = 'Elige futbolista en tu mando o juega con tu perfil.'
    else if (estado.fase === 'esperando-rival') mensaje.textContent = 'Esperando a un rival.'
    else if (tiro) {
      const textos = { gol: '¡GOOOL!', parada: '¡PARADA!', fuera: '¡FUERA!',
        poste: '¡AL POSTE!', larguero: '¡AL LARGUERO!', tiempo: 'TIEMPO AGOTADO' }
      mensaje.textContent = textos[tiro.resultado] || 'Tiro terminado'
      if (tiro.tipoTiro === 'picado') mensaje.textContent += ' · Tiro picado'
    } else if (estado.encuentro > 1 && !(estado.tiros?.[0] || estado.tiros?.[1])) {
      // Primer tiro de cada relevo: se dice quién sigue y quién entra.
      mensaje.textContent = `${jugadores[0]?.nombre || 'Jugador'} sigue en pie · Entra ${jugadores[1]?.nombre || 'Jugador'}`
    } else mensaje.textContent = `${tirador?.nombre || 'Jugador'} lanza · ${porteroActual?.nombre || 'Jugador'} defiende`
    const numero = estado.totalEncuentros > 1 ? ` ${Math.min(estado.encuentro, estado.totalEncuentros)} / ${estado.totalEncuentros}` : ''
    directo.textContent = estado.muerteSubita ? `⚽ DUELO${numero} · ¡DESEMPATE!` : `⚽ DUELO${numero} · 5 TIROS CADA UNO`
  }

  function revelar() {
    llegada = null
    clearTimeout(aviso2d)
    pintarTanteo(ultimoEstado)
    pintarRotulo(ultimoEstado)
    if (!vista3d && campo.dataset) campo.dataset.desenlace = ultimoEstado.ultimo.resultado
  }

  const audio = salidaAudio && crearAudioEstadio(salidaAudio, () => Boolean(vista3d))
  const sondeo = audio ? setInterval(audio.sincronizar, PAUSA_AUDIO_MS) : null
  let animacionBalon
  return {
    actualizar(estado) {
      if (!estado || desmontado) return
      const anterior = ultimoEstado
      ultimoEstado = estado
      const jugadores = estado.jugadores || []
      const tirador = jugadores.find(j => j.id === estado.tiradorId)
      const porteroActual = jugadores.find(j => j.id === estado.porteroId)
      const tiro = estado.fase === 'resultado' ? estado.ultimo : null
      const reducido = globalThis.window?.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      // Solo animamos si esta tele presenció la preparación del mismo intento.
      const vioPreparacion = tiro && anterior?.fase === 'preparar' && anterior.ronda === estado.ronda
      const animar = vioPreparacion && !reducido && RESULTADOS_CON_TIRO.has(tiro.resultado)
        && (vista3d || tiro.trayectoria?.length > 1)
      const demora = animar ? vista3d?.contactoMs ?? VUELO_MS : 0
      if (!tiro || anterior?.ronda !== estado.ronda || vioPreparacion) {
        clearTimeout(aviso2d)
        llegada = demora ? performance.now() + demora : null
        // Si se pierde WebGL en vuelo, el respaldo 2D conserva el plazo original.
        if (demora) aviso2d = setTimeout(() => {
          if (!vista3d && llegada !== null) revelar()
        }, demora)
      }
      ajuste?.actualizar(estado)
      audio?.actualizar(estado, demora)
      if (estado.clasificacion?.length) {
        if (!liguilla) {
          liguilla = tablaLiguilla()
          escena.dataset.liguilla = 'true'
          escena.append(liguilla.panel)
        }
        liguilla.actualizar(estado.clasificacion)
      } else if (liguilla) {
        liguilla.panel.remove()
        delete escena.dataset.liguilla
        liguilla = null
      }
      if (llegada === null) pintarTanteo(estado)
      else mensaje.textContent = (tirador?.nombre || 'Jugador') + ' lanza…'
      refrescar3d(estado)
      balon.hidden = !tiro || tiro.resultado === 'tiempo'
      if (!vista3d) {
        tiradorPlano.style.color = tirador?.color || '#f34856'
        if (tiradorPlano.dataset) tiradorPlano.dataset.equipacion = tirador?.futbolista ? 'rayas' : 'perfil'
        if (dorsal) dorsal.textContent = tirador?.futbolista ? String(tirador.futbolista.dorsal ?? '') : '9'
        if (campo.dataset) {
          campo.dataset.desenlace = llegada !== null ? 'vuelo' : tiro?.resultado || ''
          campo.dataset.lado = (tiro?.resultado === 'parada' ? tiro.x : tiro?.parada?.x) < .5 ? 'izq' : 'der'
        }
        portero.style.setProperty?.('--equipacion', porteroActual?.color || '#33c4bf')
        punto.hidden = !balon.hidden
      }
      if (vista3d) {
        // En 3D el balón y el portero los dibuja la escena.
        animacionBalon?.cancel()
        animacionBalon = null
      } else if (!balon.hidden) {
        const rebote = RESULTADOS_CON_REBOTE.has(tiro.resultado) && Array.isArray(tiro.rebote) && tiro.rebote.length > 1
          ? tiro.rebote : null
        const contacto = rebote?.[0] ?? tiro
        const reposo = !reducido && rebote ? rebote.at(-1) : contacto
        balon.style.left = `${reposo.x * 100}%`
        balon.style.top = `${reposo.y * 100}%`
        portero.style.left = `${(tiro.resultado === 'parada' ? contacto.x : tiro.parada.x) * 100}%`
        portero.style.top = tiro.resultado === 'parada' ? `${contacto.y * 100}%` : '75%'
        if (reducido) {
          animacionBalon?.cancel()
          animacionBalon = null
        }
        if (animar) {
          animacionBalon?.cancel()
          animacionBalon = animarBalon(balon, porteria, tiro, rebote, reposo)
        }
      } else {
        animacionBalon?.cancel()
        animacionBalon = null
        portero.style.left = '50%'
        portero.style.top = '75%'
      }
    },
    desmontar() {
      desmontado = true
      clearTimeout(aviso2d)
      ajuste?.detener()
      quitar3d()
      if (sondeo !== null) clearInterval(sondeo)
      audio?.desmontar()
      animacionBalon?.cancel()
      contenedor.replaceChildren()
    },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('penal-demo')
  const vista = montar(contenedor, { sin3d: true })
  vista.actualizar({ fase: 'preparar', encuentro: 1, totalEncuentros: 1,
    jugadores: [{ id: 'a', nombre: 'Coral', color: '#ff455e' }, { id: 'b', nombre: 'Nube', color: '#408dff' }], tiradorId: 'a', porteroId: 'b',
    goles: [0, 0], historial: [[], []], ultimo: null })
  return { desmontar() { contenedor.classList.remove('penal-demo'); vista.desmontar() } }
}
