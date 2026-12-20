import { crearReproductor } from '/core/cliente/comun/clips.js'

const COLORES = ['azul', 'naranja', 'verde', 'amarillo']
const esperar = ms => new Promise(resolver => setTimeout(resolver, ms))

function nodo(tipo, clase, texto) {
  const pieza = document.createElement(tipo)
  pieza.className = clase
  if (texto !== undefined) pieza.textContent = texto
  return pieza
}

function persona(estado, id) {
  return estado.participantes.find(p => p.id === id)
}

function pintarOpciones(estado) {
  const revelar = estado.fase === 'revelar'
  const lista = nodo('ol', 'tararea-opciones')
  estado.opciones.forEach((texto, i) => {
    const opcion = nodo('li', 'tararea-opcion tararea-' + COLORES[i], texto)
    // La misma forma que el botón del mando (estilo.css).
    opcion.dataset.forma = i
    if (revelar) opcion.classList.add(texto === estado.respuesta ? 'tararea-correcta' : 'tararea-apagada')
    lista.append(opcion)
  })
  return lista
}

function pintarEstado(estado) {
  const tarareador = persona(estado, estado.tarareadorId)
  const fase = estado.fase
  const centro = nodo('div', 'tararea-centro')
  if (fase === 'tararear' || fase === 'saltado') {
    const micro = nodo('div', 'tararea-micro', fase === 'saltado' ? '🔇' : '🎤')
    micro.setAttribute('aria-hidden', 'true')
    const titulo = nodo('h2', 'tararea-titulo', fase === 'saltado'
      ? 'Sin micro no hay concierto'
      : (tarareador?.nombre ?? 'Alguien') + ' tararea una canción')
    const pista = nodo('p', 'tararea-pista', fase === 'saltado'
      ? 'Este turno se salta. ¡Siguiente artista!'
      : 'Sin letra, solo «la la la». Silencio en el sofá.')
    centro.append(micro, titulo, pista)
    return centro
  }
  const izquierda = nodo('div', 'tararea-sonido')
  const ondas = nodo('div', 'tararea-ondas')
  ondas.setAttribute('aria-hidden', 'true')
  for (let i = 0; i < 7; i++) ondas.append(nodo('span', 'tararea-onda'))
  izquierda.append(nodo('div', 'tararea-nota', fase === 'revelar' ? '🎼' : '🎶'), ondas,
    nodo('p', 'tararea-quien', fase === 'revelar' ? 'Era «' + estado.respuesta + '»' : '¿Qué canción tararea ' + (tarareador?.nombre ?? 'alguien') + '?'))
  centro.append(izquierda, pintarOpciones(estado))
  return centro
}

function pintarJugadores(estado) {
  const fila = nodo('ul', 'tararea-jugadores')
  const resultados = new Map((estado.resultados ?? []).map(r => [r.id, r]))
  for (const p of estado.participantes) {
    if (p.id === estado.tarareadorId) continue
    const resultado = resultados.get(p.id)
    const marca = estado.fase === 'revelar'
      ? (resultado?.acierto ? '✅' : resultado?.eleccion === null ? '⏳' : '❌')
      : estado.fase === 'adivinar' ? (p.listo ? '✓' : '…') : ''
    const item = nodo('li', 'tararea-jugador', (p.avatar || '●') + ' ' + p.nombre + ' ' + marca)
    if (resultado?.acierto) item.classList.add('tararea-acierto')
    fila.append(item)
  }
  return fila
}

export function montar(contenedor, api) {
  const plato = nodo('section', 'tararea-plato')
  const cabecera = nodo('header', 'tararea-cabecera')
  const logo = nodo('strong', 'tararea-logo', '🎤 Tararea')
  const turno = nodo('span', 'tararea-turno')
  const reloj = nodo('span', 'tararea-reloj')
  cabecera.append(logo, turno, reloj)
  const cuerpo = nodo('div', 'tararea-cuerpo')
  plato.append(cabecera, cuerpo)
  contenedor.replaceChildren(plato)

  const reproductor = crearReproductor(api)
  let secuencia = 0
  let audioActual = null
  let anterior

  // La tele repite el tarareo una sola vez: dos pasadas y a elegir.
  async function sonar(url) {
    const mia = ++secuencia
    if (!await reproductor.reproducir(url, 9000) || mia !== secuencia) return
    await esperar(1500)
    if (mia === secuencia) await reproductor.reproducir(url, 9000)
  }

  return {
    actualizar(estado) {
      if (!estado?.fase) return
      reloj.textContent = estado.segundos + ' s'
      if (estado.audio !== audioActual) {
        audioActual = estado.audio
        secuencia++
        reproductor.parar()
        if (audioActual && estado.fase === 'adivinar') sonar(audioActual)
      }
      if (estado.fase === 'revelar') {
        secuencia++
        reproductor.parar()
      }
      const { segundos, ...tablero } = estado
      const clave = JSON.stringify(tablero)
      if (clave === anterior) return
      anterior = clave
      plato.dataset.fase = estado.fase
      turno.textContent = 'Turno ' + estado.ronda + ' / ' + estado.total
      cuerpo.replaceChildren(pintarEstado(estado), pintarJugadores(estado))
    },
    desmontar() {
      secuencia++
      reproductor.liberar()
      contenedor.replaceChildren()
    },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('tararea-demo')
  const vista = montar(contenedor, {})
  const base = {
    fase: 'tararear', ronda: 1, total: 1, segundos: 8, tarareadorId: 'm1', maxSegundos: 8, audio: null,
    participantes: [
      { id: 'm1', nombre: 'Sol', avatar: '🦊', listo: false },
      { id: 'm2', nombre: 'Luna', avatar: '🐼', listo: false },
    ],
  }
  vista.actualizar(base)
  const opciones = ['Cumpleaños feliz', 'Los pollitos dicen', 'Jingle Bells', 'Pimpón']
  const t1 = setTimeout(() => vista.actualizar({ ...base, fase: 'adivinar', opciones, segundos: 6 }), 2500)
  const t2 = setTimeout(() => vista.actualizar({
    ...base, fase: 'revelar', opciones, respuesta: 'Cumpleaños feliz', segundos: 3,
    resultados: [{ id: 'm2', eleccion: 0, acierto: true }],
  }), 5500)
  return { desmontar() {
    clearTimeout(t1)
    clearTimeout(t2)
    contenedor.classList.remove('tararea-demo')
    vista.desmontar()
  } }
}
