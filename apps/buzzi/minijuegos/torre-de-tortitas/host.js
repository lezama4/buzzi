function elemento(tag, clase, texto = '') {
  const nodo = document.createElement(tag)
  if (clase) nodo.className = clase
  nodo.textContent = texto
  return nodo
}

const MENSAJES = { perfecta: '¡Perfecta!', bien: '¡Dentro!', caida: '¡Plof! Al suelo' }

function crearVista(contenedor) {
  const aviso = elemento('p', 'tortitas-aviso')
  aviso.setAttribute('role', 'status')
  const mesa = elemento('div', 'tortitas-mesa')
  contenedor.replaceChildren(aviso, mesa)
  const platos = new Map()

  function crearPlato(id) {
    const caja = elemento('div', 'tortitas-plato')
    const nombre = elemento('strong', 'tortitas-nombre')
    const zona = elemento('div', 'tortitas-zona')
    const volando = elemento('span', 'tortitas-tortita tortitas-volando')
    const torre = elemento('div', 'tortitas-torre')
    const base = elemento('span', 'tortitas-base')
    zona.append(volando, torre, base)
    const marca = elemento('span', 'tortitas-marca')
    caja.append(nombre, zona, marca)
    mesa.append(caja)
    const plato = { caja, nombre, volando, torre, marca, pintadas: 0 }
    platos.set(id, plato)
    return plato
  }

  return {
    actualizar({ fase, tortitas, restante, jugadores }) {
      const texto = fase === 'preparacion' ? 'Busca tu plato… ¡empezamos en ' + restante + '!'
        : fase === 'final' ? '¡Torres terminadas!' : 'Suelta la tortita justo encima de tu torre'
      if (aviso.textContent !== texto) aviso.textContent = texto
      mesa.style.setProperty('--tortitas', tortitas)
      for (const { jugadorId, nombre, avatar, color, x, torre, caidas, sueltas, ultima, total } of jugadores) {
        const plato = platos.get(jugadorId) ?? crearPlato(jugadorId)
        if (color) plato.caja.style.setProperty('--color-jugador', color)
        const titulo = (avatar ? avatar + ' ' : '') + nombre + ' · ' + total
        if (plato.nombre.textContent !== titulo) plato.nombre.textContent = titulo
        plato.volando.hidden = x === null
        if (x !== null) plato.volando.style.setProperty('--x', x)
        // La torre solo crece: se añaden las tortitas nuevas sin volver a pintar las de abajo.
        if (torre.length < plato.pintadas) {
          plato.torre.replaceChildren()
          plato.pintadas = 0
        }
        for (; plato.pintadas < torre.length; plato.pintadas++) {
          const tortita = elemento('span', 'tortitas-tortita')
          tortita.style.setProperty('--x', torre[plato.pintadas])
          tortita.style.setProperty('--piso', plato.pintadas)
          plato.torre.append(tortita)
        }
        const suelo = caidas ? ' · 💥' + caidas : ''
        const marca = fase === 'final' ? torre.length + (torre.length === 1 ? ' tortita' : ' tortitas') + suelo
          : ultima ? MENSAJES[ultima.resultado] + (ultima.puntos ? ' +' + ultima.puntos : '') + suelo
          : sueltas < tortitas ? '¡Ánimo!' : ''
        if (plato.marca.textContent !== marca) plato.marca.textContent = marca
        plato.marca.dataset.resultado = fase === 'final' ? '' : ultima?.resultado ?? ''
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

// Demostración: la tortita de Ana va y viene, y cae encima de la torre al pasar por el centro.
export function demo(contenedor) {
  contenedor.classList.add('tortitas-demo')
  const vista = crearVista(contenedor)
  const ana = { jugadorId: 'a', nombre: 'Ana', avatar: '🦊', color: '#73b9ff', caidas: 0 }
  const recorrido = [-1, -0.75, -0.5, -0.25, 0, null, null, 1, 0.75, 0.5, 0.25, 0.05, null, null]
  const torre = []
  let paso = 0
  const pintar = () => {
    const x = recorrido[paso % recorrido.length]
    const anterior = recorrido[(paso + recorrido.length - 1) % recorrido.length]
    if (x === null && anterior !== null) torre.push(anterior)
    if (torre.length > 6) torre.length = 0
    const ultima = torre.length ? { resultado: torre.at(-1) === 0 ? 'perfecta' : 'bien', puntos: torre.at(-1) === 0 ? 15 : 11 } : null
    vista.actualizar({
      fase: 'jugando', tortitas: 10, restante: 0,
      jugadores: [{ ...ana, x, torre: [...torre], sueltas: torre.length, ultima, total: torre.length * 13 }],
    })
    paso++
  }
  pintar()
  const intervalo = setInterval(pintar, 220)
  return {
    desmontar() {
      clearInterval(intervalo)
      contenedor.classList.remove('tortitas-demo')
      vista.desmontar()
    },
  }
}
