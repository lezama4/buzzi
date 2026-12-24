import { INPUT } from '../../core/compartido/eventos.js'

const COLORES = {
  amarillo: '#f5cb4e', azul: '#68b5ff', rojo: '#ff7770', verde: '#80e49d',
  morado: '#d3a6ff', naranja: '#ffb578',
}

function crear(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

export function montar(contenedor, api) {
  contenedor.classList.add('app-parchis')
  const raiz = crear('section', 'parchis-mando')
  const titulo = crear('h2', 'parchis-mando-titulo', 'Tus fichas')
  const estado = crear('p', 'parchis-mando-estado')
  estado.setAttribute('role', 'status')
  const resumenDado = crear('div', 'parchis-mando-resumen')
  const dado = crear('div', 'parchis-mando-dado', '—')
  dado.setAttribute('role', 'img')
  const textoDado = crear('span', 'parchis-mando-dado-texto', 'Aún no hay tirada')
  resumenDado.append(dado, textoDado)
  const fichas = crear('div', 'parchis-mando-fichas')
  fichas.setAttribute('role', 'group')
  fichas.setAttribute('aria-label', 'Tus fichas')
  const tirar = crear('button', 'parchis-mando-tirar', '🎲 Tirar dado')
  tirar.type = 'button'
  tirar.addEventListener('click', () => api.enviar({ tipo: INPUT.VOTO, valor: 'tirar' }))
  raiz.append(titulo, estado, resumenDado, fichas, tirar)
  contenedor.replaceChildren(raiz)
  let ultimaTirada
  let numeroFichas = -1

  return {
    actualizar(jugador) {
      const informacion = jugador.estado
      const mando = jugador.mando
      if (!informacion || !Array.isArray(informacion.fichas)) {
        raiz.hidden = true
        api.mando?.(mando)
        return
      }
      if (raiz.parentElement !== contenedor) contenedor.replaceChildren(raiz)
      raiz.hidden = false
      raiz.dataset.control = jugador.yo?.control || 'normal'
      raiz.style.setProperty('--color-ficha', COLORES[informacion.color] || '#fff')
      // El CSS dibuja junto al título la misma forma que llevan sus fichas en la tele: el color no va solo.
      raiz.dataset.color = informacion.color || ''
      titulo.textContent = `Tus fichas · ${informacion.color || 'Parchís'}`
      estado.textContent = mando?.texto || 'Mira la tele'
      const valor = Number.isInteger(informacion.dado) ? informacion.dado : null
      dado.textContent = valor ?? '—'
      dado.setAttribute('aria-label', valor === null ? 'Sin tirada' : `Dado: ${valor}`)
      textoDado.textContent = valor === null ? 'Aún no hay tirada' : informacion.dadoPropio ? 'Tu última tirada' : 'Última tirada · otra persona'
      if (ultimaTirada !== undefined && informacion.numeroTirada !== ultimaTirada && valor !== null &&
          !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        dado.animate?.([{ transform: 'rotate(-18deg) scale(.8)' }, { transform: 'rotate(12deg) scale(1.1)' },
          { transform: 'rotate(0) scale(1)' }], { duration: 450, easing: 'ease-out' })
      }
      ultimaTirada = informacion.numeroTirada
      if (numeroFichas !== informacion.fichas.length) {
        numeroFichas = informacion.fichas.length
        fichas.replaceChildren(...informacion.fichas.map((_, indice) => {
          const boton = crear('button', 'parchis-mando-ficha')
          boton.type = 'button'
          boton.dataset.indice = String(indice)
          const numero = crear('span', 'parchis-mando-numero', String(indice + 1))
          const detalle = crear('span', 'parchis-mando-detalle')
          boton.append(numero, detalle)
          boton.addEventListener('click', () => api.enviar({ tipo: INPUT.VOTO, valor: 'ficha-' + indice }))
          return boton
        }))
      }
      let primeraLegal
      informacion.fichas.forEach((posicion, indice) => {
        const boton = fichas.children[indice]
        const legal = Array.isArray(informacion.legales) && informacion.legales.includes(indice) &&
          mando?.opciones?.some(opcion => opcion.valor === 'ficha-' + indice)
        const ubicacion = posicion < 0 ? 'En casa' : posicion >= informacion.meta ? 'En meta'
          : posicion >= informacion.pasillo ? 'Camino a meta' : 'En el tablero'
        boton.disabled = !legal
        if (legal) primeraLegal ??= boton
        boton.classList.toggle('parchis-mando-legal', Boolean(legal))
        boton.children[1].textContent = `Ficha ${indice + 1} · ${ubicacion}${legal ? ' · Puedes mover' : ''}`
        boton.setAttribute('aria-label', `Ficha ${indice + 1}, ${informacion.color || 'sin color'}, ${ubicacion}${legal ? ', puedes mover' : ', no disponible'}`)
      })
      const focoEnDado = !tirar.hidden && document.activeElement === tirar
      tirar.hidden = !mando?.opciones?.some(opcion => opcion.valor === 'tirar')
      // Solo sustituye el foco que se pierde al desaparecer el dado; no activa la ficha.
      if (focoEnDado && tirar.hidden) primeraLegal?.focus({ preventScroll: true })
    },
    desmontar() { contenedor.replaceChildren() },
  }
}
