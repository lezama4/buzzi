import assert from 'node:assert/strict'
import test from 'node:test'
import { montar } from '../apps/parchis/player.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'

function elemento(tipo) {
  let oculto = false
  const pieza = {
    tipo, children: [], parentElement: null, dataset: {}, eventos: {}, focos: [],
    classList: { add() {}, toggle() {} }, style: { setProperty() {} },
    get hidden() { return oculto },
    set hidden(valor) {
      oculto = valor
      if (oculto && document.activeElement === this) document.activeElement = document.body
    },
    setAttribute() {},
    append(...hijos) {
      for (const hijo of hijos) hijo.parentElement = this
      this.children.push(...hijos)
    },
    replaceChildren(...hijos) {
      for (const hijo of this.children) hijo.parentElement = null
      this.children = []
      this.append(...hijos)
    },
    addEventListener(evento, accion) { this.eventos[evento] = accion },
    focus(opciones) {
      if (this.hidden || this.disabled) return
      document.activeElement = this
      this.focos.push(opciones)
    },
  }
  return pieza
}

function montarFalso(t) {
  const previo = { document: globalThis.document, window: globalThis.window }
  const body = elemento('body')
  globalThis.document = { createElement: elemento, activeElement: body, body }
  globalThis.window = { matchMedia: () => ({ matches: true }) }
  t.after(() => Object.assign(globalThis, previo))
  const acciones = []
  const contenedor = elemento('div')
  const vista = montar(contenedor, { enviar: entrada => acciones.push(entrada) })
  const [, , , fichas, tirar] = contenedor.children[0].children
  return { vista, fichas, tirar, acciones, body }
}

function estado(control, dado, legales, opciones) {
  return {
    yo: { control },
    estado: { dado, numeroTirada: dado === null ? 0 : 1, dadoPropio: dado !== null,
      color: 'azul', fichas: [-1, -1, -1, -1], legales, pasillo: 64, meta: 71 },
    mando: { modo: opciones.length ? MANDO.VOTAR : MANDO.ESPERA, opciones: opciones.map(valor => ({ valor })) },
  }
}

test('si desaparece Tirar dado enfocado, pasa a la primera ficha habilitada sin seleccionarla', t => {
  const p = montarFalso(t)
  for (const control of ['normal', 'sencillo']) {
    const inicial = estado(control, null, [], ['tirar'])
    p.vista.actualizar(inicial)
    p.tirar.focus()
    p.vista.actualizar(inicial)
    assert.equal(document.activeElement, p.tirar)
    p.tirar.eventos.click()
    // La primera ficha no es legal para la vista hasta que coinciden ambas listas.
    const elegir = estado(control, 5, [0, 2, 3], ['ficha-1', 'ficha-2', 'ficha-3'])
    p.vista.actualizar(elegir)
    assert.equal(p.tirar.hidden, true)
    assert.deepEqual(p.fichas.children.map(boton => boton.disabled), [true, true, false, false])
    assert.equal(document.activeElement, p.fichas.children[2])
    assert.deepEqual(p.fichas.children[2].focos.at(-1), { preventScroll: true })
    p.fichas.children[3].focus()
    p.vista.actualizar(elegir)
    assert.equal(document.activeElement, p.fichas.children[3])
  }
  assert.deepEqual(p.acciones, Array.from({ length: 2 }, () => ({ tipo: INPUT.VOTO, valor: 'tirar' })))
})

test('un tiro que deja el mando en espera no pasa el foco a una ficha indisponible', t => {
  const p = montarFalso(t)
  p.vista.actualizar(estado('sencillo', null, [], ['tirar']))
  p.tirar.focus()
  p.vista.actualizar(estado('sencillo', 1, [], []))
  assert.equal(p.tirar.hidden, true)
  assert.equal(document.activeElement, p.body)
  assert.ok(p.fichas.children.every(boton => boton.disabled && boton.focos.length === 0))
  assert.deepEqual(p.acciones, [])
})

test('no roba el foco de otro botón ni lo impone al montar una elección ya en curso', t => {
  const p = montarFalso(t)
  const cambiar = elemento('button')
  cambiar.focus()
  const elegir = estado('sencillo', 5, [1, 3], ['ficha-1', 'ficha-3'])
  p.vista.actualizar(elegir)
  assert.equal(document.activeElement, cambiar)
  p.vista.actualizar(estado('sencillo', null, [], ['tirar']))
  p.tirar.eventos.click()
  p.vista.actualizar(elegir)
  assert.equal(document.activeElement, cambiar)
  assert.ok(p.fichas.children.every(boton => boton.focos.length === 0))
  assert.deepEqual(p.acciones, [{ tipo: INPUT.VOTO, valor: 'tirar' }])
})
