function elemento(tag, clase, texto = '') {
  const nodo = document.createElement(tag)
  if (clase) nodo.className = clase
  nodo.textContent = texto
  return nodo
}

function crearVista(contenedor) {
  const aviso = elemento('p', 'equilibrio-aviso')
  aviso.setAttribute('role', 'status')
  const mesa = elemento('div', 'equilibrio-mesa')
  const lista = elemento('ol', 'equilibrio-resultados')
  lista.hidden = true
  contenedor.replaceChildren(aviso, mesa, lista)
  const bandejas = new Map()

  function crearBandeja(id) {
    const caja = elemento('div', 'equilibrio-bandeja')
    const plato = elemento('div', 'equilibrio-plato')
    const diana = elemento('span', 'equilibrio-diana')
    const bolita = elemento('span', 'equilibrio-bolita')
    plato.append(diana, bolita)
    const nombre = elemento('strong', 'equilibrio-nombre')
    const tiempo = elemento('span', 'equilibrio-tiempo')
    caja.append(plato, nombre, tiempo)
    mesa.append(caja)
    const bandeja = { caja, bolita, nombre, tiempo }
    bandejas.set(id, bandeja)
    return bandeja
  }

  return {
    actualizar({ fase, restante, bandejas: datos, resultados }, mensaje) {
      const preparando = fase === 'preparacion'
      const texto = mensaje ?? (fase === 'resultados' ? '¡Tiempo!'
        : preparando ? 'Preparados… ' + restante : 'Quedan ' + restante + ' s: ¡bolita al centro!')
      if (aviso.textContent !== texto) aviso.textContent = texto
      mesa.hidden = fase === 'resultados'
      lista.hidden = fase !== 'resultados'
      for (const { jugadorId, nombre, avatar, color, x, y, caido, segundos } of datos) {
        const bandeja = bandejas.get(jugadorId) ?? crearBandeja(jugadorId)
        // La bolita se coloca con el centro en el 50 %; el radio útil del plato es 50 %.
        bandeja.bolita.style.setProperty('--x', String(x))
        bandeja.bolita.style.setProperty('--y', String(y))
        bandeja.caja.dataset.caido = caido
        if (color) bandeja.caja.style.setProperty('--color-jugador', color)
        bandeja.nombre.textContent = (avatar ? avatar + ' ' : '') + nombre
        bandeja.tiempo.textContent = caido ? '¡Plaf!' : segundos.toFixed(1) + ' s en el centro'
      }
      lista.replaceChildren(...resultados.map(({ nombre, avatar, segundos, puntos }) => {
        const fila = elemento('li')
        fila.append(elemento('span', '', (avatar ? avatar + ' ' : '') + nombre), elemento('span', '', segundos.toFixed(1) + ' s'),
          elemento('strong', '', '+' + puntos + ' pts'))
        return fila
      }))
    },
    desmontar() {
      contenedor.replaceChildren()
    },
  }
}

export function montar(contenedor) {
  return crearVista(contenedor)
}

// Demostración: una bolita que se escapa y se corrige, sin servidor.
export function demo(contenedor) {
  contenedor.classList.add('equilibrio-demo')
  const vista = crearVista(contenedor)
  const jugadores = [{ jugadorId: 'a', nombre: 'Ana', avatar: '🦊' }, { jugadorId: 'b', nombre: 'Leo', avatar: '🐼' }]
  const estado = { fase: 'jugando', restante: 20, resultados: [], bandejas: [] }
  let t = 0
  const pintar = () => {
    t += 0.1
    estado.bandejas = jugadores.map((jugador, i) => ({
      ...jugador, color: i ? '#ffaf73' : '#73b9ff', caido: false, segundos: t * 0.7,
      // Ana se va sin querer y se corrige; Leo se mantiene casi quieto.
      x: i ? 0.08 * Math.sin(t * 2) : 0.55 * Math.sin(t * 1.3), y: i ? 0.05 : 0.2 * Math.cos(t * 1.3),
    }))
    vista.actualizar(estado, 'Inclina un poco el móvil: ¡bolita al centro!')
  }
  pintar()
  const intervalo = setInterval(pintar, 100)
  return {
    desmontar() {
      clearInterval(intervalo)
      contenedor.classList.remove('equilibrio-demo')
      vista.desmontar()
    },
  }
}
