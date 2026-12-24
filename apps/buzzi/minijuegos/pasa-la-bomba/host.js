// Decorado: una fiesta de cumpleaños de noche, con guirnaldas, globos de fondo y suelo de madera.
const FIESTA = `<svg viewBox="0 0 1950 1000" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs>
    <linearGradient id="bomba-pared" x2="0" y2="1">
      <stop stop-color="#241446"/><stop offset=".6" stop-color="#4b1f6b"/><stop offset="1" stop-color="#7a2f72"/>
    </linearGradient>
    <radialGradient id="bomba-foco" cx=".5" cy=".42" r=".55">
      <stop stop-color="#ffe9b8" stop-opacity=".38"/><stop offset="1" stop-color="#ffe9b8" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <path fill="url(#bomba-pared)" d="M0 0h1950v1000H0z"/>
  <path fill="url(#bomba-foco)" d="M0 0h1950v1000H0z"/>
  <g stroke="#ffffff10" stroke-width="10"><path d="M200 0l-60 1000M520 0l-30 1000M1430 0l30 1000M1750 0l60 1000"/></g>
  <path fill="none" stroke="#1b1036" stroke-width="6" d="M0 40q245 110 490 0t490 0 490 0 480 0"/>
  <g>
    <path fill="#ff5a4e" d="M110 70l40 10-20 50z"/><path fill="#ffd447" d="M290 105l40-5-14 52z"/><path fill="#5fd0ff" d="M470 90l38 14-28 46z"/>
    <path fill="#8be36a" d="M650 105l40-5-14 52z"/><path fill="#ff8acb" d="M830 90l38 14-28 46z"/><path fill="#ff5a4e" d="M1010 105l40-5-14 52z"/>
    <path fill="#ffd447" d="M1190 90l38 14-28 46z"/><path fill="#5fd0ff" d="M1370 105l40-5-14 52z"/><path fill="#8be36a" d="M1550 90l38 14-28 46z"/>
    <path fill="#ff8acb" d="M1730 105l40-5-14 52z"/>
  </g>
  <g fill="#ffd447"><circle cx="150" cy="330" r="6"/><circle cx="1800" cy="290" r="6"/><circle cx="310" cy="430" r="5"/><circle cx="1650" cy="410" r="5"/></g>
  <g stroke-linecap="round" fill="none" stroke-width="5">
    <path stroke="#ff5a4e" d="M120 320q20 60-10 120"/><path stroke="#5fd0ff" d="M1830 300q-25 70 10 130"/>
  </g>
  <g><ellipse cx="150" cy="300" rx="42" ry="54" fill="#ff5a4e"/><ellipse cx="1830" cy="280" rx="42" ry="54" fill="#5fd0ff"/>
    <ellipse cx="250" cy="360" rx="34" ry="44" fill="#ffd447"/><ellipse cx="1730" cy="350" rx="34" ry="44" fill="#8be36a"/></g>
  <path fill="#6b3b22" d="M0 880h1950v120H0z"/><path fill="#8a5130" d="M0 880h1950v26H0z"/>
  <path stroke="#4c2815" stroke-width="5" d="M0 944h1950M300 906v38M800 906v38M1300 906v38M1750 906v38M550 944v56M1050 944v56M1550 944v56"/>
</svg>`

// Misma silueta que el globo de «Infla el globo», pintada con el color de quien lo tiene.
const GLOBO = `<svg viewBox="0 0 100 130" aria-hidden="true">
  <path class="bomba-color" d="M50 112l-9 14q9 5 18 0z"/>
  <path class="bomba-color" d="M50 2C22 2 4 23 4 51c0 31 28 56 46 63 18-7 46-32 46-63C96 23 78 2 50 2z"/>
  <path fill="#05081c" opacity=".2" d="M78 12c10 34-2 74-42 92 5 4 10 8 14 10 18-7 46-32 46-63 0-17-7-31-18-39z"/>
  <path fill="#fff" opacity=".75" d="M24 24c-9 9-12 20-10 30 6-3 7-20 18-28 3-4-4-6-8-2z"/>
</svg>`

const TROZOS = 16
const ESTADO_VACIO = { fase: 'pregunta', globo: 1, aire: 0, jugadores: [] }

function elemento(etiqueta, clase, texto = '') {
  const nodo = document.createElement(etiqueta)
  if (clase) nodo.className = clase
  nodo.textContent = texto
  return nodo
}

function numero(valor) {
  return Number(valor).toLocaleString('es-ES')
}

// Los trozos de goma salen en abanico, siempre igual: la tele no necesita azar.
function crearTrozos() {
  const caja = elemento('div', 'bomba-trozos')
  for (let i = 0; i < TROZOS; i++) {
    const trozo = elemento('span', 'bomba-trozo')
    const angulo = i / TROZOS * 2 * Math.PI
    const alcance = 9 + (i % 3) * 4
    trozo.style.setProperty('--dx', (Math.cos(angulo) * alcance).toFixed(2) + 'cqw')
    trozo.style.setProperty('--dy', (Math.sin(angulo) * alcance * 0.8).toFixed(2) + 'cqw')
    trozo.style.setProperty('--giro', (i % 2 ? 1 : -1) * (120 + i * 25) + 'deg')
    caja.append(trozo)
  }
  return caja
}

function crearVista(contenedor) {
  const escena = elemento('div', 'decorado')
  escena.innerHTML = FIESTA
  const pregunta = elemento('p', 'bomba-pregunta')
  pregunta.setAttribute('role', 'status')
  const duda = elemento('p', 'bomba-duda')
  const escenario = elemento('div', 'bomba-escenario')
  const tamano = elemento('div', 'bomba-tamano')
  const temblor = elemento('div', 'bomba-temblor')
  temblor.innerHTML = GLOBO
  tamano.append(temblor)
  const trozos = crearTrozos()
  escenario.append(tamano, trozos)
  const cartel = elemento('p', 'bomba-cartel')
  const fila = elemento('div', 'bomba-fila')
  escena.append(pregunta, duda, escenario, cartel, fila)
  contenedor.replaceChildren(escena)
  const chips = new Map()
  let titularAnterior = null

  function chip(id) {
    if (chips.has(id)) return chips.get(id)
    const caja = elemento('div', 'bomba-chip')
    const avatar = elemento('span', 'bomba-avatar')
    const nombre = elemento('strong', 'bomba-nombre')
    caja.append(avatar, nombre)
    fila.append(caja)
    const nuevo = { caja, avatar, nombre }
    chips.set(id, nuevo)
    return nuevo
  }

  function pintarFila({ jugadores, titularId, caidoId }) {
    for (const { id, nombre, avatar, color, vivo, conectado } of jugadores) {
      const pieza = chip(id)
      pieza.caja.style.setProperty('--color-jugador', color ?? '#73b9ff')
      pieza.caja.dataset.vivo = vivo
      pieza.caja.dataset.titular = id === titularId && vivo
      pieza.caja.dataset.caido = id === caidoId
      pieza.caja.dataset.fuera = !conectado
      pieza.avatar.textContent = vivo ? (avatar ?? '🙂') : '💥'
      pieza.nombre.textContent = nombre ?? ''
    }
  }

  // Lo que dice cada momento del juego: arriba la pregunta, en grande «mayor o menor».
  function textos(estado, titular) {
    const nombre = titular?.nombre ?? 'Alguien'
    const caido = estado.jugadores.find(({ id }) => id === estado.caidoId)
    const ganador = estado.jugadores.find(({ id }) => id === estado.ganadorId)
    switch (estado.fase) {
      case 'dato': {
        const { acierto, respuesta } = estado.revelado
        return { arriba: estado.pregunta, grande: (acierto ? '✔ ' : '✖ ') + 'Eran ' + numero(respuesta) + ' ' + estado.unidad,
          abajo: acierto ? '¡Bien, ' + nombre + '!' : 'Fallo… ' + nombre + ' sigue con el globo' }
      }
      case 'pasar':
        return { arriba: '¡Acertó!', grande: '¿A quién se lo pasa?', abajo: nombre + ' elige… ' + estado.plazo + ' s' }
      case 'estallido': {
        const acertaron = estado.acertaron.map(id => estado.jugadores.find(j => j.id === id)?.nombre).filter(Boolean)
        return { arriba: '¡El globo ha explotado!', grande: '¡PUM!',
          abajo: (caido?.nombre ?? 'Alguien') + ' se queda fuera' + (acertaron.length ? ' · Apuesta acertada: ' + acertaron.join(', ') + ' +20' : '') }
      }
      case 'fin':
        return { arriba: 'Se acabó la patata', grande: '¡Gana ' + (ganador?.nombre ?? 'alguien') + '!', abajo: ' ' }
      default:
        return { arriba: estado.pregunta ?? ' ', grande: 'MAYOR o MENOR que ' + numero(estado.referencia),
          abajo: (titular ? nombre + ' tiene el globo' : ' ') + (estado.unidad ? ' · ' + estado.unidad : '') }
    }
  }

  return {
    actualizar(estado = ESTADO_VACIO) {
      const titular = estado.jugadores.find(({ id }) => id === estado.titularId)
      const { arriba, grande, abajo } = textos(estado, titular)
      pregunta.textContent = arriba
      duda.textContent = grande
      cartel.textContent = abajo
      escena.dataset.fase = estado.fase
      // El tamaño sale solo del aire que lleva: crece siempre y no marca ningún tope.
      tamano.style.setProperty('--tam', (0.42 + estado.aire * 0.014).toFixed(3))
      temblor.style.setProperty('--temblor', Math.min(1.3, estado.aire / 40).toFixed(2))
      temblor.dataset.tiembla = estado.aire >= 6 && estado.fase === 'pregunta'
      escenario.style.setProperty('--color-jugador', titular?.color ?? '#ff5a4e')
      if (estado.titularId !== titularAnterior) {
        titularAnterior = estado.titularId
        escenario.classList.remove('bomba-bote')
        void escenario.offsetWidth
        escenario.classList.add('bomba-bote')
      }
      pintarFila(estado)
    },
    desmontar() {
      contenedor.replaceChildren()
    },
  }
}

export function montar(contenedor) {
  return crearVista(contenedor)
}

const NOMBRES = [
  { id: 'a', nombre: 'Ana', avatar: '🦊', color: '#73b9ff' },
  { id: 'b', nombre: 'Leo', avatar: '🐼', color: '#ffaf73' },
  { id: 'c', nombre: 'Mía', avatar: '🐸', color: '#adeb93' },
]

// Demostración corta: se contesta, se pasa el globo y al final explota.
export function demo(contenedor) {
  const vista = crearVista(contenedor)
  let paso = 0
  const jugadores = (caido) => NOMBRES.map(jugador => ({ ...jugador, conectado: true, vivo: jugador.id !== caido }))
  const pregunta = { pregunta: '¿Cuántas patas tiene una araña?', unidad: 'patas', referencia: 6 }
  const guion = [
    { fase: 'pregunta', aire: 2, titularId: 'a', ...pregunta },
    { fase: 'pregunta', aire: 5, titularId: 'a', ...pregunta },
    { fase: 'dato', aire: 5, titularId: 'a', ...pregunta, revelado: { respuesta: 8, acierto: true, eligio: 'mayor' } },
    { fase: 'pasar', aire: 5, titularId: 'a', plazo: 5 },
    { fase: 'pregunta', aire: 6, titularId: 'b', ...pregunta, pregunta: '¿Cuántos días tiene febrero?', unidad: 'días', referencia: 31 },
    { fase: 'pregunta', aire: 9, titularId: 'b', pregunta: '¿Cuántos días tiene febrero?', unidad: 'días', referencia: 31 },
    { fase: 'estallido', aire: 10, titularId: 'b', caidoId: 'b', acertaron: [] },
    { fase: 'estallido', aire: 10, titularId: 'b', caidoId: 'b', acertaron: [] },
  ]
  const pintar = () => {
    const estado = guion[Math.min(paso++, guion.length - 1)]
    vista.actualizar({ globo: 1, ...estado, jugadores: jugadores(estado.fase === 'estallido' ? 'b' : null) })
  }
  pintar()
  const reloj = setInterval(pintar, 1000)
  return {
    desmontar() {
      clearInterval(reloj)
      vista.desmontar()
    },
  }
}
