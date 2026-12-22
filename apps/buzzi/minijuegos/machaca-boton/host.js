function crear(tag, clase, texto = '') {
  const nodo = document.createElement(tag)
  nodo.className = clase
  nodo.textContent = texto
  return nodo
}

// Decorado: una sala de recreativas. Dibujo fijo; lo que se mueve son las columnas de luz y los botones.
const SALA = `<svg class="machaca-sala" viewBox="0 0 1950 1000" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs>
    <linearGradient id="machaca-pared" x2="0" y2="1"><stop stop-color="#150b33"/><stop offset="1" stop-color="#3d1762"/></linearGradient>
    <linearGradient id="machaca-suelo" x2="0" y2="1"><stop stop-color="#0c2b4d"/><stop offset="1" stop-color="#081327"/></linearGradient>
  </defs>
  <path fill="url(#machaca-pared)" d="M0 0h1950v780H0z"/>
  <g fill="none" stroke-width="10" stroke-linejoin="round" opacity=".3">
    <path stroke="#ff5fa8" d="M90 330l70-120 70 120z"/><circle stroke="#5fe3f0" cx="1800" cy="270" r="62"/>
    <path stroke="#5fe3f0" d="M330 150h90v90h-90z"/><path stroke="#ff5fa8" d="M1590 130l90 90m0-90l-90 90"/>
    <path stroke="#ffd447" d="M60 560h60v-40h50v40h60v50h-60v40h-50v-40H60zM1760 560l30-55 30 55 60 8-44 42 12 60-58-30-58 30 12-60-44-42z"/>
  </g>
  <path fill="url(#machaca-suelo)" d="M0 780h1950v220H0z"/>
  <path stroke="#2fb3c9" stroke-width="4" opacity=".6" d="M0 782h1950M0 822h1950M0 884h1950M975 780v220M735 780l-120 220M1215 780l120 220M495 780l-240 220M1455 780l240 220M255 780l-360 220M1695 780l360 220"/>
</svg>`

const COLUMNA_MINIMA = 40 // toques que llenan la columna mientras nadie los supere

export function montar(contenedor) {
  const escena = crear('div', 'machaca-escena')
  escena.innerHTML = SALA
  const aviso = crear('p', 'machaca-aviso')
  aviso.setAttribute('role', 'status')
  const tiempo = crear('p', 'machaca-tiempo')
  const lista = crear('ul', 'machaca-maquinas')
  escena.append(aviso, tiempo, lista)
  contenedor.replaceChildren(escena)
  const maquinas = new Map()
  const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  function crearMaquina({ id, nombre, avatar, color }) {
    const caja = crear('li', 'machaca-maquina')
    if (color) caja.style.setProperty('--color-jugador', color)
    const columna = crear('div', 'machaca-columna')
    const luz = crear('div', 'machaca-luz')
    columna.append(luz)
    const cifra = crear('strong', 'machaca-cifra')
    const boton = crear('span', 'machaca-boton')
    boton.append(crear('i', 'machaca-seta'))
    const rotulo = crear('span', 'machaca-nombre', (avatar ? avatar + ' ' : '') + nombre)
    caja.append(cifra, columna, boton, rotulo)
    lista.append(caja)
    const maquina = { caja, luz, cifra, seta: boton.firstChild, toques: 0 }
    maquinas.set(id, maquina)
    return maquina
  }

  return {
    actualizar({ fase, restantes, jugadores }) {
      const texto = fase === 'cuenta' ? '¡Preparados!' : '¡Ya! Toca el botón'
      if (aviso.textContent !== texto) aviso.textContent = texto
      aviso.dataset.fase = fase
      tiempo.textContent = restantes
      tiempo.setAttribute('aria-label', restantes + ' segundos')
      // Todas las columnas comparten escala: la más alta es siempre la de quien más ha tocado.
      const escala = Math.max(COLUMNA_MINIMA, ...jugadores.map(({ toques }) => toques))
      for (const jugador of jugadores) {
        const maquina = maquinas.get(jugador.id) ?? crearMaquina(jugador)
        maquina.luz.style.setProperty('--lleno', jugador.toques / escala)
        maquina.cifra.textContent = jugador.toques
        maquina.cifra.setAttribute('aria-label', jugador.toques + (jugador.toques === 1 ? ' toque' : ' toques'))
        // El botón de la tele se hunde con cada toque que cuenta.
        if (jugador.toques > maquina.toques && !quieto) {
          maquina.seta.animate?.([{ translate: '0 45%' }, { translate: '0 0' }], { duration: 110 })
        }
        maquina.toques = jugador.toques
      }
      for (const [id, { caja }] of maquinas) {
        if (jugadores.some(jugador => jugador.id === id)) continue
        caja.remove()
        maquinas.delete(id)
      }
    },
    desmontar() { contenedor.replaceChildren() },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('machaca-demo')
  const vista = montar(contenedor)
  let segundos = 0
  const mostrar = () => vista.actualizar({
    fase: segundos < 2 ? 'cuenta' : 'pulsa',
    restantes: segundos < 2 ? 2 - segundos : 6 - segundos,
    jugadores: [
      { id: 'a', nombre: 'Ana', avatar: '🦊', color: '#73b9ff', toques: Math.max(0, segundos - 2) * 9 },
      { id: 'b', nombre: 'Leo', avatar: '🐼', color: '#ffaf73', toques: Math.max(0, segundos - 2) * 6 },
    ],
  })
  mostrar()
  const reloj = setInterval(() => {
    segundos++
    mostrar()
    if (segundos === 6) clearInterval(reloj)
  }, 1000)
  return {
    desmontar() {
      clearInterval(reloj)
      contenedor.classList.remove('machaca-demo')
      vista.desmontar()
    },
  }
}
