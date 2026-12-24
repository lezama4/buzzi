function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

// La foto (o el dibujo) se cambia solo cuando cambia: rehacerla en cada estado la haría parpadear.
export function pintarFigura(figura, juego, { foto, svg, emoji }) {
  const ruta = foto ? 'fotos/' + encodeURIComponent(foto) : svg ? 'svg/' + encodeURIComponent(svg) : ''
  const clave = ruta || emoji || '❔'
  if (figura.dataset.clave === clave) return
  figura.dataset.clave = clave
  figura.dataset.foto = Boolean(foto)
  figura.textContent = emoji || '❔'
  if (!ruta) return
  const imagen = document.createElement('img')
  // Si el archivo faltara, se queda el emoji.
  imagen.onload = () => { if (figura.dataset.clave === clave) figura.replaceChildren(imagen) }
  imagen.alt = ''
  imagen.src = `/apps/buzzi/data/${juego}/${ruta}`
  if (foto) figura.textContent = ''
  imagen.onerror = () => { if (figura.dataset.clave === clave) figura.textContent = emoji || '❔' }
}

// Autor y licencia, en pequeño bajo la foto. Nunca el título del archivo: sería la respuesta.
export function textoCredito({ foto, credito }) {
  return foto && credito ? 'Foto: ' + credito : ''
}

// Turno en que se destapa cada trozo: salteado, y el centro, que es lo que más dice, al final.
const ORDEN_MOSAICO = [3, 6, 1, 5, 8, 2, 0, 7, 4]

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
  const credito = nodo('small', 'foto-credito')
  const marco = nodo('div', 'foto-marco')
  marco.append(imagen, credito)
  contenido.append(marco, opciones)
  escena.append(cabecera, contenido)
  contenedor.replaceChildren(escena)
  return {
    actualizar(estado) {
      if (!estado) return
      ronda.textContent = `IMAGEN ${estado.ronda} / ${estado.total}`
      pista.textContent = estado.respuesta ? `¡Era ${estado.respuesta}!` : '¿QUÉ SE ESCONDE AQUÍ?'
      pintarFigura(figura, 'que-es-esto', estado)
      credito.textContent = textoCredito(estado)
      const visibles = estado.fase === 'resultados' ? 9 : estado.visibles
      mosaico.replaceChildren(...Array.from({ length: 9 }, (_, i) => nodo('span', ORDEN_MOSAICO[i] < visibles ? 'descubierto' : '')))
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
