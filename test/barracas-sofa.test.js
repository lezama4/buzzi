import assert from 'node:assert/strict'
import test from 'node:test'
import { demo, montar } from '../apps/barracas/host.js'
import { crearGlobos, crearDiana } from '../apps/barracas/atracciones/dardos/server.js'
import { crearCamellos } from '../apps/barracas/atracciones/camellos/server.js'

class Elemento {
  constructor(tipo) {
    this.tipo = tipo
    this.children = []
    this.dataset = {}
    this.atributos = {}
    this.eventos = {}
    this.clases = new Set()
    this.style = { setProperty(k, v) { this[k] = v }, getPropertyValue(k) { return this[k] || '' } }
    this.classList = { add: c => this.clases.add(c), remove: c => this.clases.delete(c),
      contains: c => this.clases.has(c), toggle: (c, activo) => activo ? this.clases.add(c) : this.clases.delete(c) }
  }
  append(...elementos) { this.children.push(...elementos) }
  replaceChildren(...elementos) { this.children = [...elementos] }
  setAttribute(nombre, valor) { this.atributos[nombre] = String(valor); if (nombre === 'class') this.className = String(valor) }
  addEventListener(tipo, fn) { this.eventos[tipo] = fn }
  remove() {}
}
function buscar(raiz, clase) {
  if ((raiz.className || '').split(' ').includes(clase)) return raiz
  for (const hijo of raiz.children || []) { const encontrado = buscar(hijo, clase); if (encontrado) return encontrado }
  return null
}
function instalar(t) {
  t.mock.method(performance, 'now', () => 1000)
  const anterior = { document: globalThis.document, window: globalThis.window, localStorage: globalThis.localStorage }
  let canvas = 0, almacenamiento = 0, teclados = 0, intervalos = 0, temporizadores = 0, temporizador
  globalThis.document = {
    createElement(tipo) { if (tipo === 'canvas') canvas++; return new Elemento(tipo) },
    createElementNS(_ns, tipo) { return new Elemento(tipo) },
  }
  globalThis.window = { addEventListener() { teclados++ }, removeEventListener() {} }
  globalThis.localStorage = { getItem() { almacenamiento++; return 'alta' }, setItem() { almacenamiento++ } }
  t.mock.method(globalThis, 'setTimeout', fn => { temporizadores++; temporizador = fn; return 123 })
  t.mock.method(globalThis, 'clearTimeout', () => {})
  t.mock.method(globalThis, 'setInterval', () => { intervalos++; return 456 })
  t.mock.method(globalThis, 'clearInterval', () => {})
  t.after(() => Object.assign(globalThis, anterior))
  return { datos: () => ({ canvas, almacenamiento, teclados, intervalos, temporizadores }), siguiente: () => temporizador?.() }
}

test('la demo no solicita canvas, WebGL, Three ni bucle de audio desde el primer instante', t => {
  const control = instalar(t)
  const raiz = new Elemento('div')
  const api = { enviarAccion() { throw Error('La demo no debe enviar acciones') },
    get salidaAudio() { throw Error('La demo no debe solicitar audio') } }
  const vista = demo(raiz, api)
  const escena = buscar(raiz, 'barracas-demo-accion')
  assert.ok(escena)
  assert.equal(buscar(escena, 'barracas-demo-titulo').textContent, '¡A LA DIANA!')
  assert.ok(buscar(escena, 'barracas-tablero'))
  assert.equal(buscar(raiz, 'barracas-controles-feria'), null)
  assert.deepEqual(control.datos(), { canvas: 0, almacenamiento: 0, teclados: 0, intervalos: 0, temporizadores: 0 })
  vista.desmontar()
  assert.equal(raiz.children.length, 0)
  assert.equal(raiz.classList.contains('barracas-demo'), false)
})

test('los respaldos 2D conservan tableros, cinco calles y marcador sin inventar ganador', t => {
  instalar(t)
  // En esta prueba el montaje normal queda en 2D, sin cambiar preferencias del usuario.
  delete globalThis.window
  const raiz = new Elemento('div')
  const vista = montar(raiz, { enviarAccion() {} })
  for (const cantidad of [2, 3, 5]) {
    const jugadores = Array.from({ length: cantidad }, (_, i) => ({ id: `p${i}`, nombre: `Perfil ${i}`,
      avatar: '⭐', puntos: 0, disparos: 0, segundos: 8, pasos: i, rodando: false, rotos: [] }))
    for (const disposicion of [crearGlobos(() => .35), crearDiana(() => .35)]) {
      vista.actualizar({ etapa: 'dardos', nombreAtraccion: 'Dardos', atraccion: disposicion.tipo, disposicion, jugadores })
      const puestos = buscar(raiz, 'barracas-puestos')
      assert.equal(puestos.children.length, cantidad)
      assert.ok(puestos.children.every(puesto => buscar(puesto, 'barracas-tablero')))
      // Remontar la misma etapa es innecesario: se vuelve a entrar de forma explícita.
      vista.actualizar({ etapa: 'feria', atracciones: [{ id: 'camellos', nombre: 'Camellos', icono: '●' }], seleccion: 'camellos' })
    }
    const disposicion = crearCamellos(() => .5)
    vista.actualizar({ etapa: 'camellos', nombreAtraccion: 'Camellos', segundos: 40, disposicion, jugadores, ganadores: [] })
    const calles = buscar(raiz, 'barracas-calles')
    assert.equal(calles.children.length, cantidad)
    for (const [i, calle] of calles.children.entries()) {
      const camello = buscar(calle, 'barracas-camello')
      assert.equal(camello.children.length, 6)
      assert.equal(camello.style.left, 100 * i / disposicion.meta + '%')
      assert.equal(calle.dataset.ganador, false)
      assert.match(buscar(calle, 'barracas-cuenta').textContent, new RegExp(`^${i}/${disposicion.meta} pasos`))
    }
    jugadores[0].pasos = disposicion.meta
    vista.actualizar({ etapa: 'camellos', nombreAtraccion: 'Camellos', segundos: 0, disposicion, jugadores, ganadores: [jugadores[0].id] })
    assert.equal(calles.children[0].dataset.ganador, true)
    assert.equal(buscar(calles.children[0], 'barracas-camello').style.left, '100%')
    assert.ok(calles.children.slice(1).every(calle => !calle.dataset.ganador))
    vista.actualizar({ etapa: 'feria', atracciones: [{ id: 'camellos', nombre: 'Camellos', icono: '●' }], seleccion: 'camellos' })
  }
  vista.desmontar()
})

test('la tómbola muestra premios y tickets de 2, 3 y 5 visitantes', t => {
  instalar(t)
  delete globalThis.window
  const raiz = new Elemento('div')
  const vista = montar(raiz, { enviarAccion() {} })
  for (const cantidad of [2, 3, 5]) {
    const visitantes = Array.from({ length: cantidad }, (_, i) => ({ id: `p${i}`, nombre: `Perfil ${i}`,
      avatar: '⭐', tickets: i * 10 }))
    const premios = [{ icono: '🎁', nombre: 'Premio de prueba', coste: 10 },
      { icono: '🏆', nombre: 'Trofeo de prueba', coste: 20 }]
    vista.actualizar({ etapa: 'tombola', nombreAtraccion: 'Tómbola', segundos: 20,
      visitantes, premios, decididos: [] })
    assert.equal(buscar(raiz, 'barracas-posters').children.length, 2)
    const lista = buscar(raiz, 'barracas-visitantes')
    assert.equal(lista.children.length, cantidad)
    for (const [i, fila] of lista.children.entries()) assert.match(fila.textContent, new RegExp(`${i * 10} tickets`))
    vista.actualizar({ etapa: 'feria', atracciones: [{ id: 'camellos', nombre: 'Camellos', icono: '●' }], seleccion: 'camellos' })
  }
  vista.desmontar()
})
