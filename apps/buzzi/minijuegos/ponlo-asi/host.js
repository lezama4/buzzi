function elemento(tag, clase, texto = '') {
  const nodo = document.createElement(tag)
  if (clase) nodo.className = clase
  nodo.textContent = texto
  return nodo
}

// Dibujo de un móvil; la postura la pone el CSS con data-postura (0..3).
function crearMovil(clase) {
  const movil = elemento('span', 'ponlo-movil ' + clase)
  movil.setAttribute('aria-hidden', 'true')
  movil.append(elemento('span', 'ponlo-pantalla'))
  return movil
}

function crearVista(contenedor) {
  const aviso = elemento('p', 'ponlo-aviso')
  aviso.setAttribute('role', 'status')
  const escena = elemento('div', 'ponlo-escena')
  const grande = crearMovil('ponlo-grande')
  const nombrePostura = elemento('strong', 'ponlo-postura')
  escena.append(grande, nombrePostura)
  const fila = elemento('div', 'ponlo-fila')
  contenedor.replaceChildren(aviso, escena, fila)
  const fichas = new Map()

  function crearFicha(id) {
    const caja = elemento('div', 'ponlo-ficha')
    const movil = crearMovil('ponlo-mini')
    const nombre = elemento('strong')
    const marca = elemento('span', 'ponlo-marca')
    caja.append(movil, nombre, marca)
    fila.append(caja)
    const ficha = { caja, movil, nombre, marca }
    fichas.set(id, ficha)
    return ficha
  }

  return {
    actualizar({ fase, ronda, rondas, objetivo, posturas, restante, jugadores }, mensaje) {
      const final = fase === 'final'
      const texto = mensaje ?? (final ? '¡Fin de las posturas!' : 'Postura ' + ronda + ' de ' + rondas + ' · ' + (fase === 'espera' ? 'Atentos…'
        : fase === 'postura' ? '¡Ponlo así! Quedan ' + restante + ' s' : '¡Bien!'))
      if (aviso.textContent !== texto) aviso.textContent = texto
      escena.hidden = final
      contenedor.dataset.final = final
      grande.dataset.postura = objetivo ?? 'ninguna'
      nombrePostura.textContent = objetivo === null ? '¿Cómo tocará?' : posturas[objetivo]
      // Al final, ordenados por puntos.
      const lista = final ? [...jugadores].sort((a, b) => b.total - a.total) : jugadores
      for (const [i, { jugadorId, nombre, avatar, color, postura, puesto, puntosRonda, total }] of lista.entries()) {
        const ficha = fichas.get(jugadorId) ?? crearFicha(jugadorId)
        if (color) ficha.caja.style.setProperty('--color-jugador', color)
        ficha.caja.style.order = i
        ficha.caja.dataset.acierto = puesto > 0 && !final
        ficha.movil.dataset.postura = postura ?? 'ninguna'
        ficha.movil.hidden = final
        ficha.nombre.textContent = (avatar ? avatar + ' ' : '') + nombre
        ficha.marca.textContent = final ? total + ' pts' : puesto ? puesto + 'º · +' + puntosRonda : postura === null ? '—' : posturas[postura]
      }
    },
    desmontar() {
      delete contenedor.dataset.final
      contenedor.replaceChildren()
    },
  }
}

export function montar(contenedor) {
  return crearVista(contenedor)
}

// Demostración: sale una postura, Ana la pone primero y Leo después.
export function demo(contenedor) {
  contenedor.classList.add('ponlo-demo')
  const vista = crearVista(contenedor)
  const posturas = ['Boca arriba', 'Boca abajo', 'De pie', 'Tumbado']
  const ana = { jugadorId: 'a', nombre: 'Ana', avatar: '🦊', color: '#73b9ff' }
  const leo = { jugadorId: 'b', nombre: 'Leo', avatar: '🐼', color: '#ffaf73' }
  let paso = 0
  const pintar = () => {
    const objetivo = paso < 5 ? 1 : 3
    const momento = paso % 5
    vista.actualizar({
      fase: momento ? 'postura' : 'espera', ronda: paso < 5 ? 1 : 2, rondas: 8, objetivo: momento ? objetivo : null, posturas, restante: 5 - momento,
      jugadores: [
        { ...ana, postura: momento >= 2 ? objetivo : 2, puesto: momento >= 2 ? 1 : 0, puntosRonda: 15, total: 0 },
        { ...leo, postura: momento >= 3 ? objetivo : 0, puesto: momento >= 3 ? 2 : 0, puntosRonda: 12, total: 0 },
      ],
    }, momento ? 'Pon tu móvil igual que este' : 'Atentos…')
    paso = (paso + 1) % 10
  }
  pintar()
  const intervalo = setInterval(pintar, 800)
  return {
    desmontar() {
      clearInterval(intervalo)
      contenedor.classList.remove('ponlo-demo')
      vista.desmontar()
    },
  }
}
