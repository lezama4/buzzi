import { test } from 'node:test'
import assert from 'node:assert/strict'
import PulsoFirme, { HOLGURA, alturaCable, generarCable } from './server.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { crearCtxFalso } from '../../../../test/ayudas/ctx-falso.js'

function sembrar(semilla) {
  return () => {
    semilla = (Math.imul(1664525, semilla) + 1013904223) >>> 0
    return semilla / 2 ** 32
  }
}

function preparar(jugadores = [{ id: 'a' }, { id: 'b' }], opciones = {}, aleatorio = sembrar(5)) {
  let hora = 0
  const { ctx, registro } = crearCtxFalso({
    jugadores: jugadores.map(jugador => ({ puntos: 0, conectado: true, ...jugador })),
    opciones, ahora: () => hora, aleatorio,
  })
  const juego = new PulsoFirme(ctx)
  juego.init()
  return {
    juego, registro, ctx,
    tele: () => juego.getHostState(),
    mando: id => juego.getPlayerState(id).mando,
    tick: t => { hora = t; juego.tick(t) },
  }
}

// Juega con la CPU indicada para cada jugador hasta que el minijuego termina.
function jugar(partida, niveles) {
  for (let t = 0; t <= 80000 && !partida.registro.terminado; t += 100) {
    partida.tick(t)
    for (const [id, nivel] of Object.entries(niveles)) {
      const accion = partida.juego.turnoCpu(id, nivel)
      if (accion) partida.juego.onPlayerInput(id, accion, t)
    }
  }
}

test('el cable tiene 3 tramos, empieza plano, no se sale y cada tramo se retuerce más', () => {
  const { puntos } = generarCable(sembrar(1))
  assert.equal(puntos.length, 31)
  assert.deepEqual(puntos.slice(0, 2), [0, 0])
  assert.ok(puntos.every(y => Math.abs(y) <= 0.8))
  const salto = (desde, hasta = desde + 10) => Math.max(...puntos.slice(desde, hasta).map((y, i) => Math.abs(y - puntos[desde + i - 1])))
  // El redondeo a dos decimales puede añadir una centésima.
  assert.ok(salto(2, 10) <= 0.21 && salto(10) <= 0.39 && salto(20, 31) <= 0.56)
  assert.ok(salto(20, 31) > salto(2, 10))
  assert.notDeepEqual(generarCable(sembrar(2)).puntos, puntos)
  assert.ok(Math.abs(alturaCable([0, 1], 0.5) - 0.5) < 1e-9)
})

test('pide un cable sin repetir con ctx.recorrido y el mando solo usa subir y bajar', () => {
  let pedidos = 0
  const { ctx } = crearCtxFalso({ jugadores: [{ id: 'a' }, { id: 'b' }], aleatorio: sembrar(1) })
  ctx.recorrido = crear => { pedidos++; return crear() }
  const juego = new PulsoFirme(ctx)
  juego.init()
  assert.equal(pedidos, 1)
  const { mando } = juego.getPlayerState('a')
  assert.deepEqual([mando.modo, mando.eje, mando.vertical], [MANDO.INCLINAR, 'mover', true])
})

test('tocar el cable da chispa, vibra 30 ms, para el aro 1 s y nadie queda fuera', () => {
  const { juego, tele, tick, registro } = preparar()
  tick(2000)
  juego.onPlayerInput('a', { tipo: INPUT.MOVER, x: 0, y: 1 }, 2000)
  let toque = -1
  for (let t = 2100; t <= 6000 && toque < 0; t += 100) {
    tick(t)
    if (tele().aros[0].chispa) toque = t
  }
  assert.ok(toque > 0, 'bajando sin parar acaba tocando')
  assert.deepEqual(registro.eventosJugador, [{ jugadorId: 'a', tipo: 'vibrar', datos: { ms: 30 } }])
  const parado = tele().aros[0].x
  juego.onPlayerInput('a', { tipo: INPUT.MOVER, x: 0, y: 0 }, toque)
  tick(toque + 900)
  assert.equal(tele().aros[0].x, parado)
  tick(toque + 1100)
  const aro = juego.aros.get('a')
  assert.ok(aro.x > parado)
  assert.ok(Math.abs(aro.y - alturaCable(juego.cable, aro.x)) < HOLGURA, 'vuelve centrado en el cable')
  assert.equal(tele().aros[0].toques, 1)
})

test('gana quien llega antes: puntos por puesto, extra sin tocar y 10 a quien no llega', () => {
  const partida = preparar([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
  // "c" baja sin parar: no llegará. "a" y "b" siguen el cable.
  partida.tick(0)
  partida.juego.onPlayerInput('c', { tipo: INPUT.MOVER, x: 0, y: 1 }, 0)
  jugar(partida, { a: 'dificil', b: 'facil' })
  const [primero, segundo, tercero] = partida.tele().resultados
  assert.deepEqual([primero.jugadorId, segundo.jugadorId, tercero.jugadorId], ['a', 'b', 'c'])
  assert.equal(primero.puntos, primero.limpio ? 120 : 100)
  assert.equal(segundo.puntos, segundo.limpio ? 90 : 70)
  assert.ok(segundo.toques > primero.toques)
  assert.deepEqual([tercero.puesto, tercero.tiempo, tercero.puntos], [0, null, 10])
  assert.equal(partida.registro.terminado, true)
})

test('las CPU quedan ordenadas por dificultad (media de 10 partidas sembradas)', () => {
  const aleatorio = sembrar(7)
  const niveles = { facil: 'facil', normal: 'normal', dificil: 'dificil' }
  const toques = { facil: 0, normal: 0, dificil: 0 }
  for (let partida = 0; partida < 10; partida++) {
    const mesa = preparar(Object.keys(niveles).map(id => ({ id, cpu: true })), {}, aleatorio)
    jugar(mesa, niveles)
    for (const { jugadorId, toques: suyos, puesto } of mesa.tele().resultados) {
      assert.ok(puesto > 0, 'todas las CPU llegan')
      toques[jugadorId] += suyos / 10
    }
  }
  assert.ok(toques.facil > toques.normal && toques.normal > toques.dificil, JSON.stringify(toques))
  assert.ok(toques.facil < 15)
})

test('ignora entradas que no son MOVER o no son números y recorta el rango', () => {
  const { juego } = preparar()
  juego.onPlayerInput('a', { tipo: INPUT.ACCION }, 0)
  juego.onPlayerInput('a', { tipo: INPUT.MOVER, x: 0, y: NaN }, 0)
  juego.onPlayerInput('nadie', { tipo: INPUT.MOVER, x: 0, y: 1 }, 0)
  assert.equal(juego.aros.get('a').iy, 0)
  juego.onPlayerInput('a', { tipo: INPUT.MOVER, x: 0, y: -7 }, 0)
  assert.equal(juego.aros.get('a').iy, -1)
})

test('en prueba el cable tiene un solo tramo y no puntúa', () => {
  const partida = preparar(undefined, { prueba: true })
  assert.equal(partida.tele().cable.length, 11)
  jugar(partida, { a: 'normal', b: 'normal' })
  assert.equal(partida.registro.terminado, true)
  assert.ok(partida.registro.puntos.every(({ puntos }) => puntos === 0))
})
