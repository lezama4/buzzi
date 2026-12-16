import assert from 'node:assert/strict'
import test from 'node:test'
import { crearCtxFalso } from '../ayudas/ctx-falso.js'
import Eco from '../fixtures/minijuegos/eco/server.js'

test('ctx falso: controla reloj y azar, recoge efectos y termina la ronda', () => {
  let reloj = 40
  const { ctx, registro } = crearCtxFalso({
    id: 'eco', jugadores: [{ id: 'uno', puntos: 0 }],
    opciones: { rondaFinal: true }, ahora: () => reloj, aleatorio: () => 0.25,
  })
  const juego = new Eco(ctx)
  juego.init()
  assert.equal(ctx.aleatorio(), 0.25)
  for (let i = 0; i < 3; i++) {
    reloj++
    juego.onPlayerInput('uno', { tipo: 'pulsar' }, ctx.ahora())
  }
  assert.equal(juego.getHostState().ultima, 43)
  assert.equal(registro.actualizaciones, 2)
  assert.equal(registro.terminado, true)
  assert.equal(ctx.jugadores()[0].puntos, 60)
  assert.deepEqual(registro.puntos.map(({ puntos }) => puntos), [20, 20, 20])
  assert.equal(registro.eventosHost[0].datos.nombre, 'pulsar')
  assert.equal(registro.eventosJugador[0].jugadorId, 'uno')
  ctx.jugadores()[0].puntos = 999
  assert.equal(ctx.jugadores()[0].puntos, 60)
})
