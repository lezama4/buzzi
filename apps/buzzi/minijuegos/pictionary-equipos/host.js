import { crearVisorDibujo } from '/core/cliente/comun/dibujo.js'

function nodo(etiqueta, clase, texto = '') {
  const elemento = document.createElement(etiqueta)
  elemento.className = clase
  elemento.textContent = texto
  return elemento
}

function mensaje(estado) {
  if (estado.fase === 'robo') return '¡Oportunidad de robo para ' + estado.equipoTurno + '!'
  if (estado.fase !== 'resultado') return (estado.dibujante ?? 'Jugador') + ' dibuja · ' + estado.equipoTurno
  const { motivo, equipo, palabra } = estado.resultado
  if (motivo === 'sin-contenido') return 'No hay palabras nuevas suficientes.'
  if (motivo === 'sin-acierto') return 'No hubo acierto. La palabra era «' + palabra + '».'
  return (motivo === 'robo' ? '¡Robo de ' + equipo + '!' : '¡Acierto de ' + equipo + '!') + ' Era «' + palabra + '».'
}

export function montar(contenedor) {
  const titulo = nodo('p', 'dibuja-estado')
  titulo.setAttribute('role', 'status')
  const tiempo = nodo('p', 'dibuja-tiempo')
  const equipos = nodo('ul', 'dibuja-equipos')
  equipos.setAttribute('aria-label', 'Media de puntos por equipo')
  const area = nodo('div', 'dibuja-area')
  contenedor.replaceChildren(titulo, tiempo, equipos, area)
  const visor = crearVisorDibujo(area)
  let anterior
  const formato = new Intl.NumberFormat('es', { maximumFractionDigits: 1 })

  return {
    actualizar(estado) {
      const texto = mensaje(estado)
      if (titulo.textContent !== texto) titulo.textContent = texto
      tiempo.textContent = estado.turno + '/' + estado.totalTurnos +
        (estado.fase === 'resultado' ? '' : ' · ' + estado.segundos + ' s')
      tiempo.dataset.robo = estado.fase === 'robo'
      const clave = JSON.stringify(estado.equipos ?? [])
      if (clave !== anterior) {
        anterior = clave
        equipos.replaceChildren(...(estado.equipos ?? []).map(({ id, nombre, puntos }) => {
          const fila = nodo('li', '', nombre)
          fila.dataset.equipo = id
          fila.append(nodo('strong', '', formato.format(puntos) + ' pts'))
          return fila
        }))
      }
      visor.actualizar(estado.dibujo ?? [])
    },
    desmontar() {
      visor.desmontar()
      contenedor.replaceChildren()
    },
  }
}

export function demo(contenedor) {
  const vista = montar(contenedor)
  const equipo = 'Equipo Sol'
  const base = { fase: 'dibuja', dibujante: 'Ejemplo', equipoTurno: equipo, turno: 1, totalTurnos: 2, segundos: 8,
    equipos: [{ id: 'sol', nombre: equipo, puntos: 0 }, { id: 'luna', nombre: 'Equipo Luna', puntos: 0 }] }
  const cometa = [{ id: 'demo-cometa', puntos: [
    { x: .5, y: .18 }, { x: .72, y: .36 }, { x: .5, y: .6 }, { x: .28, y: .36 }, { x: .5, y: .18 },
  ] }, { id: 'demo-cola', puntos: [{ x: .5, y: .6 }, { x: .55, y: .7 }, { x: .43, y: .8 }, { x: .51, y: .9 }] }]
  vista.actualizar(base)
  const timers = [
    setTimeout(() => vista.actualizar({ ...base, segundos: 6, dibujo: cometa.slice(0, 1) }), 1300),
    setTimeout(() => vista.actualizar({ ...base, segundos: 5, dibujo: cometa }), 2300),
    setTimeout(() => vista.actualizar({ ...base, fase: 'resultado', dibujo: cometa,
      resultado: { motivo: 'acierto', equipo, palabra: 'Cometa' },
      equipos: [{ id: 'sol', nombre: equipo, puntos: 60 }, base.equipos[1]] }), 4400),
  ]
  return {
    desmontar() {
      timers.forEach(clearTimeout)
      vista.desmontar()
    },
  }
}
