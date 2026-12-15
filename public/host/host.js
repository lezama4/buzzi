import { ACCION, EV, FASE } from '/shared/eventos.js'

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
const claveSala = 'pulsa:host:sala'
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
    atril.remove()
    atriles.delete(id)
  }
  for (const jugador of estado.jugadores) {
    let atril = atriles.get(jugador.id)
    if (!atril) {
      atril = document.createElement('li')
      atril.className = 'atril'
      atril.style.setProperty('--color-jugador', jugador.color)
      atriles.set(jugador.id, atril)
      el('jugadores').append(atril)
    }
    const anfitrion = jugador.id === estado.anfitrionId ? ' · Anfitrión' : ''
    const fuera = jugador.conectado ? '' : ' · Sin conexión'
    const texto = `${jugador.avatar} ${jugador.nombre} · ${jugador.puntos} pts${anfitrion}${fuera}`
    if (atril.textContent !== texto) atril.textContent = texto
  }
  el('zona-atriles').hidden = ![FASE.SALA, FASE.EXPLICACION, FASE.JUGANDO].includes(estado.fase)
}

function pintarMarcador() {
  const final = estado.fase === FASE.PODIO
  const lista = el(final ? 'clasificacion-final' : 'clasificacion')
  const anterior = estado.marcador.map(({ puntosAntes }) => puntosAntes)
  const maximo = Math.max(1, ...anterior, ...estado.marcador.map(({ puntos }) => puntos))
  const filas = estado.marcador.map(({ jugadorId, puntos, puntosAntes }) => {
    const jugador = estado.jugadores.find(({ id }) => id === jugadorId)
    const fila = document.createElement('li')
    fila.textContent = `${jugador?.avatar ?? ''} ${jugador?.nombre ?? ''} · ${puntos} pts`
    if (!final) {
      const barra = document.createElement('span')
      const porcentaje = (valor) => Math.max(0, valor) / maximo * 100 + '%'
      barra.className = 'barra-puntos'
      barra.setAttribute('aria-hidden', 'true')
      barra.style.width = porcentaje(puntosAntes)
      fila.append(barra)
      requestAnimationFrame(() => requestAnimationFrame(() => {
        barra.style.width = porcentaje(puntos)
      }))
    }
    return fila
  })
  lista.replaceChildren(...filas)
}

function hablar() {
  if (!sintesis || !textoVoz || temporizadorVoz !== undefined) return
  const idioma = ({ lang }) => lang.replace('_', '-').toLowerCase()
  // Las voces remotas pueden necesitar conexión a internet.
  const voces = sintesis.getVoices().filter((voz) => voz.localService && idioma(voz).startsWith('es'))
  const voz = voces.find((voz) => idioma(voz) === 'es-es') ?? voces[0]
  if (!voz) return

  // Algunos motores ignoran speak() si llega justo después de cancel().
  temporizadorVoz = setTimeout(() => {
    const mensaje = new SpeechSynthesisUtterance(textoVoz)
    mensaje.voice = voz
    mensaje.lang = idioma(voz)
    textoVoz = undefined
    temporizadorVoz = undefined
    sintesis.speak(mensaje)
  }, 50)
}

function sonido(nombre) {
  const notas = {
    pulsar: [440], acierto: [523, 659], fallo: [220, 165], tic: [660],
    eliminacion: [330, 165], fanfarria: [392, 523, 659],
  }[nombre]
  if (!Array.isArray(notas) || audio?.state !== 'running') return
  notas.forEach((frecuencia, i) => {
    const tono = audio.createOscillator()
    const volumen = audio.createGain()
    const inicio = audio.currentTime + 0.12 * i
    tono.frequency.value = frecuencia
    volumen.gain.value = 0.1
    tono.connect(volumen).connect(audio.destination)
    tono.start(inicio)
    tono.stop(inicio + 0.1)
  })
}

function presentador(animacion, texto) {
  const mensaje = el('presentador')
  mensaje.dataset.animacion = animacion ?? ''
  if (typeof texto === 'string') {
    mensaje.textContent = texto
    mensaje.hidden = !texto
  }
}

function montarJuego(juego, esDemo) {
  const contenedor = document.createElement('div')
  contenedor.className = 'juego-' + juego.id
  el(esDemo ? 'demo-juego' : 'minijuego').replaceChildren(contenedor)

  const ruta = '/games/' + encodeURIComponent(juego.id)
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
      clearInterval(vista.temporizadores.get(elemento))
      const fin = performance.now() + Math.max(0, segundos) * 1000
      function mostrar() {
        const restantes = Math.max(0, Math.ceil((fin - performance.now()) / 1000))
        elemento.textContent = restantes
        if (!restantes) {
          clearInterval(vista.temporizadores.get(elemento))
          vista.temporizadores.delete(elemento)
        }
      }
      vista.temporizadores.set(elemento, setInterval(mostrar, 100))
      mostrar()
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
    for (const temporizador of anterior.temporizadores.values()) clearInterval(temporizador)
    anterior.css.remove()
    anterior.contenedor.remove()
  }
  el('presentador').hidden = true
  el('celebracion').hidden = true
}

function cambiarVista(juego) {
  limpiarVista()
  for (const [fase, seccion] of Object.entries(vistas)) seccion.hidden = fase !== estado.fase
  const titulo = juego?.meta.nombre
  switch (estado.fase) {
    case FASE.CORTINILLA:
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
    case FASE.PODIO:
      pintarMarcador()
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
  el('nombre-juego').textContent = estado.nombreJuego
  const { fase, juego } = estado
  pintarAtriles()
  const clave = JSON.stringify([estado.sala, fase, juego?.id, juego?.numero, juego?.prueba, juego?.yaJugado])
  if (clave !== claveVista) {
    claveVista = clave
    cambiarVista(juego)
  }
  if (fase === FASE.SALA) pintarSala(estado)
  if (fase === FASE.JUGANDO) vistaJuego?.modulo?.actualizar?.(juego.estado)
  if (fase === FASE.EXPLICACION) {
    const listos = estado.jugadores.filter(({ id, conectado }) => conectado && juego.entendidos.includes(id))
    const conectados = estado.jugadores.filter(({ conectado }) => conectado)
    el('entendidos').textContent = `${listos.length} de ${conectados.length} listos`
  }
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
      el('celebracion').hidden = false
      break
    case 'atril': {
      const atril = atriles.get(datos?.jugadorId)
      if (atril) atril.dataset.efecto = datos.efecto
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
  if (!window.AudioContext) return
  if (!audio) {
    audio = new AudioContext()
    audio.addEventListener('statechange', actualizarAvisoAudio)
    actualizarAvisoAudio()
  }
  if (audio.state !== 'running') audio.resume().catch(() => {})
}
function actualizarAvisoAudio() {
  avisoAudio.hidden = !window.AudioContext || audio?.state === 'running'
}
actualizarAvisoAudio()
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
