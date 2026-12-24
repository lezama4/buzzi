import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ACCION, FASE, MANDO } from '../core/compartido/eventos.js'
import { cargarApps, cargarJuegos } from '../core/servidor/registro.js'
import { crearContenidoDeSesion, Sesion } from '../core/servidor/sesion.js'
import { crearAzar, elegirInput } from '../scripts/bots.js'
import Partida, { MINIJUEGOS_RAPIDA, sortearRapida } from '../apps/buzzi/server.js'

test('la rápida de F4 reserva las cadenas y el dibujo para grupos humanos compatibles', async () => {
  const { partidaRapida } = JSON.parse(readFileSync(new URL('../config.json', import.meta.url)))
  const registro = await cargarJuegos('apps/buzzi/minijuegos')
  const disponibles = (n, conCpu = false) => Partida.elegirMinijuegos(registro, partidaRapida, n, { modo: 'rapida' }, conCpu)
    .map(juego => juego.meta.id)
  for (const n of [1, 2, 3, 4, 5]) {
    const juegos = disponibles(n)
    assert.ok(juegos.includes('zoom-extremo'))
    assert.ok(juegos.includes('que-suena'))
    assert.equal(juegos.includes('dibuja-y-acierta'), n >= 2)
    assert.equal(juegos.includes('telefono-escacharrado'), n >= 2)
    assert.equal(new Set(juegos).size, juegos.length)
  }
  // La CPU del Teléfono escribe, garabatea y adivina; Dibuja y acierta sigue siendo solo de personas.
  assert.ok(disponibles(3, true).includes('telefono-escacharrado'))
  assert.ok(!disponibles(3, true).includes('dibuja-y-acierta'))
})

test('Teléfono puede sugerir plantillas después de agotar las frases y no gasta sugerencias en la demo', t => {
  const dirSaves = mkdtempSync(join(tmpdir(), 'buzzi-f4-historial-'))
  t.after(() => rmSync(dirSaves, { recursive: true, force: true }))
  const contenido = crearContenidoDeSesion({ dirSaves })
  const id = 'telefono-escacharrado'
  const banco = contenido.paraMinijuego(id, false)
  const demo = contenido.paraMinijuego(id, true)
  const [ejemplo] = demo.elegir('demo', 1)
  demo.mostrado('demo', ejemplo.id)
  assert.equal(contenido.restanteMinijuego(id), 165)
  for (const frase of banco.elegir('frases', 84)) banco.mostrado('frases', frase.id)
  assert.equal(banco.restante('frases'), 0)
  assert.equal(contenido.restanteMinijuego(id), 81)
  assert.equal(banco.elegir('plantillas', 5).length, 5)
})

test('la rápida recorre cada minijuego compatible, pasa por su marcador y regresa al menú', async t => {
  const { partidaRapida } = JSON.parse(readFileSync(new URL('../config.json', import.meta.url)))
  const registro = await cargarJuegos('apps/buzzi/minijuegos')
  const apps = await cargarApps('apps')
  for (const [humanos, robots] of [[1, 0], [1, 2], [3, 0], [5, 0]]) {
    const dirSaves = mkdtempSync(join(tmpdir(), 'buzzi-f4-rapida-'))
    t.after(() => rmSync(dirSaves, { recursive: true, force: true }))
    const aleatorio = crearAzar(42)
    const jugadores = Array.from({ length: humanos }, (_, i) => ({
      id: 'j' + i, nombre: 'Jugador ' + i, conectado: true, control: i ? 'normal' : 'sencillo',
    }))
    const perfiles = jugadores.map(j => j.id)
    const sala = { jugadores, anfitrionId: perfiles[0], dispositivos: new Map(perfiles.map(id => [id, {}])), puntosNoche: {} }
    let hora = 0
    const sesion = new Sesion({
      sala, apps, registro, partidaRapida, aleatorio, ahora: () => hora,
      contenido: crearContenidoDeSesion({ aleatorio, dirSaves }),
    })
    sesion.accion(ACCION.EMPEZAR)
    sesion.accion(ACCION.MENU_OK)
    const cpu = Array.from({ length: robots }, () => ({ dificultad: 'normal' }))
    sesion.accion(ACCION.ELEGIR_JUGADORES, { perfiles, cpu })
    sesion.accion(ACCION.MENU_OK)
    const marcadores = []
    // Reloj inyectado: se ejercitan los plazos del servidor sin esperas reales.
    while (sesion.fase !== FASE.RESULTADOS && hora < 600000) {
      const estado = sesion.estadoHost()
      if (estado.faseJuego === FASE.MARCADOR) {
        marcadores.push(estado.juego.id)
        sesion.accion(ACCION.SIGUIENTE)
      } else {
        for (const id of perfiles) {
          const { mando, ronda } = sesion.estadoJugador(id)
          if (mando.modo === MANDO.ENTENDIDO) sesion.entendido(id)
          else if (mando.modo === MANDO.DIBUJAR && !mando.dibujo.length) {
            sesion.trazos(id, [{ id: 'trazo', puntos: [{ x: 0.4, y: 0.7 }] }], hora, ronda)
          } else {
            const input = elegirInput(mando, aleatorio)
            if (input) sesion.input(id, input, hora)
          }
        }
      }
      hora += 250
      sesion.tick()
    }
    assert.equal(sesion.fase, FASE.RESULTADOS)
    const esperados = Partida.elegirMinijuegos(registro, partidaRapida, humanos + robots, { modo: 'rapida' }, robots)
    // La rápida sortea como mucho MINIJUEGOS_RAPIDA de los compatibles, sin repetir ninguno.
    const ids = esperados.map(j => j.meta.id)
    assert.equal(marcadores.length, Math.min(MINIJUEGOS_RAPIDA, ids.length))
    assert.equal(new Set(marcadores).size, marcadores.length)
    assert.ok(marcadores.every(id => ids.includes(id)))
    assert.equal(sesion.estadoHost().marcador.length, humanos + robots)
    sesion.accion(ACCION.SIGUIENTE)
    assert.equal(sesion.fase, FASE.MENU)
  }
})

test('la rápida sortea diez y la siguiente prefiere los que no salieron', () => {
  const juegos = Array.from({ length: 24 }, (_, i) => ({ meta: { id: 'j' + i } }))
  const primera = sortearRapida(juegos, crearAzar(7)).map(j => j.meta.id)
  const segunda = sortearRapida(juegos, crearAzar(7), primera).map(j => j.meta.id)
  assert.equal(primera.length, 10)
  assert.equal(segunda.length, 10)
  assert.ok(segunda.every(id => !primera.includes(id)))
  // Con menos de diez compatibles se juegan todos.
  assert.equal(sortearRapida(juegos.slice(0, 4), crearAzar(7)).length, 4)
})

test('partida tras partida no se repite ningún juego hasta haberlos jugado todos', () => {
  const juegos = Array.from({ length: 37 }, (_, i) => ({ meta: { id: 'j' + i } }))
  const azar = crearAzar(11)
  let jugados = []
  const partidas = Array.from({ length: 12 }, () => {
    const ids = sortearRapida(juegos, azar, jugados).map(j => j.meta.id)
    jugados = [...jugados.filter(id => !ids.includes(id)), ...ids]
    return ids
  })
  assert.equal(new Set(partidas.slice(0, 3).flat()).size, 30)
  assert.equal(new Set(partidas.slice(0, 4).flat()).size, 37)
  for (let i = 2; i < partidas.length; i++) {
    const anteriores = [...partidas[i - 1], ...partidas[i - 2]]
    assert.ok(partidas[i].every(id => !anteriores.includes(id)), 'partida ' + (i + 1))
  }
})
