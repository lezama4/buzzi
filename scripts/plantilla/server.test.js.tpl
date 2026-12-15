import { test } from 'node:test'
import assert from 'node:assert/strict'
import Juego from './server.js'
import { crearCtxFalso } from '../../test/ayudas/ctx-falso.js'

// Prepara dos jugadores para cada caso sin compartir estado.
function preparar() {
  const ctx = crearCtxFalso({ jugadores: [{ id: 'a' }, { id: 'b' }] })
  const juego = new Juego(ctx)
  juego.init()
  return { ctx, juego }
}

test('tres pulsaciones dan puntos y terminan después de tres segundos', () => {
  const { ctx, juego } = preparar()
  for (let numero = 0; numero < 3; numero++) juego.onPlayerInput('a', { tipo: 'pulsar' }, ctx.ahora())
  assert.equal(ctx.puntos.a, 100)
  assert.ok(ctx.eventos.some(evento => evento.tipo === 'sonido' && evento.datos.nombre === 'acierto'))
  ctx.avanzar(2999)
  juego.tick(ctx.ahora())
  assert.equal(ctx.terminado, false)
  ctx.avanzar(1)
  juego.tick(ctx.ahora())
  assert.equal(ctx.terminado, true)
})

test('ignora un input que no es pulsar', () => {
  const { juego } = preparar()
  juego.onPlayerInput('a', { tipo: 'texto' }, 0)
  assert.deepEqual(juego.getHostState().pulsaciones, {})
})

test('el segundo jugador no puntúa', () => {
  const { ctx, juego } = preparar()
  for (let numero = 0; numero < 3; numero++) juego.onPlayerInput('a', { tipo: 'pulsar' }, 0)
  for (let numero = 0; numero < 3; numero++) juego.onPlayerInput('b', { tipo: 'pulsar' }, 0)
  assert.equal(ctx.puntos.b || 0, 0)
})
