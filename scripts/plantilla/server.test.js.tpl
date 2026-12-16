import { test } from 'node:test'
import assert from 'node:assert/strict'
import Juego from './server.js'
import { crearCtxFalso } from '../../../../test/ayudas/ctx-falso.js'

// Prepara dos jugadores y una hora falsa que el test puede adelantar.
function preparar() {
  let hora = 0
  const { ctx, registro } = crearCtxFalso({
    jugadores: [{ id: 'a', puntos: 0 }, { id: 'b', puntos: 0 }],
    ahora: () => hora,
  })
  const juego = new Juego(ctx)
  juego.init()
  const avanzar = (ms) => { hora += ms }
  return { ctx, registro, juego, avanzar }
}

// Suma los puntos que el juego ha dado a un jugador.
function puntosDe(registro, jugadorId) {
  return registro.puntos
    .filter((entrada) => entrada.jugadorId === jugadorId)
    .reduce((total, entrada) => total + entrada.puntos, 0)
}

test('tres pulsaciones dan puntos y terminan después de tres segundos', () => {
  const { ctx, registro, juego, avanzar } = preparar()
  for (let numero = 0; numero < 3; numero++) juego.onPlayerInput('a', { tipo: 'pulsar' }, ctx.ahora())
  assert.equal(puntosDe(registro, 'a'), 100)
  assert.ok(registro.eventosHost.some((evento) => evento.tipo === 'sonido' && evento.datos.nombre === 'acierto'))
  avanzar(2999)
  juego.tick(ctx.ahora())
  assert.equal(registro.terminado, false)
  avanzar(1)
  juego.tick(ctx.ahora())
  assert.equal(registro.terminado, true)
})

test('ignora un input que no es pulsar', () => {
  const { juego } = preparar()
  juego.onPlayerInput('a', { tipo: 'texto' }, 0)
  assert.deepEqual(juego.getHostState().pulsaciones, {})
})

test('el segundo jugador no puntúa', () => {
  const { registro, juego } = preparar()
  for (let numero = 0; numero < 3; numero++) juego.onPlayerInput('a', { tipo: 'pulsar' }, 0)
  for (let numero = 0; numero < 3; numero++) juego.onPlayerInput('b', { tipo: 'pulsar' }, 0)
  assert.equal(puntosDe(registro, 'b'), 0)
})
