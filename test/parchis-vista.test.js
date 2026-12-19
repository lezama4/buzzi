import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

class ElementoFalso {
  constructor(tipo) {
    this.tipo = tipo
    this.children = []
    this.atributos = {}
    this.style = {}
    this.classList = { add() {}, remove() {} }
    this.textContent = ''
  }
  append(...elementos) { this.children.push(...elementos) }
  replaceChildren(...elementos) { this.children = [...elementos] }
  setAttribute(nombre, valor) { this.atributos[nombre] = valor }
}

async function cargarVista() {
  const archivo = new URL('../apps/parchis/host.js', import.meta.url)
  const eventos = new URL('../core/compartido/eventos.js', import.meta.url).href
  const codigo = readFileSync(archivo, 'utf8').replace("'/core/compartido/eventos.js'", `'${eventos}'`)
  return import('data:text/javascript;base64,' + Buffer.from(codigo).toString('base64'))
}

test('la tele separa fichas compartidas y oculta seguros al desactivarlos', async t => {
  const previo = globalThis.document
  globalThis.document = { createElement: tipo => new ElementoFalso(tipo), createElementNS: (_ns, tipo) => new ElementoFalso(tipo) }
  t.after(() => { globalThis.document = previo })
  const { montar } = await cargarVista()
  const contenedor = new ElementoFalso('div')
  const vista = montar(contenedor)
  const estado = { colores: 4, anillo: 68, meta: 75, turno: 0, fase: 'tirar', dado: null, bono: 0,
    ganador: null, reglas: { seguras: true }, jugadores: [
      { id: 'a', nombre: 'Sol', fichas: [7, -1, -1, -1] },
      { id: 'b', nombre: 'Mar', fichas: [58, -1, -1, -1] },
    ] }
  vista.actualizar(estado)
  const tablero = contenedor.children[0].children[0].children[0]
  const fichas = tablero.children.filter(nodo => nodo.tipo === 'circle' && nodo.atributos.r === '10')
  assert.notEqual(fichas[0].atributos.cx, fichas[4].atributos.cx)
  assert.ok(tablero.children.some(nodo => nodo.atributos.fill === '#f5cb6b'))
  vista.actualizar({ ...estado, reglas: { seguras: false } })
  const sinSeguros = contenedor.children[0].children[0].children[0]
  assert.ok(!sinSeguros.children.some(nodo => nodo.atributos.fill === '#f5cb6b'))
  vista.desmontar()
  assert.equal(contenedor.children.length, 0)
})
