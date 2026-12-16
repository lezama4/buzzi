function crear(tag, clase) {
  const nodo = document.createElement(tag)
  nodo.className = clase
  return nodo
}

export function montar(contenedor) {
  const aviso = crear('p', 'machaca-aviso')
  aviso.setAttribute('role', 'status')
  const tiempo = crear('p', 'machaca-tiempo')
  const lista = crear('ul', 'machaca-toques')
  contenedor.replaceChildren(aviso, tiempo, lista)
  let anterior = ''
  return {
    actualizar({ fase, restantes, jugadores }) {
      const texto = fase === 'cuenta' ? '¡Preparados!' : '¡Ya! Toca el botón'
      if (aviso.textContent !== texto) aviso.textContent = texto
      aviso.dataset.fase = fase
      tiempo.textContent = restantes + ' s'
      const clave = JSON.stringify(jugadores)
      if (clave === anterior) return
      anterior = clave
      lista.replaceChildren(...jugadores.map(({ nombre, toques }) => {
        const fila = crear('li', '')
        const cifra = crear('strong', '')
        cifra.textContent = toques + (toques === 1 ? ' toque' : ' toques')
        fila.append(nombre, cifra)
        return fila
      }))
    },
    desmontar() { contenedor.replaceChildren() },
  }
}

export function demo(contenedor) {
  const vista = montar(contenedor)
  let segundos = 0
  const mostrar = () => vista.actualizar({
    fase: segundos < 2 ? 'cuenta' : 'pulsa',
    restantes: segundos < 2 ? 2 - segundos : 6 - segundos,
    jugadores: [{ nombre: 'Ejemplo', toques: Math.max(0, segundos - 2) * 3 }],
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
      vista.desmontar()
    },
  }
}
