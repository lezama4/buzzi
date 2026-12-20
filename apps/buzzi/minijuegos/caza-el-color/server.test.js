import { test } from 'node:test'
import assert from 'node:assert/strict'
import CazaElColor, { COLORES, colorDesdeTono, parecido, tonoDeColor } from './server.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { normalizarAccion } from '../../../../core/entrada/acciones.js'
import { crearCtxFalso } from '../../../../test/ayudas/ctx-falso.js'

function sembrar(semilla) {
  return () => {
    semilla = (Math.imul(1664525, semilla) + 1013904223) >>> 0
    return semilla / 2 ** 32
  }
}

function preparar(jugadores = [{ id: 'a' }, { id: 'b' }, { id: 'c' }], opciones = {}, aleatorio = sembrar(9)) {
  let hora = 0
  const { ctx, registro } = crearCtxFalso({
    jugadores: jugadores.map(jugador => ({ puntos: 0, conectado: true, ...jugador })),
    opciones, ahora: () => hora, aleatorio,
  })
  const juego = new CazaElColor(ctx)
  juego.init()
  return {
    juego, registro,
    tele: () => juego.getHostState(),
    mando: id => juego.getPlayerState(id).mando,
    tick: t => { hora = t; juego.tick(t) },
    foto: (id, color) => juego.onPlayerInput(id, normalizarAccion({ tipo: INPUT.ELEGIR, valor: color })),
    tono: (id, valor) => juego.onPlayerInput(id, normalizarAccion({ tipo: INPUT.VOTO, valor })),
  }
}

test('el parecido mira el tono y castiga los colores apagados u oscuros', () => {
  assert.equal(parecido(0xff0000, 0), 100)
  assert.equal(parecido(0xff0000, 120), 0)
  // El rojo está a los dos lados de la rueda: 350° está a 10° de 0°.
  assert.equal(parecido(colorDesdeTono(350, 1, 1), 0), 83)
  assert.equal(parecido(0x808080, 0), 0)
  assert.equal(parecido(0xffffff, 55), 0)
  assert.ok(parecido(0x200000, 0) < 40)
  assert.ok(Math.abs(tonoDeColor(colorDesdeTono(220)).tono - 220) < 1)
})

test('el mando ofrece cuatro tonos y avisa de que se puede usar la cámara', () => {
  const { mando, tele, juego } = preparar()
  const actual = mando('a')
  assert.deepEqual([actual.modo, actual.camara, actual.opciones.length], [MANDO.VOTAR, true, 4])
  assert.ok(actual.titulo.endsWith(tele().pedido.nombre.toUpperCase()))
  assert.equal(tele().tonos.length, 4)
  // El mejor tono se queda en el 75 %: una buena foto puede ganarle.
  assert.deepEqual(juego.tonos.map(color => parecido(color, juego.color.tono)).sort((a, b) => b - a), [75, 55, 35, 15])
})

test('puntúa el parecido, da 10 más al mejor y no enseña los colores hasta el final de la ronda', () => {
  const partida = preparar()
  const { tono } = partida.juego.color
  const mejorTono = partida.juego.tonos.findIndex(color => parecido(color, tono) === 75)
  partida.foto('a', colorDesdeTono(tono + 6, 0.9, 0.9)) // 90 %
  partida.tono('b', mejorTono)
  assert.equal(partida.tele().resultados.length, 0)
  assert.deepEqual(partida.tele().jugadores.map(({ listo }) => listo), [true, true, false])
  assert.deepEqual([partida.mando('a').modo, partida.mando('a').hecho], [MANDO.ESPERA, true])
  // Solo vale la primera respuesta.
  partida.foto('a', 0)
  partida.tick(28000)
  const [a, b, c] = partida.tele().resultados
  assert.deepEqual([a.jugadorId, a.pct, a.foto, a.mejor, a.puntos], ['a', 90, true, true, 37])
  assert.deepEqual([b.jugadorId, b.pct, b.foto, b.mejor, b.puntos], ['b', 75, false, false, 23])
  assert.deepEqual([c.jugadorId, c.color, c.puntos], ['c', null, 0])
  assert.deepEqual(partida.registro.presentador, [{ tipo: 'acierto-espectacular', opciones: { jugadorId: 'a' } }])
})

test('rechaza colores y tonos fuera de rango o con forma rara', () => {
  const partida = preparar()
  partida.juego.onPlayerInput('a', { tipo: INPUT.ELEGIR, valor: 0x1000000 })
  partida.juego.onPlayerInput('a', { tipo: INPUT.ELEGIR, valor: -1 })
  partida.juego.onPlayerInput('a', { tipo: INPUT.ELEGIR, valor: 'rojo' })
  partida.juego.onPlayerInput('a', { tipo: INPUT.ELEGIR, valor: 1.5 })
  partida.juego.onPlayerInput('a', { tipo: INPUT.VOTO, valor: 4 })
  partida.juego.onPlayerInput('a', { tipo: INPUT.PULSAR })
  partida.juego.onPlayerInput('nadie', { tipo: INPUT.VOTO, valor: 0 })
  partida.juego.onPlayerInput('a', undefined)
  assert.equal(partida.juego.respuestas.size, 0)
})

test('cuando contestan todos no espera; son 3 colores distintos y termina', () => {
  const partida = preparar([{ id: 'a' }, { id: 'b' }])
  const pedidos = []
  let t = 0
  for (let ronda = 1; ronda <= 3; ronda++) {
    pedidos.push(partida.tele().pedido.nombre)
    partida.tono('a', 0)
    partida.tono('b', 1)
    partida.tick(t += 100)
    assert.equal(partida.tele().fase, 'resultado')
    partida.tick(t += 6000)
  }
  assert.equal(new Set(pedidos).size, 3)
  assert.ok(pedidos.every(nombre => COLORES.some(color => color.nombre === nombre)))
  assert.equal(partida.tele().fase, 'final')
  partida.tick(t += 4000)
  assert.equal(partida.registro.terminado, true)
})

test('las CPU contestan solas con un color vivo; en prueba hay un solo color y no puntúa', () => {
  const partida = preparar([{ id: 'x', cpu: true }, { id: 'y', cpu: true }], { prueba: true })
  for (let t = 0; t <= 30000 && !partida.registro.terminado; t += 100) {
    partida.tick(t)
    for (const id of ['x', 'y']) {
      const accion = normalizarAccion(partida.juego.turnoCpu(id, 'dificil'))
      if (accion) partida.juego.onPlayerInput(id, accion, t)
    }
    if (partida.tele().fase === 'resultado') {
      assert.ok(partida.tele().resultados.every(({ pct, foto }) => foto && pct >= 60), JSON.stringify(partida.tele().resultados))
    }
  }
  assert.equal(partida.registro.terminado, true)
  assert.ok(partida.registro.puntos.every(({ puntos }) => puntos === 0))
})
