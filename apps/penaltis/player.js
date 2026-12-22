import { FASE_CARGA, INPUT } from '../../core/compartido/eventos.js'

function crear(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

export function montar(contenedor, api) {
  contenedor.classList.add('app-penaltis')
  const titulo = crear('h2', 'penal-mando-titulo')
  const instruccion = crear('p', 'penal-mando-instruccion')
  const etiquetaFutbolista = crear('label', 'penal-futbolista-etiqueta', 'Elige futbolista (opcional)')
  const futbolista = crear('select', 'penal-futbolista')
  futbolista.id = 'penal-futbolista'
  etiquetaFutbolista.htmlFor = futbolista.id
  const confirmarFutbolista = crear('button', 'penal-futbolista-listo', '¡Listo!')
  confirmarFutbolista.type = 'button'
  etiquetaFutbolista.hidden = futbolista.hidden = confirmarFutbolista.hidden = true
  const objetivo = crear('div', 'penal-objetivo')
  objetivo.setAttribute('role', 'img')
  objetivo.setAttribute('aria-label', 'Portería para apuntar')
  const mira = crear('span', 'penal-mira')
  mira.setAttribute('aria-hidden', 'true')
  objetivo.append(mira)
  const flechas = crear('div', 'penal-flechas')
  const efectos = crear('div', 'penal-efectos')
  efectos.setAttribute('role', 'group')
  efectos.setAttribute('aria-label', 'Efecto y tipo de tiro')
  for (const [valor, texto] of [[-1, 'Curva izquierda'], [0, 'Recto'], [1, 'Curva derecha']]) {
    const boton = crear('button', 'penal-efecto', texto)
    boton.type = 'button'
    boton.dataset.valor = String(valor)
    boton.addEventListener('click', () => {
      if (mando && !mando.hecho && mando.rol === 'tirador') api.enviar({ tipo: INPUT.GIRAR, valor })
    })
    efectos.append(boton)
  }
  const tipoTiro = crear('button', 'penal-tipo-tiro', 'Picado: NO')
  tipoTiro.type = 'button'
  efectos.append(tipoTiro)
  const indicador = crear('div', 'penal-indicador')
  indicador.hidden = true
  const anillo = crear('div', 'penal-anillo')
  anillo.setAttribute('aria-label', 'Anillo de compostura')
  const aro = crear('span', 'penal-aro')
  anillo.append(aro)
  const potencia = crear('div', 'penal-potencia')
  const rotuloPotencia = crear('strong', '', 'Potencia 0 %')
  const barra = crear('div', 'penal-barra')
  barra.setAttribute('role', 'progressbar')
  barra.setAttribute('aria-label', 'Potencia aproximada')
  barra.setAttribute('aria-valuemin', '0')
  barra.setAttribute('aria-valuemax', '100')
  const relleno = crear('span', 'penal-barra-relleno')
  barra.append(relleno)
  potencia.append(rotuloPotencia, barra)
  indicador.append(anillo, potencia)
  const accion = crear('button', 'penal-accion')
  accion.type = 'button'
  const cancelar = crear('button', 'penal-cancelar', 'Cancelar carga')
  cancelar.type = 'button'
  cancelar.hidden = true
  const espera = crear('div', 'penal-mando-espera', '⚽  ·  🥅  ·  En espera')
  espera.setAttribute('role', 'img')
  espera.setAttribute('aria-label', 'Estadio. En espera de tu turno')
  const estado = crear('p', 'penal-mando-estado')
  estado.setAttribute('role', 'status')
  contenedor.replaceChildren(titulo, instruccion, objetivo, flechas, efectos, accion, indicador, cancelar, estado, espera, etiquetaFutbolista, futbolista, confirmarFutbolista)
  let mando
  confirmarFutbolista.addEventListener('click', () => {
    if (mando?.rol === 'seleccion' && !mando.hecho) api.enviar({ tipo: INPUT.CONFIRMAR })
  })
  futbolista.addEventListener('change', () => {
    if (mando?.rol === 'seleccion' && !mando.hecho) api.enviar({ tipo: INPUT.ELEGIR, valor: futbolista.value })
  })
  let sencillo
  let punto = { x: 0.5, y: 0.5 }
  let arrastrando = false
  let cargando = false
  let origenCarga
  let ultimoEnvio = -Infinity
  let pendiente
  let temporizador
  let ronda
  let inicioVisual
  let animacion
  let tipoActual = 'normal'
  let tipoPendiente
  let gestoTipo
  let suprimirClick = false
  let temporizadorClick
  let esperandoFinal = false
  let recuperacion

  function pintarTipo() {
    const picado = tipoActual === 'picado'
    tipoTiro.textContent = picado ? 'Picado: SÍ' : 'Picado: NO'
    tipoTiro.setAttribute('aria-pressed', String(picado))
    tipoTiro.setAttribute('aria-label', 'Tiro picado: ' + (picado ? 'activado' : 'desactivado') + '. Toca para cambiar o desliza arriba y abajo.')
    tipoTiro.disabled = Boolean(!mando || mando.hecho || cargando || esperandoFinal || recuperacion)
  }

  function elegirTipo(valor) {
    if (!mando || mando.rol !== 'tirador' || mando.hecho || cargando || esperandoFinal || recuperacion) return
    tipoActual = tipoPendiente = valor
    pintarTipo()
    api.enviar({ tipo: INPUT.ELEGIR, valor })
  }

  tipoTiro.addEventListener('pointerdown', evento => {
    if (tipoTiro.disabled || evento.button !== 0) return
    gestoTipo = { id: evento.pointerId, y: evento.clientY }
    tipoTiro.setPointerCapture?.(evento.pointerId)
  })
  tipoTiro.addEventListener('pointerup', evento => {
    if (!gestoTipo || gestoTipo.id !== evento.pointerId) return
    const desplazamiento = gestoTipo.y - evento.clientY
    gestoTipo = undefined
    if (Math.abs(desplazamiento) < 20) return
    elegirTipo(desplazamiento > 0 ? 'picado' : 'normal')
    suprimirClick = true
    clearTimeout(temporizadorClick)
    temporizadorClick = setTimeout(() => { suprimirClick = false }, 0)
  })
  tipoTiro.addEventListener('pointercancel', evento => {
    if (gestoTipo?.id === evento.pointerId) gestoTipo = undefined
  })
  tipoTiro.addEventListener('click', () => {
    if (suprimirClick) { suprimirClick = false; clearTimeout(temporizadorClick); return }
    elegirTipo(tipoActual === 'picado' ? 'normal' : 'picado')
  })

  function detenerIndicador() {
    if (animacion !== undefined) cancelAnimationFrame(animacion)
    animacion = undefined
    inicioVisual = undefined
    aro.style.transform = 'translate(-50%, -50%) scale(1.7)'
    relleno.style.width = '0%'
    rotuloPotencia.textContent = 'Potencia 0 %'
    barra.setAttribute('aria-valuenow', '0')
    cancelar.textContent = 'Cancelar carga'
    cancelar.style.visibility = 'hidden'
    cancelar.disabled = true
  }

  function pintarIndicador(ahora) {
    const transcurrido = Math.max(0, ahora - inicioVisual)
    const porcentaje = Math.round(Math.min(1, transcurrido / 1600) * 100)
    aro.style.transform = `translate(-50%, -50%) scale(${Math.max(0.35, 1.7 - transcurrido / 1000)})`
    relleno.style.width = `${porcentaje}%`
    rotuloPotencia.textContent = `Potencia ${porcentaje} %`
    barra.setAttribute('aria-valuenow', String(porcentaje))
  }

  function animarIndicador(ahora) {
    if ((!cargando && recuperacion !== 'anterior') || inicioVisual === undefined) return
    pintarIndicador(ahora)
    animacion = requestAnimationFrame(animarIndicador)
  }

  function pintarAccion() {
    const tirador = mando.rol === 'tirador'
    const cargaAnterior = tirador ? recuperacion : undefined
    accion.disabled = Boolean(mando.hecho || cargaAnterior || (tirador && esperandoFinal))
    accion.textContent = mando.rol === 'espectador' ? '¡Animar!' : !tirador ? '¡Tirarse!'
      : cargaAnterior === 'cancelando' ? 'Cancelando carga'
        : cargaAnterior === 'anterior' ? 'Carga anterior'
          : sencillo ? 'Toca para tirar · Mantén para más fuerza' : 'Mantén y suelta para tirar'
    estado.textContent = mando.hecho ? '¡Listo! Mira la tele.'
      : cargaAnterior === 'cancelando' ? 'Esperando que el servidor cancele la carga…'
        : cargaAnterior === 'anterior' ? 'Cancela la carga anterior para volver a tirar.'
          : tirador && esperandoFinal ? 'Tiro enviado. Mira la tele.' : mando.cargando ? 'Cargando…' : ''
  }

  function reconciliarCarga() {
    if (mando.rol !== 'tirador') return
    if (mando.hecho) {
      esperandoFinal = true
      cargando = false
      origenCarga = recuperacion = undefined
      detenerIndicador()
      return
    }
    if (recuperacion && mando.cargando === false) {
      recuperacion = undefined
      detenerIndicador()
    }
    // Una carga del servidor sin gesto propio puede verse, pero solo cancelarse.
    if (mando.cargando && !cargando && !esperandoFinal && !recuperacion) recuperacion = 'anterior'
    if (recuperacion === 'anterior') {
      const ahora = performance.now()
      const transcurrido = Number.isFinite(mando.cargaTranscurridaMs) ? Math.max(0, mando.cargaTranscurridaMs) : 0
      inicioVisual = ahora - transcurrido
      pintarIndicador(ahora)
      cancelar.textContent = 'Cancelar carga anterior'
      cancelar.style.visibility = 'visible'
      cancelar.disabled = false
      if (animacion === undefined) animacion = requestAnimationFrame(animarIndicador)
    }
  }

  function pintarMira() {
    mira.style.left = `${punto.x * 100}%`
    mira.style.top = `${punto.y * 100}%`
  }

  function enviarPendiente() {
    clearTimeout(temporizador)
    temporizador = undefined
    if (!pendiente || !mando || mando.hecho) return
    ultimoEnvio = performance.now()
    api.enviar({ tipo: INPUT.APUNTAR, ...pendiente })
    pendiente = undefined
  }

  function apuntar(x, y) {
    if (!mando || mando.hecho || mando.rol === 'espectador') return
    punto = { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) }
    pintarMira()
    pendiente = { ...punto }
    const espera = Math.max(0, 110 - (performance.now() - ultimoEnvio))
    if (!espera) enviarPendiente()
    else if (!temporizador) temporizador = setTimeout(enviarPendiente, espera)
  }

  function posicion(evento) {
    const rectangulo = objetivo.getBoundingClientRect()
    if (!rectangulo.width || !rectangulo.height) return
    apuntar((evento.clientX - rectangulo.left) / rectangulo.width, (evento.clientY - rectangulo.top) / rectangulo.height)
  }

  objetivo.addEventListener('pointerdown', evento => {
    if (evento.button !== 0) return
    arrastrando = true
    objetivo.setPointerCapture?.(evento.pointerId)
    posicion(evento)
  })
  objetivo.addEventListener('pointermove', evento => { if (arrastrando) posicion(evento) })
  objetivo.addEventListener('pointerup', evento => { if (arrastrando) posicion(evento); arrastrando = false })
  objetivo.addEventListener('pointercancel', () => { arrastrando = false })

  for (const [texto, dx, dy, etiqueta] of [['←', -0.15, 0, 'Apuntar a la izquierda'], ['↑', 0, -0.15, 'Apuntar arriba'],
    ['↓', 0, 0.15, 'Apuntar abajo'], ['→', 0.15, 0, 'Apuntar a la derecha']]) {
    const boton = crear('button', 'penal-flecha', texto)
    boton.type = 'button'
    boton.setAttribute('aria-label', etiqueta)
    boton.addEventListener('click', () => apuntar(punto.x + dx, punto.y + dy))
    flechas.append(boton)
  }

  function empezarCarga(origen) {
    if (!mando || mando.rol !== 'tirador' || mando.hecho || cargando || esperandoFinal || recuperacion) return false
    cargando = true
    origenCarga = origen
    pintarTipo()
    inicioVisual = performance.now()
    cancelar.style.visibility = 'visible'
    cancelar.disabled = false
    animacion = requestAnimationFrame(animarIndicador)
    api.enviar({ tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO })
    return true
  }

  function coincideOrigen(origen) {
    return origenCarga?.tipo === origen?.tipo && origenCarga?.id === origen?.id
  }

  function terminarCarga(origen) {
    if (!cargando || mando?.rol !== 'tirador' || mando.hecho || !coincideOrigen(origen)) return
    cargando = false
    origenCarga = undefined
    esperandoFinal = true
    pintarTipo()
    detenerIndicador()
    pintarAccion()
    api.enviar({ tipo: INPUT.CARGAR, fase: FASE_CARGA.FIN })
  }

  function solicitarCancelacion() {
    cargando = false
    origenCarga = undefined
    recuperacion = 'cancelando'
    pintarTipo()
    detenerIndicador()
    pintarAccion()
    api.enviar({ tipo: INPUT.SECUNDARIA })
  }

  function cancelarCarga() {
    if (cargando) solicitarCancelacion()
  }

  cancelar.addEventListener('click', () => {
    if (recuperacion === 'anterior') solicitarCancelacion()
    else cancelarCarga()
  })

  accion.addEventListener('pointerdown', evento => {
    if (evento.button !== 0 || !mando || mando.hecho) return
    if (mando.rol === 'tirador' && empezarCarga({ tipo: 'puntero', id: evento.pointerId })) {
      accion.setPointerCapture?.(evento.pointerId)
    }
  })
  accion.addEventListener('pointerup', evento => terminarCarga({ tipo: 'puntero', id: evento.pointerId }))
  accion.addEventListener('pointercancel', evento => {
    if (coincideOrigen({ tipo: 'puntero', id: evento.pointerId })) cancelarCarga()
  })
  accion.addEventListener('lostpointercapture', evento => {
    if (coincideOrigen({ tipo: 'puntero', id: evento.pointerId })) cancelarCarga()
  })
  accion.addEventListener('blur', cancelarCarga)
  accion.addEventListener('keydown', evento => {
    if (evento.key === 'Escape' && cargando) {
      evento.preventDefault()
      cancelarCarga()
      return
    }
    if (mando?.rol === 'tirador' && [' ', 'Enter'].includes(evento.key) && !evento.repeat) {
      evento.preventDefault()
      empezarCarga({ tipo: 'tecla', id: evento.key })
    }
  })
  accion.addEventListener('keyup', evento => {
    if (mando?.rol === 'tirador' && [' ', 'Enter'].includes(evento.key)) {
      evento.preventDefault()
      terminarCarga({ tipo: 'tecla', id: evento.key })
    }
  })
  const ocultarPagina = () => { if (document.hidden) cancelarCarga() }
  window.addEventListener('blur', cancelarCarga)
  document.addEventListener('visibilitychange', ocultarPagina)

  accion.addEventListener('click', () => {
    if (mando && !mando.hecho && mando.rol !== 'tirador') api.enviar({ tipo: INPUT.CONFIRMAR })
  })

  return {
    actualizar(estadoJugador) {
      if (ronda !== estadoJugador.ronda) {
        ronda = estadoJugador.ronda
        clearTimeout(temporizador)
        temporizador = pendiente = undefined
        arrastrando = cargando = false
        origenCarga = undefined
        esperandoFinal = false
        recuperacion = undefined
        tipoActual = 'normal'
        tipoPendiente = gestoTipo = undefined
        suprimirClick = false
        clearTimeout(temporizadorClick)
        detenerIndicador()
      }
      sencillo = estadoJugador.yo?.control === 'sencillo'
      mando = estadoJugador.mando
      const eligiendo = mando?.rol === 'seleccion'
      etiquetaFutbolista.hidden = futbolista.hidden = confirmarFutbolista.hidden = !eligiendo
      if (eligiendo) {
        if (!futbolista.options.length) {
          const propio = crear('option', '', 'Mi perfil')
          propio.value = 'perfil'
          futbolista.append(propio)
          for (const jugador of mando.futbolistas ?? []) {
            const opcion = crear('option', '', `${jugador.dorsal == null ? '' : jugador.dorsal + ' · '}${jugador.nombre}`)
            opcion.value = jugador.id
            futbolista.append(opcion)
          }
        }
        if (document.activeElement !== futbolista) futbolista.value = mando.elegido || 'perfil'
        futbolista.disabled = confirmarFutbolista.disabled = Boolean(mando.hecho)
        confirmarFutbolista.textContent = mando.hecho ? '¡Listo! Espera al rival' : '¡Listo!'
        espera.hidden = true
        objetivo.hidden = flechas.hidden = efectos.hidden = accion.hidden = true
        indicador.hidden = cancelar.hidden = true
        titulo.textContent = 'Elige cómo jugar'
        instruccion.textContent = 'Elige o usa tu perfil y pulsa ¡Listo! La tanda empieza sola si esperas.'
        estado.textContent = 'La elección no cambia tu habilidad ni tus puntos.'
        return
      }
      if (!mando || !['tirador', 'portero', 'espectador'].includes(mando.rol)) {
        espera.hidden = false
        objetivo.hidden = flechas.hidden = efectos.hidden = accion.hidden = true
        indicador.hidden = cancelar.hidden = true
        cargando = false
        origenCarga = undefined
        recuperacion = undefined
        detenerIndicador()
        titulo.textContent = 'Penaltis'
        instruccion.textContent = mando?.texto || 'Mira la tele'
        estado.textContent = ''
        return
      }
      const espectador = mando.rol === 'espectador'
      espera.hidden = !espectador
      titulo.textContent = espectador ? '¡Anima!' : mando.rol === 'tirador' ? 'Te toca tirar' : 'Eres portero'
      instruccion.textContent = espectador ? 'Anima durante este tiro' : mando.rol === 'tirador'
        ? 'Apunta; toca Picado o deslízalo ↑ / ↓ para cambiar.' : 'Toca o usa las flechas para apuntar'
      objetivo.hidden = flechas.hidden = espectador
      efectos.hidden = mando.rol !== 'tirador'
      indicador.hidden = cancelar.hidden = mando.rol !== 'tirador'
      accion.style.transform = mando.rol === 'tirador' ? 'none' : ''
      accion.style.borderBottomWidth = mando.rol === 'tirador' ? '.4rem' : ''
      for (const boton of efectos.children) {
        if (boton === tipoTiro) continue
        boton.disabled = Boolean(mando.hecho)
        boton.setAttribute('aria-pressed', String(Number(boton.dataset.valor) === mando.efecto))
      }
      const tipoServidor = mando.tipoTiro || 'normal'
      if (tipoPendiente === tipoServidor) tipoPendiente = undefined
      if (!tipoPendiente) tipoActual = tipoServidor
      reconciliarCarga()
      pintarTipo()
      accion.hidden = false
      pintarAccion()
      for (const boton of flechas.children) boton.disabled = Boolean(mando.hecho)
      if (!arrastrando && !pendiente && mando.objetivo) punto = { ...mando.objetivo }
      pintarMira()
    },
    desmontar() {
      if (cargando) cancelarCarga()
      clearTimeout(temporizador)
      clearTimeout(temporizadorClick)
      window.removeEventListener('blur', cancelarCarga)
      document.removeEventListener('visibilitychange', ocultarPagina)
      detenerIndicador()
      contenedor.replaceChildren()
    },
  }
}
