import { test } from 'node:test'
import assert from 'node:assert/strict'
import RitmoLoco, { crearRitmos, precision } from './server.js'
import { MANDO, NIVEL } from '../../../../core/compartido/eventos.js'
import { crearCtxFalso } from '../../../../test/ayudas/ctx-falso.js'

function preparar(jugadores, opciones = {}, extra = {}) {
  let hora = 0
  const { ctx, registro } = crearCtxFalso({
    jugadores: jugadores.map(jugador => ({ puntos: 0, conectado: true, ...jugador })),
    opciones, ahora: () => hora, aleatorio: () => 0.9,
  })
  Object.assign(ctx, extra)
  const juego = new RitmoLoco(ctx)
  juego.init()
  return {
    juego, registro,
    tele: () => juego.getHostState(),
    mando: id => juego.getPlayerState(id).mando,
    tick: t => { hora = t; juego.tick(t) },
    pulsar: (id, t) => juego.onPlayerInput(id, { tipo: 'pulsar' }, t),
  }
}

// Avanza hasta que toca repetir y devuelve la hora de inicio.
function hastaRepetir(partida, desde = 0) {
  let t = desde
  while (partida.tele().fase !== 'repite') partida.tick(t += 100)
  return t
}

test('los ritmos crecen ronda a ronda y siempre mezclan pausas cortas y largas', () => {
  for (const valor of [0, 0.3, 0.9]) {
    const ritmos = crearRitmos(() => valor)
    assert.deepEqual(ritmos.map(pausas => pausas.length + 1), [4, 5, 6])
    for (const pausas of ritmos) assert.equal(new Set(pausas).size, 2)
  }
})

test('la precisión mira las pausas: el retraso fijo no cuenta y los golpes que faltan sí', () => {
  const pausas = [300, 600, 300]
  assert.equal(precision(pausas, [0, 300, 900, 1200]), 100)
  assert.equal(precision(pausas, [500, 800, 1400, 1700]), 100)
  assert.equal(precision(pausas, [0, 350, 950, 1250]), 93)
  assert.equal(precision(pausas, [0, 350, 950, 1250], 50), 100)
  assert.equal(precision(pausas, [0, 300]), 33)
  assert.equal(precision(pausas, [0, 2000, 4000, 6000]), 0)
})

test('escucha, repite y puntúa: el mando solo pulsa mientras toca repetir', () => {
  const partida = preparar([{ id: 'a' }, { id: 'b' }])
  const { tele, mando, pulsar, registro } = partida
  assert.equal(tele().fase, 'escucha')
  assert.equal(mando('a').modo, MANDO.ESPERA)
  const { patron, tiempos } = tele()
  assert.equal(tiempos.length, patron.length * 2)
  pulsar('a', 50)
  const t = hastaRepetir(partida)
  assert.equal(mando('a').modo, MANDO.PULSADOR)

  // «a» lo clava con 400 ms de retraso de red; «b» toca todo seguido y con rebotes.
  for (const golpe of patron) pulsar('a', t + 400 + golpe)
  assert.equal(mando('a').hecho, true)
  pulsar('a', t + 3000)
  assert.equal(tele().fase, 'repite')
  for (let i = 0; i < patron.length; i++) {
    pulsar('b', t + 500 + i * 100)
    pulsar('b', t + 510 + i * 100)
  }
  const { fase, resultados } = tele()
  assert.equal(fase, 'resultados')
  assert.deepEqual(resultados[0], { jugadorId: 'a', marcas: patron, precision: 100, puntos: 100 })
  assert.equal(resultados[1].jugadorId, 'b')
  assert.ok(resultados[1].precision < 50)
  assert.deepEqual(registro.presentador, [{ tipo: 'acierto-espectacular', opciones: { jugadorId: 'a' } }])
  assert.equal(mando('a').modo, MANDO.ESPERA)
})

test('quien no toca se queda a cero y la ronda cierra sola; tres rondas y termina', () => {
  const partida = preparar([{ id: 'a' }, { id: 'b' }])
  let t = 0
  for (let ronda = 1; ronda <= 3; ronda++) {
    assert.equal(partida.tele().ronda, ronda)
    assert.equal(partida.tele().patron.length, 3 + ronda)
    t = hastaRepetir(partida, t)
    while (partida.tele().fase === 'repite') partida.tick(t += 100)
    assert.deepEqual(partida.tele().resultados.map(({ puntos }) => puntos), [0, 0])
    while (partida.tele().fase === 'resultados' && !partida.registro.terminado) partida.tick(t += 100)
  }
  assert.equal(partida.registro.terminado, true)
})

test('prueba: una ronda sin puntos; final: puntos dobles; el recorrido evita repetir ritmos', () => {
  const prueba = preparar([{ id: 'a' }, { id: 'b' }], { prueba: true })
  assert.equal(prueba.tele().totalRondas, 1)
  let t = hastaRepetir(prueba)
  for (const golpe of prueba.tele().patron) prueba.pulsar('a', t + golpe)
  while (prueba.tele().fase === 'repite') prueba.tick(t += 100)
  assert.equal(prueba.tele().resultados[0].puntos, 0)

  const fijo = [[600, 300, 300], [300, 600, 300, 300], [300, 300, 600, 300, 300]]
  const final = preparar([{ id: 'a' }, { id: 'b' }], { rondaFinal: true }, { recorrido: () => fijo })
  assert.deepEqual(final.tele().patron, [0, 600, 900, 1200])
  t = hastaRepetir(final)
  for (const golpe of final.tele().patron) final.pulsar('a', t + golpe)
  while (final.tele().fase === 'repite') final.tick(t += 100)
  assert.equal(final.tele().resultados[0].puntos, 200)
})

test('la CPU toca con el error que decide el servidor y el niño tiene un poco de manga ancha', () => {
  const partida = preparar([{ id: 'a', nivel: NIVEL.NINO }, { id: 'cpu', cpu: true }])
  let t = hastaRepetir(partida)
  assert.equal(partida.juego.turnoCpu('a', 'normal'), null)
  assert.equal(partida.juego.turnoCpu('cpu', 'imposible'), null)
  assert.equal(partida.juego.planes.size, 0)
  assert.equal(partida.juego.turnoCpu('cpu', 'facil'), null)
  assert.equal(partida.juego.planes.get('cpu').length, partida.tele().patron.length)
  // El niño se desvía 20 ms en cada pausa: dentro de su tolerancia.
  partida.tele().patron.forEach((golpe, i) => partida.pulsar('a', t + golpe + i * 20))
  while (partida.tele().fase === 'repite') partida.tick(t += 100)
  const resultados = partida.tele().resultados
  assert.equal(resultados.find(({ jugadorId }) => jugadorId === 'a').precision, 100)
  const cpu = resultados.find(({ jugadorId }) => jugadorId === 'cpu')
  assert.equal(cpu.marcas.length, partida.tele().patron.length)
  assert.ok(cpu.precision > 40)
})
