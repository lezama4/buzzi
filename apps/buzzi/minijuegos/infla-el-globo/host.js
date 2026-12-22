// Decorado: una feria al anochecer. Dibujo fijo (sin animar): lo único que se mueve son los globos.
const FERIA = `<svg class="globo-feria" viewBox="0 0 1950 1000" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs>
    <linearGradient id="globo-cielo" x2="0" y2="1">
      <stop stop-color="#1b1552"/><stop offset=".5" stop-color="#5b2a80"/><stop offset=".8" stop-color="#c2527a"/><stop offset="1" stop-color="#f0935f"/>
    </linearGradient>
  </defs>
  <path fill="url(#globo-cielo)" d="M0 0h1950v1000H0z"/>
  <g fill="#fff3d6"><circle cx="140" cy="190" r="4"/><circle cx="330" cy="260" r="3"/><circle cx="560" cy="175" r="4"/><circle cx="905" cy="250" r="3"/><circle cx="1180" cy="190" r="4"/><circle cx="1420" cy="280" r="3"/><circle cx="1850" cy="330" r="4"/><circle cx="60" cy="380" r="3"/></g>
  <path fill="#ffe9b8" d="M1735 150a70 70 0 1 0 62 102 58 58 0 0 1-62-102z"/>
  <g stroke="#3b1c5e" stroke-width="9" fill="none">
    <circle cx="370" cy="520" r="225"/><circle cx="370" cy="520" r="190" stroke-width="5"/>
    <path d="M370 295v450M145 520h450M211 361l318 318M529 361L211 679M370 520L250 860M370 520l120 340"/>
  </g>
  <g fill="#f7b955"><circle cx="370" cy="295" r="20"/><circle cx="595" cy="520" r="20"/><circle cx="145" cy="520" r="20"/><circle cx="529" cy="361" r="20"/><circle cx="211" cy="361" r="20"/><circle cx="529" cy="679" r="20"/><circle cx="211" cy="679" r="20"/></g>
  <path fill="#4a2168" d="M0 790q220-90 480-40t520-10 480 20 470-30v270H0z"/>
  <g>
    <path fill="#e5506a" d="M1180 800l210-200 210 200z"/><path fill="#fff0d2" d="M1320 800l70-200 70 200z"/>
    <path fill="#8f2d55" d="M1205 800h370v130h-370z"/><path fill="#d9b79a" d="M1320 800h140v130h-140z"/>
    <path fill="#ffd447" d="M1390 600v-60l48 22-48 20z"/>
    <path fill="#2f8f9d" d="M1610 830l150-140 150 140z"/><path fill="#e8f6ee" d="M1712 830l48-140 48 140z"/>
    <path fill="#1d5566" d="M1630 830h260v100h-260z"/><path fill="#f0935f" d="M1760 690v-46l38 17-38 17z"/>
  </g>
  <path fill="#7a4526" d="M0 880h1950v120H0z"/><path fill="#a4622f" d="M0 880h1950v26H0z"/>
  <path stroke="#5e3319" stroke-width="5" d="M0 942h1950M240 906v36M720 906v36M1210 906v36M1690 906v36M480 942v58M960 942v58M1450 942v58"/>
  <path fill="none" stroke="#1b1036" stroke-width="6" d="M0 60q245 120 490 0t490 0 490 0 480 0"/>
  <g fill="#ffd447"><circle cx="120" cy="103" r="15"/><circle cx="370" cy="103" r="15"/><circle cx="1600" cy="103" r="15"/><circle cx="1830" cy="103" r="15"/></g>
  <g fill="#ff8a5c"><circle cx="245" cy="120" r="15"/><circle cx="1715" cy="120" r="15"/></g>
</svg>`

const GLOBO = `<svg class="globo-entero" viewBox="0 0 100 130" aria-hidden="true">
  <path class="globo-color" d="M50 112l-9 14q9 5 18 0z"/>
  <path class="globo-color" d="M50 2C22 2 4 23 4 51c0 31 28 56 46 63 18-7 46-32 46-63C96 23 78 2 50 2z"/>
  <path fill="#05081c" opacity=".2" d="M78 12c10 34-2 74-42 92 5 4 10 8 14 10 18-7 46-32 46-63 0-17-7-31-18-39z"/>
  <path fill="#fff" opacity=".75" d="M24 24c-9 9-12 20-10 30 6-3 7-20 18-28 3-4-4-6-8-2z"/>
</svg>
<svg class="globo-roto" viewBox="0 0 100 100" aria-hidden="true">
  <path fill="#fff3d6" d="M50 0l10 27 25-14-9 27 24 10-24 10 9 27-25-14-10 27-10-27-25 14 9-27L0 50l24-10-9-27 25 14z"/>
  <path class="globo-color" d="M50 22l6 16 15-8-6 15 14 5-14 5 6 15-15-8-6 16-6-16-15 8 6-15-14-5 14-5-6-15 15 8z"/>
</svg>`

function elemento(tag, clase, texto = '') {
  const nodo = document.createElement(tag)
  if (clase) nodo.className = clase
  nodo.textContent = texto
  return nodo
}

function crearVista(contenedor) {
  const aviso = elemento('p', 'globo-aviso')
  aviso.setAttribute('role', 'status')
  const fila = elemento('div', 'globo-fila')
  const escena = elemento('div', 'globo-escena')
  escena.innerHTML = FERIA
  escena.append(aviso, fila)
  contenedor.replaceChildren(escena)
  const puestos = new Map()

  function crearPuesto(id) {
    const caja = elemento('div', 'globo-puesto')
    const aire = elemento('div', 'globo-aire')
    const globo = elemento('div', 'globo-globo')
    globo.innerHTML = GLOBO
    aire.append(globo)
    const cartel = elemento('div', 'globo-cartel')
    const nombre = elemento('strong', 'globo-nombre')
    const marca = elemento('span', 'globo-marca')
    cartel.append(nombre, marca)
    caja.append(aire, elemento('div', 'globo-bombona'), cartel)
    fila.append(caja)
    const puesto = { caja, globo, nombre, marca }
    puestos.set(id, puesto)
    return puesto
  }

  return {
    actualizar({ fase, ronda, rondas, restante, globos, resultados }, mensaje) {
      const texto = mensaje ?? ('Globo ' + ronda + ' de ' + rondas + ' · ' + (fase === 'preparacion' ? 'Coged aire… ' + restante
        : fase === 'inflando' ? '¡A inflar! Quedan ' + restante + ' s' : '¡Se acabó el aire!'))
      if (aviso.textContent !== texto) aviso.textContent = texto
      for (const { jugadorId, nombre, avatar, color, aire, tiembla, explotado } of globos) {
        const puesto = puestos.get(jugadorId) ?? crearPuesto(jugadorId)
        if (color) puesto.caja.style.setProperty('--color-jugador', color)
        // El globo crece con el aire; el tamaño no dice cuánto le falta para explotar.
        puesto.globo.style.setProperty('--aire', aire)
        puesto.caja.dataset.estado = explotado ? 'explotado' : tiembla && fase === 'inflando' ? 'tiembla' : 'normal'
        puesto.nombre.textContent = (avatar ? avatar + ' ' : '') + nombre
        const resultado = resultados.find(fila => fila.jugadorId === jugadorId)
        puesto.marca.textContent = !resultado ? (explotado ? '¡PUM!' : tiembla ? '¡Tiembla!' : ' ')
          : resultado.explotado ? '¡PUM!\n0 pts' : 'Lleno al ' + resultado.lleno + ' %\n+' + resultado.puntos + ' pts'
      }
    },
    desmontar() {
      contenedor.replaceChildren()
    },
  }
}

export function montar(contenedor) {
  return crearVista(contenedor)
}

// Demostración: Ana para cuando su globo tiembla; Leo sigue soplando y le explota.
export function demo(contenedor) {
  contenedor.classList.add('globo-demo')
  const vista = crearVista(contenedor)
  const jugadores = [{ jugadorId: 'a', nombre: 'Ana', avatar: '🦊', color: '#73b9ff' }, { jugadorId: 'b', nombre: 'Leo', avatar: '🐼', color: '#ffaf73' }]
  let paso = 0
  const pintar = () => {
    paso = (paso + 1) % 28
    const aire = Math.min(paso * 4, 64)
    const explotado = paso >= 20
    vista.actualizar({
      fase: 'inflando', ronda: 1, rondas: 3, restante: 8, resultados: [],
      globos: [
        { ...jugadores[0], aire, tiembla: aire >= 60, explotado: false },
        { ...jugadores[1], aire: Math.min(paso * 4, 80), tiembla: paso >= 15 && !explotado, explotado },
      ],
    }, explotado ? 'Ana paró a tiempo. A Leo… ¡PUM!' : 'Sopla o toca el botón. Si tiembla, ¡cuidado!')
  }
  pintar()
  const intervalo = setInterval(pintar, 280)
  return {
    desmontar() {
      clearInterval(intervalo)
      contenedor.classList.remove('globo-demo')
      vista.desmontar()
    },
  }
}
