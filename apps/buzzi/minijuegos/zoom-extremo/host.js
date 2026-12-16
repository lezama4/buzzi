function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

export function montar(contenedor) {
  const escena = nodo('section', 'zoom-escena')
  const cabecera = nodo('header', 'zoom-cabecera')
  const ronda = nodo('span', 'zoom-ronda')
  const pista = nodo('strong', 'zoom-pista')
  cabecera.append(ronda, pista)
  const contenido = nodo('div', 'zoom-contenido')
  const ventana = nodo('div', 'zoom-ventana')
  const imagen = nodo('div', 'zoom-imagen')
  ventana.append(imagen)
  const opciones = nodo('div', 'zoom-opciones')
  contenido.append(ventana, opciones)
  escena.append(cabecera, contenido)
  contenedor.replaceChildren(escena)
  let rondaAnterior
  return {
    actualizar(estado) {
      if (!estado) return
      ronda.textContent = `IMAGEN ${estado.ronda} / ${estado.total}`
      pista.textContent = estado.respuesta ? `¡Era ${estado.respuesta}!` : '¿QUÉ VES TAN DE CERCA?'
      const nuevaRonda = rondaAnterior !== estado.ronda
      rondaAnterior = estado.ronda
      if (nuevaRonda) imagen.style.transition = 'none'
      imagen.textContent = estado.emoji || '❔'
      if (estado.svg) {
        const foto = document.createElement('img')
        foto.src = `/apps/buzzi/data/zoom-extremo/svg/${encodeURIComponent(estado.svg)}`
        foto.alt = ''
        imagen.replaceChildren(foto)
      }
      imagen.style.transform = `scale(${Number.isFinite(estado.zoom) ? estado.zoom : 1})`
      if (nuevaRonda) {
        void imagen.offsetWidth
        imagen.style.transition = ''
      }
      opciones.replaceChildren(...estado.opciones.map((texto, indice) => {
        const opcion = nodo('div', `zoom-opcion color-${indice}`, texto)
        if (estado.respuesta === texto) opcion.classList.add('correcta')
        return opcion
      }))
    },
    desmontar() { contenedor.replaceChildren() },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('zoom-demo')
  const vista = montar(contenedor)
  const estado = { ronda: 1, total: 1, emoji: '🪁', zoom: 2.5,
    opciones: ['Paraguas', 'Cometa', 'Globo', 'Sombrero'] }
  vista.actualizar(estado)
  const temporizador = setTimeout(() => { estado.zoom = 1; vista.actualizar(estado) }, 2500)
  return { desmontar() { clearTimeout(temporizador); contenedor.classList.remove('zoom-demo'); vista.desmontar() } }
}
