function elemento(tag, clase, texto = '') {
  const nodo = document.createElement(tag)
  if (clase) nodo.className = clase
  nodo.textContent = texto
  return nodo
}

const COLORES = ['azul', 'naranja', 'verde', 'amarillo']

function crearVista(contenedor) {
  const aviso = elemento('p', 'chivatazo-aviso')
  aviso.setAttribute('role', 'status')
  const panel = elemento('div', 'chivatazo-panel')
  const reloj = elemento('strong', 'chivatazo-reloj')
  const cofres = elemento('div', 'chivatazo-cofres')
  panel.append(reloj, cofres)
  const fila = elemento('div', 'chivatazo-fila')
  const chivatazos = elemento('div', 'chivatazo-chivatazos')
  contenedor.replaceChildren(aviso, panel, fila, chivatazos)
  const fichas = new Map()
  let claveCofres = ''
  let claveChivatazos = ''

  function crearFicha(id) {
    const caja = elemento('div', 'chivatazo-ficha')
    const cerrojo = elemento('span', 'chivatazo-cerrojo')
    cerrojo.setAttribute('aria-hidden', 'true')
    const nombre = elemento('strong')
    const marca = elemento('span', 'chivatazo-marca')
    caja.append(cerrojo, nombre, marca)
    fila.append(caja)
    const ficha = { caja, cerrojo, nombre, marca }
    fichas.set(id, ficha)
    return ficha
  }

  return {
    actualizar({ fase, restante, cofres: abiertos, objetivo, total = 10, penalizacion = 3, abriendo, chivatazos: pistas, jugadores }) {
      const final = fase === 'final'
      const logrado = abiertos >= objetivo
      const texto = fase === 'preparacion' ? 'Tu móvil sabe el color de OTRO: ¡chívaselo!'
        : final ? (logrado ? '¡Lo habéis logrado! ' : '¡Se acabó el tiempo! ') + abiertos + (abiertos === 1 ? ' cofre abierto' : ' cofres abiertos')
        : abriendo ? '¡Cofre abierto!' : logrado ? '¡Premio conseguido! A por los ' + total
        : 'Chivad los colores: con ' + objetivo + ' cofres, ¡premio!'
      if (aviso.textContent !== texto) aviso.textContent = texto
      reloj.textContent = final ? '🏁' : restante + ' s'
      reloj.dataset.prisa = fase === 'jugando' && restante <= 10
      // Un hueco por cofre; los del objetivo llevan marco para que se vea hasta dónde hay que llegar.
      const clave = abiertos + '/' + objetivo + '/' + total
      if (clave !== claveCofres) {
        claveCofres = clave
        const dibujos = []
        for (let i = 0; i < total; i++) {
          const cofre = elemento('span', 'chivatazo-cofre', i < abiertos ? '💰' : '🧰')
          cofre.dataset.abierto = i < abiertos
          cofre.dataset.objetivo = i < objetivo
          dibujos.push(cofre)
        }
        cofres.replaceChildren(...dibujos)
        cofres.setAttribute('aria-label', abiertos + ' de ' + objetivo + ' cofres')
      }
      for (const { jugadorId, nombre, avatar, color, abierto, fallados, total } of jugadores) {
        const ficha = fichas.get(jugadorId) ?? crearFicha(jugadorId)
        if (color) ficha.caja.style.setProperty('--color-jugador', color)
        ficha.caja.dataset.abierto = abierto && !final
        ficha.cerrojo.textContent = final ? '' : abierto ? '🔓' : '🔒'
        ficha.cerrojo.hidden = final
        ficha.nombre.textContent = (avatar ? avatar + ' ' : '') + nombre
        ficha.marca.textContent = final ? '+' + total + ' pts' : abierto ? '¡Abierto!' : fallados ? '❌'.repeat(fallados) + ' −' + fallados * penalizacion + ' s' : 'Cerrado'
      }
      const clavePistas = JSON.stringify(pistas)
      if (clavePistas !== claveChivatazos) {
        claveChivatazos = clavePistas
        chivatazos.replaceChildren(...pistas.map(({ de, para, color }) => {
          const pista = elemento('p', 'chivatazo-pista', de + ' chiva: ' + para + ', ¡')
          const nombreColor = elemento('b', 'chivatazo-color', COLORES[color].toUpperCase())
          nombreColor.dataset.color = COLORES[color]
          // La misma forma que el botón del mando (estilo.css).
          nombreColor.dataset.forma = color
          pista.append(nombreColor, '!')
          return pista
        }))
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

// Demostración: Ana y Leo se chivan el color, abren sus cerrojos y cae el cofre.
export function demo(contenedor) {
  contenedor.classList.add('chivatazo-demo')
  const vista = crearVista(contenedor)
  const ana = { jugadorId: 'a', nombre: 'Ana', avatar: '🦊', color: '#73b9ff', total: 0 }
  const leo = { jugadorId: 'b', nombre: 'Leo', avatar: '🐼', color: '#ffaf73', total: 0 }
  let paso = 0
  const pintar = () => {
    const momento = paso % 4
    vista.actualizar({
      fase: 'jugando', restante: 60 - paso, cofres: Math.floor(paso / 4) + (momento === 3 ? 1 : 0), objetivo: 6, total: 10, abriendo: momento === 3,
      chivatazos: momento < 2 ? [{ de: '🤖 Robotín', para: 'Leo', color: 2 }] : [],
      jugadores: [
        { ...ana, abierto: momento >= 1, fallados: 0 },
        { ...leo, abierto: momento >= 2, fallados: 0 },
      ],
    })
    paso = (paso + 1) % 12
  }
  pintar()
  const intervalo = setInterval(pintar, 900)
  return {
    desmontar() {
      clearInterval(intervalo)
      contenedor.classList.remove('chivatazo-demo')
      vista.desmontar()
    },
  }
}
