import assert from 'node:assert/strict'
import test from 'node:test'
import { montar } from '../apps/buzzi/minijuegos/el-mentiroso/host.js'

function elemento() {
  const pieza = {
    children: [], dataset: {},
    append(...hijos) { this.children.push(...hijos) },
    replaceChildren(...hijos) { this.children = hijos },
    setAttribute() {},
  }
  pieza.classList = { add: clase => { pieza.className += ' ' + clase } }
  return pieza
}

test('la tele usa el mismo formato para todas las cartas y solo destaca la verdad al revelar', t => {
  const anterior = globalThis.document
  globalThis.document = { createElement: elemento }
  t.after(() => { globalThis.document = anterior })
  const contenedor = elemento()
  const vista = montar(contenedor)
  const [plato] = contenedor.children
  const [cabecera, escena] = plato.children
  const [retrato, tablero] = escena.children
  const [fase, , , opciones] = tablero.children
  const participantes = [
    { nombre: 'Sol', avatar: '⭐', listo: true },
    { nombre: 'Luna', avatar: '🌙', listo: false },
  ]
  const votacion = {
    fase: 'votar', ronda: 1, total: 3, segundos: 12, pregunta: '¿Cuántas fichas hay?', participantes,
    opciones: [
      { valor: 'a', etiqueta: '<b>10 fichas</b>' },
      { valor: 'b', etiqueta: '12 fichas' },
    ],
  }
  vista.actualizar({ ...votacion, fase: 'inventar', opciones: [] })
  assert.equal(opciones.hidden, true)
  assert.equal(retrato.children[2].hidden, true)
  vista.actualizar(votacion)
  assert.equal(opciones.hidden, false)
  assert.deepEqual(opciones.children.map(carta => carta.className), ['mentiroso-carta', 'mentiroso-carta'])
  const [texto, firma] = opciones.children[0].children[1].children
  assert.equal(texto.textContent, '<b>10 fichas</b>')
  assert.equal(firma, undefined)
  assert.match(fase.textContent, /INTERROGATORIO/)

  const cartas = opciones.children
  vista.actualizar({ ...votacion, segundos: 11 })
  assert.equal(cabecera.children[2].textContent, '11 s')
  assert.equal(opciones.children, cartas)

  vista.actualizar({
    ...votacion, fase: 'revelar',
    participantes: participantes.map((persona, indice) => ({ ...persona, puntos: indice ? 100 : 0 })),
    opciones: [
      { ...votacion.opciones[0], correcta: false, autores: ['Sol'], votos: 0 },
      { ...votacion.opciones[1], correcta: true, autores: [], votos: 1 },
    ],
  })
  assert.equal(opciones.children[0].children[1].children[1].textContent, 'Sol · 0 votos')
  assert.equal(opciones.children[1].children[1].children[1].textContent, 'La verdad · 1 voto')
  assert.match(opciones.children[1].className, /mentiroso-verdad/)
  assert.equal(retrato.children[2].textContent, '🌙')
  vista.desmontar()
  assert.deepEqual(contenedor.children, [])
})
