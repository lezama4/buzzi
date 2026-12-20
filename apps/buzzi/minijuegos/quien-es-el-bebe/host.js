function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

// Desenfoque máximo, en proporción al lado de la foto: con 0 de nitidez no se reconoce a nadie.
const BORROSO = 9

export function montar(contenedor) {
  const escena = nodo('section', 'bebe-escena')
  const cabecera = nodo('header', 'bebe-cabecera')
  const ronda = nodo('span', 'bebe-ronda')
  const pista = nodo('strong', 'bebe-pista')
  cabecera.append(ronda, pista)
  const contenido = nodo('div', 'bebe-contenido')
  const marco = nodo('div', 'bebe-marco')
  const foto = document.createElement('img')
  foto.className = 'bebe-foto'
  foto.alt = ''
  const emoji = nodo('span', 'bebe-emoji')
  marco.append(foto, emoji)
  const lado = nodo('div', 'bebe-lado')
  const opciones = nodo('div', 'bebe-opciones')
  const estado = nodo('p', 'bebe-estado')
  lado.append(opciones, estado)
  contenido.append(marco, lado)
  escena.append(cabecera, contenido)
  contenedor.replaceChildren(escena)
  let fotoActual
  return {
    actualizar(datos) {
      if (!datos) return
      ronda.textContent = `FOTO ${datos.ronda} / ${datos.total}`
      const resuelta = datos.fase === 'resultados'
      const protagonista = datos.opciones.find(({ id }) => id === datos.respuesta)
      pista.textContent = resuelta ? `¡Era ${protagonista?.nombre ?? 'alguien de la familia'}!` : '¿QUIÉN ES EL BEBÉ?'
      if (datos.foto !== fotoActual) {
        fotoActual = datos.foto
        // Foto nueva: aparece ya borrosa, sin la transición que la dejaría ver un instante.
        marco.classList.add('bebe-sin-transicion')
        foto.hidden = !datos.foto
        emoji.hidden = Boolean(datos.foto)
        if (datos.foto) foto.src = datos.foto
        else foto.removeAttribute('src')
      }
      emoji.textContent = datos.emoji
      marco.style.setProperty('--borroso', ((1 - datos.nitidez) * BORROSO).toFixed(2))
      void marco.offsetWidth
      marco.classList.remove('bebe-sin-transicion')
      opciones.replaceChildren(...datos.opciones.map(({ id, nombre, avatar }) => {
        const chip = nodo('span', 'bebe-opcion', `${avatar ?? ''} ${nombre}`)
        chip.dataset.correcta = resuelta && id === datos.respuesta
        return chip
      }))
      if (!resuelta) {
        estado.textContent = `${datos.votados} ${datos.votados === 1 ? 'voto' : 'votos'} · ¡vota en tu mando!`
      } else if (datos.aciertos.length) {
        estado.textContent = 'Acertaron: ' + datos.aciertos.join(', ')
      } else estado.textContent = '¡Nadie lo ha adivinado!'
    },
    desmontar() { contenedor.replaceChildren() },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('bebe-demo')
  const vista = montar(contenedor)
  const estado = { ronda: 1, total: 1, fase: 'votando', foto: null, emoji: '👶', nitidez: 0, votados: 1, respuesta: null, aciertos: [],
    opciones: [{ id: 'sol', nombre: 'Sol', avatar: '🦊' }, { id: 'luna', nombre: 'Luna', avatar: '🐼' }, { id: 'mar', nombre: 'Mar', avatar: '🐙' }] }
  vista.actualizar(estado)
  const temporizador = setTimeout(() => vista.actualizar({ ...estado, nitidez: 1, fase: 'resultados', respuesta: 'luna', aciertos: ['Sol'] }), 4000)
  return { desmontar() { clearTimeout(temporizador); contenedor.classList.remove('bebe-demo'); vista.desmontar() } }
}
