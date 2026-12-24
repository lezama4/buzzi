import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

class ElementoFalso {
  constructor(tipo) {
    this.tipo = tipo
    this.children = []
    this.atributos = {}
    this.dataset = {}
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
  const estado = { colores: 4, anillo: 68, pasillo: 64, meta: 71, turno: 0, fase: 'tirar', dado: null, bono: 0,
    ganador: null, reglas: { seguras: true }, jugadores: [
      { id: 'a', nombre: 'Sol', fichas: [7, -1, -1, -1] },
      { id: 'b', nombre: 'Mar', fichas: [58, -1, -1, -1] },
    ] }
  vista.actualizar(estado)
  const tablero = contenedor.children[0].children[0].children[0]
  const fichas = tablero.children[1].children.filter(nodo => nodo.atributos.role === 'img')
  assert.notEqual(fichas[0].atributos.cx, fichas[4].atributos.cx)
  assert.ok(tablero.children[0].children.some(nodo => nodo.atributos.class === 'parchis-seguro'))
  vista.actualizar({ ...estado, reglas: { seguras: false } })
  const sinSeguros = contenedor.children[0].children[0].children[0]
  assert.ok(!sinSeguros.children[0].children.some(nodo => nodo.atributos.class === 'parchis-seguro'))
  vista.desmontar()
  assert.equal(contenedor.children.length, 0)
})

test('el tablero es el de siempre: 68 casillas numeradas, salidas 5, 22, 39 y 56 y pasillos de siete', async t => {
  const previo = globalThis.document
  globalThis.document = { createElement: tipo => new ElementoFalso(tipo), createElementNS: (_ns, tipo) => new ElementoFalso(tipo) }
  t.after(() => { globalThis.document = previo })
  const { montar } = await cargarVista()
  for (const [colores, salidas] of [[4, [5, 22, 39, 56]], [6, [5, 22, 39, 56, 73, 90]]]) {
    const contenedor = new ElementoFalso('div')
    const anillo = colores * 17
    const vista = montar(contenedor)
    const pintar = fichas => {
      vista.actualizar({ colores, anillo, pasillo: anillo - 4, meta: anillo + 3, turno: 0, fase: 'tirar', dado: 6, bono: 0, ganador: null,
        reglas: { seguras: true }, jugadores: Array.from({ length: colores }, (_, i) => ({ id: 'j' + i, nombre: 'J' + i, fichas })) })
      return contenedor.children[0].children[0].children[0]
    }
    const [mesa] = pintar([0]).children
    const numeros = mesa.children.filter(nodo => nodo.tipo === 'text')
    assert.deepEqual(numeros.map(n => Number(n.textContent)).sort((a, b) => a - b), Array.from({ length: anillo }, (_, i) => i + 1))
    // Cada ficha recién salida está encima del número de su salida.
    const lugar = n => numeros.find(nodo => nodo.textContent === String(n)).atributos
    const fichasEn = progreso => pintar([progreso]).children[1].children.filter(nodo => nodo.atributos.role === 'img').map(n => n.atributos)
    fichasEn(0).forEach((ficha, i) => assert.ok(Math.hypot(ficha.cx - lugar(salidas[i]).x, ficha.cy - lugar(salidas[i]).y + 6) < 1))
    // La última casilla antes del pasillo es la del extremo del brazo: la 68 del amarillo (la 102 con seis colores).
    const [ultima] = fichasEn(anillo - 5)
    assert.ok(Math.hypot(ultima.cx - lugar(anillo).x, ultima.cy - lugar(anillo).y + 6) < 1)
    // Desde ahí hasta la meta, siempre recto y siempre hacia el centro.
    let antes = ultima
    for (let progreso = anillo - 4; progreso < anillo + 3; progreso++) {
      const [ficha] = fichasEn(progreso)
      assert.ok(Math.abs(ficha.cx - 500) < 1e-6 && ficha.cy < antes.cy && ficha.cy > 500)
      antes = ficha
    }
  }
})
