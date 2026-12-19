import { test } from 'node:test'
import assert from 'node:assert/strict'
import CuentaACiegas, { crearObjetivos } from './server.js'
import { MANDO, NIVEL } from '../../../../core/compartido/eventos.js'
import { crearCtxFalso } from '../../../../test/ayudas/ctx-falso.js'

function preparar(jugadores, opciones = {}, extra = {}) {
  let hora = 0
  const { ctx, registro } = crearCtxFalso({
    jugadores: jugadores.map(jugador => ({ puntos: 0, conectado: true, ...jugador })),
    opciones, ahora: () => hora, aleatorio: () => 0.5,
  })
  // Tiempos fijos para que las cuentas del test sean redondas.
  Object.assign(ctx, { recorrido: () => [10, 6, 8] }, extra)
  const juego = new CuentaACiegas(ctx)
  juego.init()
  return {
    juego, registro,
    tele: () => juego.getHostState(),
    mando: id => juego.getPlayerState(id).mando,
    tick: t => { hora = t; juego.tick(t) },
    pulsar: (id, t) => juego.onPlayerInput(id, { tipo: 'pulsar' }, t),
  }
}

function hastaFase(partida, fase, desde = 0) {
  let t = desde
  while (partida.tele().fase !== fase && !partida.registro.terminado) partida.tick(t += 100)
  return t
}

test('los objetivos son tres tiempos distintos entre 5 y 15 segundos', () => {
  for (const valor of [0, 0.5, 0.999]) {
    const objetivos = crearObjetivos(() => valor)
    assert.equal(new Set(objetivos).size, 3)
    assert.ok(objetivos.every(segundos => Number.isInteger(segundos) && segundos >= 5 && segundos <= 15))
  }
})

test('gana quien más se acerca: el servidor mide desde su salida y solo vale el primer toque', () => {
  const partida = preparar([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
  const { tele, mando, pulsar, registro } = partida
  assert.equal(tele().objetivo, 10)
  assert.equal(mando('a').modo, MANDO.ESPERA)
  pulsar('a', 100)
  const t = hastaFase(partida, 'cuenta')
  assert.equal(mando('a').modo, MANDO.PULSADOR)
  // Un toque en el primer segundo es un despiste y no cuenta.
  pulsar('a', t + 500)
  assert.equal(mando('a').modo, MANDO.PULSADOR)

  pulsar('a', t + 10100)
  assert.equal(mando('a').hecho, true)
  pulsar('a', t + 12000)
  pulsar('b', t + 8500)
  assert.equal(tele().fase, 'cuenta')
  assert.deepEqual(tele().jugadores.map(({ listo }) => listo), [true, true, false])
  assert.deepEqual(tele().resultados, [])
  pulsar('c', t + 14000)

  assert.equal(tele().fase, 'resultados')
  assert.deepEqual(tele().resultados, [
    { jugadorId: 'a', segundos: 10.1, puntos: 97 },
    { jugadorId: 'b', segundos: 8.5, puntos: 50 },
    { jugadorId: 'c', segundos: 14, puntos: 0 },
  ])
  assert.deepEqual(registro.presentador, [{ tipo: 'acierto-espectacular', opciones: { jugadorId: 'a' } }])
})

test('tres rondas, la última con distracciones; quien no pulsa no puntúa y la ronda cierra sola', () => {
  const partida = preparar([{ id: 'a' }, { id: 'b' }])
  let t = 0
  for (let ronda = 1; ronda <= 3; ronda++) {
    t = hastaFase(partida, 'cuenta', t)
    assert.equal(partida.tele().ronda, ronda)
    assert.equal(partida.tele().distracciones, ronda === 3)
    const inicio = t
    t = hastaFase(partida, 'resultados', t)
    assert.ok(t - inicio <= partida.tele().objetivo * 1000 + 6100)
    assert.deepEqual(partida.tele().resultados.map(({ segundos, puntos }) => [segundos, puntos]), [[null, 0], [null, 0]])
    t = hastaFase(partida, 'anuncio', t)
  }
  assert.equal(partida.registro.terminado, true)
})

test('descuenta la latencia medida, da ventaja al niño y dobla en la final', () => {
  const latencia = id => (id === 'a' ? { media: 200, jitter: 5 } : null)
  const partida = preparar([{ id: 'a' }, { id: 'b', nivel: NIVEL.NINO }], { rondaFinal: true }, { latencia })
  const t = hastaFase(partida, 'cuenta')
  partida.pulsar('a', t + 10100)
  partida.pulsar('b', t + 10150)
  assert.deepEqual(partida.tele().resultados, [
    { jugadorId: 'a', segundos: 10, puntos: 200 },
    { jugadorId: 'b', segundos: 10.15, puntos: 200 },
  ])
})

test('prueba: una ronda sin puntos ni distracciones; la CPU falla lo que decide el servidor', () => {
  const partida = preparar([{ id: 'a' }, { id: 'cpu', cpu: true }], { prueba: true })
  assert.equal(partida.tele().totalRondas, 1)
  let t = hastaFase(partida, 'cuenta')
  assert.equal(partida.tele().distracciones, false)
  assert.equal(partida.juego.turnoCpu('a', 'normal'), null)
  assert.equal(partida.juego.turnoCpu('cpu', 'rara'), null)
  assert.equal(partida.juego.planes.size, 0)
  assert.equal(partida.juego.turnoCpu('cpu', 'normal'), null)
  partida.pulsar('a', t + 9000)
  const inicio = t
  t = hastaFase(partida, 'resultados', t)
  // Con el azar fijo del test el despiste es cero: la CPU marca justo a los 10 s.
  assert.equal(t - inicio, 10000)
  assert.deepEqual(partida.tele().resultados, [
    { jugadorId: 'cpu', segundos: 10, puntos: 0 },
    { jugadorId: 'a', segundos: 9, puntos: 0 },
  ])
  hastaFase(partida, 'anuncio', t)
  assert.equal(partida.registro.terminado, true)
})
