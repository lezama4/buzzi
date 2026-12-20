import { test } from 'node:test'
import assert from 'node:assert/strict'
import PonloAsi, { POSTURAS } from './server.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { crearCtxFalso } from '../../../../test/ayudas/ctx-falso.js'

function sembrar(semilla) {
  return () => {
    semilla = (Math.imul(1664525, semilla) + 1013904223) >>> 0
    return semilla / 2 ** 32
  }
}

function preparar(jugadores = [{ id: 'a' }, { id: 'b' }, { id: 'c' }], opciones = {}, aleatorio = sembrar(4)) {
  let hora = 0
  const { ctx, registro } = crearCtxFalso({
    jugadores: jugadores.map(jugador => ({ puntos: 0, conectado: true, ...jugador })),
    opciones, ahora: () => hora, aleatorio,
  })
  const juego = new PonloAsi(ctx)
  juego.init()
  const partida = {
    juego, registro,
    tele: () => juego.getHostState(),
    mando: id => juego.getPlayerState(id).mando,
    tick: t => { hora = t; juego.tick(t) },
    // Avanza hasta que sale la postura y devuelve la hora.
    revelar(desde) {
      let t = desde
      while (juego.fase !== 'postura') partida.tick(t += 100)
      return t
    },
    // El botón de color que lleva esa postura.
    poner: (id, postura, t) => juego.onPlayerInput(id, { tipo: INPUT.COLOR, valor: juego.orden.indexOf(postura) }, t),
  }
  return partida
}

test('el mando ofrece las cuatro posturas en los botones de colores, barajadas una vez', () => {
  const partida = preparar()
  assert.equal(partida.mando('a').modo, MANDO.ESPERA)
  assert.equal(partida.tele().objetivo, null)
  partida.revelar(0)
  const mando = partida.mando('a')
  assert.equal(mando.modo, MANDO.COLORES)
  assert.deepEqual([...mando.orden].sort(), [0, 1, 2, 3])
  assert.deepEqual(mando.etiquetas, mando.orden.map(postura => POSTURAS[postura]))
  assert.ok(mando.texto.endsWith(POSTURAS[partida.tele().objetivo]))
})

test('hay que mantener la postura medio segundo; gana más quien llega antes', () => {
  const partida = preparar()
  const t = partida.revelar(0)
  const objetivo = partida.tele().objetivo
  const otra = (objetivo + 1) % 4
  partida.poner('b', objetivo, t + 300)
  partida.poner('a', objetivo, t + 600)
  // "c" pasa por la postura buena pero se va antes de medio segundo: no cuenta.
  partida.poner('c', objetivo, t + 100)
  partida.poner('c', otra, t + 400)
  partida.tick(t + 700)
  assert.deepEqual(partida.tele().jugadores.map(({ puesto }) => puesto), [0, 0, 0])
  partida.tick(t + 800)
  partida.tick(t + 1100)
  const [a, b, c] = partida.tele().jugadores
  assert.deepEqual([a.puesto, a.puntosRonda, b.puesto, b.puntosRonda, c.puesto], [2, 12, 1, 15, 0])
  assert.equal(c.postura, otra)
  assert.deepEqual([partida.mando('b').modo, partida.mando('b').hecho], [MANDO.ESPERA, true])
  assert.deepEqual(partida.registro.eventosJugador.map(({ jugadorId, datos }) => [jugadorId, datos.ms]), [['b', 30], ['a', 30]])
  assert.equal(partida.tele().fase, 'postura')
  // Repetir el mismo botón no reinicia la espera; cuando llegan todos se cierra la ronda.
  partida.poner('c', objetivo, t + 1200)
  partida.poner('c', objetivo, t + 1600)
  partida.tick(t + 1700)
  assert.equal(partida.tele().jugadores[2].puesto, 3)
  assert.equal(partida.tele().fase, 'resultado')
})

test('quien ya estaba en la postura al salir cuenta desde que sale', () => {
  const partida = preparar()
  // Antes de saber la postura, "a" deja el móvil en cada una hasta acertar la que saldrá.
  const siguiente = partida.juego.siguiente
  partida.poner('a', siguiente, 100)
  const t = partida.revelar(100)
  partida.tick(t + 400)
  assert.equal(partida.tele().jugadores[0].puesto, 0)
  partida.tick(t + 500)
  assert.equal(partida.tele().jugadores[0].puesto, 1)
})

test('nunca repite postura dos veces seguidas, son 8 rondas y termina con el presentador', () => {
  const partida = preparar()
  const vistas = []
  let t = 0
  while (!partida.registro.terminado && t < 200000) {
    t = partida.juego.fase === 'final' ? t + 100 : partida.revelar(t)
    if (partida.juego.fase === 'postura') {
      vistas.push(partida.tele().objetivo)
      partida.poner('a', partida.tele().objetivo, t)
    }
    while (partida.juego.fase === 'postura' || partida.juego.fase === 'resultado') partida.tick(t += 100)
    partida.tick(t)
  }
  assert.equal(vistas.length, 8)
  assert.ok(vistas.every((postura, i) => postura !== vistas[i - 1]))
  assert.equal(partida.registro.terminado, true)
  assert.equal(partida.registro.puntos.filter(({ jugadorId }) => jugadorId === 'a').length, 8)
  assert.deepEqual(partida.registro.presentador.at(-1), { tipo: 'acierto-espectacular', opciones: { jugadorId: 'a' } })
  // Nadie más colocó el móvil: 5 s por postura sin quedarse colgado.
  assert.ok(t < 8 * (3000 + 5000 + 1800) + 5000 + 1000)
})

test('ignora entradas que no son un color válido o de quien no juega', () => {
  const partida = preparar()
  partida.juego.onPlayerInput('a', { tipo: INPUT.COLOR, valor: 9 }, 0)
  partida.juego.onPlayerInput('a', { tipo: INPUT.PULSAR }, 0)
  partida.juego.onPlayerInput('nadie', { tipo: INPUT.COLOR, valor: 1 }, 0)
  partida.juego.onPlayerInput('a', undefined, 0)
  assert.equal(partida.tele().jugadores[0].postura, null)
})

test('las CPU colocan el móvil solas, la difícil antes que la fácil; en prueba son 2 rondas sin puntos', () => {
  const partida = preparar([{ id: 'x', cpu: true, dificultad: 'dificil' }, { id: 'y', cpu: true, dificultad: 'facil' }], { prueba: true })
  let primerosDificil = 0
  let rondas = 0
  let contada = 0
  for (let t = 0; t <= 60000 && !partida.registro.terminado; t += 100) {
    partida.tick(t)
    for (const id of ['x', 'y']) {
      const accion = partida.juego.turnoCpu(id)
      if (accion) partida.juego.onPlayerInput(id, accion, t)
    }
    const estado = partida.tele()
    if (estado.fase === 'resultado' && contada !== estado.ronda) {
      contada = estado.ronda
      rondas++
      assert.ok(estado.jugadores.every(({ puesto }) => puesto > 0), 'las dos CPU llegan')
      if (estado.jugadores[0].puesto === 1) primerosDificil++
    }
  }
  assert.equal(rondas, 2)
  assert.ok(primerosDificil >= 1)
  assert.equal(partida.registro.terminado, true)
  assert.ok(partida.registro.puntos.every(({ puntos }) => puntos === 0))
})
