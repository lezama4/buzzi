const ATREZO = {
  fichas: { icono: '🟠', caja: '🧰', nombre: 'Bandeja de fichas' },
  balones: { icono: '⚽', caja: '🥅', nombre: 'Cesto de balones' },
  luces: { icono: '💡', caja: '🎡', nombre: 'Luces del escenario' },
  cinta: { icono: '📏', caja: '🧵', nombre: 'Cinta enrollada' },
  maletas: { icono: '🧳', caja: '⚖️', nombre: 'Equipaje en la báscula' },
  vagones: { icono: '📦', caja: '🚃', nombre: 'Vagón de carga' },
  futbol: { icono: '⚽', caja: '🥅', nombre: 'Balones del estadio' },
  bola: { icono: '🐉', caja: '🔮', nombre: 'Bolas de dragón' },
  mago: { icono: '🪄', caja: '🏰', nombre: 'Varitas del castillo' },
  animal: { icono: '🐾', caja: '🐱', nombre: 'Huellas del plató' },
  mundo: { icono: '🌍', caja: '🧭', nombre: 'Mapa del mundo' },
}
const formato = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 })

function nodo(tipo, clase, texto) {
  const pieza = document.createElement(tipo)
  pieza.className = clase
  if (texto !== undefined) pieza.textContent = texto
  return pieza
}

function fila(persona, resultado, revelar = false) {
  const item = nodo('li', 'acerca-fila')
  const nombre = nodo('strong', 'acerca-nombre', (persona.avatar || '●') + ' ' + persona.nombre)
  item.append(nombre)
  if (resultado) {
    item.prepend(nodo('span', 'acerca-puesto', resultado.puesto + 'º'))
    item.append(nodo('span', 'acerca-cifra', formato.format(resultado.estimacion)),
      nodo('span', 'acerca-distancia', Number.isFinite(resultado.estimacion) && resultado.distancia === 0
        ? 'Exacta' : 'a ' + formato.format(resultado.distancia)))
    if (resultado.puesto === 1) item.classList.add('acerca-ganador')
  } else item.append(nodo('small', 'acerca-aviso', revelar ? 'Sin respuesta' : persona.listo ? '✓ Enviada' : 'Pendiente'))
  return item
}

export function montar(contenedor) {
  const plato = nodo('section', 'acerca-plato')
  const encabezado = nodo('header', 'acerca-encabezado')
  const logo = nodo('strong', 'acerca-logo', 'Se acerca más')
  const turno = nodo('span', 'acerca-turno')
  const tiempo = nodo('span', 'acerca-tiempo')
  encabezado.append(logo, turno, tiempo)
  const pregunta = nodo('h2', 'acerca-pregunta')

  const escenario = nodo('div', 'acerca-escenario')
  const publico = nodo('div', 'acerca-publico')
  publico.setAttribute('aria-hidden', 'true')

  const participante = nodo('figure', 'acerca-participante')
  const avatar = nodo('span', 'acerca-avatar')
  avatar.setAttribute('aria-hidden', 'true')
  const pedestal = nodo('div', 'acerca-pedestal')
  const nombre = nodo('figcaption', 'acerca-en-foco')
  participante.append(avatar, nombre, pedestal)

  const atrezo = nodo('figure', 'acerca-atrezo')
  const cinta = nodo('div', 'acerca-cinta')
  cinta.setAttribute('aria-hidden', 'true')
  const piezas = [0, 1, 2].map(() => nodo('span', 'acerca-pieza'))
  const soporte = nodo('span', 'acerca-soporte')
  cinta.append(...piezas, soporte)
  const objeto = nodo('figcaption', 'acerca-objeto')
  atrezo.append(cinta, objeto)

  const panel = nodo('aside', 'acerca-panel')
  const titular = nodo('strong', 'acerca-titular')
  const valor = nodo('div', 'acerca-valor')
  const pista = nodo('p', 'acerca-pista')
  const resultados = nodo('ol', 'acerca-resultados')
  panel.append(titular, valor, pista, resultados)
  escenario.append(publico, atrezo, participante, panel)
  plato.append(encabezado, pregunta, escenario)
  contenedor.replaceChildren(plato)

  let anterior
  return {
    actualizar(estado) {
      if (!estado?.fase) return
      tiempo.textContent = estado.segundos + ' s'
      const { segundos, ...tablero } = estado
      const clave = JSON.stringify(tablero)
      if (clave === anterior) return
      anterior = clave
      const revelar = estado.fase === 'revelar'
      plato.dataset.fase = estado.fase
      turno.textContent = 'Estimación ' + estado.ronda + ' / ' + estado.total
      pregunta.textContent = estado.pregunta
      const concursante = estado.participantes.find(persona => persona.id === estado.protagonistaId)
      avatar.textContent = concursante?.avatar || '⭐'
      nombre.textContent = concursante?.nombre || 'En el plató'
      const detalle = ATREZO[estado.escena] ?? ATREZO.fichas
      for (const pieza of piezas) pieza.textContent = detalle.icono
      soporte.textContent = detalle.caja
      objeto.textContent = detalle.nombre
      titular.textContent = revelar ? 'MEDICIÓN REAL' : 'PISTA PARA ESTIMAR'
      valor.textContent = revelar ? formato.format(estado.respuesta) + ' ' + estado.unidad
        : formato.format(estado.minimo) + '–' + formato.format(estado.maximo) + ' ' + estado.unidad
      if (!revelar) {
        pista.textContent = 'El atrezo es una pista, no una cuenta exacta.'
        resultados.replaceChildren(...estado.participantes.map(persona => fila(persona)))
        return
      }
      const ganadores = estado.resultados.filter(resultado => resultado.puesto === 1)
      const resolucion = ganadores.length > 1 ? 'Empate: mismo puesto.' : ganadores.length ? 'La cifra más cercana gana.' : 'Sin estimaciones.'
      pista.textContent = estado.nota + ' · ' + resolucion
      const personas = new Map(estado.participantes.map(persona => [persona.id, persona]))
      const respondidos = new Set(estado.resultados.map(resultado => resultado.id))
      resultados.replaceChildren(...estado.resultados.map(resultado => fila(personas.get(resultado.id), resultado)),
        ...estado.participantes.filter(persona => !respondidos.has(persona.id)).map(persona => fila(persona, null, true)))
    },
    desmontar() { contenedor.replaceChildren() },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('acerca-demo')
  const vista = montar(contenedor)
  const estado = {
    fase: 'estimar', segundos: 8, ronda: 1, total: 1, protagonistaId: 'm1',
    pregunta: '¿Cuántas fichas dirías que guarda el cofre?', unidad: 'fichas', minimo: 10, maximo: 60, escena: 'fichas',
    participantes: [
      { id: 'm1', nombre: 'Sol', avatar: '🦊', listo: true },
      { id: 'm2', nombre: 'Luna', avatar: '🐼', listo: true },
    ],
  }
  vista.actualizar(estado)
  const revelar = setTimeout(() => vista.actualizar({
    ...estado, fase: 'revelar', segundos: 4, respuesta: 36, nota: 'Eran 36 fichas.',
    resultados: [
      { id: 'm1', estimacion: 35, distancia: 1, puesto: 1 },
      { id: 'm2', estimacion: 45, distancia: 9, puesto: 2 },
    ],
  }), 4000)
  return { desmontar() {
    clearTimeout(revelar)
    contenedor.classList.remove('acerca-demo')
    vista.desmontar()
  } }
}
