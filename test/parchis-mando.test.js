import test from 'node:test'
import assert from 'node:assert/strict'
import Parchis from '../apps/parchis/server.js'
import { montar } from '../apps/parchis/player.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'

function preparar() {
  const jugadores = [{ id: 'a', conectado: true }, { id: 'b', conectado: true }]
  let hora = 0
  let dado = 1
  const { ctx } = crearCtxFalso({ jugadores, ahora: () => hora, aleatorio: () => (dado - 0.5) / 6 })
  const juego = new Parchis(ctx)
  juego.init()
  return { ctx, juego, dado(valor) { dado = valor }, avanzar(ms) { hora += ms } }
}

test('la última tirada automática se publica a ambos sin atribuirla al siguiente', () => {
  const p = preparar()
  assert.equal(p.juego.getPlayerState('a').estado.dado, null)
  p.juego.tirar()
  assert.equal(p.juego.turno, 1)
  const a = p.juego.getPlayerState('a')
  const b = p.juego.getPlayerState('b')
  assert.equal(a.estado.dado, 1)
  assert.equal(b.estado.dado, 1)
  assert.equal(a.estado.dadoPropio, true)
  assert.equal(b.estado.dadoPropio, false)
  assert.equal(a.estado.numeroTirada, 1)
  assert.deepEqual(b.mando.opciones.map(opcion => opcion.valor), ['tirar'])
  p.juego.tirar()
  assert.equal(p.juego.getPlayerState('a').estado.numeroTirada, 2)
})

test('cada mando recibe solo sus fichas y la legalidad respeta las opciones existentes', () => {
  const p = preparar()
  p.dado(5)
  p.juego.tirar()
  const propio = p.juego.getPlayerState('a')
  const rival = p.juego.getPlayerState('b')
  assert.equal(propio.estado.color, 'amarillo')
  assert.equal(rival.estado.color, 'azul')
  assert.deepEqual(propio.estado.legales, [0, 1, 2, 3])
  assert.deepEqual(rival.estado.legales, [])
  assert.equal(propio.mando.modo, MANDO.VOTAR)
  assert.deepEqual(propio.mando.opciones.map(opcion => opcion.valor), ['ficha-0', 'ficha-1', 'ficha-2', 'ficha-3'])
  assert.equal(Object.hasOwn(propio.estado, 'jugadores'), false)
  propio.estado.fichas[0] = 999
  assert.equal(p.juego.fichas[0][0], -1)
})

test('restaurar no inventa quién tiró si el snapshot no contiene dado', () => {
  const p = preparar()
  p.juego.tirar()
  const guardado = p.juego.serializar()
  assert.equal(Object.hasOwn(guardado, 'numeroTirada'), false)
  const restaurada = new Parchis(p.ctx)
  assert.equal(restaurada.restaurar(guardado), true)
  const actual = restaurada.getPlayerState('b').estado
  assert.equal(actual.dado, null)
  assert.equal(actual.dadoPropio, false)
  assert.equal(actual.numeroTirada, 0)
  p.dado(5)
  const otra = preparar()
  otra.dado(5)
  otra.juego.tirar()
  const enEleccion = otra.juego.serializar()
  const nueva = new Parchis(otra.ctx)
  assert.equal(nueva.restaurar(enEleccion), true)
  assert.equal(nueva.getPlayerState('a').estado.dadoPropio, true)
  assert.equal(nueva.getPlayerState('b').estado.dadoPropio, false)
})

class ElementoFalso {
  constructor(tipo) {
    this.tipo = tipo
    this.children = []
    this.parentElement = null
    this.dataset = {}
    this.atributos = {}
    this.eventos = {}
    this.style = { setProperty() {} }
    this.clases = new Set()
    this.classList = { add: nombre => this.clases.add(nombre),
      toggle: (nombre, activo) => activo ? this.clases.add(nombre) : this.clases.delete(nombre) }
  }
  append(...elementos) { for (const elemento of elementos) { elemento.parentElement = this; this.children.push(elemento) } }
  replaceChildren(...elementos) { for (const hijo of this.children) hijo.parentElement = null; this.children = []; this.append(...elementos) }
  setAttribute(nombre, valor) { this.atributos[nombre] = String(valor) }
  addEventListener(nombre, accion) { this.eventos[nombre] = accion }
  animate() { this.animaciones = (this.animaciones ?? 0) + 1 }
}

function instalarDom(t, reducido = false) {
  const previos = { document: globalThis.document, window: globalThis.window }
  globalThis.document = { createElement: tipo => new ElementoFalso(tipo) }
  globalThis.window = { matchMedia: () => ({ matches: reducido }) }
  t.after(() => Object.assign(globalThis, previos))
}

function estadoMando(cambios = {}) {
  return { yo: { control: 'sencillo' }, estado: { dado: null, numeroTirada: 0, dadoPropio: false,
    color: 'azul', fichas: [-1, 4, 64, 71], legales: [0, 2], pasillo: 64, meta: 71, ...cambios },
    mando: { modo: MANDO.VOTAR, texto: 'Elige una ficha', opciones: [
      { valor: 'ficha-0', etiqueta: 'Ficha 1' }, { valor: 'ficha-2', etiqueta: 'Ficha 3' },
    ] } }
}

test('mando sencillo muestra fichas numeradas, color y legalidad, y usa VOTO', t => {
  instalarDom(t)
  const entradas = []
  const contenedor = new ElementoFalso('div')
  const vista = montar(contenedor, { enviar: entrada => entradas.push(entrada), mando() {} })
  vista.actualizar(estadoMando())
  const raiz = contenedor.children[0]
  assert.equal(raiz.dataset.control, 'sencillo')
  assert.match(raiz.children[0].textContent, /azul/)
  const fichas = raiz.children[3].children
  assert.equal(fichas.length, 4)
  assert.equal(fichas[0].disabled, false)
  assert.equal(fichas[1].disabled, true)
  assert.ok(fichas[0].clases.has('parchis-mando-legal'))
  assert.match(fichas[0].children[1].textContent, /Ficha 1.*Puedes mover/)
  assert.match(fichas[0].atributos['aria-label'], /azul.*puedes mover/)
  fichas[0].eventos.click()
  assert.deepEqual(entradas, [{ tipo: INPUT.VOTO, valor: 'ficha-0' }])
  vista.desmontar()
})

test('el dado anima una vez por tirada, incluso si repite valor, y respeta movimiento reducido', t => {
  instalarDom(t)
  const contenedor = new ElementoFalso('div')
  const vista = montar(contenedor, { enviar() {}, mando() {} })
  vista.actualizar(estadoMando())
  const dado = contenedor.children[0].children[2].children[0]
  vista.actualizar(estadoMando({ dado: 5, numeroTirada: 1, dadoPropio: true }))
  vista.actualizar(estadoMando({ dado: 5, numeroTirada: 1, dadoPropio: true }))
  assert.equal(dado.animaciones, 1)
  vista.actualizar(estadoMando({ dado: 5, numeroTirada: 2, dadoPropio: false }))
  assert.equal(dado.animaciones, 2)
  assert.equal(contenedor.children[0].children[2].children[1].textContent, 'Última tirada · otra persona')
  globalThis.window.matchMedia = () => ({ matches: true })
  vista.actualizar(estadoMando({ dado: 6, numeroTirada: 3 }))
  assert.equal(dado.animaciones, 2)
  vista.desmontar()
})

test('sin datos de juego conserva el mando genérico y lo recupera después', t => {
  instalarDom(t)
  const contenedor = new ElementoFalso('div')
  let generico
  const vista = montar(contenedor, { enviar() {}, mando(mando) { generico = mando; contenedor.replaceChildren() } })
  const espera = { modo: MANDO.ESPERA, texto: 'Mira la tele' }
  vista.actualizar({ mando: espera })
  assert.equal(generico, espera)
  vista.actualizar(estadoMando())
  assert.equal(contenedor.children.length, 1)
  vista.desmontar()
})
