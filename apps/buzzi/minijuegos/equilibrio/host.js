// Decorado: la pista de un circo. Cada bandeja es un número de equilibrismo sobre su pedestal.
const CIRCO = `<svg viewBox="0 0 1950 1000" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs><radialGradient id="circo-foco" cx=".5" cy=".62" r=".62"><stop stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#0b0620" stop-opacity=".62"/></radialGradient></defs>
  <path fill="#f3dcb6" d="M0 0h1950v1000H0z"/>
  <path fill="#c22f45" d="M975-260L-420 760h230zM975-260L20 760h210zM975-260L430 760h200zM975-260L820 760h310zM975-260l345 1020h200zM975-260l745 1020h210zM975-260l1165 1020h230z"/>
  <path fill="#f3dcb6" d="M975-260L880 760h190z"/>
  <path fill="#7c1c36" d="M0 700h1950v190H0z"/><path fill="#ffd447" d="M0 700h1950v16H0z"/>
  <g fill="#5e1229"><circle cx="90" cy="730" r="34"/><circle cx="210" cy="738" r="34"/><circle cx="330" cy="728" r="34"/><circle cx="450" cy="740" r="34"/><circle cx="570" cy="730" r="34"/><circle cx="690" cy="738" r="34"/><circle cx="810" cy="728" r="34"/><circle cx="930" cy="740" r="34"/><circle cx="1050" cy="730" r="34"/><circle cx="1170" cy="738" r="34"/><circle cx="1290" cy="728" r="34"/><circle cx="1410" cy="740" r="34"/><circle cx="1530" cy="730" r="34"/><circle cx="1650" cy="738" r="34"/><circle cx="1770" cy="728" r="34"/><circle cx="1890" cy="740" r="34"/></g>
  <path fill="#e0a458" d="M0 880h1950v120H0z"/><path fill="#c22f45" d="M0 850h1950v44H0z"/>
  <g fill="#fff3d6"><path d="M80 856h90v32H80zM300 856h90v32h-90zM520 856h90v32h-90zM740 856h90v32h-90zM960 856h90v32h-90zM1180 856h90v32h-90zM1400 856h90v32h-90zM1620 856h90v32h-90zM1840 856h90v32h-90z"/></g>
  <path fill="url(#circo-foco)" d="M0 0h1950v1000H0z"/>
</svg>`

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
  const escena = elemento('div', 'decorado')
  escena.innerHTML = CIRCO
  aviso.classList.add('decorado-aviso')
  escena.append(aviso, mesa, lista)
  contenedor.replaceChildren(escena)
  const bandejas = new Map()

  function crearBandeja(id) {
    const caja = elemento('div', 'equilibrio-bandeja')
    const plato = elemento('div', 'equilibrio-plato')
    const diana = elemento('span', 'equilibrio-diana')
    const bolita = elemento('span', 'equilibrio-bolita')
    plato.append(diana, bolita)
    const nombre = elemento('strong', 'equilibrio-nombre')
    const tiempo = elemento('span', 'equilibrio-tiempo')
    const pedestal = elemento('div', 'equilibrio-pedestal')
    pedestal.append(nombre, tiempo)
    caja.append(plato, pedestal)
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
