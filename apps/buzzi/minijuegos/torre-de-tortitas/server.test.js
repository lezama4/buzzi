import { test } from 'node:test'
import assert from 'node:assert/strict'
import TorreDeTortitas, { ANCHO, PERFECTA, RETRASO_MS, TORTITAS, posicion } from './server.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { crearCtxFalso } from '../../../../test/ayudas/ctx-falso.js'

function sembrar(semilla) {
  return () => {
    semilla = (Math.imul(1664525, semilla) + 1013904223) >>> 0
    return semilla / 2 ** 32
  }
}

function preparar(jugadores = [{ id: 'a' }, { id: 'b' }], opciones = {}) {
  let hora = 0
  const { ctx, registro } = crearCtxFalso({
    jugadores: jugadores.map(jugador => ({ puntos: 0, conectado: true, ...jugador })),
    opciones, ahora: () => hora, aleatorio: sembrar(3),
  })
  const juego = new TorreDeTortitas(ctx)
  juego.init()
  const partida = {
    juego, registro,
    tele: () => juego.getHostState(),
    mando: id => juego.getPlayerState(id).mando,
    tick: t => { hora = t; juego.tick(t) },
    pulsar: (id, t) => juego.onPlayerInput(id, { tipo: INPUT.PULSAR }, t),
    // Primer instante (de 10 en 10 ms) en que la tortita de `id` está a menos de `margen` de `destino`.
    cuando(id, destino, margen, desde) {
      const jugador = juego.jugadores.get(id)
      for (let t = Math.max(desde, jugador.desde + 250); t < desde + 8000; t += 10) {
        const x = juego.enElAire(jugador, t)
        if (x !== null && Math.abs(x - destino) <= margen) return t
      }
      throw new Error('la tortita no pasa por ahí')
    },
  }
  return partida
}

test('la tortita va de un lado al otro y vuelve', () => {
  assert.equal(posicion(0, 0, 2000, -1), -1)
  assert.equal(posicion(500, 0, 2000, -1), 0)
  assert.equal(posicion(1000, 0, 2000, -1), 1)
  assert.equal(posicion(1500, 0, 2000, -1), 0)
  assert.equal(posicion(2000, 0, 2000, 1), 1)
  assert.equal(posicion(1000, 0, 2000, 1), -1)
})

test('antes de empezar se espera; luego cada uno tiene su tortita y un botón para soltarla', () => {
  const partida = preparar()
  assert.equal(partida.mando('a').modo, MANDO.ESPERA)
  assert.equal(partida.tele().jugadores[0].x, null)
  partida.pulsar('a', 500)
  partida.tick(2500)
  assert.equal(partida.mando('a').modo, MANDO.PULSADOR)
  assert.equal(partida.mando('a').titulo, 'Tortita 1 de ' + TORTITAS)
  const [a, b] = partida.tele().jugadores
  assert.equal(Math.abs(a.x), 1)
  assert.equal(a.x, -b.x, 'salen por lados distintos')
  assert.equal(a.sueltas, 0)
})

test('centrada es perfecta, ladeada vale menos y lejos cae al suelo; se mira lo que vio el jugador', () => {
  const partida = preparar()
  partida.tick(2500)
  // El toque llega RETRASO_MS después de lo que el jugador veía en la tele.
  let t = partida.cuando('a', 0, 0.02, 2500) + RETRASO_MS
  partida.pulsar('a', t)
  let [a] = partida.tele().jugadores
  assert.deepEqual([a.ultima.resultado, a.ultima.puntos, a.torre.length, a.sueltas], ['perfecta', 15, 1, 1])
  assert.ok(Math.abs(a.torre[0]) <= PERFECTA)
  // Entre tortita y tortita no hay nada que soltar.
  assert.equal(a.x, null)
  partida.pulsar('a', t + 100)
  assert.equal(partida.tele().jugadores[0].sueltas, 1)

  const cima = a.torre[0]
  t = partida.cuando('a', cima + 0.4, 0.02, t + 900) + RETRASO_MS
  partida.pulsar('a', t)
  a = partida.tele().jugadores[0]
  assert.equal(a.ultima.resultado, 'bien')
  assert.ok(a.ultima.puntos >= 3 && a.ultima.puntos < 12)
  assert.equal(a.torre.length, 2)

  // La cima es ahora la segunda tortita: a más de ANCHO de ella, al suelo.
  t = partida.cuando('a', a.torre[1] - ANCHO - 0.2, 0.02, t + 900) + RETRASO_MS
  partida.pulsar('a', t)
  a = partida.tele().jugadores[0]
  assert.deepEqual([a.ultima.resultado, a.ultima.puntos, a.torre.length, a.caidas, a.sueltas], ['caida', 0, 2, 1, 3])
  assert.deepEqual(partida.registro.puntos.map(({ jugadorId }) => jugadorId), ['a', 'a'])
})

test('ignora entradas que no son el botón o de quien no juega', () => {
  const partida = preparar()
  partida.tick(2500)
  partida.tick(3500)
  partida.juego.onPlayerInput('a', { tipo: INPUT.COLOR, valor: 1 }, 3500)
  partida.juego.onPlayerInput('a', { tipo: INPUT.PULSAR }, NaN)
  partida.juego.onPlayerInput('nadie', { tipo: INPUT.PULSAR }, 3500)
  partida.juego.onPlayerInput('a', undefined, 3500)
  assert.equal(partida.tele().jugadores[0].sueltas, 0)
})

test('si nadie suelta, las tortitas caen solas (antes las de quien se ha ido) y la partida termina', () => {
  const partida = preparar([{ id: 'a' }, { id: 'b', conectado: false }])
  let t = 0
  let finB = 0
  for (; t <= 200000 && !partida.registro.terminado; t += 100) {
    partida.tick(t)
    if (!finB && partida.tele().jugadores[1].sueltas === TORTITAS) finB = t
  }
  assert.equal(partida.registro.terminado, true)
  assert.ok(finB < 2500 + TORTITAS * 2500, 'a quien no está no se le espera')
  assert.ok(t < 2500 + TORTITAS * 8000 + 6000)
  const [a] = partida.juego.getHostState().jugadores
  assert.equal(a.sueltas, TORTITAS)
  assert.equal(a.torre.length + a.caidas, TORTITAS)
})

test('las CPU sueltan solas, la difícil más centrada; en prueba son 3 tortitas sin puntos', () => {
  const jugar = (opciones = {}) => {
    const partida = preparar([{ id: 'x', cpu: true, dificultad: 'dificil' }, { id: 'y', cpu: true, dificultad: 'facil' }], opciones)
    for (let t = 0; t <= 200000 && !partida.registro.terminado; t += 100) {
      partida.tick(t)
      for (const id of ['x', 'y']) {
        const accion = partida.juego.turnoCpu(id)
        if (accion) partida.juego.onPlayerInput(id, accion, t)
      }
    }
    assert.equal(partida.registro.terminado, true)
    return partida
  }
  const partida = jugar()
  const total = id => partida.registro.puntos.filter(({ jugadorId }) => jugadorId === id).reduce((suma, { puntos }) => suma + puntos, 0)
  assert.ok(total('x') > total('y'))
  assert.ok(total('y') > 0)
  assert.equal(partida.registro.presentador.at(-1).tipo, 'acierto-espectacular')

  const prueba = jugar({ prueba: true })
  assert.equal(prueba.juego.getHostState().tortitas, 3)
  assert.ok(prueba.registro.puntos.every(({ puntos }) => puntos === 0))
})
