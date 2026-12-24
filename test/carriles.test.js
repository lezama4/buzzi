import test from 'node:test'
import assert from 'node:assert/strict'
import Carriles, { generarPista } from '../apps/carriles/server.js'
import { MotorCarrera } from '../apps/carreras/motor.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'

function crear({ jugadores = [{ id: 'a', conectado: true, control: 'normal' }], opciones = {}, pista } = {}) {
  let hora = 0
  let semilla = 17
  const azar = () => (semilla = semilla * 48271 % 2147483647) / 2147483647
  const { ctx, registro } = crearCtxFalso({ jugadores, opciones, ahora: () => hora, aleatorio: azar })
  let resultados
  ctx.terminar = datos => { resultados = datos; registro.terminado = true }
  let solicitudes = 0
  if (pista) ctx.recorrido = crearPista => { solicitudes++; assert.equal(typeof crearPista, 'function'); return pista }
  const juego = new Carriles(ctx)
  juego.init()
  return { ctx, juego, registro, ahora: () => hora, solicitudes: () => solicitudes, resultados: () => resultados,
    avanzar(ms) { hora += ms; juego.tick(hora) } }
}

test('motor avanza en pasos fijos sin perder tiempo ni aceptar un reloj regresivo', () => {
  let pasos = 0
  let segundos = 0
  const motor = new MotorCarrera({ inicio: 0, paso(dt) { pasos++; segundos += dt } })
  for (let t = 100; t <= 1000; t += 100) motor.avanzar(t)
  assert.equal(pasos, 30)
  assert.ok(Math.abs(segundos - 1) < 1e-9)
  assert.equal(motor.avanzar(900), 0)
  motor.avanzar(21000)
  assert.equal(pasos, 330)
  motor.avanzar(21000)
  assert.equal(pasos, 630)
})

test('pista determinista no contiene fechas ni identificadores aleatorios', () => {
  const azar = () => 0.3
  const primera = generarPista(azar)
  assert.deepEqual(primera, generarPista(azar))
  assert.equal(primera.meta, 1500)
  assert.ok(primera.obstaculos.length > 10)
  assert.ok(primera.obstaculos.every(o => o.carril >= 0 && o.carril <= 2))
  assert.ok(primera.monedas.every(o => o.carril >= 0 && o.carril <= 2))
  assert.doesNotMatch(JSON.stringify(primera), /fecha|timestamp|uuid/i)
})

test('usa ctx.recorrido, cambia entre tres carriles y limita acciones rápidas', () => {
  const pista = { meta: 600, obstaculos: [], monedas: [] }
  const p = crear({ pista })
  assert.equal(p.solicitudes(), 1)
  assert.equal(p.juego.getPlayerState('a').mando.modo, MANDO.CRUCETA)
  p.juego.onPlayerInput('a', { tipo: INPUT.MOVER, x: 1, y: 0 }, p.ahora())
  assert.equal(p.juego.corredores[0].carril, 1)
  p.juego.onPlayerInput('a', { tipo: INPUT.MOVER, x: 1, y: 0 }, p.ahora())
  assert.equal(p.juego.corredores[0].carril, 1)
  p.avanzar(200)
  p.juego.onPlayerInput('a', { tipo: INPUT.MOVER, x: 1, y: 0 }, p.ahora())
  assert.equal(p.juego.corredores[0].carril, 2)
  p.avanzar(200)
  p.juego.onPlayerInput('a', { tipo: INPUT.MOVER, x: 1, y: 0 }, p.ahora())
  assert.equal(p.juego.corredores[0].carril, 2)
})

test('monedas, choque y salto sencillo se calculan en servidor sin eliminar', () => {
  const pista = { meta: 600, obstaculos: [{ distancia: 8, carril: 0, tipo: 'valla' },
    { distancia: 8, carril: 1, tipo: 'valla' }], monedas: [{ distancia: 2, carril: 0 }] }
  const jugadores = [{ id: 'a', conectado: true, control: 'normal' }, { id: 'b', conectado: true, control: 'sencillo' }]
  const p = crear({ jugadores, pista })
  p.avanzar(800)
  assert.equal(p.juego.corredores[0].choques, 1)
  assert.equal(p.juego.corredores[0].monedas, 0)
  assert.equal(p.juego.corredores[1].choques, 0)
  assert.equal(p.juego.corredores.length, 2)
  assert.equal(p.registro.terminado, false)
})

test('salto normal evita una valla y el rezagado recibe un impulso moderado', () => {
  const pista = { meta: 600, obstaculos: [{ distancia: 8, carril: 0, tipo: 'valla' }], monedas: [] }
  const jugadores = [{ id: 'a', conectado: true, control: 'normal' }, { id: 'b', conectado: true, control: 'normal' }]
  const p = crear({ jugadores, pista })
  p.juego.onPlayerInput('a', { tipo: INPUT.SALTAR }, p.ahora())
  p.juego.corredores[1].distancia = 100
  p.avanzar(800)
  assert.equal(p.juego.corredores[0].choques, 0)
  assert.ok(p.juego.corredores[0].distancia > 9.6)
  assert.ok(p.juego.corredores[0].distancia < 10.5)
})

test('meta ordena por llegada, limita espera y conserva empate exacto', () => {
  const pista = { meta: 600, obstaculos: [], monedas: [] }
  const jugadores = [{ id: 'a', conectado: true }, { id: 'b', conectado: true }]
  const p = crear({ jugadores, pista })
  p.juego.corredores[0].distancia = 599
  p.avanzar(1000)
  assert.equal(p.registro.terminado, false)
  p.avanzar(15000)
  p.avanzar(0)
  assert.equal(p.registro.terminado, true)
  assert.equal(p.resultados()[0].jugadorId, 'a')
  const empate = crear({ jugadores, pista })
  empate.juego.corredores.forEach(c => { c.distancia = 599 })
  empate.avanzar(1000)
  assert.equal(empate.registro.terminado, true)
  assert.deepEqual(empate.resultados().map(r => r.puesto), [1, 1])
})

test('modo monedas termina por tiempo y ordena por monedas', () => {
  const pista = { meta: 600, obstaculos: [], monedas: [] }
  const p = crear({ opciones: { modoCarrera: 'monedas' }, jugadores: [{ id: 'a', conectado: true }, { id: 'b', conectado: true }], pista })
  p.juego.corredores[1].monedas = 3
  for (let i = 0; i < 110; i++) p.avanzar(1000)
  assert.equal(p.registro.terminado, true)
  assert.equal(p.resultados()[0].jugadorId, 'b')
})

test('CPU esquiva un obstáculo con la misma acción abstracta', () => {
  const pista = { meta: 600, obstaculos: [{ distancia: 10, carril: 0, tipo: 'tren' }], monedas: [] }
  const p = crear({ jugadores: [{ id: 'cpu', cpu: true, conectado: true }], pista })
  const accion = p.juego.turnoCpu('cpu', 'normal')
  assert.deepEqual(accion, { tipo: INPUT.MOVER, x: 1, y: 0 })
  p.juego.onPlayerInput('cpu', accion, p.ahora())
  p.avanzar(1000)
  assert.equal(p.juego.corredores[0].choques, 0)
})

test('cada nivel corre más y aprieta las filas, y siempre se puede pasar', () => {
  let semilla = 5
  const azar = () => (semilla = semilla * 48271 % 2147483647) / 2147483647
  for (let vuelta = 0; vuelta < 200; vuelta++) {
    const filas = Map.groupBy(generarPista(azar).obstaculos, ({ distancia }) => distancia)
    for (const fila of filas.values()) {
      assert.equal(new Set(fila.map(({ carril }) => carril)).size, fila.length)
      assert.ok(fila.length < 3 || fila.every(({ tipo }) => tipo === 'valla'), 'sin hueco solo si se puede saltar')
    }
    const huecos = [...filas.keys()].slice(1).map((distancia, i) => distancia - [...filas.keys()][i])
    assert.ok(huecos.at(-1) < huecos[0])
  }
  const p = crear({ pista: { meta: 1500, obstaculos: [], monedas: [] } })
  const metros = []
  for (const desde of [0, 300, 600, 900, 1200]) {
    p.juego.corredores[0].distancia = desde
    p.avanzar(1000)
    metros.push(p.juego.corredores[0].distancia - desde)
  }
  assert.deepEqual(metros, [...metros].sort((a, b) => a - b))
  assert.equal(p.juego.getHostState().juego.estado.nivel, 5)
})

test('empujar frena al rival de al lado, tiene espera y no se puede repetir sobre el mismo', () => {
  const jugadores = ['a', 'b', 'c'].map(id => ({ id, nombre: id.toUpperCase(), conectado: true, control: 'normal' }))
  const p = crear({ jugadores, pista: { meta: 1500, obstaculos: [], monedas: [] } })
  const empujar = id => p.juego.onPlayerInput(id, { tipo: INPUT.SABOTAJE, valor: 'empujar' }, p.ahora())
  const [a, b, c] = p.juego.corredores
  c.distancia = 40
  p.avanzar(100)
  assert.deepEqual(p.juego.getPlayerState('a').mando.empujon, { rival: 'B', espera: 0 })
  empujar('a')
  assert.ok(b.penalizacion > 1)
  assert.equal(c.penalizacion, 0, 'dos carriles más allá o lejos no llega')
  assert.equal(p.juego.getPlayerState('b').mando.empujadoPor, 'A')
  assert.equal(p.juego.getPlayerState('a').mando.empujon.espera, 6)
  p.avanzar(1000)
  assert.ok(a.distancia - b.distancia > 5)
  c.distancia = b.distancia
  empujar('c')
  assert.equal(b.empujadoPor, 'a', 'recién empujado está a salvo')
  p.avanzar(5500)
  b.distancia = a.distancia
  empujar('a')
  assert.ok(b.penalizacion > 1, 'pasada la espera se puede otra vez')
  empujar('b')
  assert.ok(a.penalizacion > 1, 'y se puede devolver')
})
