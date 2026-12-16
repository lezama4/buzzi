import { test } from 'node:test'
import assert from 'node:assert/strict'
import Semaforo from './server.js'
import { MANDO, NIVEL } from '../../../../core/compartido/eventos.js'
import { crearCtxFalso } from '../../../../test/ayudas/ctx-falso.js'

function preparar(jugadores = [{ id: 'a' }, { id: 'b' }], opciones = {}, aleatorio = () => 0) {
  let hora = 0
  const desconectados = new Set()
  const { ctx, registro } = crearCtxFalso({
    jugadores: jugadores.map(jugador => ({ puntos: 0, ...jugador })),
    opciones,
    ahora: () => hora,
    aleatorio,
  })
  const lista = ctx.jugadores
  ctx.jugadores = () => lista().map(jugador => ({ ...jugador, conectado: !desconectados.has(jugador.id) }))
  const juego = new Semaforo(ctx)
  juego.init()
  return {
    ctx,
    registro,
    tele: () => juego.getHostState(),
    mando: id => juego.getPlayerState(id).mando,
    tick: t => { hora = t; juego.tick(hora) },
    pulsar: (id, t = hora) => juego.onPlayerInput(id, { tipo: 'pulsar' }, t),
    turnoCpu: (id, dificultad) => juego.turnoCpu(id, dificultad),
    desconectar: id => desconectados.add(id),
  }
}

test('mide desde el verde real y reparte los puntos por t, no por orden de llamada', () => {
  const { tele, mando, tick, pulsar, registro } = preparar('abcd'.split('').map(id => ({ id })))
  assert.deepEqual(mando('a'), { modo: MANDO.PULSADOR, texto: '¡Espera al verde!' })
  tick(1999)
  assert.equal(tele().luz, 'rojo')
  tick(2080)
  assert.equal(tele().luz, 'verde')
  assert.deepEqual(mando('a'), { modo: MANDO.PULSADOR, texto: '¡PULSA!' })
  tick(2500)

  pulsar('a', 2430)
  assert.equal(mando('a').modo, MANDO.ESPERA)
  assert.equal(mando('a').hecho, true)
  assert.match(mando('a').texto, /350 ms/)
  pulsar('a', 2081)
  pulsar('b', 2280)
  pulsar('c', 2180)
  assert.equal(tele().luz, 'verde')
  pulsar('d', 2380)

  assert.deepEqual(tele(), {
    ronda: 1, totalRondas: 5, luz: 'resultados', orden: ['c', 'b', 'd', 'a'],
    resultados: [
      { jugadorId: 'c', ms: 100, puntos: 100, enRojo: false },
      { jugadorId: 'b', ms: 200, puntos: 70, enRojo: false },
      { jugadorId: 'd', ms: 300, puntos: 50, enRojo: false },
      { jugadorId: 'a', ms: 350, puntos: 30, enRojo: false },
    ],
  })
  assert.equal(registro.puntos.length, 4)
  assert.ok(registro.eventosHost.some(({ tipo, datos }) => tipo === 'presentador' && datos.animacion === 'celebrar'))
  assert.ok(registro.eventosHost.some(({ tipo, datos }) => tipo === 'atril' && datos.jugadorId === 'c' && datos.efecto === 'saltar'))
  assert.equal(mando('a').modo, MANDO.ESPERA)

  tick(5499)
  assert.equal(tele().luz, 'resultados')
  tick(5500)
  assert.deepEqual(tele(), { ronda: 2, totalRondas: 5, luz: 'rojo', resultados: [], orden: [] })
  assert.equal(mando('a').modo, MANDO.PULSADOR)
})

test('aplica 150 ms de ventaja infantil sin presentar tiempos negativos', () => {
  const { tele, tick, pulsar } = preparar([{ id: 'adulto' }, { id: 'nina', nivel: NIVEL.NINO }, { id: 'nino', nivel: NIVEL.NINO }])
  tick(2000)
  tick(2320)
  pulsar('adulto', 2190)
  pulsar('nina', 2310)
  pulsar('nino', 2100)
  assert.deepEqual(tele().orden, ['nino', 'nina', 'adulto'])
  assert.deepEqual(tele().resultados.map(({ ms }) => ms), [0, 160, 190])
})

for (const [rondaFinal, saldo, descuento] of [[false, 90, 50], [false, 35, 35], [true, 35, 35]]) {
  test(`bloquea en rojo y respeta el suelo de puntos (saldo ${saldo}, final ${rondaFinal})`, () => {
    const { ctx, tele, mando, tick, pulsar, registro } = preparar([{ id: 'a', puntos: saldo }, { id: 'b' }], { rondaFinal })
    tick(500)
    pulsar('a')
    pulsar('a')
    assert.equal(mando('a').modo, MANDO.BLOQUEADO)
    assert.equal(ctx.jugadores()[0].puntos, saldo - descuento)
    assert.equal(registro.puntos.length, 1)
    assert.ok(registro.eventosHost.some(({ tipo, datos }) => tipo === 'sonido' && datos.nombre === 'fallo'))
    assert.ok(registro.eventosHost.some(({ tipo, datos }) => tipo === 'atril' && datos.jugadorId === 'a' && datos.efecto === 'apagar'))
    assert.ok(registro.eventosHost.some(({ tipo, datos }) => tipo === 'presentador' && datos.animacion === 'burlarse'))

    tick(2000)
    pulsar('a')
    assert.equal(mando('a').modo, MANDO.BLOQUEADO)
    pulsar('b')
    assert.equal(tele().luz, 'resultados')
    assert.deepEqual(tele().orden, ['b'])
    assert.deepEqual(tele().resultados[1], { jugadorId: 'a', ms: null, puntos: -descuento, enRojo: true })
  })
}

test('considera rojo un t anterior a la publicación del verde y finaliza si todos se bloquearon', () => {
  const { tele, mando, tick, pulsar } = preparar()
  tick(2050)
  pulsar('a', 2049)
  assert.equal(mando('a').modo, MANDO.BLOQUEADO)
  pulsar('b', 2000)
  assert.equal(tele().luz, 'resultados')
  assert.deepEqual(tele().orden, [])
})

test('cierra a los tres segundos del verde y rechaza el input del límite', () => {
  const { tele, tick, pulsar, registro } = preparar(undefined, {}, () => 0.99999)
  tick(5998)
  assert.equal(tele().luz, 'rojo')
  tick(6000)
  assert.equal(tele().luz, 'verde')
  pulsar('a')
  tick(8999)
  assert.equal(tele().luz, 'verde')
  pulsar('b', 9000)
  tick(9000)
  assert.equal(tele().luz, 'resultados')
  assert.deepEqual(tele().orden, ['a'])
  assert.equal(registro.puntos.length, 1)
})

test('no espera a un jugador desconectado ni admite su pulsación', () => {
  const { tele, tick, pulsar, desconectar } = preparar()
  tick(2000)
  pulsar('a')
  assert.equal(tele().luz, 'verde')
  desconectar('b')
  pulsar('b')
  tick(2001)
  assert.equal(tele().luz, 'resultados')
  assert.deepEqual(tele().orden, ['a'])
})

test('juega cinco rondas y termina después de la última clasificación', () => {
  const { tele, tick, pulsar, registro } = preparar()
  for (let ronda = 1; ronda <= 5; ronda++) {
    const inicio = (ronda - 1) * 5000
    assert.equal(tele().ronda, ronda)
    tick(inicio + 2000)
    pulsar('a')
    pulsar('b')
    assert.equal(tele().luz, 'resultados')
    tick(inicio + 4999)
    assert.equal(registro.terminado, false)
    tick(inicio + 5000)
  }
  assert.equal(registro.terminado, true)
  assert.equal(registro.puntos.length, 10)
})

test('en prueba muestra una sola clasificación y deja intacto el marcador', () => {
  const { ctx, tele, tick, pulsar, registro } = preparar([{ id: 'a', puntos: 50 }, { id: 'b' }], { prueba: true })
  assert.equal(tele().totalRondas, 1)
  pulsar('a')
  tick(2000)
  pulsar('b')
  assert.equal(tele().luz, 'resultados')
  assert.deepEqual(tele().resultados.map(({ puntos }) => puntos), [0, 0])
  tick(4999)
  assert.equal(registro.terminado, false)
  tick(5000)
  assert.equal(registro.terminado, true)
  assert.deepEqual(ctx.jugadores().map(({ puntos }) => puntos), [50, 0])
})

for (const [diferencia, latencia, empate] of [[10, true, true], [40, true, false], [10, false, false]]) {
  test(`empate técnico: diferencia ${diferencia} ms, latencia ${latencia}`, () => {
    const { ctx, tele, tick, pulsar } = preparar()
    const eventos = []
    if (latencia) ctx.latencia = () => ({ jitter: 8 })
    ctx.presentador = (...datos) => eventos.push(datos)
    tick(2000)
    pulsar('a', 2100)
    pulsar('b', 2100 + diferencia)
    const resultados = tele().resultados
    assert.equal(resultados[0].puntos === resultados[1].puntos, empate)
    assert.equal(Boolean(resultados[0].empate), empate)
    assert.equal(Boolean(resultados[1].empate), empate)
    assert.equal(eventos.length, empate ? 1 : 0)
  })
}

test('las CPU juegan 50 rondas sembradas y la difícil supera a la fácil en puntos y reacción', () => {
  let semilla = 29
  const aleatorio = () => {
    semilla = (Math.imul(1664525, semilla) + 1013904223) >>> 0
    return semilla / 2 ** 32
  }
  const dificultades = ['facil', 'normal', 'dificil']
  const jugadores = dificultades.map(dificultad => ({ id: dificultad, cpu: true }))
  const rondas = []
  for (let partida = 0; partida < 10; partida++) {
    const { tele, tick, pulsar, turnoCpu, registro } = preparar(jugadores, {}, aleatorio)
    let ultimaRonda = 0
    for (let ahora = 0; ahora <= 60000 && !registro.terminado; ahora += 10) {
      tick(ahora)
      for (const dificultad of dificultades) {
        const accion = turnoCpu(dificultad, dificultad)
        if (!accion) continue
        assert.deepEqual(accion, { tipo: 'pulsar' })
        assert.equal(turnoCpu(dificultad, dificultad), null)
        pulsar(dificultad)
      }
      const estado = tele()
      if (estado.luz !== 'resultados' || estado.ronda === ultimaRonda) continue
      ultimaRonda = estado.ronda
      rondas.push(estado.resultados)
    }
    assert.equal(registro.terminado, true)
  }
  assert.equal(rondas.length, 50)
  const verificar = (id, minimo, maximo) => {
    const resultados = rondas.flat().filter(({ jugadorId }) => jugadorId === id)
    const fallos = resultados.filter(({ enRojo }) => enRojo).length
    assert.equal(resultados.length, 50)
    for (const { ms, enRojo } of resultados) {
      if (!enRojo) assert.ok(ms >= minimo && ms <= maximo, `${id}: ${ms} ms`)
    }
    const media = resultados.reduce((total, { puntos }) => total + puntos, 0) / rondas.length
    return { fallos, media }
  }
  const facil = verificar('facil', 550, 800)
  const normal = verificar('normal', 350, 550)
  const dificil = verificar('dificil', 220, 380)
  assert.ok(facil.fallos > 0 && facil.fallos < 50)
  assert.equal(normal.fallos + dificil.fallos, 0)
  assert.ok(facil.media > 0 && facil.media < normal.media && normal.media < dificil.media)
})
