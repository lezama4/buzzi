function elemento(tag, clase, texto = '') {
  const nodo = document.createElement(tag)
  if (clase) nodo.className = clase
  nodo.textContent = texto
  return nodo
}

const ESCENAS = {
  aviso: ['📳', 'Probando… ¿notáis la vibración?'],
  sentir: ['🤫', '¡Shhh! Contad las cosquillas'],
  responder: ['🤔', '¿Cuántas han sido?'],
  resultado: ['👀', 'Eran…'],
}

function crearVista(contenedor) {
  const aviso = elemento('p', 'cosquillas-aviso')
  aviso.setAttribute('role', 'status')
  const escena = elemento('div', 'cosquillas-escena')
  const dibujo = elemento('span', 'cosquillas-dibujo')
  dibujo.setAttribute('aria-hidden', 'true')
  const frase = elemento('strong', 'cosquillas-frase')
  escena.append(dibujo, frase)
  const fila = elemento('div', 'cosquillas-fila')
  contenedor.replaceChildren(aviso, escena, fila)
  const fichas = new Map()

  function crearFicha(id) {
    const caja = elemento('div', 'cosquillas-ficha')
    const nombre = elemento('strong')
    const marca = elemento('span', 'cosquillas-marca')
    const detalle = elemento('span', 'cosquillas-detalle')
    caja.append(nombre, marca, detalle)
    fila.append(caja)
    const ficha = { caja, nombre, marca, detalle }
    fichas.set(id, ficha)
    return ficha
  }

  // Qué se ve en la ficha de cada uno: nunca cuántas le han tocado hasta que contestan todos.
  function textos(fase, { respondido, cuantas, respuesta, puntosRonda, total, visual }) {
    if (fase === 'final') return [total + ' pts', '']
    if (fase === 'aviso') return [visual ? '👁️' : '📳', visual ? 'Las verá en pantalla' : '']
    if (fase === 'sentir') return ['🤫', '']
    if (fase === 'responder') return [respondido ? '✔' : '…', respondido ? 'Ya lo ha dicho' : 'Pensando']
    const dicho = respuesta ? 'dijo ' + respuesta : 'no contestó'
    return ['Eran ' + cuantas, dicho + (puntosRonda ? ' · +' + puntosRonda : '')]
  }

  return {
    actualizar({ fase, ronda, rondas, restante, jugadores }) {
      const final = fase === 'final'
      const cabecera = final ? '¡Fin de las cosquillas!' : fase === 'aviso' ? 'Sujetad el móvil con la mano'
        : 'Ronda ' + ronda + ' de ' + rondas + (fase === 'responder' ? ' · Quedan ' + restante + ' s' : '')
      if (aviso.textContent !== cabecera) aviso.textContent = cabecera
      escena.hidden = final
      contenedor.dataset.final = final
      const [icono, texto] = ESCENAS[fase] ?? ESCENAS.resultado
      dibujo.textContent = icono
      dibujo.dataset.fase = fase
      frase.textContent = texto
      const lista = final ? [...jugadores].sort((a, b) => b.total - a.total) : jugadores
      for (const [i, jugador] of lista.entries()) {
        const ficha = fichas.get(jugador.jugadorId) ?? crearFicha(jugador.jugadorId)
        if (jugador.color) ficha.caja.style.setProperty('--color-jugador', jugador.color)
        ficha.caja.style.order = i
        ficha.caja.dataset.acierto = fase === 'resultado' && jugador.respuesta === jugador.cuantas
        ficha.nombre.textContent = (jugador.avatar ? jugador.avatar + ' ' : '') + jugador.nombre
        const [marca, detalle] = textos(fase, jugador)
        ficha.marca.textContent = marca
        ficha.detalle.textContent = detalle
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

// Demostración: a Ana le tocan 3 y acierta; a Leo le tocan 4 y dice 3.
export function demo(contenedor) {
  contenedor.classList.add('cosquillas-demo')
  const vista = crearVista(contenedor)
  const ana = { jugadorId: 'a', nombre: 'Ana', avatar: '🦊', color: '#73b9ff', visual: false, total: 0 }
  const leo = { jugadorId: 'b', nombre: 'Leo', avatar: '🐼', color: '#ffaf73', visual: false, total: 0 }
  const pasos = ['sentir', 'sentir', 'responder', 'responder', 'resultado', 'resultado']
  let paso = 0
  const pintar = () => {
    const fase = pasos[paso]
    const visto = fase === 'resultado'
    vista.actualizar({
      fase, ronda: 1, rondas: 5, restante: 8,
      jugadores: [
        { ...ana, respondido: paso >= 3, cuantas: visto ? 3 : null, respuesta: visto ? 3 : null, puntosRonda: visto ? 20 : 0 },
        { ...leo, respondido: paso >= 2, cuantas: visto ? 4 : null, respuesta: visto ? 3 : null, puntosRonda: visto ? 8 : 0 },
      ],
    })
    paso = (paso + 1) % pasos.length
  }
  pintar()
  const intervalo = setInterval(pintar, 1300)
  return {
    desmontar() {
      clearInterval(intervalo)
      contenedor.classList.remove('cosquillas-demo')
      vista.desmontar()
    },
  }
}
