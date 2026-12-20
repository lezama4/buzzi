import { test } from 'node:test'
import assert from 'node:assert/strict'
import Cosquillas, { MAXIMO, RONDAS, SIN_VIBRACION } from './server.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { VIBRACION } from '../../../../core/compartido/calibracion.js'
import { crearCtxFalso } from '../../../../test/ayudas/ctx-falso.js'

function sembrar(semilla) {
  return () => {
    semilla = (Math.imul(1664525, semilla) + 1013904223) >>> 0
    return semilla / 2 ** 32
  }
}

function preparar(jugadores = [{ id: 'a' }, { id: 'b' }, { id: 'c' }], opciones = {}, aleatorio = sembrar(7)) {
  let hora = 0
  const { ctx, registro } = crearCtxFalso({
    jugadores: jugadores.map(jugador => ({ puntos: 0, conectado: true, ...jugador })),
    opciones, ahora: () => hora, aleatorio,
  })
  const juego = new Cosquillas(ctx)
  juego.init()
  const partida = {
    juego, registro,
    tele: () => juego.getHostState(),
    mando: id => juego.getPlayerState(id).mando,
    tick: t => { hora = t; juego.tick(t) },
    // Avanza de 100 en 100 ms hasta esa fase y devuelve la hora.
    hasta(fase, desde) {
      let t = desde
      while (juego.fase !== fase && t < desde + 60000) partida.tick(t += 100)
      assert.equal(juego.fase, fase)
      return t
    },
    votar: (id, valor) => juego.onPlayerInput(id, { tipo: INPUT.VOTO, valor }, hora),
    vibraciones: id => registro.eventosJugador.filter(evento => evento.jugadorId === id && evento.tipo === 'vibrar'),
  }
  return partida
}

test('antes de empezar vibra una vez de prueba; quien no lo nota pasa a verlas en pantalla', () => {
  const partida = preparar()
  assert.equal(partida.mando('a').modo, MANDO.PULSADOR)
  partida.tick(1000)
  assert.deepEqual(partida.registro.eventosJugador.map(({ jugadorId, datos }) => [jugadorId, datos.ms]),
    [['a', VIBRACION.PULSO_MS], ['b', VIBRACION.PULSO_MS], ['c', VIBRACION.PULSO_MS]])
  partida.juego.onPlayerInput('b', { tipo: INPUT.PULSAR }, 1500)
  assert.equal(partida.mando('b').modo, MANDO.ESPERA)
  assert.equal(partida.tele().jugadores[1].visual, true)
  let t = partida.hasta('sentir', 1500)
  const antes = partida.vibraciones('b').length
  let destellos = 0
  let encendido = false
  while (partida.juego.fase === 'sentir') {
    partida.tick(t += 100)
    const ahora = partida.mando('b').texto === '💥💥💥'
    if (ahora && !encendido) destellos++
    encendido = ahora
  }
  // A "b" no le vibra nada más: ve tantos destellos como cosquillas le han tocado.
  assert.equal(partida.vibraciones('b').length, antes)
  assert.equal(destellos, partida.juego.jugadores.get('b').momentos.length)
  assert.ok(destellos >= RONDAS[0].cuantas[0] && destellos <= RONDAS[0].cuantas[1])
})

test('cada uno recibe sus pulsos, cortos y separados, y la tele no dice cuántos hasta que contestan', () => {
  const partida = preparar()
  let t = partida.hasta('sentir', 0)
  assert.ok(partida.tele().jugadores.every(({ cuantas }) => cuantas === null))
  const previas = partida.vibraciones('a').length
  const horas = []
  while (partida.juego.fase === 'sentir') {
    const antes = partida.vibraciones('a').length
    partida.tick(t += 100)
    if (partida.vibraciones('a').length > antes) horas.push(t)
  }
  const cuantas = partida.juego.jugadores.get('a').momentos.length
  assert.equal(partida.vibraciones('a').length - previas, cuantas)
  assert.ok(partida.vibraciones('a').every(({ datos }) => datos.ms <= 40))
  assert.ok(horas.every((hora, i) => i === 0 || hora - horas[i - 1] >= VIBRACION.PAUSA_MINIMA_MS))
  assert.equal(partida.juego.fase, 'responder')
  const mando = partida.mando('a')
  assert.equal(mando.modo, MANDO.VOTAR)
  assert.deepEqual(mando.opciones.map(({ valor }) => valor), [1, 2, 3, 4, 5, 6, SIN_VIBRACION])
  assert.ok(partida.tele().jugadores.every(({ cuantas }) => cuantas === null))
})

test('acertar da 20, quedarse a una da 8 y más lejos nada; solo vale la primera respuesta', () => {
  const partida = preparar()
  let t = partida.hasta('responder', 0)
  const real = id => partida.juego.jugadores.get(id).momentos.length
  partida.votar('a', real('a'))
  partida.votar('a', real('a') + 1)
  partida.votar('b', real('b') + 1)
  partida.votar('c', real('c') > 3 ? real('c') - 3 : real('c') + 3)
  partida.tick(t += 100)
  assert.equal(partida.juego.fase, 'resultado')
  const [a, b, c] = partida.tele().jugadores
  assert.deepEqual([a.puntosRonda, b.puntosRonda, c.puntosRonda], [20, 8, 0])
  assert.deepEqual([a.cuantas, a.respuesta], [real('a'), real('a')])
  assert.deepEqual(partida.registro.puntos.map(({ jugadorId, puntos }) => [jugadorId, puntos]), [['a', 20], ['b', 8]])
  assert.deepEqual(partida.registro.presentador.at(-1), { tipo: 'acierto-espectacular', opciones: { jugadorId: 'a' } })
})

test('«mi móvil no vibra» no puntúa esa ronda y cambia a destellos; ignora respuestas raras', () => {
  const partida = preparar()
  let t = partida.hasta('responder', 0)
  for (const valor of [0, 7, 2.5, '3', null, 'otra']) partida.votar('a', valor)
  partida.juego.onPlayerInput('a', { tipo: INPUT.COLOR, valor: 1 }, t)
  partida.juego.onPlayerInput('nadie', { tipo: INPUT.VOTO, valor: 1 }, t)
  partida.juego.onPlayerInput('a', undefined, t)
  assert.equal(partida.tele().jugadores[0].respondido, false)
  partida.votar('a', SIN_VIBRACION)
  assert.equal(partida.tele().jugadores[0].respondido, true)
  assert.equal(partida.tele().jugadores[0].visual, true)
  // Sin más respuestas, la ronda se cierra sola a los 10 s.
  t = partida.hasta('resultado', t)
  assert.equal(partida.tele().jugadores[0].puntosRonda, 0)
  t = partida.hasta('responder', t)
  assert.ok(!partida.mando('a').opciones.some(({ valor }) => valor === SIN_VIBRACION))
  assert.ok(MAXIMO >= Math.max(...RONDAS.map(({ cuantas }) => cuantas[1])))
})

test('son 5 rondas y termina sola; las CPU contestan; en prueba son 2 rondas sin puntos', () => {
  const partida = preparar([{ id: 'x', cpu: true, dificultad: 'dificil' }, { id: 'y', cpu: true, dificultad: 'facil' }])
  let rondas = 0
  let contada = 0
  let t = 0
  for (; t <= 200000 && !partida.registro.terminado; t += 100) {
    partida.tick(t)
    for (const id of ['x', 'y']) {
      const accion = partida.juego.turnoCpu(id)
      if (accion) partida.juego.onPlayerInput(id, accion, t)
    }
    const estado = partida.tele()
    if (estado.fase === 'resultado' && contada !== estado.ronda) {
      contada = estado.ronda
      rondas++
      assert.ok(estado.jugadores.every(({ respuesta }) => respuesta >= 1 && respuesta <= MAXIMO), 'las dos CPU contestan')
    }
  }
  assert.equal(rondas, RONDAS.length)
  assert.equal(partida.registro.terminado, true)
  assert.ok(t < 120000, 'dura menos de dos minutos')
  assert.ok(partida.registro.puntos.length > 0)

  const prueba = preparar([{ id: 'a' }, { id: 'b' }], { prueba: true })
  for (let hora = 0; hora <= 200000 && !prueba.registro.terminado; hora += 100) {
    prueba.tick(hora)
    if (prueba.juego.fase === 'responder') prueba.votar('a', prueba.juego.jugadores.get('a').momentos.length)
  }
  assert.equal(prueba.tele().rondas, 2)
  assert.equal(prueba.registro.terminado, true)
  assert.ok(prueba.registro.puntos.every(({ puntos }) => puntos === 0))
})
