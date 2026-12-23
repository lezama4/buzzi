import { crearReproductor } from '/core/cliente/comun/clips.js'

function nodo(tipo, clase, texto) {
  const pieza = document.createElement(tipo)
  pieza.className = clase
  if (texto !== undefined) pieza.textContent = texto
  return pieza
}

function estadoDe(p, fase) {
  if (p.cpu) return fase === 'grabar' ? '🤖 sin voz' : '🤖 vota al azar'
  if (fase === 'grabar') return p.sinMicro ? '🔇 sin micro' : p.listo ? '✓ grabado' : '🎙️ grabando…'
  if (fase === 'votar') return p.listo ? '✓ ha votado' : 'pensando…'
  return ''
}

function pintarFrase(estado) {
  return nodo('p', 'voces-frase', '«' + estado.frase + '»')
}

function pintarGente(estado) {
  const lista = nodo('ul', 'voces-gente')
  for (const p of estado.participantes) {
    const item = nodo('li', 'voces-persona', (p.avatar || '●') + ' ' + p.nombre + ' ' + estadoDe(p, estado.fase))
    if (p.listo) item.classList.add('voces-listo')
    lista.append(item)
  }
  return lista
}

function pintarLetras(estado) {
  const fila = nodo('ol', 'voces-letras')
  estado.letras.forEach((letra, i) => {
    const pieza = nodo('li', 'voces-letra', letra)
    if (estado.fase === 'escuchar' && i === estado.actual) pieza.classList.add('voces-suena')
    fila.append(pieza)
  })
  return fila
}

function pintarRanking(estado) {
  const nombres = new Map(estado.participantes.map(p => [p.id, p]))
  const lista = nodo('ol', 'voces-ranking')
  estado.resultados.forEach((r, i) => {
    const persona = nombres.get(r.jugadorId)
    const item = nodo('li', 'voces-fila')
    if (i === 0 && r.votos) item.classList.add('voces-ganadora')
    item.append(
      nodo('b', 'voces-fila-letra', r.letra),
      nodo('span', 'voces-fila-quien', (persona?.avatar || '●') + ' ' + (persona?.nombre ?? '?')),
      nodo('span', 'voces-fila-voz', r.voz.icono + ' ' + r.voz.nombre),
      nodo('span', 'voces-fila-votos', r.votos + (r.votos === 1 ? ' voto' : ' votos')),
      nodo('strong', 'voces-fila-puntos', '+' + r.puntos),
    )
    lista.append(item)
  })
  return lista
}

function pintarEstado(estado) {
  const centro = nodo('div', 'voces-centro')
  switch (estado.fase) {
    case 'grabar':
      centro.append(nodo('div', 'voces-micro', '🎙️'), nodo('h2', 'voces-titulo', 'Di la frase con tu voz loca'),
        pintarFrase(estado), nodo('p', 'voces-pista', 'Mira tu mando: te ha tocado una voz distinta.'))
      break
    case 'escuchar':
      centro.append(nodo('div', 'voces-grande', estado.letras[estado.actual]), nodo('h2', 'voces-titulo', 'Suena la voz ' + estado.letras[estado.actual]),
        pintarFrase(estado), pintarLetras(estado))
      break
    case 'votar':
      centro.append(nodo('h2', 'voces-titulo', '¿Qué voz ha sido más graciosa?'), pintarFrase(estado), pintarLetras(estado),
        nodo('p', 'voces-pista', 'Vota en el mando. La tuya no vale.'))
      break
    case 'revelar':
      centro.append(nodo('h2', 'voces-titulo', '¡Se descubren las voces!'), pintarRanking(estado))
      break
    default:
      centro.append(nodo('div', 'voces-micro', '🔇'), nodo('h2', 'voces-titulo', 'Nadie ha grabado'),
        nodo('p', 'voces-pista', 'La próxima ronda, con más ganas.'))
  }
  return centro
}

export function montar(contenedor, api) {
  const plato = nodo('section', 'voces-plato')
  const cabecera = nodo('header', 'voces-cabecera')
  const logo = nodo('strong', 'voces-logo', '🎙️ Voces locas')
  const ronda = nodo('span', 'voces-ronda')
  const reloj = nodo('span', 'voces-reloj')
  cabecera.append(logo, ronda, reloj)
  const cuerpo = nodo('div', 'voces-cuerpo')
  plato.append(cabecera, cuerpo)
  contenedor.replaceChildren(plato)

  const reproductor = crearReproductor(api)
  let audioActual = null
  let anterior

  return {
    actualizar(estado) {
      if (!estado?.fase) return
      reloj.textContent = estado.segundos + ' s'
      if (estado.siguiente) reproductor.precargar(estado.siguiente)
      if (estado.audio !== audioActual) {
        audioActual = estado.audio ?? null
        reproductor.parar()
        // Una voz dura 6 s como mucho y el servidor pasa a la siguiente a los 6,5 s.
        if (audioActual) reproductor.reproducir(audioActual, 6400)
      }
      const { segundos, ...tablero } = estado
      const clave = JSON.stringify(tablero)
      if (clave === anterior) return
      anterior = clave
      plato.dataset.fase = estado.fase
      ronda.textContent = 'Ronda ' + estado.ronda + ' / ' + estado.total
      cuerpo.replaceChildren(pintarEstado(estado), pintarGente(estado))
    },
    desmontar() {
      reproductor.liberar()
      contenedor.replaceChildren()
    },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('voces-demo')
  const vista = montar(contenedor, {})
  const base = {
    fase: 'grabar', ronda: 1, total: 1, segundos: 8, maxSegundos: 6, frase: 'El pato de goma dice que hoy manda él en la bañera.',
    participantes: [
      { id: 'm1', nombre: 'Sol', avatar: '🦊', listo: true },
      { id: 'm2', nombre: 'Luna', avatar: '🐼', listo: false },
    ],
  }
  vista.actualizar(base)
  const t1 = setTimeout(() => vista.actualizar({ ...base, fase: 'escuchar', letras: ['A', 'B'], actual: 0, segundos: 5 }), 3000)
  const t2 = setTimeout(() => vista.actualizar({
    ...base, fase: 'revelar', letras: ['A', 'B'], segundos: 3,
    resultados: [
      { letra: 'B', jugadorId: 'm2', votos: 1, puntos: 150, voz: { nombre: 'De pirata', icono: '🏴‍☠️' } },
      { letra: 'A', jugadorId: 'm1', votos: 0, puntos: 50, voz: { nombre: 'De robot', icono: '🤖' } },
    ],
  }), 5500)
  return { desmontar() {
    clearTimeout(t1)
    clearTimeout(t2)
    contenedor.classList.remove('voces-demo')
    vista.desmontar()
  } }
}
