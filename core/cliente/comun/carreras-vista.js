// Selector de calidad, caída a 2D y HUD HTML de las carreras. No importa three.js: lo carga el host
// de cada juego antes de decidir, así un fallo de WebGL nunca impide ver la vista 2D.
const CLAVE_CALIDAD = 'kabigames.carreras.calidad'
export const CALIDADES = [['alta', 'Alta'], ['media', 'Media'], ['baja', 'Baja'], ['2d', '2D']]
export function leerCalidad() {
  try {
    const guardada = globalThis.localStorage?.getItem(CLAVE_CALIDAD)
    return CALIDADES.some(([clave]) => clave === guardada) ? guardada : 'media'
  } catch {
    return 'media'
  }
}

function guardarCalidad(calidad) {
  try { globalThis.localStorage?.setItem(CLAVE_CALIDAD, calidad) } catch { /* sin almacenamiento: se queda en memoria */ }
}

// Cada muestra corresponde a un cuadro ya dibujado para toda la TV, no a una cámara.
// El primer segundo lento aislado no basta y la elección manual dura toda la partida.
const FPS_MINIMOS = 20
const CALENTAMIENTO_MS = 2000
const VENTANAS_LENTAS = 3

// Guardar el último cuadro solo durante el cambio de contexto. El HUD sigue en el DOM.
function cubrirCambio(contenedor, lienzo) {
  if (!lienzo?.width || !lienzo.height) return
  const copia = document.createElement('canvas')
  copia.width = lienzo.width
  copia.height = lienzo.height
  const ctx = copia.getContext('2d')
  if (!ctx) return
  ctx.drawImage(lienzo, 0, 0)
  const marco = contenedor.getBoundingClientRect()
  const r = lienzo.getBoundingClientRect()
  const k = marco.width ? contenedor.offsetWidth / marco.width : 1
  Object.assign(copia.style, {
    position: 'absolute', pointerEvents: 'none', zIndex: '1',
    left: (r.left - marco.left) * k + 'px', top: (r.top - marco.top) * k + 'px',
    width: r.width * k + 'px', height: r.height * k + 'px',
  })
  copia.setAttribute('aria-hidden', 'true')
  contenedor.append(copia)
  return copia
}

export function crearAjusteCalidad(contenedor, inicial, cambiar) {
  let nivel = CALIDADES.findIndex(([clave]) => clave === inicial)
  let bloqueado = false
  let activo = false
  let aplazar = false
  let copia
  let anterior
  let inicio
  let cuadros = 0
  let lentas = 0

  function reiniciar() {
    anterior = undefined
    cuadros = 0
    lentas = 0
  }

  function retirar() {
    copia?.remove()
    copia = undefined
  }

  function actualizar(estado) {
    // No reiniciar el vuelo ni la repetición de un penalti. Aplicar al volver a preparar.
    aplazar = estado?.fase === 'resultado'
    activo = Boolean(estado && !estado.pausa && !estado.pausado &&
      !['pausa', 'resumen', 'seleccion', 'esperando-rival'].includes(estado.fase) &&
      !['salida', 'meta', 'tickets', 'celebracion', 'pausa'].includes(estado.etapa))
    if (!activo) reiniciar()
  }

  function alPintar(ahora, lienzo) {
    if (copia) retirar()
    if (bloqueado || !activo || nivel < 0 || nivel >= CALIDADES.length - 1) return
    if (globalThis.document?.hidden) return reiniciar()
    // Un hueco de suspensión no es una muestra de rendimiento.
    if (anterior === undefined || ahora - anterior > 800 || ahora < anterior) {
      reiniciar()
      anterior = ahora
      inicio = ahora + CALENTAMIENTO_MS
      return
    }
    if (ahora === anterior) return
    anterior = ahora
    if (ahora < inicio) return
    if (lentas < VENTANAS_LENTAS) {
      cuadros++
      const duracion = ahora - inicio
      if (duracion < 1000) return
      lentas = cuadros * 1000 < FPS_MINIMOS * duracion ? lentas + 1 : 0
      inicio = ahora
      cuadros = 0
    }
    if (lentas < VENTANAS_LENTAS || aplazar) return
    reiniciar()
    const siguiente = CALIDADES[++nivel][0]
    if (siguiente !== '2d') copia = cubrirCambio(contenedor, lienzo)
    cambiar(siguiente)
  }

  function detener() {
    bloqueado = true
    globalThis.document?.removeEventListener?.('visibilitychange', reiniciar)
    retirar()
  }

  globalThis.document?.addEventListener?.('visibilitychange', reiniciar)
  return { actualizar, alPintar, detener }
}

// ───────── Selector de calidad y caída a 2D ─────────

let estiloPuesto = false
function ponerEstilo() {
  if (estiloPuesto) return
  estiloPuesto = true
  const estilo = document.createElement('style')
  estilo.textContent = ESTILO
  document.head.append(estilo)
}

// Controla qué vista se ve: 3D en la calidad elegida o la 2D de siempre. Si WebGL falla (al crear,
// al cargar three o por pérdida de contexto) vuelve a 2D sin cortar la partida: el último estado se reaplica.
//   montar2d(caja, api)         -> { actualizar, desmontar }  (la vista de siempre)
//   cargar3d()                  -> Promise<(caja, api, calidad, alPerder) => { actualizar, desmontar }>
export function montarCarrera(contenedor, api, { montar2d, cargar3d, nombre }) {
  // En pruebas de Node (sin navegador) solo existe la vista 2D.
  if (typeof window === 'undefined' || typeof document === 'undefined') return montar2d(contenedor, api)
  ponerEstilo()
  contenedor.classList.add('v3d-contenedor')
  const caja = document.createElement('div')
  caja.className = 'v3d-caja'
  const selector = document.createElement('button')
  selector.type = 'button'
  selector.className = 'v3d-calidad'
  contenedor.replaceChildren(selector, caja)

  let calidad = leerCalidad()
  let vista
  let estado
  let version = 0
  let caida = false
  const ajuste = crearAjusteCalidad(contenedor, calidad, siguiente => {
    calidad = siguiente
    iniciar()
  })
  const apiVista = { ...api, alPintar: ajuste.alPintar }

  function rotulo() {
    const nombreCalidad = CALIDADES.find(([clave]) => clave === calidad)[1]
    selector.textContent = caida ? 'Gráficos: 2D (sin WebGL)' : `Gráficos: ${nombreCalidad}`
    selector.title = 'Cambiar calidad de gráficos (Alta, Media, Baja o 2D)'
  }

  function quitarVista() {
    try { vista?.desmontar() } catch (error) { console.warn('No se pudo desmontar la vista', error) }
    vista = undefined
    caja.replaceChildren()
  }

  function en2d() {
    ajuste.detener()
    quitarVista()
    vista = montar2d(caja, api)
    if (estado) vista.actualizar(estado)
  }

  function caerA2d(motivo) {
    console.warn(`${nombre}: se usa la vista 2D (${motivo})`)
    caida = true
    rotulo()
    en2d()
  }

  async function iniciar() {
    const miVersion = ++version
    caida = false
    rotulo()
    if (calidad === '2d') return en2d()
    try {
      const crear = await cargar3d()
      if (miVersion !== version) return undefined
      quitarVista()
      vista = crear(caja, apiVista, calidad, () => { if (miVersion === version) caerA2d('contexto WebGL perdido') })
      if (estado) vista.actualizar(estado)
    } catch (error) {
      if (miVersion === version) caerA2d(error?.message || 'WebGL no disponible')
    }
    return undefined
  }

  selector.addEventListener('click', () => {
    ajuste.detener()
    const siguiente = CALIDADES[(CALIDADES.findIndex(([clave]) => clave === calidad) + 1) % CALIDADES.length][0]
    calidad = siguiente
    guardarCalidad(calidad)
    iniciar()
  })
  iniciar()

  return {
    actualizar(nuevo) {
      estado = nuevo
      ajuste.actualizar(nuevo)
      vista?.actualizar(nuevo)
    },
    evento(tipo, datos) { vista?.evento?.(tipo, datos) },
    desmontar() {
      version++
      ajuste.detener()
      quitarVista()
      contenedor.classList.remove('v3d-contenedor')
      contenedor.replaceChildren()
    },
  }
}

// Fichas de jugador (nombre y color grandes) para el pie de la escena.
export function crearFichas(caja) {
  const pie = document.createElement('div')
  pie.className = 'v3d-fichas'
  caja.append(pie)
  const fichas = new Map()
  return {
    pintar(lista) {
      for (const dato of lista) {
        let ficha = fichas.get(dato.id)
        if (!ficha) {
          ficha = document.createElement('div')
          ficha.className = 'v3d-ficha'
          ficha.append(document.createElement('strong'), document.createElement('span'))
          fichas.set(dato.id, ficha)
        }
        ficha.style.setProperty('--c', dato.color || '#ffffff')
        ficha.classList.toggle('v3d-ficha-fantasma', Boolean(dato.fantasma))
        const [nombre, detalle] = ficha.children
        if (nombre.textContent !== dato.titulo) nombre.textContent = dato.titulo
        if (detalle.textContent !== dato.detalle) detalle.textContent = dato.detalle
        pie.append(ficha)
      }
      for (const [id, ficha] of fichas) {
        if (lista.some(dato => dato.id === id)) continue
        ficha.remove()
        fichas.delete(id)
      }
    },
    liberar() { pie.remove(); fichas.clear() },
  }
}

const ESTILO = `
.v3d-contenedor { position: relative; }
.v3d-caja { display: contents; }
.v3d-escena { position: relative; box-sizing: border-box; height: 50vh; overflow: hidden; color: #fff; border: 1px solid #ffffff44; border-radius: 1rem; background: #101a33; }
.v3d-canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.v3d-cabecera { position: absolute; inset: 0 0 auto 0; display: flex; justify-content: space-between; gap: .6rem; padding: 1vh 1vw; padding-right: 14rem; font-size: clamp(1rem, 2.7vh, 2rem); font-weight: 900; text-shadow: 0 .1em .3em #000d; pointer-events: none; }
.v3d-cabecera span { color: #fff3bb; }
.v3d-mensaje { position: absolute; left: 0; right: 0; bottom: 9vh; margin: 0; text-align: center; font-size: clamp(.9rem, 2.3vh, 1.6rem); font-weight: 900; text-shadow: 0 .1em .3em #000; pointer-events: none; }
.v3d-etiquetas { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.v3d-etiqueta { position: absolute; left: 0; top: 0; padding: .05em .45em; border: .3vh solid var(--c); border-radius: .7em; background: #0a1326d9; font-size: clamp(.9rem, 2.4vh, 1.7rem); font-weight: 900; white-space: nowrap; will-change: transform; }
.v3d-etiqueta[hidden] { display: none; }
.v3d-fichas { position: absolute; inset: auto 0 0 0; display: flex; gap: .5vw; padding: 0 1vw 1vh; pointer-events: none; }
.v3d-ficha { min-width: 0; flex: 1; display: flex; flex-direction: column; padding: .4vh .6vw; border-top: .5vh solid var(--c); border-radius: .4rem; background: #0a1326cc; font-size: clamp(.85rem, 2.2vh, 1.55rem); overflow-wrap: anywhere; }
.v3d-ficha strong { font-size: 1.15em; }
.v3d-ficha-fantasma { opacity: .65; }
.v3d-progreso { position: absolute; left: 3vw; right: 3vw; top: 6.4vh; height: 1.1vh; border-radius: 1vh; background: #ffffff33; pointer-events: none; }
.v3d-punto { position: absolute; top: 50%; width: 2.2vh; height: 2.2vh; border-radius: 50%; border: .3vh solid #fff; background: var(--c); transform: translate(-50%, -50%); }
.v3d-calidad { display: block; margin: 0 0 .3rem auto; padding: .25em .8em; border: 1px solid #ffffff88; border-radius: 1em; background: #0a1326e6; color: #fff; font: 700 clamp(.75rem, 1.7vh, 1.1rem) system-ui, sans-serif; cursor: pointer; }
.v3d-calidad:hover, .v3d-calidad:focus-visible { background: #2a3f6e; }
`
