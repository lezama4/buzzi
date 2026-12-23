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

export function crearAudioEstadio(salidaAudio) {
  const fuentes = new Map()
  let salida
  let ambiente
  let buffer
  let contextoRuido
  let enCancha = false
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
    if (salida && !ambiente) ambiente = ruido(salida.context.currentTime, 520, .075, null, .35)
  }

  function silbato() {
    const inicio = salida.context.currentTime + .025
    tono(inicio, 1180, 1440, .068, .18)
    tono(inicio + .024, 1770, 2020, .022, .152)
  }

  function reaccion(resultado) {
    if (!RESULTADOS_CON_TIRO.has(resultado)) return
    // El golpe y la grada acompañan la animación pública, no las miras privadas.
    const inicio = salida.context.currentTime + .12
    ruido(inicio, 510, .15, .12, .012)
    tono(inicio, 121, 57, .085, .105)
    const llegada = inicio + .78
    if (resultado === 'gol') {
      ruido(llegada, 960, .23, .95, .19)
      ruido(llegada + .14, 510, .14, .75, .15)
    } else if (resultado === 'poste' || resultado === 'larguero') {
      tono(llegada, 1120, 1080, .105, .21)
      tono(llegada + .012, 1670, 1590, .062, .155)
      ruido(llegada + .13, 420, .13, .57, .14)
    } else if (resultado === 'parada') {
      tono(llegada, 155, 74, .11, .13)
      ruido(llegada, 680, .15, .19, .018)
      ruido(llegada + .12, 700, .10, .45, .11)
    } else ruido(llegada, 420, .115, .49, .15)
  }

  return {
    sincronizar,
    actualizar(estado) {
      if (desmontado) return
      const { ronda, fase, ultimo } = estado ?? {}
      if (Number.isSafeInteger(ronda) && rondaVista !== null && ronda < rondaVista) return
      enCancha = fase === 'preparar' || fase === 'resultado'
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
        if (!primera && salida) reaccion(ultimo.resultado)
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
  const portero = nodo('span', 'penal-portero', '🧤')
  const balon = nodo('span', 'penal-balon', '⚽')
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
        alPintar: ajuste?.alPintar,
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
    vista3d.actualizar(estado)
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

  const audio = salidaAudio && crearAudioEstadio(salidaAudio)
  const sondeo = audio ? setInterval(audio.sincronizar, PAUSA_AUDIO_MS) : null
  let ultimaAnimada
  let animacionBalon
  return {
    actualizar(estado) {
      if (!estado) return
      ultimoEstado = estado
      ajuste?.actualizar(estado)
      audio?.actualizar(estado)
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
      const jugadores = estado.jugadores || []
      marcador.replaceChildren(...jugadores.map((jugador, i) => {
        const bloque = nodo('div', 'penal-equipo')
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
      refrescar3d(estado)
      balon.hidden = !tiro || tiro.resultado === 'tiempo'
      if (vista3d) {
        // En 3D el balón y el portero los dibuja la escena.
        animacionBalon?.cancel()
        animacionBalon = null
      } else if (!balon.hidden) {
        const rebote = RESULTADOS_CON_REBOTE.has(tiro.resultado) && Array.isArray(tiro.rebote) && tiro.rebote.length > 1
          ? tiro.rebote : null
        const contacto = rebote?.[0] ?? tiro
        const reducido = globalThis.window?.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        const reposo = !reducido && rebote ? rebote.at(-1) : contacto
        balon.style.left = `${reposo.x * 100}%`
        balon.style.top = `${reposo.y * 100}%`
        portero.style.left = `${(tiro.resultado === 'parada' ? contacto.x : tiro.parada.x) * 100}%`
        portero.style.top = tiro.resultado === 'parada' ? `${contacto.y * 100}%` : '75%'
        if (reducido) {
          animacionBalon?.cancel()
          animacionBalon = null
        }
        if (ultimaAnimada !== estado.ronda && tiro.trayectoria?.length > 1) {
          ultimaAnimada = estado.ronda
          animacionBalon?.cancel()
          animacionBalon = reducido ? null : animarBalon(balon, porteria, tiro, rebote, reposo)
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
    jugadores: [{ id: 'a', nombre: 'Jugador' }, { id: 'b', nombre: 'Rival' }], tiradorId: 'a', porteroId: 'b',
    goles: [0, 0], historial: [[], []], ultimo: null })
  return { desmontar() { contenedor.classList.remove('penal-demo'); vista.desmontar() } }
}
