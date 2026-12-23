import assert from 'node:assert/strict'
import test from 'node:test'
import { demo, montar } from '../apps/obstaculos/host.js'
import Obstaculos from '../apps/obstaculos/server.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

class Elemento {
  constructor(tipo) {
    this.tipo = tipo
    this.children = []
    this.parentElement = null
    this.dataset = {}
    this.atributos = {}
    this.clases = new Set()
    this.style = { setProperty(k, v) { this[k] = v } }
    this.clientWidth = 1200
    this.classList = { add: c => this.clases.add(c), remove: c => this.clases.delete(c),
      toggle: (c, activo) => activo ? this.clases.add(c) : this.clases.delete(c) }
  }
  append(...elementos) {
    for (const elemento of elementos) { elemento.remove(); elemento.parentElement = this; this.children.push(elemento) }
  }
  replaceChildren(...elementos) { for (const hijo of this.children) hijo.parentElement = null; this.children = []; this.append(...elementos) }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(e => e !== this); this.parentElement = null }
  setAttribute(nombre, valor) { this.atributos[nombre] = String(valor) }
}
function instalar(t, navegador = false) {
  t.mock.method(performance, 'now', () => 1000)
  const anterior = { document: globalThis.document, window: globalThis.window, requestAnimationFrame: globalThis.requestAnimationFrame }
  let canvas = 0, cuadros = 0
  globalThis.document = { createElement(tipo) { if (tipo === 'canvas') canvas++; return new Elemento(tipo) } }
  if (navegador) globalThis.window = {}
  else delete globalThis.window
  globalThis.requestAnimationFrame = () => { cuadros++; return 1 }
  t.after(() => Object.assign(globalThis, anterior))
  return () => ({ canvas, cuadros })
}

test('la demo es representativa y no solicita lienzo ni bucle', t => {
  const medidas = instalar(t, true)
  const raiz = new Elemento('div')
  const vista = demo(raiz)
  const escena = raiz.children[0]
  const vias = escena.children[1].children
  assert.equal(escena.children[0].children[0].textContent, '¡SALTA!')
  assert.equal(escena.children[0].children[1].hidden, true)
  assert.equal(escena.children[2].hidden, true)
  assert.equal(escena.children[3].hidden, true)
  assert.equal(escena.children[3].children.length, 2)
  assert.ok(vias.some(via => via.children.some(hijo => hijo.dataset.tipo === 'martillo')))
  assert.ok(vias.some(via => via.children.some(hijo => hijo.dataset.tipo === 'puerta')))
  assert.ok(vias.some(via => via.children.some(hijo => hijo.dataset.tipo === 'rodillo')))
  assert.deepEqual(medidas(), { canvas: 0, cuadros: 0 })
  vista.desmontar()
  assert.equal(raiz.children.length, 0)
})

test('la pista 2D conserva corredores, plazas, colores y obstáculos del servidor con 2, 3 y 5', t => {
  instalar(t)
  for (const cantidad of [2, 3, 5]) {
    const jugadores = Array.from({ length: cantidad }, (_, i) => ({ id: `p${i}`, nombre: `Perfil ${i}`,
      color: ['#ff485a', '#329fff', '#35dc85', '#ffc742', '#b25de6'][i], avatar: '⭐',
      conectado: true, cpu: false, control: i === 1 ? 'sencillo' : 'normal' }))
    let hora = 0
    const { ctx } = crearCtxFalso({ jugadores, ahora: () => hora, aleatorio: () => .22 })
    const juego = new Obstaculos(ctx)
    juego.init(); hora = 2100; juego.tick(hora)
    const estado = juego.getHostState().juego.estado
    const raiz = new Elemento('div')
    const vista = montar(raiz)
    vista.actualizar(estado)
    const escena = raiz.children[0]
    const vias = escena.children[1].children
    assert.equal(escena.children[3].children.length, cantidad)
    const fichas = vias.flatMap(via => via.children.filter(n => n.className === 'obstaculos-corredor'))
    assert.equal(fichas.length, cantidad)
    for (const [indice, jugador] of estado.corredores.entries()) {
      const ficha = fichas.find(f => f.dataset.plaza === String(indice))
      assert.ok(ficha)
      assert.equal(ficha.style['--color-corredor'], jugador.color)
      assert.equal(ficha.style.left, `${Math.max(1, Math.min(98, jugador.distancia / estado.pista.meta * 100))}%`)
      assert.equal(ficha.atributos['aria-label'], `${indice + 1}: ${jugador.nombre}`)
    }
    const marcas = vias.flatMap(via => via.children.filter(n => n.dataset.tipo))
    assert.equal(marcas.length, estado.pista.obstaculos.length)
    for (const obstaculo of estado.pista.obstaculos) {
      assert.ok(marcas.some(m => m.dataset.tipo === obstaculo.tipo && m.style.left === `${obstaculo.distancia / estado.pista.meta * 100}%`))
    }
    vista.desmontar()
  }
})
