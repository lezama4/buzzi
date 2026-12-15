import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MANDO, FASE } from '../shared/eventos.js'
import { leerArgumentos, crearAzar, elegirInput, comprobarEstadoJugador, jugarPartida } from './bots.js'

test('lee opciones y rechaza valores inválidos', () => {
  assert.equal(leerArgumentos([]).jugadores, 4)
  assert.equal(leerArgumentos(['--jugadores', '8', '--ninos', '2', '--prueba']).ninos, 2)
  assert.throws(() => leerArgumentos(['--jugadores', '9']))
})

test('la semilla reproduce la secuencia', () => {
  const primero = crearAzar(42)
  const segundo = crearAzar(42)
  assert.deepEqual([primero(), primero()], [segundo(), segundo()])
})

test('elige acciones según el mando', () => {
  const azar = () => 0
  assert.equal(elegirInput({ modo: MANDO.ESPERA }, azar), null)
  assert.equal(elegirInput({ modo: MANDO.BLOQUEADO }, azar), null)
  assert.equal(elegirInput({ modo: MANDO.ENTENDIDO }, azar), null)
  assert.equal(elegirInput({ modo: MANDO.DIBUJAR }, azar), null)
  assert.equal(elegirInput({ modo: MANDO.PULSADOR, hecho: true }, azar), null)
  assert.deepEqual(elegirInput({ modo: MANDO.PULSADOR }, azar), { tipo: 'pulsar' })
  assert.deepEqual(elegirInput({ modo: MANDO.COLORES, deshabilitados: [0] }, azar), { tipo: 'color', valor: 1 })
  assert.deepEqual(elegirInput({ modo: MANDO.ESCRIBIR, sugerencias: ['Hola'], maxLength: 2 }, azar), { tipo: 'texto', valor: 'Ho' })
  assert.deepEqual(elegirInput({ modo: MANDO.VOTAR, opciones: [{ valor: 2 }] }, azar), { tipo: 'voto', valor: 2 })
  assert.equal(elegirInput({ modo: MANDO.VOTAR, opciones: [] }, azar), null)
  assert.deepEqual(elegirInput({ modo: MANDO.FANTASMA, sabotajes: [{ valor: 3 }] }, azar), { tipo: 'sabotaje', valor: 3 })
  assert.equal(elegirInput({ modo: MANDO.FANTASMA }, azar), null)
  assert.equal(elegirInput({ modo: 'desconocido' }, azar), null)
})

test('comprueba el contrato del jugador', () => {
  assert.deepEqual(comprobarEstadoJugador({ yo: { id: 'a' }, fase: FASE.SALA, mando: { modo: MANDO.ESPERA } }), [])
  assert.equal(comprobarEstadoJugador({}).length, 3)
})

for (const jugadores of [3, 8]) {
  test(`simula eco con ${jugadores} jugadores`, { timeout: 15000 }, async () => {
    const resultado = await jugarPartida({ jugadores, juego: 'eco', juegosDir: 'test/fixtures/games', semilla: 1 })
    assert.equal(resultado.ok, true, resultado.errores.join(', '))
    assert.equal(resultado.clasificacion.length, jugadores)
  })
}

test('completa una ronda de prueba antes de la partida real', { timeout: 15000 }, async () => {
  const resultado = await jugarPartida({ jugadores: 3, juego: 'eco', juegosDir: 'test/fixtures/games', prueba: true })
  assert.equal(resultado.ok, true, resultado.errores.join(', '))
  assert.equal(resultado.clasificacion.length, 3)
})

test('los bots vuelven a intentar el pulsador hasta completar eco', { timeout: 20000 }, async () => {
  const resultado = await jugarPartida({ jugadores: 3, ninos: 1, juego: 'eco', juegosDir: 'test/fixtures/games', semilla: 1 })
  assert.equal(resultado.ok, true, resultado.errores.join(', '))
  assert.equal(resultado.clasificacion.length, 3)
})
