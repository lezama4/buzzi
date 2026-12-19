const CALOR = ['Helado 🧊', 'Frío', 'Tibio', '¡Caliente! 🔥', '¡Casi! 🔓']

function elemento(tag, clase, texto = '') {
  const nodo = document.createElement(tag)
  if (clase) nodo.className = clase
  nodo.textContent = texto
  return nodo
}

function crearVista(contenedor) {
  const cabecera = elemento('p', 'caja-cabecera')
  cabecera.setAttribute('role', 'status')
  const mesa = elemento('div', 'caja-mesa')
  contenedor.replaceChildren(cabecera, mesa)
  const cajas = new Map()

  function crearCaja(id) {
    const caja = elemento('div', 'caja-fuerte-jugador')
    const rueda = elemento('div', 'caja-rueda')
    const aguja = elemento('span', 'caja-aguja')
    const numero = elemento('strong', 'caja-numero')
    rueda.append(aguja, numero)
    const nombre = elemento('strong', 'caja-nombre')
    const estado = elemento('span', 'caja-estado')
    caja.append(rueda, nombre, estado)
    mesa.append(caja)
    const datos = { caja, aguja, numero, nombre, estado, angulo: 0, ultimo: null }
    cajas.set(id, datos)
    return datos
  }

  return {
    actualizar({ caja: numero, totalCajas, fase, restante, jugadores }, mensaje) {
      const texto = mensaje ?? 'Caja ' + numero + ' de ' + totalCajas + (fase === 'jugando'
        ? ' · quedan ' + restante + ' s' : ' · ¡Los números secretos!')
      if (cabecera.textContent !== texto) cabecera.textContent = texto
      for (const { jugadorId, nombre, avatar, color, rueda, calor, abierta, puesto, puntos, bloqueado, secreto } of jugadores) {
        const caja = cajas.get(jugadorId) ?? crearCaja(jugadorId)
        // La aguja acumula el giro por el camino corto, para no dar la vuelta entera al pasar de 99 a 0.
        if (caja.ultimo !== null) {
          const salto = ((rueda - caja.ultimo + 150) % 100) - 50
          caja.angulo += salto * 3.6
        } else caja.angulo = rueda * 3.6
        caja.ultimo = rueda
        caja.aguja.style.setProperty('--angulo', caja.angulo + 'deg')
        caja.numero.textContent = String(rueda).padStart(2, '0')
        caja.caja.dataset.calor = abierta ? 4 : calor
        caja.caja.dataset.abierta = abierta
        caja.caja.dataset.bloqueado = bloqueado
        if (color) caja.caja.style.setProperty('--color-jugador', color)
        caja.nombre.textContent = (avatar ? avatar + ' ' : '') + nombre
        caja.estado.textContent = abierta ? '🔓 Puesto ' + puesto + ' · +' + puntos + ' pts'
          : secreto !== undefined ? 'Era el ' + String(secreto).padStart(2, '0')
            : bloqueado ? '¡No era!' : CALOR[calor]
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

// Demostración: una rueda que se acerca al número poco a poco, sin servidor.
export function demo(contenedor) {
  contenedor.classList.add('caja-demo')
  const vista = crearVista(contenedor)
  let rueda = 20
  const objetivo = 63
  const pintar = () => {
    rueda = Math.min(objetivo, rueda + 2)
    const distancia = objetivo - rueda
    const calor = distancia <= 1 ? 4 : distancia <= 4 ? 3 : distancia <= 10 ? 2 : distancia <= 25 ? 1 : 0
    vista.actualizar({
      caja: 1, totalCajas: 1, fase: 'jugando', restante: 12,
      jugadores: [{ jugadorId: 'a', nombre: 'Ana', avatar: '🦊', color: '#73b9ff', rueda, calor, abierta: false, puesto: 0, puntos: 0, bloqueado: false }],
    }, 'Gira el móvil: ¡frío, tibio, caliente!')
  }
  pintar()
  const intervalo = setInterval(pintar, 200)
  return {
    desmontar() {
      clearInterval(intervalo)
      contenedor.classList.remove('caja-demo')
      vista.desmontar()
    },
  }
}
