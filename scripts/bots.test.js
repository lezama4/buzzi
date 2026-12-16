import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MANDO, FASE } from '../core/compartido/eventos.js'
import { leerArgumentos, crearAzar, crearReaccion, elegirInput, comprobarEstadoJugador, jugarPartida } from './bots.js'

test('lee opciones y rechaza valores inválidos', () => {
  const defaults = leerArgumentos([])
  assert.equal(defaults.jugadores, 4)
  assert.equal(defaults.cpu, 0)
  assert.equal(defaults.app, 'buzzi')
  assert.equal(defaults.minijuego, 'rapida')
  const manual = leerArgumentos(['--jugadores', '5', '--app', 'buzzi', '--minijuego', 'semaforo', '--prueba'])
  assert.equal(manual.jugadores, 5)
  assert.equal(manual.minijuego, 'semaforo')
  assert.equal(manual.prueba, true)
  assert.equal(leerArgumentos(['--juego', 'eco']).minijuego, 'eco')
  assert.equal(leerArgumentos(['--juego', 'rapida']).minijuego, 'rapida')
  assert.equal(leerArgumentos(['--jugadores', '1']).jugadores, 1)
  assert.throws(() => leerArgumentos(['--jugadores', '6']))
  assert.throws(() => leerArgumentos(['--jugadores', '0']))
  assert.throws(() => leerArgumentos(['--ninos', '1']), /Argumento inválido/)
})

test('lee el número de CPU y valida el aforo combinado', () => {
  assert.equal(leerArgumentos(['--jugadores', '1', '--cpu', '4']).cpu, 4)
  assert.equal(leerArgumentos(['--jugadores', '3', '--cpu', '2']).cpu, 2)
  assert.equal(leerArgumentos(['--jugadores', '5', '--cpu', '0']).cpu, 0)
  assert.throws(() => leerArgumentos(['--jugadores', '1', '--cpu', '5']), /cpu debe estar entre 0 y 4/)
  assert.throws(() => leerArgumentos(['--cpu', '-1']), /cpu debe estar entre 0 y 4/)
  assert.throws(() => leerArgumentos(['--cpu', '1.5']), /cpu debe estar entre 0 y 4/)
  assert.throws(() => leerArgumentos(['--cpu', 'a']), /cpu debe estar entre 0 y 4/)
  assert.throws(() => leerArgumentos(['--jugadores', '3', '--cpu', '3']), /no puede superar 5/)
})

test('la semilla reproduce la secuencia', () => {
  const primero = crearAzar(42)
  const segundo = crearAzar(42)
  assert.deepEqual([primero(), primero()], [segundo(), segundo()])
})

test('los ritmos sembrados cubren ventanas tempranas y tardías sin mirar señales', () => {
  for (const jugadores of [3, 5]) {
    for (let semilla = 1; semilla <= 5; semilla++) {
      const reacciones = Array.from({ length: jugadores }, (_, indice) => crearReaccion(semilla, indice))
      const repeticion = Array.from({ length: jugadores }, (_, indice) => crearReaccion(semilla, indice))
      for (let ronda = 0; ronda < 5; ronda++) {
        const esperas = reacciones.map(reaccion => reaccion())
        assert.deepEqual(esperas, repeticion.map(reaccion => reaccion()))
        // La ventana de 3 s puede empezar hasta un tick después de los 6 s.
        for (let inicio = 2000; inicio <= 6100; inicio += 100) {
          assert.ok(esperas.some(ms => ms >= inicio && ms < inicio + 3000),
            `${jugadores} bots, semilla ${semilla}, verde a ${inicio} ms: ${esperas}`)
        }
      }
    }
  }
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

for (const jugadores of [3, 5]) {
  test(`simula eco con ${jugadores} jugadores`, { timeout: 15000 }, async () => {
    const resultado = await jugarPartida({ jugadores, minijuego: 'eco', juegosDir: 'test/fixtures/minijuegos', semilla: 1 })
    assert.equal(resultado.ok, true, resultado.errores.join(', '))
    assert.equal(resultado.faseFinal, FASE.MENU)
    const nombres = ['Atxitxe', 'Leire', 'Belén', 'Amets', 'Koldobika'].slice(0, jugadores)
    assert.deepEqual(new Set(resultado.clasificacion.map(({ nombre }) => nombre)), new Set(nombres))
  })
}

test('completa una ronda de prueba antes de la partida real', { timeout: 15000 }, async () => {
  const resultado = await jugarPartida({ jugadores: 3, minijuego: 'eco', juegosDir: 'test/fixtures/minijuegos', prueba: true })
  assert.equal(resultado.ok, true, resultado.errores.join(', '))
  assert.equal(resultado.clasificacion.length, 3)
})

test('los bots vuelven a intentar el pulsador hasta completar eco', { timeout: 20000 }, async () => {
  const resultado = await jugarPartida({ jugadores: 3, minijuego: 'eco', juegosDir: 'test/fixtures/minijuegos', semilla: 1 })
  assert.equal(resultado.ok, true, resultado.errores.join(', '))
  assert.ok(resultado.clasificacion.some(({ puntos }) => puntos > 20), 'un bot debió pulsar más de una vez')
})

test('rechaza una app no disponible en lugar de esperar', { timeout: 5000 }, async () => {
  const resultado = await jugarPartida({ jugadores: 1, app: 'no-existe' })
  assert.equal(resultado.ok, false)
  assert.deepEqual(resultado.errores, ['App no disponible: no-existe'])
})

test('rechaza CPU si el minijuego elegido no las admite', { timeout: 5000 }, async () => {
  const resultado = await jugarPartida({ jugadores: 2, cpu: 1, minijuego: 'eco', juegosDir: 'test/fixtures/minijuegos' })
  assert.equal(resultado.ok, false)
  assert.deepEqual(resultado.errores, ['La selección no admite CPU'])
})
