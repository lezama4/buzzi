import { test } from 'node:test'
import assert from 'node:assert/strict'
import Chivatazo, { COFRES, OBJETIVO, PENALIZACION_MS, PUNTOS_COFRE, PUNTOS_PREMIO } from './server.js'
import { COLORES, INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { crearCtxFalso } from '../../../../test/ayudas/ctx-falso.js'

function sembrar(semilla) {
  return () => {
    semilla = (Math.imul(1664525, semilla) + 1013904223) >>> 0
    return semilla / 2 ** 32
  }
}

const TRES = [{ id: 'a', nombre: 'Ana' }, { id: 'b', nombre: 'Leo' }, { id: 'c', nombre: 'Mar' }]

function preparar(jugadores = TRES, opciones = {}) {
  let hora = 0
  const { ctx, registro } = crearCtxFalso({
    jugadores: jugadores.map(jugador => ({ puntos: 0, conectado: true, ...jugador })),
    opciones, ahora: () => hora, aleatorio: sembrar(11),
  })
  const juego = new Chivatazo(ctx)
  juego.init()
  const partida = {
    juego, registro,
    tele: () => juego.getHostState(),
    mando: id => juego.getPlayerState(id).mando,
    tick: t => { hora = t; juego.tick(t) },
    tocar: (id, valor) => juego.onPlayerInput(id, { tipo: INPUT.COLOR, valor }, hora),
    color: id => juego.jugadores.get(id).color,
    // Todos tocan su color y pasa la pausa: deja listo el cofre siguiente.
    abrirCofre(t) {
      for (const id of juego.jugadores.keys()) partida.tocar(id, partida.color(id))
      partida.tick(t += 100)
      assert.equal(partida.tele().abriendo, true)
      partida.tick(t += 1200)
      return t
    },
  }
  return partida
}

test('cada móvil sabe el color de otro, nunca el suyo, y entre todos se sabe el de todos', () => {
  const partida = preparar()
  assert.equal(partida.mando('a').modo, MANDO.ESPERA)
  partida.tick(3000)
  const destinos = new Set()
  for (const { id } of TRES) {
    const mando = partida.mando(id)
    assert.equal(mando.modo, MANDO.COLORES)
    const destino = partida.juego.destinoDe(id)
    assert.notEqual(destino, id)
    destinos.add(destino)
    const nombre = TRES.find(jugador => jugador.id === destino).nombre
    assert.ok(mando.titulo.startsWith('Chívale a ' + nombre + ': '))
    assert.ok(mando.titulo.endsWith('¡' + COLORES[partida.color(destino)].toUpperCase() + '!'))
  }
  assert.equal(destinos.size, 3)
  // La tele no chiva nada mientras todos sean personas conectadas.
  assert.deepEqual(partida.tele().chivatazos, [])
})

test('fallar quita 5 segundos y apaga ese color; acertar abre el cerrojo', () => {
  const partida = preparar()
  partida.tick(3000)
  assert.equal(partida.tele().restante, 75)
  const malo = (partida.color('a') + 1) % 4
  partida.tocar('a', malo)
  partida.tocar('a', malo)
  assert.equal(partida.tele().restante, 75 - PENALIZACION_MS / 1000)
  assert.deepEqual(partida.mando('a').deshabilitados, [malo])
  assert.equal(partida.tele().jugadores[0].fallados, 1)
  partida.tocar('a', partida.color('a'))
  assert.equal(partida.tele().jugadores[0].abierto, true)
  assert.equal(partida.mando('a').modo, MANDO.ESPERA)
  assert.ok(partida.mando('a').texto.includes('Chívale a'), 'aunque haya abierto, sigue teniendo que chivar')
  assert.deepEqual(partida.registro.eventosJugador.map(({ jugadorId, datos }) => [jugadorId, datos.ms]), [['a', 30]])
  // Tocar otra vez con el cerrojo abierto no hace nada.
  partida.tocar('a', malo)
  assert.equal(partida.tele().fallos, 1)
})

test('con todos los cerrojos se abre el cofre: puntos iguales para todos y premio al llegar al objetivo', () => {
  const partida = preparar()
  partida.tick(3000)
  let t = partida.abrirCofre(3000)
  assert.equal(partida.tele().cofres, 1)
  assert.deepEqual(partida.registro.puntos.map(({ jugadorId, puntos }) => [jugadorId, puntos]),
    [['a', PUNTOS_COFRE], ['b', PUNTOS_COFRE], ['c', PUNTOS_COFRE]])
  assert.ok(partida.tele().jugadores.every(({ abierto }) => !abierto), 'cofre nuevo, cerrojos nuevos')
  for (let i = 1; i < OBJETIVO; i++) t = partida.abrirCofre(t)
  assert.equal(partida.tele().cofres, OBJETIVO)
  assert.ok(partida.tele().jugadores.every(({ total }) => total === OBJETIVO * PUNTOS_COFRE + PUNTOS_PREMIO))
  assert.deepEqual(partida.registro.presentador.at(-1), { tipo: 'acierto-espectacular', opciones: undefined })
  // Se puede seguir abriendo cofres; con todos abiertos se acaba antes de tiempo.
  for (let i = OBJETIVO; i < COFRES - 1; i++) t = partida.abrirCofre(t)
  assert.equal(partida.tele().fase, 'jugando')
  for (const id of ['a', 'b', 'c']) partida.tocar(id, partida.color(id))
  partida.tick(t += 100)
  partida.tick(t += 1200)
  assert.deepEqual([partida.tele().cofres, partida.tele().fase], [COFRES, 'final'])
  assert.ok(partida.tele().jugadores.every(({ total }) => total === COFRES * PUNTOS_COFRE + PUNTOS_PREMIO))
  while (!partida.registro.terminado && t < 200000) partida.tick(t += 100)
  assert.equal(partida.registro.terminado, true)
  assert.ok(t < 3000 + 75000 + 6000 + 500)
})

test('ignora entradas que no son un color válido o de quien no juega', () => {
  const partida = preparar()
  partida.tick(3000)
  for (const valor of [4, -1, 1.5, '1', null]) partida.tocar('a', valor)
  partida.juego.onPlayerInput('a', { tipo: INPUT.PULSAR }, 3000)
  partida.juego.onPlayerInput('nadie', { tipo: INPUT.COLOR, valor: 1 }, 3000)
  partida.juego.onPlayerInput('a', undefined, 3000)
  assert.equal(partida.tele().fallos, 0)
  assert.equal(partida.tele().jugadores[0].abierto, false)
})

test('lo que sabe una CPU o alguien desconectado lo chiva la tele, y a quien no está no se le espera', () => {
  const partida = preparar([{ id: 'a', nombre: 'Ana' }, { id: 'x', nombre: 'Robotín', avatar: '🤖', cpu: true, dificultad: 'dificil' }])
  partida.tick(3000)
  assert.deepEqual(partida.tele().chivatazos, [{ de: '🤖 Robotín', para: 'Ana', color: partida.color('a') }])
  assert.equal(partida.mando('a').titulo, '')
  assert.equal(partida.mando('a').texto, 'Tu cerrojo: tu color sale en la tele')
  // La CPU toca su color sola al cabo de un rato, sin fallar.
  let t = 3000
  while (!partida.juego.jugadores.get('x').abierto && t < 9000) {
    partida.tick(t += 100)
    const accion = partida.juego.turnoCpu('x')
    if (accion) partida.juego.onPlayerInput('x', accion, t)
  }
  assert.equal(partida.juego.jugadores.get('x').abierto, true)
  assert.ok(t >= 3000 + 1200)
  assert.equal(partida.tele().fallos, 0)

  const cojo = preparar([{ id: 'a', nombre: 'Ana' }, { id: 'b', nombre: 'Leo', conectado: false }, { id: 'c', nombre: 'Mar' }])
  cojo.tick(3000)
  const destino = cojo.juego.destinoDe('b')
  assert.deepEqual(cojo.tele().chivatazos.map(({ de, color }) => [de, color]), [['Leo', cojo.color(destino)]])
  cojo.tocar('a', cojo.color('a'))
  cojo.tocar('c', cojo.color('c'))
  cojo.tick(3100)
  assert.equal(cojo.tele().cofres, 1)
})

test('sin llegar al objetivo no hay premio; en prueba el objetivo es 2 y no se puntúa', () => {
  const partida = preparar()
  let t = 3000
  partida.tick(t)
  t = partida.abrirCofre(t)
  while (!partida.registro.terminado && t < 200000) partida.tick(t += 100)
  assert.ok(partida.registro.puntos.every(({ puntos }) => puntos === PUNTOS_COFRE))
  assert.equal(partida.registro.presentador.at(-1).tipo, 'fallo-tonto')

  const prueba = preparar(TRES, { prueba: true })
  prueba.tick(3000)
  assert.equal(prueba.tele().objetivo, 2)
  assert.equal(prueba.tele().restante, 25)
  prueba.abrirCofre(3000)
  assert.ok(prueba.registro.puntos.every(({ puntos }) => puntos === 0))
  assert.ok(prueba.tele().jugadores.every(({ total }) => total === 0))
})
