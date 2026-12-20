import { test } from 'node:test'
import assert from 'node:assert/strict'
import BrujulaDelTesoro, { ANCHO, PASO, RADIO_TESORO, calor, generarMapa } from './server.js'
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
  const juego = new BrujulaDelTesoro(ctx)
  juego.init()
  return {
    juego, registro,
    tele: () => juego.getHostState(),
    mando: id => juego.getPlayerState(id).mando,
    tick: t => { hora = t; juego.tick(t) },
    girar: (id, valor) => juego.onPlayerInput(id, { tipo: INPUT.GIRAR, valor }, hora),
    cavar: id => juego.onPlayerInput(id, { tipo: INPUT.ACCION }, hora),
  }
}

// Apunta la flecha de un explorador directamente a su tesoro (atajo de test).
function apuntar(juego, id) {
  const explorador = juego.exploradores.get(id)
  explorador.angulo = Math.atan2(explorador.tesoro.y - explorador.y, explorador.tesoro.x - explorador.x)
}

test('el mapa trae 3 islas con 5 tesoros dentro y salidas a la misma distancia', () => {
  const mapa = generarMapa(sembrar(3))
  assert.equal(mapa.islas.length, 3)
  for (const { puestos, decorados } of mapa.islas) {
    assert.equal(puestos.length, 5)
    assert.ok(decorados.length > 0)
    for (const { tesoro, salida } of puestos) {
      for (const { x, y } of [tesoro, salida]) assert.ok(x >= 0.08 && x <= ANCHO - 0.08 && y >= 0.08 && y <= 0.92)
      assert.ok(Math.abs(Math.hypot(tesoro.x - salida.x, tesoro.y - salida.y) - 0.55) < 0.02)
    }
  }
  assert.notDeepEqual(generarMapa(sembrar(4)), mapa)
})

test('pide un mapa sin repetir con ctx.recorrido y el mando gira y tiene botón ¡Cavar!', () => {
  let pedidos = 0
  const { ctx } = crearCtxFalso({ jugadores: [{ id: 'a' }, { id: 'b' }], aleatorio: sembrar(1) })
  ctx.recorrido = crear => { pedidos++; return crear() }
  const juego = new BrujulaDelTesoro(ctx)
  juego.init()
  assert.equal(pedidos, 1)
  const { mando } = juego.getPlayerState('a')
  assert.deepEqual([mando.modo, mando.eje, mando.boton], [MANDO.INCLINAR, 'girar', '¡Cavar!'])
})

test('girar mueve la flecha y cavar avanza un paso en esa dirección, con pausa entre paladas', () => {
  const { juego, tick, girar, cavar, tele, mando } = preparar()
  const explorador = juego.exploradores.get('a')
  const inicio = { x: explorador.x, y: explorador.y, angulo: explorador.angulo }
  girar('a', 1)
  tick(250)
  tick(500)
  assert.ok(Math.abs(explorador.angulo - inicio.angulo - 1.2) < 0.01)
  girar('a', 0)
  cavar('a')
  const avance = Math.hypot(explorador.x - inicio.x, explorador.y - inicio.y)
  assert.ok(avance > 0 && avance <= PASO + 1e-9)
  const trasUna = { x: explorador.x, y: explorador.y }
  cavar('a')
  assert.deepEqual({ x: explorador.x, y: explorador.y }, trasUna, 'la segunda palada seguida no cuenta')
  tick(1100)
  cavar('a')
  assert.notDeepEqual({ x: explorador.x, y: explorador.y }, trasUna)
  assert.equal(tele().jugadores[0].hoyos.length, 2)
  assert.equal(tele().jugadores[0].cofre, undefined, 'la tele no sabe dónde está el tesoro')
  assert.match(mando('a').texto, /Te acercas|Te alejas/)
})

test('frío y caliente según la distancia', () => {
  assert.deepEqual([0.8, 0.6, 0.4, 0.25, 0.15].map(calor), [0, 1, 2, 3, 4])
})

test('cavar encima encuentra el tesoro: puntos por puesto, vibración y cofre a la vista', () => {
  const { juego, tick, cavar, tele, mando, registro } = preparar()
  let t = 0
  for (const id of ['b', 'a']) {
    while (!juego.exploradores.get(id).encontrado) {
      apuntar(juego, id)
      cavar(id)
      t += 600
      tick(t)
      assert.ok(t < 20000)
    }
  }
  const [a, b] = tele().jugadores
  assert.deepEqual([b.puesto, b.puntos, a.puesto, a.puntos], [1, 100, 2, 70])
  assert.ok(Math.hypot(a.cofre.x - a.x, a.cofre.y - a.y) <= RADIO_TESORO)
  assert.equal(mando('a').modo, MANDO.ESPERA)
  assert.deepEqual(registro.eventosJugador.map(({ jugadorId, datos }) => [jugadorId, datos.ms]), [['b', 30], ['a', 30]])
  // Con todos los tesoros encontrados se pasa a la revelación sin esperar al reloj.
  assert.equal(tele().fase, 'revela')
})

test('cuando el primero encuentra su tesoro, a los demás les quedan 20 s como mucho', () => {
  const { juego, tick, cavar, tele, mando } = preparar()
  let t = 0
  while (!juego.exploradores.get('b').encontrado) {
    apuntar(juego, 'b')
    cavar('b')
    t += 600
    tick(t)
  }
  assert.equal(mando('b').modo, MANDO.ESPERA)
  // La palada buena se dio en el instante del tick anterior.
  const hallazgo = t - 600
  tick(hallazgo + 19900)
  assert.equal(tele().fase, 'jugando')
  tick(hallazgo + 20000)
  assert.equal(tele().fase, 'revela', 'no se espera el plazo entero de 40 s')
})

test('3 tesoros por partida: sin cavar, cada uno acaba a los 40 s y luego termina', () => {
  const { tick, tele, registro } = preparar()
  tick(39900)
  assert.equal(tele().fase, 'jugando')
  tick(40000)
  assert.equal(tele().fase, 'revela')
  assert.ok(tele().jugadores.every(({ cofre }) => cofre), 'al revelar se enseñan los tesoros')
  tick(43500)
  assert.deepEqual([tele().tesoro, tele().fase], [2, 'jugando'])
  tick(83500)
  tick(87000)
  assert.equal(tele().tesoro, 3)
  tick(127000)
  tick(130500)
  assert.equal(registro.terminado, true)
  assert.equal(registro.puntos.length, 0)
})

test('las CPU encuentran su tesoro y quedan ordenadas por dificultad (10 partidas sembradas)', () => {
  const aleatorio = sembrar(7)
  const niveles = ['facil', 'normal', 'dificil']
  const media = { facil: 0, normal: 0, dificil: 0 }
  for (let partida = 0; partida < 10; partida++) {
    const mesa = preparar(niveles.map(id => ({ id, cpu: true })), {}, aleatorio)
    for (let t = 0; t <= 140000 && !mesa.registro.terminado; t += 100) {
      mesa.tick(t)
      for (const id of niveles) {
        const accion = mesa.juego.turnoCpu(id, id)
        if (accion) mesa.juego.onPlayerInput(id, accion, t)
      }
    }
    assert.equal(mesa.registro.terminado, true)
    for (const { jugadorId, puntos } of mesa.registro.puntos) media[jugadorId] += puntos / 10
    assert.equal(mesa.registro.eventosJugador.length, 0, 'las CPU no vibran')
  }
  assert.ok(media.facil > 60 && media.facil < media.normal && media.normal < media.dificil, JSON.stringify(media))
})

test('ignora entradas raras, recorta el giro y en prueba hay un tesoro y no puntúa', () => {
  const { juego, girar, cavar, tele, registro } = preparar(undefined, { prueba: true })
  assert.equal(tele().totalTesoros, 1)
  juego.onPlayerInput('a', { tipo: INPUT.MOVER, x: 1, y: 1 }, 0)
  girar('a', NaN)
  assert.equal(juego.exploradores.get('a').giro, 0)
  girar('a', 9)
  assert.equal(juego.exploradores.get('a').giro, 1)
  cavar('nadie')
  while (!juego.exploradores.get('a').encontrado) {
    apuntar(juego, 'a')
    juego.exploradores.get('a').pausaHasta = 0
    cavar('a')
  }
  assert.deepEqual(registro.puntos, [{ jugadorId: 'a', puntos: 0, motivo: 'Encontró su tesoro' }])
  assert.equal(tele().jugadores[0].puntos, 0)
})
