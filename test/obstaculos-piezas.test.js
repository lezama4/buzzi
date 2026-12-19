import test from 'node:test'
import assert from 'node:assert/strict'
import Obstaculos, { generarCircuito } from '../apps/obstaculos/server.js'
import { montar } from '../apps/obstaculos/host.js'
import { INPUT } from '../core/compartido/eventos.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

function crear(tipo, { asistido = false, sencillo = false, extra = [] } = {}) {
  const jugadores = [{ id: 'a', conectado: true, cpu: true, asistido, control: sencillo ? 'sencillo' : 'normal' }]
  const { ctx } = crearCtxFalso({ jugadores, aleatorio: () => 0 })
  ctx.recorrido = () => ({ rondas: ['carrera', 'supervivencia', 'equipos', 'final'].map(etapa => ({
    tipo: etapa, meta: 180, plataformas: [], obstaculos: etapa === 'carrera'
      ? [{ distancia: 10, carril: 0, tipo }, ...extra] : [],
  })) })
  const juego = new Obstaculos(ctx)
  juego.init()
  juego.jugadores[0].distancia = 9.9
  return juego
}

function cruzar(juego) { juego.paso(0.02, 20) }

test('el generador incluye las tres piezas en las rondas de obstáculos', () => {
  for (const [indice, tipo] of [[4, 'cinta'], [5, 'giratoria'], [6, 'tobogan']]) {
    let llamada = 0
    const circuito = generarCircuito(() => ++llamada % 2 ? 0 : (indice + 0.1) / 7)
    for (const ronda of [circuito.rondas[0], circuito.rondas[2], circuito.rondas[3]]) {
      assert.ok(ronda.obstaculos.every(obstaculo => obstaculo.tipo === tipo), tipo)
    }
    assert.equal(circuito.rondas[1].obstaculos.length, 0)
  }
})

test('cinta frena sin caída y no reduce una penalización de trampa', () => {
  for (const asistido of [false, true]) {
    const juego = crear('cinta', { asistido })
    cruzar(juego)
    const corredor = juego.jugadores[0]
    assert.equal(corredor.penalizacion, 0.6)
    assert.equal(corredor.choques, 0)
    assert.ok(corredor.distancia >= 10)
    juego.paso(0.02, 40)
    assert.ok(corredor.penalizacion < 0.6)
  }
  const juego = crear('cinta')
  juego.jugadores[0].penalizacion = 0.8
  juego.jugadores[0].distancia = 9.95
  cruzar(juego)
  assert.ok(juego.jugadores[0].penalizacion > 0.7)
})

test('plataforma giratoria mueve un carril, incluso del tercero al primero, sin caídas', () => {
  for (const carril of [0, 1, 2]) {
    const juego = crear('giratoria')
    juego.jugadores[0].carril = carril
    juego.pista.obstaculos[0].carril = carril
    cruzar(juego)
    assert.equal(juego.jugadores[0].carril, (carril + 1) % 3)
    assert.equal(juego.jugadores[0].choques, 0)
  }
})

test('tobogán impulsa una sola vez, no alerta a CPU y no salta otra pieza', () => {
  const juego = crear('tobogan', { extra: [{ tipo: 'cinta', distancia: 12, carril: 0 }] })
  assert.equal(juego.turnoCpu('a', 'dificil')?.tipo, INPUT.SALTAR)
  juego.pista.obstaculos.pop()
  assert.equal(juego.alerta(juego.jugadores[0]), false)
  assert.equal(juego.turnoCpu('a', 'dificil'), null)
  juego.pista.obstaculos.push({ tipo: 'cinta', distancia: 12, carril: 0 })
  cruzar(juego)
  const corredor = juego.jugadores[0]
  assert.ok(corredor.distancia < 12 && corredor.distancia > 11.9)
  assert.equal(corredor.penalizacion, 0)
  juego.paso(0.02, 40)
  assert.equal(corredor.penalizacion, 0.6)
  assert.equal(corredor.objetos.size, 2)
  assert.ok(corredor.distancia < 13)
})

test('saltar evita cada efecto también con el mando sencillo', () => {
  for (const tipo of ['cinta', 'giratoria', 'tobogan']) {
    const juego = crear(tipo, { sencillo: true })
    juego.onPlayerInput('a', { tipo: INPUT.PULSAR }, 0)
    cruzar(juego)
    const corredor = juego.jugadores[0]
    assert.ok(Math.abs(corredor.distancia - 10.1) < 1e-8, tipo)
    assert.equal(corredor.penalizacion, 0, tipo)
    assert.equal(corredor.carril, 0, tipo)
    assert.equal(corredor.choques, 0, tipo)
  }
})

class Elemento {
  constructor() {
    this.children = []
    this.style = { setProperty() {} }
    this.dataset = {}
    this.atributos = {}
    this.classList = { add() {}, toggle() {} }
  }
  append(...elementos) { this.children.push(...elementos) }
  replaceChildren(...elementos) { this.children = elementos }
  setAttribute(nombre, valor) { this.atributos[nombre] = valor }
}

test('la tele identifica las tres piezas con rótulos legibles', t => {
  const anterior = globalThis.document
  globalThis.document = { createElement: () => new Elemento() }
  t.after(() => { globalThis.document = anterior })
  const contenedor = new Elemento()
  const vista = montar(contenedor)
  vista.actualizar({ ronda: 1, totalRondas: 4, fase: 'corriendo', corredores: [],
    pista: { tipo: 'carrera', meta: 180, obstaculos: [
      { tipo: 'cinta', carril: 0, distancia: 25 },
      { tipo: 'giratoria', carril: 1, distancia: 50 },
      { tipo: 'tobogan', carril: 2, distancia: 75 },
    ] } })
  const vias = contenedor.children[0].children[1].children
  assert.match(vias[0].children[0].textContent, /CINTA/)
  assert.match(vias[1].children[0].textContent, /GIRO/)
  assert.match(vias[2].children[0].textContent, /TOBOGÁN/)
})
