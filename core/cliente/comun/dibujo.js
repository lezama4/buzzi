const LADO = 480
const AGRUPAR_MS = 55
// Los límites locales son un presupuesto de interfaz; el servidor vuelve a validarlos.
const MAX_TRAZOS = 16
const MAX_PUNTOS = 256
const MAX_TRAZOS_LOTE = 8
const MAX_PUNTOS_LOTE = 48

function cargarEstilo() {
  const href = new URL('./dibujo.css', import.meta.url).href
  if ([...document.querySelectorAll('link[rel="stylesheet"]')].some(enlace => enlace.href === href)) return
  const enlace = document.createElement('link')
  enlace.rel = 'stylesheet'
  enlace.href = href
  document.head.append(enlace)
}

function superficie(contenedor, etiqueta, sencillo = false) {
  cargarEstilo()
  const marco = document.createElement('div')
  marco.className = 'dibujo-superficie'
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = LADO
  canvas.setAttribute('aria-label', etiqueta)
  marco.append(canvas)
  contenedor.append(marco)
  const ctx = canvas.getContext('2d')

  function pintar(trazos) {
    ctx.clearRect(0, 0, LADO, LADO)
    ctx.strokeStyle = ctx.fillStyle = '#202857'
    ctx.lineWidth = sencillo ? 8 : 5
    ctx.lineCap = ctx.lineJoin = 'round'
    for (const { id, puntos } of trazos) {
      if (!puntos.length) continue
      // El garabato inicial de Garabato (ids "g0"...) va en rosa; los ids de los mandos son hexadecimales.
      ctx.strokeStyle = ctx.fillStyle = id.startsWith('g') ? '#d6336c' : '#202857'
      const [primero, ...resto] = puntos
      ctx.beginPath()
      if (!resto.length) {
        ctx.arc(primero.x * LADO, primero.y * LADO, ctx.lineWidth / 2, 0, 2 * Math.PI)
        ctx.fill()
        continue
      }
      ctx.moveTo(primero.x * LADO, primero.y * LADO)
      for (const { x, y } of resto) ctx.lineTo(x * LADO, y * LADO)
      ctx.stroke()
    }
  }

  return { marco, canvas, pintar }
}

export function crearVisorDibujo(contenedor) {
  const { marco, pintar } = superficie(contenedor, 'Dibujo')
  let dibujo = []
  return {
    actualizar(trazos = []) {
      dibujo = Array.isArray(trazos) ? trazos : []
      pintar(dibujo)
    },
    agregar(trazos) {
      const mapa = new Map(dibujo.map(trazo => [trazo.id, trazo]))
      let disponibles = MAX_PUNTOS - dibujo.reduce((suma, trazo) => suma + trazo.puntos.length, 0)
      for (const { id, puntos } of trazos) {
        if (disponibles <= 0) break
        if (!mapa.has(id) && mapa.size >= MAX_TRAZOS) continue
        const nuevos = puntos.slice(0, disponibles)
        mapa.set(id, { id, puntos: [...(mapa.get(id)?.puntos ?? []), ...nuevos] })
        disponibles -= nuevos.length
      }
      dibujo = [...mapa.values()]
      pintar(dibujo)
    },
    desmontar() { marco.remove() },
  }
}

// ciego: el lienzo no enseña los trazos (Dibujo a ciegas), solo un punto bajo el dedo.
// paso: distancia mínima entre puntos (0..1); más paso = trazos más largos con los mismos puntos.
export function crearEditorDibujo(contenedor, { enviar, sencillo = false, ciego = false, paso }) {
  const { marco, canvas, pintar } = superficie(contenedor, 'Lienzo para dibujar con el dedo', sencillo)
  marco.dataset.editor = ''
  if (sencillo) marco.dataset.sencillo = ''
  if (ciego) marco.dataset.ciego = ''
  const separacion = Number.isFinite(paso) ? Math.max(0.008, Math.min(0.05, paso)) : sencillo ? 0.017 : 0.008
  const ayuda = document.createElement('p')
  ayuda.className = 'dibujo-ayuda'
  ayuda.hidden = !sencillo
  ayuda.textContent = 'Haz trazos cortos y levanta el dedo entre líneas.'
  marco.append(ayuda)

  const prefijo = [...crypto.getRandomValues(new Uint32Array(2))]
    .map(valor => valor.toString(16).padStart(8, '0')).join('')
  let siguiente = 0
  let activo = true
  let gesto
  let base = []
  let cola = []
  let timer
  const locales = new Map()

  function visible() {
    const mapa = new Map(base.map(trazo => [trazo.id, trazo]))
    for (const [id, puntos] of locales) {
      if (puntos.length > (mapa.get(id)?.puntos.length ?? 0)) mapa.set(id, { id, puntos })
    }
    return [...mapa.values()]
  }

  // A ciegas el trazo se envía igual, pero aquí solo se ve dónde está el dedo.
  function pintarCiego() {
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, LADO, LADO)
    ctx.fillStyle = '#8f9bd0'
    ctx.font = 'bold 44px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('🙈 ¡No mires!', LADO / 2, LADO / 2)
    const dedo = gesto && locales.get(gesto.id)?.at(-1)
    if (!dedo) return
    ctx.fillStyle = '#ffd34d'
    ctx.beginPath()
    ctx.arc(dedo.x * LADO, dedo.y * LADO, 12, 0, 2 * Math.PI)
    ctx.fill()
  }

  function mostrar() {
    if (ciego) pintarCiego()
    else pintar(visible())
  }

  function programar() {
    if (timer !== undefined || !cola.length) return
    timer = setTimeout(() => {
      timer = undefined
      const lote = cola.splice(0, MAX_TRAZOS_LOTE)
      if (activo && canvas.isConnected) enviar(lote)
      else cola = []
      programar()
    }, AGRUPAR_MS)
  }

  function punto(evento) {
    const rect = canvas.getBoundingClientRect()
    const normalizar = valor => Math.round(Math.max(0, Math.min(1, valor)) * 1000) / 1000
    return { x: normalizar((evento.clientX - rect.left) / rect.width), y: normalizar((evento.clientY - rect.top) / rect.height) }
  }

  function agregar(evento) {
    const puntos = locales.get(gesto.id)
    const nuevo = punto(evento)
    const anterior = puntos.at(-1)
    if (anterior && Math.hypot(nuevo.x - anterior.x, nuevo.y - anterior.y) < separacion) return
    const cantidad = visible().reduce((suma, trazo) => suma + trazo.puntos.length, 0)
    if (cantidad >= MAX_PUNTOS) {
      ayuda.hidden = false
      ayuda.textContent = 'El dibujo ya está completo.'
      return
    }
    puntos.push(nuevo)
    let pendiente = cola.at(-1)
    if (pendiente?.id !== gesto.id || pendiente.puntos.length >= MAX_PUNTOS_LOTE / MAX_TRAZOS_LOTE) {
      pendiente = { id: gesto.id, puntos: [] }
      cola.push(pendiente)
    }
    pendiente.puntos.push(nuevo)
    mostrar()
    programar()
  }

  canvas.addEventListener('pointerdown', evento => {
    if (!activo || gesto || evento.button !== 0 || visible().length >= MAX_TRAZOS ||
        visible().reduce((suma, trazo) => suma + trazo.puntos.length, 0) >= MAX_PUNTOS) return
    const id = prefijo + '-' + (++siguiente).toString(36)
    gesto = { id, puntero: evento.pointerId }
    locales.set(id, [])
    canvas.setPointerCapture(evento.pointerId)
    agregar(evento)
  })
  canvas.addEventListener('pointermove', evento => {
    if (gesto?.puntero === evento.pointerId) agregar(evento)
  })
  function levantar(evento) {
    if (gesto?.puntero !== evento.pointerId) return
    if (evento.type === 'pointerup') agregar(evento)
    gesto = undefined
    if (ciego) mostrar()
  }
  for (const evento of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(evento, levantar)

  function detener() {
    gesto = undefined
    clearTimeout(timer)
    timer = undefined
    cola = []
  }

  return {
    actualizar(dibujo = [], habilitado = true) {
      base = dibujo
      activo = habilitado
      if (!activo) detener()
      for (const { id, puntos } of dibujo) {
        if (gesto?.id !== id && puntos.length >= (locales.get(id)?.length ?? Infinity)) locales.delete(id)
      }
      mostrar()
    },
    desmontar() {
      detener()
      marco.remove()
    },
  }
}
