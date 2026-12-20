import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { crearCtxFalso } from './ayudas/ctx-falso.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'
import QueHaContestado, { ordenProtagonistas, vueltasPara } from '../apps/buzzi/minijuegos/que-ha-contestado/server.js'

const banco = JSON.parse(readFileSync(new URL('../apps/buzzi/data/que-ha-contestado/preguntas.json', import.meta.url)))

function crear(ids, { cpus = [], prueba = false } = {}) {
  const jugadores = [
    ...ids.map(id => ({ id, nombre: id, conectado: true })),
    ...cpus.map(id => ({ id, nombre: id, conectado: true, cpu: true })),
  ]
  let tiempo = 0
  let semilla = 7
  const azar = () => (semilla = semilla * 48271 % 2147483647) / 2147483647
  const { ctx, registro } = crearCtxFalso({ jugadores, opciones: { prueba }, contenido: { preguntas: banco }, ahora: () => tiempo, aleatorio: azar })
  // El ctx falso clona la lista: las desconexiones se aplican por encima.
  const fuera = new Set()
  const todos = ctx.jugadores
  ctx.jugadores = () => todos().map(j => fuera.has(j.id) ? { ...j, conectado: false } : j)
  const juego = new QueHaContestado(ctx)
  juego.init()
  const color = (id, valor) => juego.onPlayerInput(id, { tipo: INPUT.COLOR, valor }, tiempo)
  const desconectar = id => fuera.add(id)
  return { juego, registro, color, desconectar, avanzar(ms) { tiempo += ms; juego.tick(tiempo) }, ahora: () => tiempo }
}

test('el banco tiene al menos 30 preguntas con 4 opciones distintas', () => {
  assert.ok(banco.length >= 30)
  for (const { opciones } of banco) assert.equal(new Set(opciones).size, 4)
})

test('cada jugador es protagonista las mismas veces y sin repetir seguidos', () => {
  assert.equal(vueltasPara(2), 3)
  assert.equal(vueltasPara(5), 1)
  const orden = ordenProtagonistas(['a', 'b'], 3, Math.random)
  assert.deepEqual([...orden].sort(), ['a', 'a', 'a', 'b', 'b', 'b'])
  for (let i = 1; i < orden.length; i++) assert.notEqual(orden[i], orden[i - 1])
  const cinco = ordenProtagonistas(['a', 'b', 'c', 'd', 'e'], 1, Math.random)
  assert.equal(new Set(cinco).size, 5)
})

test('puntos: acertantes ganan 100 y el protagonista 50 por cada acierto', () => {
  const p = crear(['ana', 'bea', 'carlos'])
  const protagonista = p.juego.protagonistaId
  const [a, b] = ['ana', 'bea', 'carlos'].filter(id => id !== protagonista)
  p.color(protagonista, 2)
  p.color(a, 2)
  assert.equal(p.juego.fase, 'jugando')
  p.color(b, 1)
  assert.equal(p.juego.fase, 'revelacion')
  assert.deepEqual(p.registro.puntos.map(x => [x.jugadorId, x.puntos]), [[a, 100], [protagonista, 50]])
  assert.equal(p.juego.getHostState().respuesta, 2)
})

test('la respuesta no se filtra durante la elección y no se admite repetir ni valores raros', () => {
  const p = crear(['ana', 'bea'])
  const protagonista = p.juego.protagonistaId
  p.color(protagonista, 3)
  p.color(protagonista, 0)
  p.color('intruso', 1)
  p.color('ana', 9)
  const estado = p.juego.getHostState()
  assert.equal(estado.respuesta, null)
  assert.deepEqual(estado.listos, [protagonista])
  assert.equal(p.juego.getPlayerState(protagonista).mando.modo, MANDO.COLORES)
  assert.equal(p.juego.getPlayerState(protagonista).mando.hecho, true)
})

test('si el protagonista no contesta, la ronda se anula sin puntos y la partida sigue', () => {
  const p = crear(['ana', 'bea', 'carlos'])
  const protagonista = p.juego.protagonistaId
  // Los demás contestan: sin la respuesta de verdad nadie puede acertar ni fallar.
  for (const id of ['ana', 'bea', 'carlos'].filter(id => id !== protagonista)) p.color(id, 1)
  assert.equal(p.juego.fase, 'jugando', 'se espera al protagonista hasta el final del tiempo')
  p.avanzar(20000)
  assert.equal(p.juego.fase, 'revelacion')
  const estado = p.juego.getHostState()
  assert.equal(estado.anulada, true)
  assert.equal(estado.respuesta, null)
  assert.deepEqual(estado.resultados, [])
  assert.deepEqual(p.registro.puntos, [])
  assert.match(p.juego.getPlayerState('ana').mando.texto, /sin puntos/)
  p.avanzar(3500)
  assert.equal(p.juego.fase, 'jugando')
  assert.equal(p.juego.ronda, 2)
})

test('si el protagonista se desconecta sin contestar, no se inventa su respuesta ni se puntúa', () => {
  const p = crear(['ana', 'bea', 'carlos'])
  const protagonista = p.juego.protagonistaId
  const otros = ['ana', 'bea', 'carlos'].filter(id => id !== protagonista)
  p.desconectar(protagonista)
  // Con el protagonista fuera, los demás ya han contestado todos: la ronda se cierra anulada.
  for (const id of otros) p.color(id, 2)
  assert.equal(p.juego.getHostState().anulada, true)
  assert.deepEqual(p.registro.puntos, [])
})

test('un protagonista desconectado pierde su turno: pasa al siguiente que sí está', () => {
  const p = crear(['ana', 'bea', 'carlos'])
  const siguiente = p.juego.orden[1]
  p.desconectar(siguiente)
  p.avanzar(20000)
  p.avanzar(3500)
  assert.equal(p.juego.fase, 'jugando')
  assert.notEqual(p.juego.protagonistaId, siguiente)
  assert.equal(p.juego.protagonistaId, p.juego.orden[2])
})

test('la CPU juega sola como protagonista o adivinadora', () => {
  const p = crear(['ana'], { cpus: ['cpu'] })
  for (let i = 0; i < 100 && p.juego.fase === 'jugando'; i++) {
    p.avanzar(500)
    const accion = p.juego.turnoCpu('cpu', 'normal')
    if (accion) p.juego.onPlayerInput('cpu', accion, p.ahora())
    p.color('ana', 0)
  }
  assert.equal(p.juego.fase, 'revelacion')
  assert.equal(p.juego.turnoCpu('ana', 'normal'), null)
})

test('partida de 2 jugadores: 6 rondas, 3 por cada uno, sin repetir pregunta', () => {
  const p = crear(['ana', 'bea'])
  const vistas = new Set()
  const protagonistas = []
  while (!p.registro.terminado) {
    vistas.add(p.juego.pregunta.id)
    protagonistas.push(p.juego.protagonistaId)
    p.avanzar(20000)
    p.avanzar(6000)
  }
  assert.equal(vistas.size, 6)
  assert.equal(protagonistas.filter(id => id === 'ana').length, 3)
})

test('la ronda de prueba dura una sola ronda', () => {
  const p = crear(['ana', 'bea', 'carlos'], { prueba: true })
  assert.equal(p.juego.total, 1)
  p.avanzar(20000)
  p.avanzar(6000)
  assert.equal(p.registro.terminado, true)
})
