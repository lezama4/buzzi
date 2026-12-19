import assert from 'node:assert/strict'
import test from 'node:test'
import Barracas from '../apps/barracas/server.js'
import { INPUT } from '../core/compartido/eventos.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

test('TV y mandos de Camellos comparten los segundos del servidor sin publicar al consultarlos', () => {
  const inicio = 12_345
  let ahora = inicio
  const jugadores = [
    { id: 'nube', nombre: 'Nube', conectado: true, control: 'normal' },
    { id: 'coral', nombre: 'Coral', conectado: true, control: 'sencillo' },
    { id: 'luna', nombre: 'Luna', conectado: true, control: 'movimiento' },
  ]
  const { ctx, registro } = crearCtxFalso({ jugadores, ahora: () => ahora, aleatorio: () => .5 })
  const juego = new Barracas(ctx)
  juego.init()
  juego.onPlayerInput('nube', { tipo: INPUT.VOTO, valor: 'camellos' }, ahora)
  const tele = () => juego.getHostState().juego.estado
  assert.equal(tele().etapa, 'camellos')
  const publicaciones = registro.actualizaciones

  for (const [transcurrido, segundos] of [[0, 45], [999, 45], [1_000, 44], [43_999, 2],
    [44_000, 1], [44_999, 1], [45_000, 0], [45_001, 0]]) {
    ahora = inicio + transcurrido
    assert.equal(tele().segundos, segundos, `TV a los ${transcurrido} ms`)
    for (const { id } of jugadores) {
      const { estado } = juego.getPlayerState(id)
      assert.equal(estado.segundos, segundos, `Mando ${id} a los ${transcurrido} ms`)
    }
  }
  assert.equal(registro.actualizaciones, publicaciones)

  // Solo el tick habitual cierra la carrera; leer 0 no produce esa transición.
  juego.tick(ahora)
  assert.equal(registro.actualizaciones, publicaciones + 1)
  assert.equal(tele().etapa, 'tickets')
  assert.equal('segundos' in juego.getPlayerState('nube').estado, false)
})
