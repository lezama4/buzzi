function elemento(tag, clase, texto = '') {
  const nodo = document.createElement(tag)
  if (clase) nodo.className = clase
  nodo.textContent = texto
  return nodo
}

function crearVista(contenedor) {
  const aviso = elemento('p', 'caza-aviso')
  aviso.setAttribute('role', 'status')
  const escena = elemento('div', 'caza-escena')
  const pedido = elemento('div', 'caza-pedido')
  const tonos = elemento('div', 'caza-tonos')
  const ayuda = elemento('p', 'caza-ayuda', 'Sin cámara: elige el tono que más se parece')
  const cajaTonos = elemento('div', 'caza-sin-camara')
  cajaTonos.append(ayuda, tonos)
  escena.append(pedido, cajaTonos)
  const lista = elemento('div', 'caza-lista')
  contenedor.replaceChildren(aviso, escena, lista)

  function muestra(color, texto) {
    const nodo = elemento('span', 'caza-muestra')
    // La letra va en su propia etiqueta oscura: en blanco sobre un tono claro no se leía (1,5:1).
    if (texto) nodo.append(elemento('span', 'caza-rotulo', texto))
    if (color) nodo.style.background = color
    else nodo.dataset.vacia = true
    return nodo
  }

  return {
    actualizar({ fase, ronda, rondas, restante, pedido: color, tonos: opciones, jugadores, resultados }, mensaje) {
      const final = fase === 'final'
      const texto = mensaje ?? (final ? '¡Fin de la caza!' : 'Color ' + ronda + ' de ' + rondas + ' · ' + (fase === 'buscar'
        ? 'Busca algo de color ' + color.nombre + '. Quedan ' + restante + ' s' : 'Así de parecido era'))
      if (aviso.textContent !== texto) aviso.textContent = texto
      contenedor.dataset.fase = fase
      escena.hidden = final
      pedido.style.background = color.color
      // El nombre del color siempre escrito y legible sea cual sea el color de fondo (etiqueta oscura).
      const nombreColor = color.nombre.toUpperCase()
      if (pedido.textContent !== nombreColor) pedido.replaceChildren(elemento('span', 'caza-rotulo', nombreColor))
      cajaTonos.hidden = fase !== 'buscar'
      tonos.replaceChildren(...opciones.map(({ letra, color: tono }) => muestra(tono, letra)))
      const filas = fase === 'buscar' ? jugadores.map(({ nombre, avatar, listo }) => {
        const fila = elemento('div', 'caza-ficha', (avatar ? avatar + ' ' : '') + nombre + (listo ? ' ✅' : ' 🔎'))
        fila.dataset.listo = listo
        return fila
      }) : final ? [...jugadores].sort((a, b) => b.total - a.total).map(({ nombre, avatar, total }) => {
        const fila = elemento('div', 'caza-fila')
        fila.append(elemento('strong', '', (avatar ? avatar + ' ' : '') + nombre), elemento('strong', 'caza-puntos', total + ' pts'))
        return fila
      }) : resultados.map(({ nombre, avatar, color: suyo, foto, pct, mejor, puntos }) => {
        const fila = elemento('div', 'caza-fila')
        fila.dataset.mejor = mejor
        const como = !suyo ? 'Sin color' : (foto ? '📷 ' : '🎨 ') + pct + ' %' + (mejor ? ' ⭐' : '')
        fila.append(muestra(suyo, ''), elemento('strong', '', (avatar ? avatar + ' ' : '') + nombre),
          elemento('span', '', como), elemento('strong', 'caza-puntos', '+' + puntos + ' pts'))
        return fila
      })
      lista.replaceChildren(...filas)
    },
    desmontar() {
      delete contenedor.dataset.fase
      contenedor.replaceChildren()
    },
  }
}

export function montar(contenedor) {
  return crearVista(contenedor)
}

// Demostración: se pide un color, los dos buscan y se ve cuánto se parecía cada uno.
export function demo(contenedor) {
  contenedor.classList.add('caza-demo')
  const vista = crearVista(contenedor)
  const base = {
    ronda: 1, rondas: 3, restante: 20, pedido: { nombre: 'verde', color: '#24f224' },
    tonos: [{ letra: 'A', color: '#17b85c' }, { letra: 'B', color: '#b8e62e' }, { letra: 'C', color: '#5ce62e' }, { letra: 'D', color: '#2ee6c4' }],
  }
  const ana = { jugadorId: 'a', nombre: 'Ana', avatar: '🦊' }
  const leo = { jugadorId: 'b', nombre: 'Leo', avatar: '🐼' }
  const pasos = [
    { ...base, fase: 'buscar', jugadores: [{ ...ana, listo: false }, { ...leo, listo: false }], resultados: [] },
    { ...base, fase: 'buscar', jugadores: [{ ...ana, listo: true }, { ...leo, listo: false }], resultados: [] },
    { ...base, fase: 'resultado', jugadores: [], resultados: [
      { ...ana, color: '#3fd34a', foto: true, pct: 88, mejor: true, puntos: 36 },
      { ...leo, color: '#5ce62e', foto: false, pct: 75, mejor: false, puntos: 23 }] },
  ]
  let paso = 0
  const pintar = () => {
    vista.actualizar(pasos[paso], paso < 2 ? 'Haz una foto de algo verde' : '¡Ana encontró el más parecido!')
    paso = (paso + 1) % pasos.length
  }
  pintar()
  const intervalo = setInterval(pintar, 2400)
  return {
    desmontar() {
      clearInterval(intervalo)
      contenedor.classList.remove('caza-demo')
      vista.desmontar()
    },
  }
}
