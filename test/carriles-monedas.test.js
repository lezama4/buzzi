import test from 'node:test'
import assert from 'node:assert/strict'
import Carriles, { generarPista } from '../apps/carriles/server.js'
import { montar, demo } from '../apps/carriles/host.js'
import { INPUT } from '../core/compartido/eventos.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

function preparar(modo = 'monedas') {
  let hora = 0
  let solicitadas = 0
  const jugadores = [{ id: 'sintetico', nombre: 'Jugador', conectado: true, control: 'sencillo' }]
  const { ctx, registro } = crearCtxFalso({ jugadores, opciones: { modoCarrera: modo },
    ahora: () => hora, aleatorio: () => 0 })
  ctx.recorrido = crear => { solicitadas++; return crear() }
  const juego = new Carriles(ctx)
  juego.init()
  return { juego, registro, solicitadas: () => solicitadas,
    avanzar(hasta) { for (; hora < hasta;) { hora = Math.min(hasta, hora + 100); juego.tick(hora) } },
    mover(x) { juego.onPlayerInput('sintetico', { tipo: INPUT.MOVER, x, y: 0 }, hora) } }
}

test('una carrera real por monedas recoge hasta el último segundo', () => {
  const p = preparar()
  assert.equal(p.solicitadas(), 1)
  assert.equal(p.juego.pista.meta, 1700)
  assert.equal(JSON.stringify(p.juego.pista).includes('timestamp'), false)
  p.avanzar(51000)
  assert.ok(p.juego.corredores[0].distancia > 600)
  const monedas600 = p.juego.corredores[0].monedas
  assert.equal(p.juego.corredores[0].llegada, null)
  p.avanzar(107000)
  const monedasCasi = p.juego.corredores[0].monedas
  assert.ok(monedasCasi > monedas600)
  p.avanzar(109900)
  assert.ok(p.juego.corredores[0].monedas > monedasCasi)
  assert.equal(p.juego.getPlayerState('sintetico').mando.hecho, false)
  p.mover(1)
  assert.equal(p.juego.corredores[0].carril, 1)
  assert.equal(p.registro.terminado, false)
  assert.ok(p.juego.corredores[0].distancia < p.juego.pista.meta - 100, 'la pista no se acaba antes que el tiempo')
  p.avanzar(110000)
  assert.equal(p.registro.terminado, true)
})

test('Meta usa su propia pista y no recibe duración de monedas', () => {
  const meta = preparar('meta')
  assert.deepEqual(meta.juego.pista, generarPista(() => 0))
  assert.equal(meta.juego.pista.meta, 1500)
  assert.equal(Object.hasOwn(meta.juego.getHostState().juego.estado, 'duracionMs'), false)
  meta.avanzar(120000)
  assert.equal(meta.registro.terminado, true)
  assert.equal(meta.juego.corredores[0].distancia, 1500)
})

class Elemento {
  constructor(tipo) {
    this.tipo = tipo
    this.hijos = []
    this.dataset = {}
    this.style = { setProperty() {} }
    const clases = new Set()
    this.classList = {
      add(clase) { clases.add(clase) },
      remove(clase) { clases.delete(clase) },
      contains(clase) { return clases.has(clase) },
    }
  }
  append(...hijos) {
    for (const hijo of hijos) {
      hijo.remove()
      hijo.parentElement = this
      this.hijos.push(hijo)
    }
  }
  replaceChildren(...hijos) {
    for (const hijo of [...this.hijos]) hijo.remove()
    this.append(...hijos)
  }
  setAttribute() {}
  remove() {
    if (!this.parentElement) return
    this.parentElement.hijos = this.parentElement.hijos.filter(hijo => hijo !== this)
    this.parentElement = null
  }
}

function texto(nodo) { return [nodo.textContent || '', ...nodo.hijos.map(texto)].join(' ') }
function nodos(nodo, coincide) {
  return [...(coincide(nodo) ? [nodo] : []), ...nodo.hijos.flatMap(hijo => nodos(hijo, coincide))]
}

test('la tele presenta objetivo y segundos del servidor solo en Monedas', t => {
  const anterior = globalThis.document
  globalThis.document = { createElement: tipo => new Elemento(tipo) }
  t.after(() => { globalThis.document = anterior })
  const contenedor = new Elemento('div')
  const vista = montar(contenedor)
  const p = preparar()
  vista.actualizar(p.juego.getHostState().juego.estado)
  const [objetivo] = nodos(contenedor, nodo => nodo.className === 'carriles-2d-objetivo')
  assert.equal(objetivo.textContent, 'Más monedas · 110 s · Nivel 1 de 5')
  const detalle = () => nodos(contenedor, nodo => nodo.className === 'carriles-2d-datos')[0].textContent
  assert.equal(detalle(), '0 🪙')
  for (const cantidad of [0, 1, 2]) {
    const estado = p.juego.getHostState().juego.estado
    estado.corredores[0].monedas = cantidad
    vista.actualizar(estado)
    assert.equal(detalle(), `${cantidad} 🪙`)
  }
  assert.doesNotMatch(texto(contenedor), /1700 m/)
  p.avanzar(12300)
  vista.actualizar(p.juego.getHostState().juego.estado)
  assert.equal(objetivo.textContent, 'Más monedas · 98 s · Nivel 1 de 5')
  p.avanzar(110000)
  vista.actualizar(p.juego.getHostState().juego.estado)
  assert.equal(objetivo.textContent, 'Más monedas · 0 s · Nivel 5 de 5')
  const estadoMonedas = p.juego.getHostState().juego.estado
  estadoMonedas.corredores[0].distancia = estadoMonedas.pista.meta - 5
  vista.actualizar(estadoMonedas)
  assert.equal(nodos(contenedor, nodo => nodo.dataset.tipo === 'meta').length, 0)
  assert.doesNotMatch(texto(contenedor), /1700 m/)
  const meta = preparar('meta')
  meta.avanzar(104500)
  vista.actualizar(meta.juego.getHostState().juego.estado)
  assert.equal(objetivo.textContent, 'Meta · 1500 m · Nivel 5 de 5')
  assert.equal(nodos(contenedor, nodo => nodo.dataset.tipo === 'meta').length, 1)
  vista.desmontar()
  const cajaDemo = new Elemento('div')
  const vistaDemo = demo(cajaDemo)
  assert.equal(nodos(cajaDemo, nodo => nodo.className === 'carriles-2d-objetivo').length, 0)
  assert.match(texto(cajaDemo), /Salta la valla/)
  vistaDemo.desmontar()
})
