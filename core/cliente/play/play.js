import { ACCION, EV, FASE, NIVEL } from '/core/compartido/eventos.js'
import { boton, crearPintorMando } from './mando.js'

const socket = window.io({ autoConnect: false })
const porId = id => document.getElementById(id)
const formulario = porId('unirse')
const enviarFormulario = formulario.querySelector('button')
const codigo = porId('sala')
const aviso = porId('aviso')
const partida = porId('partida')
const ficha = porId('ficha')
const controles = porId('controles')
const anfitrion = porId('anfitrion')
const salaUrl = new URLSearchParams(location.search).get('sala')?.trim().toUpperCase()
const claveSala = 'pulsa:sala'
const claveId = 'pulsa:jugadorId'
const canal = typeof BroadcastChannel === 'function' ? new BroadcastChannel('pulsa:mandos') : null
const errores = {
  'sala-no-existe': 'Esa sala no existe. Mira el código en la tele.',
  'nombre-repetido': 'Ese nombre ya está en uso. Elige otro.',
  'sala-llena': 'La sala está llena.',
  'partida-empezada': 'La partida ya ha empezado.',
}

let identidad
let estado
let vista
let faseAnfitrion
let bloqueo
let solicitandoBloqueo = false
let paginaActiva = true

porId('nivel').append(new Option('Adulto', NIVEL.ADULTO), new Option('Niño', NIVEL.NINO))
codigo.value = salaUrl || sessionStorage.getItem(claveSala) || localStorage.getItem(claveSala) || ''

canal?.addEventListener('message', ({ data }) => {
  if (data?.tipo === 'consulta' && data.jugadorId === identidad?.jugadorId) {
    canal.postMessage({ tipo: 'ocupado', jugadorId: data.jugadorId })
  }
})

async function recuperarIdentidad() {
  for (const almacen of [sessionStorage, localStorage]) {
    const sala = almacen.getItem(claveSala)
    const jugadorId = almacen.getItem(claveId)
    if (!sala || !jugadorId || (salaUrl && salaUrl !== sala)) continue
    // Las pestañas comparten localStorage: no reemplaces un mando que sigue abierto.
    if (!canal || !await new Promise(resolve => {
      const consulta = ({ data }) => {
        if (data?.tipo === 'ocupado' && data.jugadorId === jugadorId) terminar(true)
      }
      const espera = setTimeout(() => terminar(false), 120)
      function terminar(ocupado) {
        clearTimeout(espera)
        canal.removeEventListener('message', consulta)
        resolve(ocupado)
      }
      canal.addEventListener('message', consulta)
      canal.postMessage({ tipo: 'consulta', jugadorId })
    })) return { sala, jugadorId }
    // Si una pestaña duplicada copió sessionStorage, tampoco debe heredar su identidad.
    if (almacen === sessionStorage) {
      sessionStorage.removeItem(claveSala)
      sessionStorage.removeItem(claveId)
    }
    return null
  }
  return null
}

function guardarIdentidad(sala, jugadorId) {
  identidad = { sala, jugadorId }
  for (const almacen of [localStorage, sessionStorage]) {
    almacen.setItem(claveSala, sala)
    almacen.setItem(claveId, jugadorId)
  }
  const url = new URL(location.href)
  url.searchParams.set('sala', sala)
  history.replaceState(null, '', url)
}

function unirse(datos) {
  enviarFormulario.disabled = true
  aviso.textContent = datos.jugadorId ? 'Recuperando tu mando…' : 'Uniéndote a la sala…'
  socket.timeout(5000).emit(EV.JUGADOR_UNIRSE, datos, (error, respuesta) => {
    enviarFormulario.disabled = false
    if (!socket.connected) return
    if (respuesta?.ok) {
      guardarIdentidad(datos.sala, respuesta.jugadorId)
      aviso.textContent = ''
      formulario.hidden = true
      return
    }

    if (!error && datos.jugadorId) {
      for (const almacen of [localStorage, sessionStorage]) {
        if (almacen.getItem(claveId) === datos.jugadorId) {
          almacen.removeItem(claveId)
          almacen.removeItem(claveSala)
        }
      }
      identidad = null
    }
    aviso.textContent = error ? 'La sala no responde. Vuelve a intentarlo.' : errores[respuesta?.error] ?? 'No se pudo unir el mando.'
    formulario.hidden = false
  })
}

formulario.addEventListener('submit', evento => {
  evento.preventDefault()
  if (!socket.connected) return
  const datos = Object.fromEntries(new FormData(formulario))
  datos.sala = datos.sala.trim().toUpperCase()
  datos.nombre = datos.nombre.trim()
  if (!datos.nombre) {
    aviso.textContent = 'Escribe tu nombre.'
    porId('nombre').focus()
    return
  }
  unirse(datos)
})

function vibrar(ms = 35) {
  const duracion = Number.isFinite(ms) ? Math.min(ms, 40) : 0
  if (duracion > 0) navigator.vibrate?.(duracion)
}

function enviar(evento, datos) {
  if (!socket.connected || !estado) return
  socket.emit(evento, datos)
  if (evento === EV.JUGADOR_INPUT || evento === EV.JUGADOR_ENTENDIDO) vibrar()
}

function iniciar(datos) {
  enviar(EV.ANFITRION_ACCION, { accion: ACCION.EMPEZAR, datos })
}

function selectorJuegos() {
  const selector = document.createElement('details')
  const titulo = document.createElement('summary')
  titulo.textContent = 'Elegir juegos a mano'
  const catalogo = document.createElement('fieldset')
  const leyenda = document.createElement('legend')
  leyenda.textContent = 'Juegos disponibles'
  const mensaje = document.createElement('p')
  const empezar = boton('Empezar selección', () => {
    const juegos = [...catalogo.querySelectorAll('input:checked')].map(casilla => casilla.value)
    if (juegos.length) iniciar({ modo: 'manual', juegos })
  })
  empezar.disabled = true
  catalogo.append(leyenda, mensaje)
  selector.append(titulo, catalogo, empezar)
  catalogo.addEventListener('change', () => {
    empezar.disabled = !catalogo.querySelector('input:checked')
  })
  let cargado = false
  selector.addEventListener('toggle', async () => {
    if (!selector.open || cargado) return
    cargado = true
    mensaje.textContent = 'Cargando juegos…'
    try {
      const respuesta = await fetch('/api/minijuegos')
      if (!respuesta.ok) throw new Error('Catálogo no disponible')
      const juegos = await respuesta.json()
      mensaje.textContent = juegos.length ? '' : 'No hay juegos disponibles.'
      for (const { id, nombre, jugadores_min, jugadores_max } of juegos) {
        const etiqueta = document.createElement('label')
        const casilla = document.createElement('input')
        casilla.type = 'checkbox'
        casilla.value = id
        etiqueta.append(casilla, ' ' + nombre + ' (' + jugadores_min + '–' + jugadores_max + ' jugadores)')
        catalogo.append(etiqueta, document.createElement('br'))
      }
    } catch {
      mensaje.textContent = 'No se pudo cargar la lista. Cierra y vuelve a abrir para reintentar.'
      cargado = false
    }
  })
  return selector
}

const accionesPorFase = {
  [FASE.CORTINILLA]: [[ACCION.SIGUIENTE, 'Siguiente']],
  [FASE.EXPLICACION]: [
    [ACCION.SALTAR, 'Saltar explicación'],
    [ACCION.RONDA_PRUEBA, 'Ronda de prueba'],
    [ACCION.REPETIR_EXPLICACION, 'Repetir explicación'],
  ],
  [FASE.JUGANDO]: [[ACCION.SALTAR, 'Saltar ronda']],
  [FASE.MARCADOR]: [[ACCION.SIGUIENTE, 'Siguiente']],
}

function pintarAnfitrion() {
  const fase = estado.esAnfitrion ? estado.fase : null
  if (fase === faseAnfitrion) return
  faseAnfitrion = fase
  anfitrion.replaceChildren()
  anfitrion.hidden = !fase || fase === FASE.PODIO
  if (anfitrion.hidden) return
  if (fase === FASE.SALA) {
    anfitrion.append(boton('Empezar rápida', () => iniciar({ modo: 'rapida' })), selectorJuegos())
    return
  }
  for (const [accion, texto] of [...accionesPorFase[fase] ?? [], [ACCION.TERMINAR, 'Terminar partida']]) {
    let limite = 0
    let temporizador
    const control = boton(texto, () => {
      if (accion === ACCION.TERMINAR) {
        clearTimeout(temporizador)
        if (performance.now() >= limite) {
          limite = performance.now() + 3000
          control.textContent = '¿Seguro?'
          temporizador = setTimeout(() => { control.textContent = texto }, 3000)
          return
        }
        limite = 0
        control.textContent = texto
      }
      enviar(EV.ANFITRION_ACCION, { accion })
    })
    anfitrion.append(control)
  }
}

function desmontarVista() {
  const anterior = vista
  vista = null
  try {
    anterior?.modulo?.desmontar?.()
  } catch (error) {
    console.error('Error al desmontar el mando de ' + anterior.id, error)
  }
  anterior?.estilos?.remove()
  controles.replaceChildren()
}

const pintarMando = crearPintorMando(controles, {
  enviar: input => enviar(EV.JUGADOR_INPUT, input),
  entendido: () => enviar(EV.JUGADOR_ENTENDIDO, {}),
})

const modulos = new Map()

async function cargarMandoPersonalizado(actual, id) {
  const base = '/apps/buzzi/minijuegos/' + encodeURIComponent(id) + '/'
  if (!modulos.has(id)) modulos.set(id, import(base + 'player.js').catch(() => null))
  const modulo = await modulos.get(id)
  if (vista !== actual || !modulo?.montar) return

  const estilos = document.createElement('link')
  estilos.rel = 'stylesheet'
  estilos.href = base + 'player.css'
  document.head.append(estilos)
  actual.estilos = estilos

  const contenedor = document.createElement('div')
  contenedor.className = 'juego-' + id
  controles.replaceChildren(contenedor)
  const enviarInput = input => { if (vista === actual) enviar(EV.JUGADOR_INPUT, input) }
  try {
    actual.modulo = modulo.montar(contenedor, {
      enviar: enviarInput,
      mando: crearPintorMando(contenedor, { enviar: enviarInput, entendido: () => {} }),
      vibrar,
    }) ?? {}
  } catch (error) {
    volverAlMandoEstandar(actual, error)
    return
  }
  actualizarVista(actual)
}

function volverAlMandoEstandar(actual, error) {
  console.error('Error en el mando de ' + actual.id, error)
  desmontarVista()
  // Conserva la clave de ronda para no volver a cargar el mismo módulo fallido.
  vista = { clave: actual.clave }
  pintarMando(estado.mando, true)
}

function actualizarVista(actual) {
  try {
    actual.modulo.actualizar?.(estado)
  } catch (error) {
    volverAlMandoEstandar(actual, error)
  }
}

function pintarControles() {
  const { fase, juego, mando } = estado
  const clave = [fase, juego?.id, juego?.numero, juego?.prueba].join(':')
  if (vista?.clave === clave) {
    if (vista.modulo) actualizarVista(vista)
    else pintarMando(mando)
    return
  }

  desmontarVista()
  vista = { clave, id: juego?.id }
  pintarMando(mando, true)
  if (fase === FASE.JUGANDO && juego) cargarMandoPersonalizado(vista, juego.id)
}

function necesitaPantalla() {
  return paginaActiva && !document.hidden &&
    (estado?.fase === FASE.JUGANDO || estado?.fase === FASE.EXPLICACION)
}

async function mantenerPantalla() {
  if (!necesitaPantalla()) {
    if (bloqueo) {
      bloqueo.release().catch(() => {})
      bloqueo = null
    }
    return
  }
  if (!navigator.wakeLock || solicitandoBloqueo || (bloqueo && !bloqueo.released)) return
  solicitandoBloqueo = true
  try {
    bloqueo = await navigator.wakeLock.request('screen')
    // La fase o la visibilidad pueden haber cambiado durante la solicitud.
    if (!necesitaPantalla()) mantenerPantalla()
  } catch {
    // Si el navegador no permite mantener la pantalla encendida, el mando sigue funcionando.
  } finally {
    solicitandoBloqueo = false
  }
}

socket.on('connect', () => {
  if (identidad) unirse(identidad)
  else {
    aviso.textContent = ''
    formulario.hidden = false
  }
})

socket.on('disconnect', motivo => {
  estado = null
  faseAnfitrion = undefined
  partida.hidden = true
  formulario.hidden = true
  desmontarVista()
  mantenerPantalla()
  aviso.textContent = motivo === 'io server disconnect'
    ? 'El mando se abrió en otra pestaña. Recarga si quieres volver.'
    : 'Se perdió la conexión. Intentando volver…'
})

socket.on('connect_error', () => {
  aviso.textContent = 'Buscando la sala… Comprueba que sigues en la misma red.'
})

socket.on(EV.JUGADOR_ESTADO, nuevo => {
  if (!nuevo || nuevo.yo.id !== identidad?.jugadorId) return
  const pantallaAnterior = necesitaPantalla()
  estado = nuevo
  partida.hidden = false
  ficha.style.setProperty('--color-jugador', nuevo.yo.color)
  porId('avatar-jugador').textContent = nuevo.yo.avatar
  porId('nombre-jugador').textContent = nuevo.yo.nombre
  porId('puntos-jugador').textContent = nuevo.yo.puntos + ' puntos'
  const { fase, juego } = nuevo
  const etiqueta = {
    [FASE.CORTINILLA]: 'A continuación',
    [FASE.EXPLICACION]: 'Cómo se juega',
    [FASE.MARCADOR]: 'Marcador',
    [FASE.PODIO]: 'Podio',
  }[fase]
  const ronda = juego && juego.nombre + ' · ' + juego.numero + '/' + juego.total +
    (juego.prueba ? ' · Ronda de prueba' : '')
  porId('ronda').textContent = [etiqueta, ronda].filter(Boolean).join(' · ') || 'Mira la tele para empezar.'
  pintarAnfitrion()
  pintarControles()
  if (pantallaAnterior !== necesitaPantalla()) mantenerPantalla()
})

socket.on(EV.JUGADOR_EVENTO, ({ tipo, datos }) => {
  if (tipo === 'vibrar') vibrar(datos?.ms)
})

document.addEventListener('visibilitychange', mantenerPantalla)
window.addEventListener('pagehide', () => {
  paginaActiva = false
  mantenerPantalla()
})
window.addEventListener('pageshow', () => {
  paginaActiva = true
  mantenerPantalla()
})
identidad = await recuperarIdentidad()
socket.connect()
