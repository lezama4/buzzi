import { test } from 'node:test'
import assert from 'node:assert/strict'
import CajaFuerte, { calor, diferencia } from './server.js'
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
  const juego = new CajaFuerte(ctx)
  juego.init()
  return {
    juego, registro,
    tele: () => juego.getHostState(),
    mando: id => juego.getPlayerState(id).mando,
    tick: t => { hora = t; juego.tick(t) },
    girar: (id, valor) => juego.onPlayerInput(id, { tipo: INPUT.GIRAR, valor }, hora),
    abrir: id => juego.onPlayerInput(id, { tipo: INPUT.ACCION }, hora),
    secreto: id => juego.cerraduras.get(id).secreto,
    ponerRueda: (id, numero) => { juego.cerraduras.get(id).rueda = numero },
  }
}

test('la rueda es circular: diferencia con signo y niveles de calor', () => {
  assert.equal(diferencia(98, 2), 4)
  assert.equal(diferencia(2, 98), -4)
  assert.equal(diferencia(10, 10), 0)
  assert.deepEqual([0, 1, 4, 10, 25, 26, 50].map(calor), [4, 4, 3, 2, 1, 0, 0])
})

test('cada jugador tiene su secreto y el mando gira con botón Abrir; el secreto no sale hasta la revelación', () => {
  const { tele, mando, secreto } = preparar()
  assert.deepEqual(mando('a'), { modo: MANDO.INCLINAR, eje: 'girar', boton: '¡Abrir!', texto: mando('a').texto })
  assert.ok(tele().jugadores.every(jugador => !('secreto' in jugador)))
  assert.ok(secreto('a') >= 0 && secreto('a') < 100)
})

test('girar mueve la rueda a ~25 números por segundo y da la vuelta', () => {
  const { juego, tick, girar } = preparar()
  juego.cerraduras.get('a').rueda = 90
  girar('a', 1)
  tick(0)
  for (let t = 100; t <= 1000; t += 100) tick(t)
  assert.ok(Math.abs(diferencia(90, juego.cerraduras.get('a').rueda) - 25) < 0.01)
  girar('a', 5) // se recorta a 1
  assert.equal(juego.cerraduras.get('a').giro, 1)
})

test('vibra una vez al pasar por el número y solo en móviles', () => {
  const { juego, tick, girar, registro, secreto, ponerRueda } = preparar([{ id: 'a' }, { id: 'c', cpu: true }])
  ponerRueda('a', (secreto('a') + 90) % 100)
  tick(0)
  girar('a', 1)
  for (let t = 100; t <= 1200; t += 100) tick(t)
  const vibraciones = registro.eventosJugador.filter(({ tipo }) => tipo === 'vibrar')
  assert.equal(vibraciones.length, 1)
  assert.ok(vibraciones[0].datos.ms <= 40)
  juego.cerraduras.get('c').giro = 1
  assert.equal(juego.cerraduras.get('c').cerca, false)
})

test('abrir: acierta cerca del número, puntúa por orden; fallar bloquea 1,5 s', () => {
  const { tele, tick, abrir, ponerRueda, secreto, registro, mando } = preparar()
  tick(0)
  ponerRueda('a', (secreto('a') + 20) % 100)
  abrir('a')
  assert.equal(registro.puntos.length, 0)
  assert.match(mando('a').texto, /No era/)
  ponerRueda('a', secreto('a'))
  abrir('a') // sigue bloqueada
  assert.equal(tele().jugadores[0].abierta, false)
  tick(1500)
  abrir('a')
  assert.equal(tele().jugadores[0].abierta, true)
  ponerRueda('b', (secreto('b') + 1) % 100)
  abrir('b')
  assert.deepEqual(registro.puntos.map(({ jugadorId, puntos }) => [jugadorId, puntos]), [['a', 100], ['b', 70]])
  assert.equal(mando('a').hecho, true)
})

test('juega tres cajas, revela los secretos al cerrar cada una y termina', () => {
  const { tele, tick, abrir, ponerRueda, secreto, registro } = preparar()
  let t = 0
  tick(t)
  for (let caja = 1; caja <= 3; caja++) {
    assert.equal(tele().caja, caja)
    assert.equal(tele().fase, 'jugando')
    ponerRueda('a', secreto('a'))
    abrir('a')
    t += 20000
    tick(t)
    assert.equal(tele().fase, 'revela')
    assert.ok(tele().jugadores.every(jugador => Number.isInteger(jugador.secreto)))
    t += 3500
    tick(t)
  }
  assert.equal(registro.terminado, true)
  assert.equal(registro.puntos.length, 3)
})

test('una caja se cierra antes si todos los conectados abrieron', () => {
  const { tele, tick, abrir, ponerRueda, secreto } = preparar()
  tick(0)
  for (const id of ['a', 'b']) {
    ponerRueda(id, secreto(id))
    abrir(id)
  }
  tick(100)
  assert.equal(tele().fase, 'revela')
})

test('en prueba hay una caja y no puntúa', () => {
  const { tele, tick, abrir, ponerRueda, secreto, registro } = preparar(undefined, { prueba: true })
  tick(0)
  ponerRueda('a', secreto('a'))
  abrir('a')
  assert.equal(tele().totalCajas, 1)
  assert.equal(tele().jugadores[0].puntos, 0)
  assert.equal(registro.puntos[0].puntos, 0)
})

test('las CPU abren la caja y la difícil es más rápida que la fácil (media de 10 partidas)', () => {
  const aleatorio = sembrar(11)
  const niveles = ['facil', 'normal', 'dificil']
  const media = { facil: 0, normal: 0, dificil: 0 }
  for (let partida = 0; partida < 10; partida++) {
    const { juego, tick, tele } = preparar(niveles.map(id => ({ id, cpu: true })), { prueba: true }, aleatorio)
    const abierta = {}
    for (let t = 0; t <= 20000; t += 100) {
      tick(t)
      for (const id of niveles) {
        const accion = juego.turnoCpu(id, id)
        if (accion) juego.onPlayerInput(id, accion, t)
        if (juego.cerraduras.get(id).abierta) abierta[id] ??= t
      }
    }
    for (const id of niveles) {
      assert.ok(abierta[id] !== undefined, id + ' debe abrir')
      media[id] += abierta[id] / 10
    }
    assert.ok(tele().jugadores.every(jugador => jugador.abierta))
  }
  assert.ok(media.dificil < media.normal && media.normal < media.facil, JSON.stringify(media))
})
