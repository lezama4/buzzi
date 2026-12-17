import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ACCION, FASE, MANDO } from '../core/compartido/eventos.js'
import { cargarApps, cargarJuegos } from '../core/servidor/registro.js'
import { crearContenidoDeSesion, Sesion } from '../core/servidor/sesion.js'
import { validaAccion } from '../core/servidor/seguridad.js'
import { crearAzar, leerArgumentos } from '../scripts/bots.js'

const { partidaRapida } = JSON.parse(readFileSync(new URL('../config.json', import.meta.url)))
const registro = await cargarJuegos('apps/buzzi/minijuegos')
const apps = await cargarApps('apps')
const dibujo = 'pictionary-equipos'

function preparar(t, humanos, robots = 0) {
  const dirSaves = mkdtempSync(join(tmpdir(), 'buzzi-f5-'))
  t.after(() => rmSync(dirSaves, { recursive: true, force: true }))
  const jugadores = Array.from({ length: humanos }, (_, i) => ({
    id: 'j' + i, nombre: 'Jugador ' + i, conectado: true, control: i ? 'normal' : 'sencillo',
    nivel: i === 1 ? 'nino' : 'adulto',
  }))
  const sala = { jugadores, anfitrionId: 'j0', dispositivos: new Map(), puntosNoche: {} }
  const aleatorio = crearAzar(21)
  const sesion = new Sesion({
    sala, apps, registro, partidaRapida, aleatorio, ahora: () => 0,
    contenido: crearContenidoDeSesion({ aleatorio, dirSaves }),
  })
  sesion.accion(ACCION.EMPEZAR)
  sesion.accion(ACCION.MENU_OK)
  const cpu = Array.from({ length: robots }, () => ({ dificultad: 'normal' }))
  sesion.accion(ACCION.ELEGIR_JUGADORES, { perfiles: jugadores.map(j => j.id), cpu })
  sesion.accion(ACCION.OPCIONES_APP, { porEquipos: true })
  return sesion
}

test('solo el servidor forma equipos; la opción no acepta repartos ni tipos arbitrarios', () => {
  const admite = datos => validaAccion({ accion: ACCION.OPCIONES_APP, datos })
  assert.equal(admite({ porEquipos: true }), true)
  assert.equal(admite({ porEquipos: 'sí' }), false)
  assert.equal(admite({ porEquipos: true, miembros: ['j0'] }), false)
  assert.throws(() => leerArgumentos(['--equipos', '--jugadores', '1']))
  assert.equal(leerArgumentos(['--equipos', '--jugadores', '1', '--cpu', '2']).equipos, true)
})

test('la selección por equipos filtra por humanos reales y no confunde la CPU con un dibujante', t => {
  const solo = preparar(t, 1)
  solo.accion(ACCION.MENU_OK)
  assert.equal(solo.fase, FASE.PREPARAR)
  assert.match(solo.errorPreparacion, /otro jugador/)
  solo.accion(ACCION.OPCIONES_APP, { porEquipos: false })
  solo.accion(ACCION.MENU_OK)
  assert.equal(solo.fase, FASE.EXPLICACION)

  for (const [humanos, robots] of [[1, 2], [2, 0], [2, 3], [3, 0], [4, 0], [5, 0]]) {
    const sesion = preparar(t, humanos, robots)
    const juegos = sesion.planBuzzi(humanos + robots).juegos.map(j => j.meta.id)
    assert.equal(juegos.includes(dibujo), humanos >= 2)
    assert.ok(juegos.includes('cual-es-mas') && juegos.includes('ordenalos'))
    assert.ok(!juegos.includes('telefono-escacharrado'))
    assert.equal(sesion.estadoJugador('j0').preparacion.porEquipos, true)
  }
})

test('la ruleta no cambia al repetir estados y el marcador compara medias, incluidos empates', t => {
  const sesion = preparar(t, 5)
  sesion.accion(ACCION.MENU_OK)
  sesion.accion(ACCION.SALTAR)
  const { juego } = sesion.estadoHost()
  assert.equal(juego.sorteo, true)
  const equipos = juego.equipos
  assert.deepEqual(equipos.map(e => e.miembros.length).sort(), [2, 3])
  assert.deepEqual(equipos, sesion.estadoHost().juego.equipos)
  for (const jugador of sesion.jugadoresElegidos) {
    const equipo = equipos.find(e => e.miembros.includes(jugador.id))
    assert.equal(sesion.estadoJugador(jugador.id).juego.equipo, equipo.nombre)
    jugador.puntos = 390
  }
  sesion.accion(ACCION.SIGUIENTE)
  sesion.accion(ACCION.SALTAR)
  sesion.accion(ACCION.SALTAR)
  assert.equal(sesion.estadoHost().faseJuego, FASE.MARCADOR)
  const empate = sesion.estadoHost().juego.equipos
  assert.ok(empate.every(e => e.media === 390 && !e.lider))
  const pequeno = empate.find(e => e.miembros.length === 2)
  sesion.jugadoresElegidos.find(j => j.id === pequeno.miembros[0]).puntos += 20
  assert.equal(sesion.estadoHost().juego.equipos.find(e => e.lider).id, pequeno.id)
  sesion.accion(ACCION.SIGUIENTE)
  const siguiente = sesion.estadoHost().juego
  assert.equal(siguiente.sorteo, false)
  assert.deepEqual(siguiente.equipos.map(e => e.miembros), equipos.map(e => e.miembros))
})

test('la pareja juega unida contra el reloj y recibe un único resultado sin rival ficticio', t => {
  const sesion = preparar(t, 2)
  sesion.accion(ACCION.OPCIONES_APP, { modo: 'manual', juegos: [dibujo] })
  sesion.accion(ACCION.MENU_OK)
  sesion.accion(ACCION.SALTAR)
  assert.equal(sesion.estadoHost().juego.sorteo, false)
  sesion.accion(ACCION.SIGUIENTE)
  sesion.accion(ACCION.SALTAR)
  assert.equal(sesion.estadoJugador('j0').mando.modo, MANDO.DIBUJAR)
  assert.equal(sesion.estadoJugador('j1').mando.modo, MANDO.ESPERA)
  const { juego } = sesion.estadoHost()
  assert.equal(juego.cooperativo, true)
  assert.deepEqual(juego.equipos.map(e => e.miembros), [['j0', 'j1']])
})
