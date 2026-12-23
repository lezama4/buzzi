function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

export function montar(contenedor) {
  const escena = nodo('section', 'qe-escena')
  const cabecera = nodo('div', 'qe-cabecera')
  const ronda = nodo('span', 'qe-ronda')
  const pista = nodo('strong', 'qe-pista')
  cabecera.append(ronda, pista)
  const contenido = nodo('div', 'qe-contenido')
  const imagen = nodo('div', 'qe-imagen')
  const figura = nodo('div', 'qe-figura')
  const mosaico = nodo('div', 'qe-mosaico')
  imagen.append(figura, mosaico)
  const opciones = nodo('div', 'qe-opciones')
  contenido.append(imagen, opciones)
  escena.append(cabecera, contenido)
  contenedor.replaceChildren(escena)
  return {
    actualizar(estado) {
      if (!estado) return
      ronda.textContent = `IMAGEN ${estado.ronda} / ${estado.total}`
      pista.textContent = estado.respuesta ? `¡Era ${estado.respuesta}!` : '¿QUÉ SE ESCONDE AQUÍ?'
      figura.textContent = estado.emoji || '❔'
      if (estado.svg) {
        const foto = document.createElement('img')
        foto.src = `/apps/buzzi/data/que-es-esto/svg/${encodeURIComponent(estado.svg)}`
        foto.alt = ''
        figura.replaceChildren(foto)
      }
      const visibles = estado.fase === 'resultados' ? 9 : estado.visibles
      mosaico.replaceChildren(...Array.from({ length: 9 }, (_, i) => nodo('span', i < visibles ? 'descubierto' : '')))
      opciones.replaceChildren(...estado.opciones.map((texto, indice) => {
        const opcion = nodo('div', `qe-opcion color-${indice}`, texto)
        if (estado.respuesta === texto) opcion.classList.add('correcta')
        return opcion
      }))
    },
    desmontar() { contenedor.replaceChildren() },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('qe-demo')
  const vista = montar(contenedor)
  vista.actualizar({ ronda: 1, total: 1, fase: 'jugando', emoji: '🌟', visibles: 5,
    opciones: ['Luna de juguete', 'Estrella mágica', 'Sol de papel', 'Nube brillante'] })
  return { desmontar() { contenedor.classList.remove('qe-demo'); vista.desmontar() } }
}
