import { ACCION, EV, FASE } from '/core/compartido/eventos.js'
import { animar, iniciarCuentaAtras, nodo, pintarMarcador } from './plato.js'

const el = (id) => document.getElementById(id)
const vistas = {
  [FASE.SALA]: el('vista-sala'),
  [FASE.CORTINILLA]: el('vista-cortinilla'),
  [FASE.EXPLICACION]: el('vista-explicacion'),
  [FASE.JUGANDO]: el('vista-partida'),
  [FASE.MARCADOR]: el('vista-marcador'),
  [FASE.PODIO]: el('vista-podio'),
}

const socket = window.io({ autoConnect: false })
const claveSala = 'jec:host:sala'
const claveSilencio = 'jec:host:silencio'
const plato = document.querySelector('.plato')
const micro = el('presentador').querySelector('.micro')
const mensajePresentador = el('mensaje-presentador')
const botonSilencio = el('silencio')
const confeti = el('celebracion')
const duracionAtril = { iluminar: 600, saltar: 500, apagar: 1000 }
let silencio = localStorage.getItem(claveSilencio) === '1'
let ganancia
let temporizadorMensaje
let temporizadorConfeti
const atriles = new Map()
const ipSala = el('ip-sala')
let estado
let claveVista
let vistaJuego
let audio
const avisoAudio = el('aviso-audio')
const sintesis = window.speechSynthesis
let textoVoz
let temporizadorVoz

function enviarAccion(accion, datos) {
  if (socket.connected && estado) socket.emit(EV.HOST_ACCION, { accion, datos })
}

function pintarSala({ sala, urls, ips, ipElegida }) {
  el('codigo-sala').textContent = sala
  el('url-sala').textContent = urls.play
  el('url-sala').href = urls.play
  const qr = '/qr.svg?texto=' + encodeURIComponent(urls.play)
  if (el('qr-sala').getAttribute('src') !== qr) el('qr-sala').src = qr
  if (ips.join(',') !== ipSala.dataset.opciones) {
    ipSala.replaceChildren(...ips.map((ip) => new Option(ip, ip)))
    ipSala.dataset.opciones = ips.join(',')
  }
  ipSala.value = ipElegida
  el('campo-ip').hidden = ips.length < 2
}

function pintarAtriles() {
  for (const [id, atril] of atriles) {
    if (estado.jugadores.some((jugador) => jugador.id === id)) continue
    animar(atril)
    atril.remove()
    atriles.delete(id)
  }
  const enExplicacion = estado.fase === FASE.EXPLICACION
  const listos = enExplicacion ? estado.juego.entendidos : []
  for (const { id, avatar, nombre, puntos, color, conectado } of estado.jugadores) {
    let atril = atriles.get(id)
    if (!atril) {
      atril = nodo('li', 'atril')
      atril.style.setProperty('--color-jugador', color)
      atriles.set(id, atril)
      el('jugadores').append(atril)
      if (estado.fase === FASE.SALA) animar(atril, 'saltar', duracionAtril.saltar)
    }
    const anfitrion = id === estado.anfitrionId ? ' · Anfitrión' : ''
    const fuera = conectado ? '' : ' · Sin conexión'
    const texto = `${avatar} ${nombre} · ${puntos} pts${anfitrion}${fuera}`
    // Semáforo reutiliza el texto del atril para nombrar a cada jugador.
    if (atril.textContent !== texto) atril.replaceChildren(
      nodo('span', 'avatar', avatar + ' '),
      nodo('strong', 'nombre', nombre),
      nodo('span', 'separador-atril', ' · '),
      nodo('strong', 'puntos', puntos + ' pts'),
      nodo('span', 'separador-atril', anfitrion + fuera),
    )
    atril.dataset.conectado = conectado
    atril.dataset.listo = conectado && listos.includes(id)
    atril.setAttribute('aria-label', texto + (atril.dataset.listo === 'true' ? ' · Entendido' : ''))
  }
  el('zona-atriles').hidden = ![FASE.SALA, FASE.EXPLICACION, FASE.JUGANDO].includes(estado.fase)
  if (enExplicacion) {
    const conectados = estado.jugadores.filter(({ conectado }) => conectado)
    el('entendidos').textContent = `${conectados.filter(({ id }) => listos.includes(id)).length} de ${conectados.length} listos`
  }
}

function hablar() {
  if (silencio || !sintesis || !textoVoz || temporizadorVoz !== undefined) return
  const idioma = ({ lang }) => lang.replace('_', '-').toLowerCase()
  // Las voces remotas pueden necesitar conexión a internet.
  const voces = sintesis.getVoices().filter((voz) => voz.localService && idioma(voz).startsWith('es'))
  const voz = voces.find((voz) => idioma(voz) === 'es-es') ?? voces[0]
  if (!voz) return

  // Algunos motores ignoran speak() si llega justo después de cancel().
  temporizadorVoz = setTimeout(() => {
    temporizadorVoz = undefined
    if (silencio) return
    const mensaje = new SpeechSynthesisUtterance(textoVoz)
    mensaje.voice = voz
    mensaje.lang = idioma(voz)
    textoVoz = undefined
    sintesis.speak(mensaje)
  }, 50)
}

function sonido(nombre) {
  const notas = {
    pulsar: [440], acierto: [523, 659], fallo: [220, 165], tic: [660],
    eliminacion: [330, 220, 165], fanfarria: [392, 523, 659, 784],
  }[nombre]
  if (silencio || !Array.isArray(notas) || audio?.state !== 'running') return
  notas.forEach((frecuencia, i) => {
    const tono = audio.createOscillator()
    const volumen = audio.createGain()
    const inicio = audio.currentTime + 0.12 * i
    tono.frequency.value = frecuencia
    tono.type = nombre === 'fanfarria' || nombre === 'fallo' ? 'triangle' : 'sine'
    const duracion = nombre === 'fanfarria' && i === notas.length - 1 ? 0.28 : 0.11
    volumen.gain.setValueAtTime(0.001, inicio)
    volumen.gain.exponentialRampToValueAtTime(0.14, inicio + 0.012)
    volumen.gain.exponentialRampToValueAtTime(0.001, inicio + duracion)
    tono.connect(volumen).connect(ganancia)
    tono.start(inicio)
    tono.stop(inicio + duracion)
    tono.onended = () => { tono.disconnect(); volumen.disconnect() }
  })
}

function presentador(animacion, texto) {
  if (typeof texto === 'string') {
    clearTimeout(temporizadorMensaje)
    mensajePresentador.hidden = !texto
    mensajePresentador.textContent = texto
    if (texto) temporizadorMensaje = setTimeout(() => {
      mensajePresentador.hidden = true
      if (micro.dataset.efecto === 'hablar' && estado?.fase !== FASE.EXPLICACION) animar(micro)
    }, 4000)
  }
  if (animacion === 'hablar' || (!animacion && texto)) animar(micro, 'hablar')
  else if (['entrar', 'celebrar', 'burlarse'].includes(animacion)) {
    animar(micro, animacion, 680, () => {
      if (!mensajePresentador.hidden || estado?.fase === FASE.EXPLICACION) animar(micro, 'hablar')
    })
  }
}

function celebrar() {
  clearTimeout(temporizadorConfeti)
  confeti.hidden = false
  confeti.replaceChildren(...Array.from({ length: 30 }, (_, i) => {
    const papel = nodo('i')
    papel.style.setProperty('--x', Math.random() * 100 + '%')
    papel.style.setProperty('--deriva', (Math.random() * 24 - 12) + 'vw')
    papel.style.setProperty('--demora', Math.random() * 0.45 + 's')
    papel.style.setProperty('--papel', ['var(--azul)', 'var(--naranja)', 'var(--verde)', 'var(--amarillo)', 'var(--rojo)'][i % 5])
    return papel
  }))
  temporizadorConfeti = setTimeout(() => { confeti.hidden = true; confeti.replaceChildren() }, 2450)
}

function montarJuego(juego, esDemo) {
  const contenedor = document.createElement('div')
  contenedor.className = 'juego-' + juego.id
  el(esDemo ? 'demo-juego' : 'minijuego').replaceChildren(contenedor)

  const ruta = '/apps/buzzi/minijuegos/' + encodeURIComponent(juego.id)
  const css = document.createElement('link')
  css.rel = 'stylesheet'
  css.href = ruta + '/host.css'
  document.head.append(css)
  const vista = { css, contenedor, temporizadores: new Map(), eventos: [] }
  vistaJuego = vista
  const api = {
    // Una demo debe poder usar los efectos de la tele sin dirigir la partida.
    enviarAccion: (accion, datos) => {
      if (!esDemo && vista === vistaJuego) enviarAccion(accion, datos)
    },
    sonido,
    presentador,
    cuentaAtras(elemento, segundos) {
      vista.temporizadores.get(elemento)?.()
      const terminar = () => {
        vista.temporizadores.get(elemento)?.()
        vista.temporizadores.delete(elemento)
      }
      const cancelar = iniciarCuentaAtras(elemento, segundos, () => sonido('tic'), terminar)
      if (segundos > 0 && Number.isFinite(segundos)) vista.temporizadores.set(elemento, cancelar)
    },
    atriles,
  }
  import(ruta + '/host.js').then((modulo) => {
    // La fase pudo cambiar mientras llegaba el módulo.
    if (vista !== vistaJuego) return
    if (esDemo) vista.modulo = modulo.demo?.(contenedor, api)
    else {
      vista.modulo = modulo.montar(contenedor, api)
      vista.modulo?.actualizar?.(estado.juego.estado)
      // Los efectos del inicio pueden llegar antes de que se cargue el módulo.
      const eventos = vista.eventos
      vista.eventos = null
      for (const [tipo, datos] of eventos) vista.modulo?.evento?.(tipo, datos)
    }
  }).catch((error) => {
    if (vista !== vistaJuego || esDemo) return
    contenedor.textContent = 'La partida está en marcha. Usa el mando para jugar.'
    console.warn('No se pudo mostrar el minijuego:', error)
  }).finally(() => { vista.eventos = null })
}

function limpiarVista() {
  clearTimeout(temporizadorVoz)
  temporizadorVoz = undefined
  textoVoz = undefined
  sintesis?.cancel()
  if (vistaJuego) {
    const anterior = vistaJuego
    vistaJuego = null
    try {
      anterior.modulo?.desmontar?.()
    } catch (error) {
      console.warn('No se pudo desmontar el minijuego:', error)
    }
    for (const cancelar of anterior.temporizadores.values()) cancelar()
    anterior.css.remove()
    anterior.contenedor.remove()
  }
  clearTimeout(temporizadorMensaje)
  mensajePresentador.hidden = true
  animar(micro)
  clearTimeout(temporizadorConfeti)
  confeti.hidden = true
  confeti.replaceChildren()
}

function cambiarVista(juego) {
  limpiarVista()
  for (const [fase, seccion] of Object.entries(vistas)) seccion.hidden = fase !== estado.fase
  plato.dataset.fase = estado.fase
  const titulo = juego?.meta.nombre
  switch (estado.fase) {
    case FASE.SALA:
      presentador('entrar')
      break
    case FASE.CORTINILLA:
      presentador('entrar')
      el('icono-cortinilla').textContent = juego.meta.icono ?? ''
      el('titulo-cortinilla').textContent = titulo
      el('numero-ronda').textContent = `Ronda ${juego.numero} de ${juego.total}${juego.rondaFinal ? ' · Final: puntos dobles' : ''}`
      break
    case FASE.EXPLICACION: {
      el('titulo-explicacion').textContent = titulo
      const { explicacion, explicacion_corta } = juego.meta
      const frases = juego.yaJugado ? [explicacion_corta ?? explicacion?.[0]].filter(Boolean) : explicacion ?? []
      el('bocadillo').replaceChildren(...frases.map((frase) => {
        const parrafo = document.createElement('p')
        parrafo.textContent = frase
        return parrafo
      }))
      el('demo-juego').hidden = juego.yaJugado
      presentador('hablar')
      textoVoz = frases.join(' ')
      hablar()
      if (!juego.yaJugado) montarJuego(juego, true)
      break
    }
    case FASE.JUGANDO:
      el('titulo-partida').textContent = titulo + (juego.prueba ? ' · Ronda de prueba' : '')
      montarJuego(juego, false)
      break
    case FASE.MARCADOR:
      presentador('entrar')
      pintarMarcador(el('clasificacion'), estado.marcador, estado.jugadores, false)
      break
    case FASE.PODIO:
      pintarMarcador(el('clasificacion-final'), estado.marcador, estado.jugadores, true)
      presentador('celebrar')
      celebrar()
      sonido('fanfarria')
      break
  }
}

socket.on('connect', () => {
  el('conexion').textContent = 'Conectando con la sala…'
  const sala = sessionStorage.getItem(claveSala)
  socket.emit(EV.HOST_CREAR_SALA, sala ? { sala } : {}, (respuesta) => {
    if (respuesta.ok) sessionStorage.setItem(claveSala, respuesta.sala)
    else el('conexion').textContent = 'No se pudo abrir la sala.'
  })
})
socket.on('disconnect', (motivo) => {
  estado = null
  claveVista = null
  limpiarVista()
  el('conexion').textContent = motivo === 'io server disconnect'
    ? 'La tele se abrió en otra pestaña'
    : 'Sin conexión. Reconectando…'
})
socket.on('connect_error', () => {
  el('conexion').textContent = 'No se pudo conectar. Volviendo a intentar…'
})

socket.on(EV.HOST_ESTADO, (nuevoEstado) => {
  estado = nuevoEstado
  el('conexion').textContent = ''
  el('nombre-plataforma').textContent = estado.plataforma
  el('nombre-juego').textContent = estado.nombreJuego
  document.title = `${estado.nombreJuego} — ${estado.plataforma}`
  const { fase, juego } = estado
  pintarAtriles()
  const clave = JSON.stringify([estado.sala, fase, juego?.id, juego?.numero, juego?.prueba, juego?.yaJugado])
  if (clave !== claveVista) {
    claveVista = clave
    cambiarVista(juego)
  }
  if (fase === FASE.SALA) pintarSala(estado)
  if (fase === FASE.JUGANDO) vistaJuego?.modulo?.actualizar?.(juego.estado)
})

socket.on(EV.HOST_EVENTO, ({ tipo, datos }) => {
  switch (tipo) {
    case 'sonido':
      sonido(datos?.nombre)
      break
    case 'presentador':
      presentador(datos?.animacion, datos?.texto)
      break
    case 'confeti':
      celebrar()
      break
    case 'atril': {
      const atril = atriles.get(datos?.jugadorId)
      if (atril && Object.hasOwn(duracionAtril, datos.efecto)) animar(atril, datos.efecto, duracionAtril[datos.efecto])
      break
    }
    case ACCION.REPETIR_EXPLICACION:
      if (estado?.fase === FASE.EXPLICACION) cambiarVista(estado.juego)
      break
    default:
      if (estado?.fase !== FASE.JUGANDO || !vistaJuego) break
      if (vistaJuego.eventos) vistaJuego.eventos.push([tipo, datos])
      else vistaJuego.modulo?.evento?.(tipo, datos)
  }
})

ipSala.addEventListener('change', () => {
  if (!socket.connected || !estado) return
  socket.emit(EV.HOST_ELEGIR_IP, { ip: ipSala.value }, ({ ok }) => {
    if (!ok && estado?.fase === FASE.SALA) pintarSala(estado)
  })
})

const pantallaCompleta = el('pantalla-completa')
pantallaCompleta.hidden = !document.fullscreenEnabled
pantallaCompleta.addEventListener('click', async () => {
  pantallaCompleta.blur()
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    el('conexion').textContent = 'La pantalla completa no está disponible.'
  }
})
document.addEventListener('fullscreenchange', () => {
  pantallaCompleta.textContent = document.fullscreenElement ? 'Salir de pantalla completa' : 'Pantalla completa'
})

function activarAudio() {
  if (!window.AudioContext || silencio) return
  if (!audio) {
    audio = new AudioContext()
    ganancia = audio.createGain()
    ganancia.connect(audio.destination)
    audio.addEventListener('statechange', actualizarAvisoAudio)
    actualizarAvisoAudio()
  }
  if (audio.state !== 'running') audio.resume().catch(() => {})
}
function actualizarAvisoAudio() {
  avisoAudio.hidden = silencio || !window.AudioContext || audio?.state === 'running'
}
function pintarSilencio() {
  botonSilencio.textContent = silencio ? '🔇' : '🔊'
  botonSilencio.setAttribute('aria-pressed', silencio)
  if (ganancia) ganancia.gain.value = silencio ? 0 : 1
  actualizarAvisoAudio()
}
botonSilencio.addEventListener('click', () => {
  silencio = !silencio
  localStorage.setItem(claveSilencio, silencio ? '1' : '0')
  pintarSilencio()
  if (silencio) sintesis?.cancel()
  else {
    activarAudio()
    hablar()
  }
})
pintarSilencio()
document.addEventListener('pointerdown', activarAudio)
document.addEventListener('keydown', (evento) => {
  if (evento.repeat) return
  activarAudio()
  if (evento.code !== 'Space' || evento.target.closest?.('button, input, select, textarea, a, [contenteditable]')) return
  evento.preventDefault()
  enviarAccion(ACCION.SIGUIENTE)
})

// El catálogo inicial puede estar vacío y completarse durante la explicación.
sintesis?.addEventListener('voiceschanged', hablar)
sintesis?.getVoices()
socket.connect()
