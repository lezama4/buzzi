import { pintarFigura, textoCredito } from '/apps/buzzi/minijuegos/que-es-esto/host.js'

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
  const credito = nodo('small', 'foto-credito')
  const marco = nodo('div', 'foto-marco')
  marco.append(ventana, credito)
  contenido.append(marco, opciones)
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
      pintarFigura(imagen, 'zoom-extremo', estado)
      credito.textContent = textoCredito(estado)
      // El acercamiento empieza en la zona con más detalle de la foto, no siempre en el centro.
      const [x, y] = estado.foto && estado.foco ? estado.foco : [50, 50]
      imagen.style.transformOrigin = `${x}% ${y}%`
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
