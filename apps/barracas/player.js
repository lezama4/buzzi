import { FASE_CARGA, INPUT } from '../../core/compartido/eventos.js'
import { activarLanzamiento } from '../../core/cliente/play/sensores.js'
import { crearTablero } from './host.js'

const acotar = (n, min, max) => Math.min(max, Math.max(min, n))

function nodo(tipo, clase, texto) {
  const pieza = document.createElement(tipo)
  pieza.className = clase
  if (texto !== undefined) pieza.textContent = texto
  return pieza
}

function boton(texto, accion) {
  const pieza = nodo('button', 'barracas-boton', texto)
  pieza.type = 'button'
  if (accion) pieza.addEventListener('click', accion)
  return pieza
}

function montarMenuSencillo(menu, enviar) {
  const carrusel = nodo('div', 'barracas-elecciones-sencillas')
  const posicion = nodo('p', 'barracas-mando-texto')
  posicion.setAttribute('aria-live', 'polite')
  let opciones
  let indice = 0
  const elegir = boton('Elegir', () => enviar({ tipo: INPUT.VOTO, valor: opciones[indice].valor }))
  const siguiente = boton('Otra opción', () => {
    indice = (indice + 1) % opciones.length
    pintar()
  })

  function pintar() {
    const { etiqueta } = opciones[indice]
    const avance = 'Opción ' + (indice + 1) + ' de ' + opciones.length
    if (posicion.textContent !== avance) posicion.textContent = avance
    if (elegir.textContent !== etiqueta) {
      elegir.textContent = etiqueta
      elegir.setAttribute('aria-label', 'Elegir ' + etiqueta)
    }
    siguiente.hidden = opciones.length === 1
  }

  carrusel.append(posicion, elegir, siguiente)
  menu.replaceChildren(carrusel)
  return nuevas => {
    // Conserva la opción por su valor y el foco dejando los botones montados.
    const valor = opciones?.[indice].valor
    opciones = nuevas
    indice = Math.max(0, opciones.findIndex(opcion => opcion.valor === valor))
    pintar()
  }
}

export function montar(contenedor, { enviar }) {
  const raiz = nodo('section', 'barracas-mando')
  const titulo = nodo('strong', 'barracas-mando-titulo')
  const texto = nodo('p', 'barracas-mando-texto')
  const menu = nodo('div', 'barracas-elecciones')
  const taller = nodo('section', 'barracas-taller')
  const tablero = crearTablero()
  const carril = nodo('div', 'barracas-mando-carril')
  carril.setAttribute('aria-label', 'Tu camello avanza hacia la meta')
  const figura = nodo('span', 'barracas-mando-camello', '🐪')
  carril.append(figura)
  const pista = nodo('p', 'barracas-mando-pista')
  const tiempo = nodo('span', 'barracas-mando-tiempo')
  const acciones = nodo('div', 'barracas-mando-acciones')
  const fuerza = nodo('progress', 'barracas-fuerza')
  fuerza.max = 1
  fuerza.setAttribute('aria-label', 'Fuerza de la bola')
  const digital = boton('Fijar mira', () => enviar({ tipo: INPUT.PULSAR }))
  const lanzar = boton('Lanzar', () => {
    if (!mando?.puedeTirar || !mando.apuntado) return
    enviar({ tipo: INPUT.LANZAR, intensidad: .97 })
  })
  const centro = boton('Apuntar al centro', () => enviarMira({ x: .5, y: .5 }))
  const carga = boton('Toca para lanzar')
  carga.classList.add('barracas-carga-camellos')
  acciones.append(centro, lanzar, digital, carga)
  const ajustes = nodo('details', 'barracas-ajustes')
  const resumen = nodo('summary', '', 'Ajustar la mira')
  const instrucciones = nodo('p', 'barracas-ajustes-instrucciones',
    'Ajusta los dos controles y después pulsa Lanzar. También puedes usar las flechas del teclado.')
  const etiquetaX = nodo('label', '', 'Posición horizontal')
  const horizontal = nodo('input', 'barracas-rango')
  const etiquetaY = nodo('label', '')
  const nombreEjeY = nodo('span', '', 'Altura')
  const vertical = nodo('input', 'barracas-rango')
  for (const rango of [horizontal, vertical]) {
    rango.type = 'range'
    rango.min = '0'
    rango.max = '100'
    rango.step = '1'
    rango.value = '50'
  }
  etiquetaX.append(horizontal)
  etiquetaY.append(nombreEjeY, vertical)
  const posicionActual = nodo('p', 'barracas-posicion')
  posicionActual.setAttribute('role', 'status')
  posicionActual.setAttribute('aria-live', 'polite')
  ajustes.append(resumen, instrucciones, etiquetaX, etiquetaY, posicionActual)
  taller.append(tablero.svg, pista, fuerza, acciones, ajustes, carril)
  raiz.append(titulo, texto, menu, taller)
  contenedor.replaceChildren(raiz)

  let estado
  let mando
  let gesto
  let gestoMovil
  let conSensores = false
  let lateral = 0
  let cargaActiva
  let ignorarClick = false
  let temporizadorClick
  let anteriorMenu
  let menuSencillo
  let etapa

  function describirMira(posicion, anunciar = true) {
    const x = Math.round(posicion.x * 100)
    const y = Math.round((1 - posicion.y) * 100)
    horizontal.value = String(x)
    vertical.value = String(y)
    horizontal.setAttribute('aria-valuetext', `${x} % desde la izquierda`)
    vertical.setAttribute('aria-valuetext', `Altura: ${y} %`)
    if (anunciar) posicionActual.textContent = `Horizontal: ${x} %. Altura: ${y} %.`
  }

  function ajustarMira() {
    if (!mando?.puedeTirar || estado?.sencillo) return
    enviarMira({ x: Number(horizontal.value) / 100, y: 1 - Number(vertical.value) / 100 })
  }
  horizontal.addEventListener('input', ajustarMira)
  vertical.addEventListener('input', ajustarMira)
  ajustes.addEventListener('toggle', () => {
    raiz.dataset.ajusteAbierto = String(Boolean(ajustes.open && !estado?.sencillo))
  })

  function posiciones(evento) {
    const zona = tablero.svg.getBoundingClientRect()
    return {
      x: acotar((evento.clientX - zona.left) / Math.max(1, zona.width), 0, 1),
      y: acotar((evento.clientY - zona.top) / Math.max(1, zona.height), 0, 1),
    }
  }

  function enviarMira(posicion) {
    describirMira(posicion)
    enviar({ tipo: INPUT.APUNTAR, ...posicion })
  }

  // Camellos: la bola sale con un gesto, del móvil (si da sensores) o del dedo. No se elige el agujero:
  // cuenta lo fuerte y lo recto que sale el gesto. x va de -1 a 1.
  function lanzarBola({ x, intensidad }) {
    if (!mando?.puedeTirar || estado?.etapa !== 'camellos' || estado.sencillo) return
    enviar({ tipo: INPUT.APUNTAR, x: (x + 1) / 2, y: .5 })
    enviar({ tipo: INPUT.LANZAR, intensidad })
  }

  function pintarCamellos() {
    tablero.actualizar(estado.disposicion, { ...estado,
      ...(conSensores && !estado.sencillo ? { mira: { x: lateral, y: .84 } } : {}) })
  }

  // Los sensores solo se encienden mientras se juega a los camellos (batería).
  function ajustarSensores(hacenFalta) {
    if (hacenFalta === Boolean(gestoMovil)) return
    if (!hacenFalta) {
      gestoMovil.parar()
      gestoMovil = null
      conSensores = false
      return
    }
    gestoMovil = activarLanzamiento({
      alLanzar: lanzarBola,
      alEmpezar() { conSensores = true },
      alMover(x) {
        lateral = x
        if (!gesto && estado?.etapa === 'camellos') pintarCamellos()
      },
    })
  }

  // La mira que se ve es la que cuenta: donde se apunta más el balanceo que manda el servidor.
  function pintarDardos(base) {
    const temblor = estado.pulso ?? { x: 0, y: 0 }
    tablero.actualizar(estado.disposicion, { ...estado,
      mira: base && { x: acotar(base.x + temblor.x, -1, 1), y: acotar(base.y + temblor.y, -1, 1) } })
  }

  function pintarGesto() {
    const { x, y } = gesto.punto
    pintarDardos({ x: x * 2 - 1, y: y * 2 - 1 })
  }

  tablero.svg.addEventListener('pointerdown', evento => {
    if (!mando?.puedeTirar || estado.sencillo || evento.button !== 0 || gesto) return
    const desde = posiciones(evento)
    gesto = { id: evento.pointerId, desde, punto: desde, t: performance.now() }
    tablero.svg.setPointerCapture(evento.pointerId)
  })

  tablero.svg.addEventListener('pointermove', evento => {
    if (gesto?.id !== evento.pointerId) return
    gesto.punto = posiciones(evento)
    if (estado.etapa === 'dardos') pintarGesto()
  })

  tablero.svg.addEventListener('pointerup', evento => {
    if (gesto?.id !== evento.pointerId) return
    const pos = posiciones(evento)
    const { desde, t } = gesto
    gesto = null
    if (!mando?.puedeTirar) return
    if (estado.etapa === 'dardos') {
      // Basta un toque: el dardo sale al levantar el dedo.
      enviarMira(pos)
      enviar({ tipo: INPUT.LANZAR, intensidad: 1 })
      return
    }
    const ascenso = desde.y - pos.y
    if (ascenso < .06) return
    // Cuentan la velocidad del dedo (en tableros por segundo) y lo torcido que va.
    const velocidad = ascenso / Math.max(.03, (performance.now() - t) / 1000)
    lanzarBola({ x: acotar((pos.x - desde.x) / ascenso * 1.6, -1, 1), intensidad: acotar(velocidad / 5, .05, 1) })
  })
  function cancelarGesto(evento) {
    if (!gesto || (evento?.pointerId !== undefined && evento.pointerId !== gesto.id)) return
    gesto = null
    tablero.actualizar(estado.disposicion, estado)
  }

  tablero.svg.addEventListener('pointercancel', cancelarGesto)
  tablero.svg.addEventListener('lostpointercapture', cancelarGesto)

  function empezarCarga(tipo, id) {
    if (cargaActiva || !mando?.puedeTirar || estado.etapa !== 'camellos' || !estado.sencillo) return false
    cargaActiva = { tipo, id }
    enviar({ tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO })
    return true
  }

  function soltarCarga(tipo, id) {
    if (cargaActiva?.tipo !== tipo || cargaActiva.id !== id) return false
    cargaActiva = null
    enviar({ tipo: INPUT.CARGAR, fase: FASE_CARGA.FIN })
    return true
  }

  function cancelarCarga(tipo, id) {
    if (!cargaActiva || (tipo && cargaActiva.tipo !== tipo) || (id !== undefined && cargaActiva.id !== id)) return
    cargaActiva = null
    enviar({ tipo: INPUT.VOTO, valor: 'cancelar-carga' })
  }

  carga.addEventListener('pointerdown', evento => {
    if (evento.button !== 0) return
    if (empezarCarga('puntero', evento.pointerId)) carga.setPointerCapture(evento.pointerId)
  })
  function suprimirClickPosterior() {
    ignorarClick = true
    clearTimeout(temporizadorClick)
    temporizadorClick = setTimeout(() => { ignorarClick = false }, 0)
  }
  carga.addEventListener('pointerup', evento => {
    if (soltarCarga('puntero', evento.pointerId)) suprimirClickPosterior()
  })
  carga.addEventListener('click', evento => {
    if (ignorarClick || evento?.detail > 0) return
    // Un clic accesible sin puntero ni teclado conserva el mismo protocolo de carga.
    if (empezarCarga('clic', 0)) soltarCarga('clic', 0)
  })
  const cancelarPunteroCarga = evento => {
    const eraCarga = cargaActiva?.tipo === 'puntero' && cargaActiva.id === evento.pointerId
    cancelarCarga('puntero', evento.pointerId)
    if (eraCarga) suprimirClickPosterior()
  }
  carga.addEventListener('pointercancel', cancelarPunteroCarga)
  carga.addEventListener('lostpointercapture', cancelarPunteroCarga)
  carga.addEventListener('blur', () => cancelarCarga('tecla'))
  carga.addEventListener('keydown', evento => {
    if (!['Space', 'Enter'].includes(evento.code)) return
    evento.preventDefault()
    if (!evento.repeat) empezarCarga('tecla', evento.code)
  })
  carga.addEventListener('keyup', evento => {
    if (!['Space', 'Enter'].includes(evento.code)) return
    evento.preventDefault()
    if (soltarCarga('tecla', evento.code)) suprimirClickPosterior()
  })

  function cancelarTodo() {
    cancelarGesto()
    cancelarCarga()
  }
  globalThis.addEventListener?.('blur', cancelarTodo)
  globalThis.addEventListener?.('pagehide', cancelarTodo)

  return {
    actualizar(nuevo) {
      estado = nuevo.estado
      mando = nuevo.mando
      if (!estado || !mando) return
      if (etapa !== estado.etapa) {
        gesto = null
        cargaActiva = null
        etapa = estado.etapa
        const x = estado.mira?.x ?? estado.objetivo
        const y = estado.mira?.y
        describirMira({ x: Number.isFinite(x) ? (x + 1) / 2 : .5,
          y: Number.isFinite(y) ? (y + 1) / 2 : .5 }, false)
        posicionActual.textContent = ''
      }
      const enJuego = etapa === 'dardos' || etapa === 'camellos'
      titulo.textContent = enJuego ? (etapa === 'dardos' ? 'Tus dardos' : 'Tu camello') : (mando.titulo ?? 'Barracas')
      const lanzaBolas = etapa === 'camellos' && !estado.sencillo
      ajustarSensores(lanzaBolas)
      texto.textContent = !lanzaBolas ? (mando.texto ?? '')
        : conSensores ? '¡Agarra bien el móvil! Inclínalo para apuntar y haz el gesto de lanzar'
          : 'Desliza el dedo hacia arriba: cuanto más rápido, más lejos'
      menu.hidden = enJuego
      taller.hidden = !enJuego
      const opciones = mando.opciones ?? []
      if (((etapa === 'feria' && estado.dirige) || (etapa === 'tombola' && mando.modo === 'votar')) &&
          nuevo.yo?.control === 'sencillo' && opciones.length) {
        if (!menuSencillo) menuSencillo = montarMenuSencillo(menu, enviar)
        anteriorMenu = null
        menuSencillo(opciones)
        return
      }
      menuSencillo = null
      if (!enJuego) {
        const clave = JSON.stringify(opciones)
        if (clave !== anteriorMenu) {
          anteriorMenu = clave
          menu.replaceChildren(...opciones.map(({ valor, etiqueta }) => boton(etiqueta, () => enviar({ tipo: INPUT.VOTO, valor }))))
        }
        return
      }
      anteriorMenu = null
      const dardos = etapa === 'dardos'
      carril.hidden = dardos
      if (!dardos && estado.disposicion?.meta > 0) figura.style.left = 100 * Math.max(0, Math.min(1, estado.pasos / estado.disposicion.meta)) + '%'
      if (!dardos) {
        if (!gesto) pintarCamellos()
      } else if (gesto) pintarGesto()
      else pintarDardos(estado.mira ?? (mando.puedeTirar && !estado.sencillo ? { x: 0, y: 0 } : null))
      pista.textContent = dardos
        ? mando.disparos + '/3 dardos · ' + estado.puntos + ' pts · ' + estado.segundos + ' s'
        : estado.pasos + '/' + estado.disposicion.meta + ' pasos' + (estado.ultimo ? ' · +' + estado.ultimo.valor : '')
      if (!dardos) {
        tiempo.textContent = Number.isFinite(estado.segundos) ? estado.segundos + ' s restantes' : ''
        pista.append(tiempo)
      }
      tablero.svg.dataset.tactil = !estado.sencillo
      tablero.svg.setAttribute('aria-hidden', estado.sencillo ? 'true' : 'false')
      tablero.svg.setAttribute('role', 'img')
      tablero.svg.setAttribute('aria-label', dardos ? 'Diana de dardos. Usa Ajustar la mira para controlar ambos ejes.'
        : 'Pista de camellos. Desliza hacia arriba para lanzar.')
      ajustes.hidden = estado.sencillo || !dardos
      raiz.dataset.ajusteAbierto = String(Boolean(ajustes.open && !ajustes.hidden))
      horizontal.disabled = vertical.disabled = !mando.puedeTirar
      // Los botones solo hacen falta a quien apunta con los controles de «Ajustar la mira».
      centro.hidden = lanzar.hidden = estado.sencillo || !dardos || !ajustes.open
      centro.disabled = !mando.puedeTirar
      lanzar.disabled = !mando.puedeTirar || !mando.apuntado
      digital.hidden = !estado.sencillo || !dardos
      digital.disabled = !mando.puedeTirar
      digital.textContent = mando.barrido === 'x' ? 'Fijar columna' : 'Fijar altura y tirar'
      carga.hidden = !estado.sencillo || dardos
      carga.disabled = !mando.puedeTirar
      carga.textContent = mando.cargando ? 'Suelta para lanzar' : 'Toca para lanzar'
      fuerza.hidden = carga.hidden
      fuerza.value = estado.potencia ?? 0
    },
    desmontar() {
      cancelarTodo()
      ajustarSensores(false)
      clearTimeout(temporizadorClick)
      globalThis.removeEventListener?.('blur', cancelarTodo)
      globalThis.removeEventListener?.('pagehide', cancelarTodo)
      contenedor.replaceChildren()
    },
  }
}
