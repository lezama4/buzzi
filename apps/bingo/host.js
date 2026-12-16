function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

export function montar(contenedor) {
  contenedor.classList.add('app-bingo')
  const escenario = nodo('section', 'bingo-escenario')
  const cabecera = nodo('header', 'bingo-cabecera')
  const titulo = nodo('div', 'bingo-etiqueta', 'EL BOMBO ESTÁ EN MARCHA')
  const estado = nodo('div', 'bingo-estado')
  cabecera.append(titulo, estado)
  const principal = nodo('div', 'bingo-principal')
  const bombo = nodo('div', 'bingo-bombo')
  const textoBola = nodo('div', 'bingo-bola-texto', 'ÚLTIMA BOLA')
  const bola = nodo('div', 'bingo-bola', '—')
  bombo.append(textoBola, bola)
  const tablero = nodo('section', 'bingo-tablero')
  const cabTablero = nodo('div', 'bingo-tablero-cab')
  cabTablero.append(nodo('h3', '', 'NÚMEROS CANTADOS'))
  const contador = nodo('span', 'bingo-contador')
  cabTablero.append(contador)
  const numeros = nodo('div', 'bingo-numeros')
  tablero.append(cabTablero, numeros)
  principal.append(bombo, tablero)
  const pie = nodo('section', 'bingo-jugadores')
  escenario.append(cabecera, principal, pie)
  contenedor.replaceChildren(escenario)
  let ultimaBola = null
  return {
    evento(_tipo, { voz, numero } = {}) {
      if (voz && numero) textoBola.textContent = voz
    },
    actualizar(datos) {
      if (!datos) return
      if (!datos.ultima) textoBola.textContent = 'ÚLTIMA BOLA'
      titulo.textContent = datos.totalPartidas > 1 ? `PARTIDA ${datos.partida} / ${datos.totalPartidas}` : 'EL BOMBO ESTÁ EN MARCHA'
      const ganador = datos.jugadores.find(jugador => jugador.id === datos.ganador)
      estado.textContent = datos.ganador ? `¡BINGO! ${ganador?.nombre || ''}` : datos.pausa ? 'EN PAUSA' : 'EN DIRECTO · ' + ({ lenta: 'LENTA', normal: 'NORMAL', rapida: 'RÁPIDA' }[datos.velocidad] || 'NORMAL')
      if (datos.ultima !== null && datos.ultima !== undefined && datos.ultima !== ultimaBola && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        bola.animate?.([{ transform: 'rotate(-18deg) scale(.85)' }, { transform: 'rotate(8deg) scale(1.07)' }, { transform: 'rotate(0) scale(1)' }], { duration: 600, easing: 'ease-out' })
      }
      ultimaBola = datos.ultima
      bola.textContent = datos.ultima ?? '—'
      contador.textContent = `${datos.salidos.length} / ${datos.bolas}`
      numeros.replaceChildren(...Array.from({ length: datos.bolas }, (_, i) => {
        const numero = i + 1
        return nodo('span', datos.salidos.includes(numero) ? 'salido' : '', String(numero).padStart(2, '0'))
      }))
      pie.replaceChildren(...datos.jugadores.map(jugador => {
        const tarjeta = nodo('article', 'bingo-jugador')
        tarjeta.style.setProperty('--jugador', jugador.color || '#dda84a')
        tarjeta.append(nodo('h4', '', `${jugador.avatar || '●'} ${jugador.nombre}`))
        const rejilla = nodo('div', 'bingo-mini')
        rejilla.style.setProperty('--columnas', jugador.carton[0].length)
        for (const numero of jugador.carton.flat()) {
          rejilla.append(nodo('span', numero ? 'marcado' : '', numero ?? ''))
        }
        const resumen = jugador.marcados === 1 ? '1 marcado' : jugador.marcados + ' marcados'
        tarjeta.append(rejilla, nodo('small', '', jugador.premio ?? resumen))
        return tarjeta
      }))
    },
    desmontar() { contenedor.replaceChildren() },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('app-bingo', 'bingo-demo')
  const escena = nodo('div', 'bingo-demo-escena')
  const bola = nodo('div', 'bingo-bola', '12')
  const explicacion = nodo('div', 'bingo-demo-contenido')
  explicacion.append(nodo('strong', '', 'SALE EL 12'), nodo('p', '', '¡Marca el número en tu cartón!'))
  const carton = nodo('div', 'bingo-demo-carton')
  for (const numero of [2, 12, 24, 7, 16, 29, 9, 18, 30]) {
    carton.append(nodo('span', numero === 12 ? 'marcado' : '', String(numero)))
  }
  explicacion.append(carton)
  escena.append(bola, explicacion)
  contenedor.replaceChildren(escena)
  return { desmontar() { contenedor.classList.remove('bingo-demo'); contenedor.replaceChildren() } }
}
