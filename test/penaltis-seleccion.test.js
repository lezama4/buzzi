import assert from 'node:assert/strict'
import test from 'node:test'
import Penaltis from '../apps/penaltis/server.js'
import { INPUT } from '../core/compartido/eventos.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

function preparar(cpu = false) {
  let hora = 0
  const jugadores = [
    { id: 'a', nombre: 'Sol', conectado: true, cpu: false },
    { id: 'b', nombre: 'Mar', conectado: true, cpu },
  ]
  const { ctx } = crearCtxFalso({ jugadores, ahora: () => hora, aleatorio: () => .5 })
  const juego = new Penaltis(ctx)
  juego.init()
  return { juego, jugadores, avanzar(ms) { hora += ms; juego.tick(hora) },
    enviar(id, entrada) { juego.onPlayerInput(id, entrada, hora) } }
}

test('la tanda empieza cuando ambos confirman, sin perder la elección', () => {
  const p = preparar()
  const elegido = p.juego.getPlayerState('a').mando.futbolistas.find(j => j.nombre === 'Iñaki Williams')
  p.enviar('a', { tipo: INPUT.ELEGIR, valor: elegido.id })
  p.enviar('a', { tipo: INPUT.CONFIRMAR })
  assert.equal(p.juego.fase, 'seleccion')
  assert.equal(p.juego.getPlayerState('a').mando.hecho, true)
  p.enviar('a', { tipo: INPUT.ELEGIR, valor: 'perfil' })
  p.enviar('intruso', { tipo: INPUT.CONFIRMAR })
  assert.equal(p.juego.getPlayerState('a').mando.elegido, elegido.id)
  p.avanzar(300)
  p.enviar('b', { tipo: INPUT.CONFIRMAR })
  assert.equal(p.juego.fase, 'preparar')
  assert.equal(p.juego.hasta, 20300)
  assert.equal(p.juego.getHostState().juego.estado.jugadores[0].futbolista.id, elegido.id)
  assert.equal(p.juego.getHostState().juego.estado.jugadores[1].futbolista, null)
})

test('sin confirmación el límite es 20 s; la CPU confirma automáticamente', () => {
  const p = preparar()
  p.enviar('a', { tipo: INPUT.CONFIRMAR })
  p.avanzar(19999)
  assert.equal(p.juego.fase, 'seleccion')
  p.avanzar(1)
  assert.equal(p.juego.fase, 'preparar')
  const cpu = preparar(true)
  cpu.enviar('a', { tipo: INPUT.CONFIRMAR })
  assert.equal(cpu.juego.fase, 'preparar')
})
