import { test } from 'node:test'
import assert from 'node:assert/strict'
import Equilibrio from './server.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { crearCtxFalso } from '../../../../test/ayudas/ctx-falso.js'

function sembrar(semilla) {
  return () => {
    semilla = (Math.imul(1664525, semilla) + 1013904223) >>> 0
    return semilla / 2 ** 32
  }
}

function preparar(jugadores = [{ id: 'a' }, { id: 'b' }], opciones = {}, aleatorio = () => 0.3) {
  let hora = 0
  const { ctx, registro } = crearCtxFalso({
    jugadores: jugadores.map(jugador => ({ puntos: 0, conectado: true, ...jugador })),
    opciones, ahora: () => hora, aleatorio,
  })
  const juego = new Equilibrio(ctx)
  juego.init()
  return {
    juego, registro,
    tele: () => juego.getHostState(),
    mando: id => juego.getPlayerState(id).mando,
    tick: t => { hora = t; juego.tick(t) },
    mover: (id, x, y) => juego.onPlayerInput(id, { tipo: INPUT.MOVER, x, y }, hora),
  }
}

test('prepara 2 s, juega 30 s y el mando pide inclinar con el eje mover', () => {
  const { tele, mando, tick } = preparar()
  assert.equal(tele().fase, 'preparacion')
  assert.equal(mando('a').modo, MANDO.INCLINAR)
  assert.equal(mando('a').eje, 'mover')
  tick(2000)
  assert.equal(tele().fase, 'jugando')
  tick(31999)
  assert.equal(tele().fase, 'jugando')
  tick(32000)
  assert.equal(tele().fase, 'resultados')
  assert.equal(mando('a').modo, MANDO.ESPERA)
})

test('sin corregir, la bolita se cae y vuelve al centro a los 2 s', () => {
  const { tele, tick } = preparar()
  let caida = -1
  for (let t = 0; t <= 12000; t += 100) {
    tick(t)
    if (caida < 0 && tele().bandejas[0].caido) caida = t
    if (caida >= 0 && t === caida + 1900) assert.equal(tele().bandejas[0].caido, true)
    if (caida >= 0 && t === caida + 2100) assert.equal(tele().bandejas[0].caido, false)
  }
  assert.ok(caida > 0, 'debe caerse sola')
})

test('inclinar contra la deriva mantiene la bolita y puntúa; no corregir puntúa menos', () => {
  const { juego, tele, tick, registro } = preparar(undefined, {}, sembrar(3))
  for (let t = 0; t <= 32000; t += 100) {
    tick(t)
    const accion = juego.turnoCpu('a', 'dificil')
    if (accion) juego.onPlayerInput('a', accion, t)
  }
  const [primero, segundo] = tele().resultados
  assert.equal(primero.jugadorId, 'a')
  assert.ok(primero.segundos > segundo.segundos)
  assert.equal(primero.puntos, Math.round(primero.segundos * 3))
  assert.equal(registro.puntos.length, 2)
  tick(37000)
  assert.equal(registro.terminado, true)
})

test('las CPU quedan ordenadas por dificultad (media de 8 partidas sembradas)', () => {
  const aleatorio = sembrar(7)
  const niveles = ['facil', 'normal', 'dificil']
  const media = { facil: 0, normal: 0, dificil: 0 }
  for (let partida = 0; partida < 8; partida++) {
    const { juego, tick, tele } = preparar(niveles.map(id => ({ id, cpu: true })), {}, aleatorio)
    for (let t = 0; t <= 32000; t += 100) {
      tick(t)
      for (const id of niveles) {
        const accion = juego.turnoCpu(id, id)
        if (accion) juego.onPlayerInput(id, accion, t)
      }
    }
    for (const { jugadorId, segundos } of tele().resultados) media[jugadorId] += segundos / 8
  }
  assert.ok(media.facil > 3 && media.facil < media.normal && media.normal < media.dificil && media.dificil < 30)
})

test('ignora entradas que no son MOVER o no son números y recorta el rango', () => {
  const { juego, mover, tick } = preparar()
  tick(2000)
  juego.onPlayerInput('a', { tipo: INPUT.PULSAR }, 0)
  juego.onPlayerInput('a', { tipo: INPUT.MOVER, x: NaN, y: 0 }, 0)
  assert.equal(juego.bandejas.get('a').ix, 0)
  mover('a', 5, -5)
  assert.deepEqual([juego.bandejas.get('a').ix, juego.bandejas.get('a').iy], [1, -1])
})

test('en prueba dura 12 s y no puntúa', () => {
  const { tele, tick, registro } = preparar(undefined, { prueba: true })
  tick(2000)
  tick(14000)
  assert.equal(tele().fase, 'resultados')
  assert.ok(tele().resultados.every(({ puntos }) => puntos === 0))
  assert.ok(registro.puntos.every(({ puntos }) => puntos === 0))
})
