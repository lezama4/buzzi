import { test } from 'node:test'
import assert from 'node:assert/strict'
import InflaElGlobo, { AVISO, puntosGlobo } from './server.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { normalizarAccion } from '../../../../core/entrada/acciones.js'
import { crearCtxFalso } from '../../../../test/ayudas/ctx-falso.js'

function preparar(jugadores = [{ id: 'a' }, { id: 'b' }], opciones = {}, aleatorio = () => 0.5) {
  let hora = 0
  const { ctx, registro } = crearCtxFalso({
    jugadores: jugadores.map(jugador => ({ puntos: 0, conectado: true, ...jugador })),
    opciones, ahora: () => hora, aleatorio,
  })
  const juego = new InflaElGlobo(ctx)
  juego.init()
  return {
    juego, registro,
    tele: () => juego.getHostState(),
    mando: id => juego.getPlayerState(id).mando,
    tick: t => { hora = t; juego.tick(t) },
    // Toques separados lo justo para que cuenten todos.
    tocar: (id, veces, desde) => { for (let i = 0; i < veces; i++) juego.onPlayerInput(id, { tipo: INPUT.PULSAR }, desde + i * 150) },
  }
}

test('los puntos suben despacio hasta el aviso y deprisa después', () => {
  assert.equal(puntosGlobo(0, 80), 0)
  assert.equal(puntosGlobo(80 * AVISO, 80), 16)
  assert.equal(puntosGlobo(72, 80), 28)
  assert.equal(puntosGlobo(80, 80), 40)
})

test('con aleatorio 0.5 el globo aguanta 77.5: tiembla al 80 %, vibra y no enseña el aguante', () => {
  const { tele, mando, tick, tocar, registro } = preparar()
  assert.equal(mando('a').modo, MANDO.ESPERA)
  tick(3000)
  assert.deepEqual([mando('a').modo, mando('a').soplar], [MANDO.PULSADOR, true])
  tocar('a', 30, 3000) // 60 de aire < 62
  assert.equal(tele().globos[0].tiembla, false)
  tocar('a', 1, 8000) // 62 de aire = 80 %
  assert.equal(tele().globos[0].tiembla, true)
  assert.deepEqual(registro.eventosJugador, [{ jugadorId: 'a', tipo: 'vibrar', datos: { ms: 30 } }])
  assert.equal(mando('a').texto, '¡Cuidado, tiembla!')
  assert.ok(!JSON.stringify(tele()).includes('aguante'))
})

test('pasarse explota el globo (0 puntos) y quien para a tiempo puntúa según lo lleno', () => {
  const { juego, tele, mando, tick, tocar, registro } = preparar()
  tick(3000)
  tocar('a', 39, 3000) // 78 de aire > 77.5
  tocar('b', 36, 3000) // 72 de aire: 93 %
  assert.equal(tele().globos[0].explotado, true)
  assert.equal(mando('a').modo, MANDO.ESPERA)
  juego.onPlayerInput('a', { tipo: INPUT.PULSAR }, 12000)
  assert.equal(juego.globos.get('a').aire, 78)
  tick(15000)
  const [primero, segundo] = tele().resultados
  assert.deepEqual([primero.jugadorId, primero.lleno, primero.puntos], ['b', 93, 31])
  assert.deepEqual([segundo.jugadorId, segundo.explotado, segundo.puntos], ['a', true, 0])
  assert.deepEqual(registro.puntos, [{ jugadorId: 'b', puntos: 31, motivo: 'Globo sin explotar' }])
})

test('tocar más deprisa de 150 ms no infla más', () => {
  const { juego, tick } = preparar()
  tick(3000)
  for (let t = 3000; t < 4000; t += 10) juego.onPlayerInput('a', { tipo: INPUT.PULSAR }, t)
  assert.equal(juego.globos.get('a').aire, 14)
})

test('el soplo del micro infla con el tiempo, caduca sin noticias y se recorta a 0..1', () => {
  const { juego, tick } = preparar()
  tick(3000)
  juego.onPlayerInput('a', normalizarAccion({ tipo: INPUT.LANZAR, intensidad: 7 }), 3000)
  tick(3100)
  tick(3200)
  assert.ok(Math.abs(juego.globos.get('a').aire - 2.4) < 1e-9)
  // Sin más mensajes, a los 500 ms deja de inflar.
  for (let t = 3300; t <= 5000; t += 100) tick(t)
  assert.ok(juego.globos.get('a').aire < 7)
  juego.onPlayerInput('a', { tipo: INPUT.LANZAR, intensidad: NaN }, 5000)
  juego.onPlayerInput('a', { tipo: INPUT.MOVER, x: 1, y: 1 }, 5000)
  juego.onPlayerInput('nadie', { tipo: INPUT.PULSAR }, 5000)
  assert.equal(juego.globos.get('a').soplo, 0)
})

test('son 3 globos y termina; en la ronda final los puntos valen doble', () => {
  const { tele, tick, tocar, registro } = preparar(undefined, { rondaFinal: true })
  let t = 0
  for (let ronda = 1; ronda <= 3; ronda++) {
    t += 3000
    tick(t)
    assert.equal(tele().ronda, ronda)
    tocar('a', 31, t)
    t += 12000
    tick(t)
    assert.equal(tele().resultados[0].puntos, 32)
    t += 5000
    tick(t)
  }
  assert.equal(registro.terminado, true)
  assert.equal(registro.puntos.length, 3)
})

test('si explotan todos la ronda se cierra sin esperar y el presentador lo comenta', () => {
  const { tele, tick, tocar, registro } = preparar()
  tick(3000)
  tocar('a', 39, 3000)
  tocar('b', 39, 3000)
  tick(9000)
  assert.equal(tele().fase, 'resultado')
  assert.deepEqual(registro.presentador, [{ tipo: 'fallo-tonto', opciones: undefined }])
})

test('las CPU inflan solas hasta su meta: la difícil nunca explota y en prueba no se puntúa', () => {
  let semilla = 3
  const aleatorio = () => {
    semilla = (Math.imul(1664525, semilla) + 1013904223) >>> 0
    return semilla / 2 ** 32
  }
  const partida = preparar([{ id: 'x', cpu: true, dificultad: 'dificil' }, { id: 'y', cpu: true, dificultad: 'facil' }], { prueba: true }, aleatorio)
  for (let t = 0; t <= 30000 && !partida.registro.terminado; t += 100) {
    partida.tick(t)
    for (const id of ['x', 'y']) {
      const accion = partida.juego.turnoCpu(id)
      if (accion) partida.juego.onPlayerInput(id, accion, t)
    }
    if (partida.tele().fase === 'resultado') {
      const dificil = partida.tele().resultados.find(({ jugadorId }) => jugadorId === 'x')
      assert.equal(dificil.explotado, false)
      assert.ok(dificil.lleno >= 80, 'llega al menos al aviso: ' + dificil.lleno)
    }
  }
  assert.equal(partida.registro.terminado, true)
  assert.ok(partida.registro.puntos.every(({ puntos }) => puntos === 0))
})
