function crear(tag, clase, texto = '') {
  const nodo = document.createElement(tag)
  nodo.className = clase
  nodo.textContent = texto
  return nodo
}

// Decorado: el escenario de un concierto. Dibujo fijo: lo que se enciende son los golpes del ritmo.
const CONCIERTO = `<svg viewBox="0 0 1950 1000" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs>
    <linearGradient id="ritmo-fondo" x2="0" y2="1"><stop stop-color="#12082e"/><stop offset="1" stop-color="#4a1550"/></linearGradient>
    <linearGradient id="ritmo-foco" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".34"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  </defs>
  <path fill="url(#ritmo-fondo)" d="M0 0h1950v1000H0z"/>
  <g fill="url(#ritmo-foco)"><path d="M420 30l-330 850h420zM760 30l-90 850h420zM1190 30l-330 850h420zM1530 30l-90 850h420z"/></g>
  <path fill="#2a2140" d="M330 0h1290v34H330z"/>
  <g fill="#ffd447"><circle cx="420" cy="40" r="26"/><circle cx="1530" cy="40" r="26"/></g><g fill="#5fe3f0"><circle cx="760" cy="40" r="26"/><circle cx="1190" cy="40" r="26"/></g>
  <path fill="#8d1738" d="M0 0h230q-30 330-110 560T60 900H0zM1950 0h-230q30 330 110 560t60 340h60z"/>
  <path fill="#6b0f2c" d="M70 0h50q-10 330-60 560T20 900H0V600Q60 330 70 0zM1880 0h-50q10 330 60 560t40 340h20V600q-60-270-70-600z"/>
  <path fill="#26103c" d="M0 880h1950v120H0z"/><path fill="#ff5fa8" d="M0 880h1950v10H0z"/>
  <g><path fill="#151022" d="M60 640h170v250H60zM1720 640h170v250h-170z"/><g fill="#3d3358"><circle cx="145" cy="705" r="42"/><circle cx="145" cy="815" r="58"/><circle cx="1805" cy="705" r="42"/><circle cx="1805" cy="815" r="58"/></g></g>
</svg>`

const NOTA_HZ = 660
const LUZ_MS = 170

// Una pista: puntos colocados según el momento de cada golpe (en ms) sobre una escala común.
function pista(marcas, escala, color) {
  const linea = crear('div', 'ritmo-pista')
  if (color) linea.style.setProperty('--tinta', color)
  for (const marca of marcas) {
    const punto = crear('span', 'ritmo-golpe')
    // Se deja un margen a los lados para que el primer y el último punto no se corten.
    punto.style.left = 4 + 92 * Math.min(1, marca / escala) + '%'
    linea.append(punto)
  }
  return linea
}

function crearVista(contenedor, api = {}) {
  const titulo = crear('h3', 'ritmo-ronda')
  const aviso = crear('p', 'ritmo-aviso')
  aviso.setAttribute('role', 'status')
  const cuerpo = crear('div', 'ritmo-cuerpo')
  const escena = crear('div', 'decorado')
  const cabecera = crear('div', 'decorado-aviso')
  cabecera.append(titulo, aviso)
  escena.innerHTML = CONCIERTO
  escena.append(cabecera, cuerpo)
  contenedor.replaceChildren(escena)
  let clave = ''
  let escucha
  let relojes = []
  let tonos = []

  function callar() {
    relojes.forEach(clearTimeout)
    relojes = []
    // Los tonos ya programados en Web Audio también se cancelan al salir.
    for (const tono of tonos) {
      try { tono.stop() } catch { /* ya había terminado */ }
    }
    tonos = []
  }

  // Programa un golpe: tono generado (sin archivos) por la salida de audio de la tele.
  function tocar(msDesdeAhora) {
    const salida = api.salidaAudio?.()
    if (!salida) return
    const audio = salida.context
    const inicio = audio.currentTime + msDesdeAhora / 1000
    const tono = audio.createOscillator()
    const volumen = audio.createGain()
    tono.type = 'triangle'
    tono.frequency.value = NOTA_HZ
    volumen.gain.setValueAtTime(0.001, inicio)
    volumen.gain.exponentialRampToValueAtTime(0.3, inicio + 0.01)
    volumen.gain.exponentialRampToValueAtTime(0.001, inicio + 0.16)
    tono.connect(volumen).connect(salida)
    tono.start(inicio)
    tono.stop(inicio + 0.2)
    tonos.push(tono)
  }

  function tocarRitmo({ patron, tiempos }) {
    callar()
    const luces = pista(patron, patron.at(-1))
    luces.classList.add('ritmo-luces')
    cuerpo.replaceChildren(luces)
    tiempos.forEach((ms, indice) => {
      tocar(ms)
      const luz = luces.children[indice % patron.length]
      relojes.push(setTimeout(() => luz.classList.add('encendida'), ms))
      relojes.push(setTimeout(() => luz.classList.remove('encendida'), ms + LUZ_MS))
      // Al empezar la segunda pasada se avisa para que nadie crea que el ritmo es el doble de largo.
      if (indice === patron.length) relojes.push(setTimeout(() => { aviso.textContent = '👂 Otra vez, atentos…' }, ms - 900))
    })
  }

  function fila(nombre, linea, nota = '', puntos = '') {
    const nodo = crear('li', 'ritmo-fila')
    nodo.append(crear('span', 'ritmo-nombre', nombre), linea, crear('span', 'ritmo-nota', nota), crear('strong', '', puntos))
    return nodo
  }

  return {
    actualizar(estado) {
      const { ronda, totalRondas, fase, patron, jugadores, resultados } = estado
      titulo.textContent = 'Ronda ' + ronda + ' de ' + totalRondas + ' · ' + patron.length + ' golpes'
      contenedor.dataset.fase = fase
      if (fase === 'escucha') {
        // El ritmo solo se lanza una vez por ronda, aunque lleguen más estados.
        if (escucha === ronda) return
        escucha = ronda
        clave = ''
        aviso.textContent = '👂 Escuchad el ritmo…'
        tocarRitmo(estado)
        return
      }
      const nueva = JSON.stringify([ronda, fase, jugadores.map(({ toques }) => toques)])
      if (nueva === clave) return
      clave = nueva
      callar()
      const etiqueta = ({ avatar, nombre }) => (avatar ? avatar + ' ' : '') + nombre
      const lista = crear('ul', 'ritmo-filas')
      if (fase === 'repite') {
        aviso.textContent = '🥁 ¡Ahora vosotros! Repetid el ritmo con el botón'
        // Sin pistas: solo se ve cuántos golpes lleva cada uno.
        lista.append(...jugadores.map(jugador => {
          const cuenta = crear('div', 'ritmo-cuenta')
          for (let i = 0; i < patron.length; i++) cuenta.append(crear('span', i < jugador.toques ? 'hecho' : ''))
          const listo = jugador.toques === patron.length
          const nodo = fila(etiqueta(jugador), cuenta, listo ? '¡Listo!' : '')
          nodo.style.setProperty('--tinta', jugador.color || '')
          return nodo
        }))
      } else {
        aviso.textContent = '🎼 La partitura: ¿quién lo ha clavado?'
        // Todas las pistas comparten escala para poder compararlas con la buena de un vistazo.
        const escala = Math.max(patron.at(-1), ...resultados.flatMap(({ marcas }) => marcas))
        const buena = fila('🎵 El ritmo', pista(patron, escala))
        buena.classList.add('ritmo-buena')
        lista.append(buena, ...resultados.map(({ jugadorId, marcas, precision, puntos }) => {
          const jugador = jugadores.find(({ id }) => id === jugadorId) ?? { nombre: 'Jugador' }
          const nota = marcas.length < 2 ? 'No lo tocó' : precision + ' %'
          return fila(etiqueta(jugador), pista(marcas, escala, jugador.color), nota, '+' + puntos + ' pts')
        }))
      }
      cuerpo.replaceChildren(lista)
    },
    desmontar() {
      callar()
      delete contenedor.dataset.fase
      contenedor.replaceChildren()
    },
  }
}

export function montar(contenedor, api) {
  return crearVista(contenedor, api)
}

export function demo(contenedor, api) {
  const vista = crearVista(contenedor, api)
  const patron = [0, 300, 900, 1200]
  const jugadores = [
    { id: 'ana', nombre: 'Ana', avatar: '🦊', color: '#e53935', toques: 4 },
    { id: 'leo', nombre: 'Leo', avatar: '🐼', color: '#1e88e5', toques: 4 },
  ]
  const base = { ronda: 1, totalRondas: 1, patron, jugadores, resultados: [] }
  vista.actualizar({ ...base, fase: 'escucha', tiempos: patron.map(ms => ms + 800) })
  const reloj = setTimeout(() => vista.actualizar({
    ...base, fase: 'resultados',
    resultados: [
      { jugadorId: 'ana', marcas: [0, 310, 880, 1210], precision: 94, puntos: 94 },
      { jugadorId: 'leo', marcas: [0, 420, 800, 1380], precision: 47, puntos: 47 },
    ],
  }), 3500)
  return {
    desmontar() {
      clearTimeout(reloj)
      vista.desmontar()
    },
  }
}
