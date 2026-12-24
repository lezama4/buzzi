import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { ACCION, INPUT, FASE } from '../core/compartido/eventos.js'
import { crearAzar } from '../scripts/bots.js'
import { Sesion } from '../core/servidor/sesion.js'
import { cargarApps } from '../core/servidor/registro.js'
import { validaAccion } from '../core/servidor/seguridad.js'

const apps = await cargarApps('apps')

function directorio(t) {
  const dir = mkdtempSync(join(tmpdir(), 'parchis-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('un clic en una carátula abre ese juego y un id inventado no rompe nada', t => {
  const jugadores = ['a', 'b'].map(id => ({ id, nombre: id, conectado: true, puntos: 0, control: 'normal' }))
  const sala = { jugadores, anfitrionId: 'a', puntosNoche: {}, dispositivos: new Map(jugadores.map(j => [j.id, true])) }
  const s = new Sesion({ apps, sala, dirDatos: directorio(t), ahora: () => 0 })
  s.accion(ACCION.EMPEZAR)
  s.accion(ACCION.MENU_OK, { id: 'penaltis' })
  assert.equal(s.fase, FASE.PREPARAR)
  assert.equal(s.app.manifest.id, 'penaltis')
  s.accion(ACCION.VOLVER_MENU)
  s.accion(ACCION.MENU_OK, { id: '__proto__' })
  assert.equal(s.app.manifest.id, 'penaltis', 'se queda en el juego que ya estaba elegido')
  assert.ok(validaAccion({ accion: ACCION.MENU_OK, datos: { id: 'karts' } }))
  assert.ok(!validaAccion({ accion: ACCION.MENU_OK, datos: { id: 7 } }))
  assert.ok(!validaAccion({ accion: ACCION.MENU_OK, datos: { id: 'karts', otro: 1 } }))
})

function preparar(dirDatos, cantidad, azar = crearAzar(34)) {
  const jugadores = Array.from({ length: cantidad }, (_, i) => ({
    id: 'alias-' + i, nombre: 'Prueba ' + i, conectado: true, puntos: 0, control: 'sencillo',
  }))
  const sala = { jugadores, anfitrionId: jugadores[0].id, puntosNoche: {},
    dispositivos: new Map(jugadores.map(j => [j.id, true])) }
  let ahora = 0
  const s = new Sesion({ apps, sala, dirDatos, ahora: () => ahora, aleatorio: azar })
  s.presentador = { decir() {}, limpiar() {}, tick() {} }
  s.accion(ACCION.EMPEZAR)
  for (let i = 0; i < apps.size && s.seleccion !== 'parchis'; i++) s.accion(ACCION.MENU_MOVER, { dx: 1 })
  s.accion(ACCION.MENU_OK)
  assert.equal(s.fase, FASE.PREPARAR)
  const jugar = () => {
    s.accion(ACCION.MENU_OK)
    for (const j of jugadores) s.entendido(j.id)
    assert.equal(s.fase, FASE.JUGANDO)
  }
  const avanzar = () => {
    ahora += 800
    s.tick()
    if (!s.juego || s.juego.finalizada) return
    const turno = s.juego.jugadores[s.juego.turno]
    if (turno.cpu) return
    const mando = s.estadoJugador(turno.id).mando
    const input = mando.sencillo.opciones[0].input
    s.input(turno.id, input, ahora)
  }
  return { s, jugar, avanzar }
}

test('reabrir Parchís mantiene tirada y turno solo para el mismo grupo, sin exponer el tablero en preparación', t => {
  const dir = directorio(t)
  const primero = preparar(dir, 2, () => .72)
  primero.s.accion(ACCION.OPCIONES_APP, { rapido: true })
  primero.jugar()
  primero.s.input('alias-0', { tipo: INPUT.VOTO, valor: 'tirar' }, 1)
  const antes = primero.s.juego.serializar()
  assert.equal(antes.dado, 5)
  assert.equal(antes.fase, 'elegir')
  primero.s.cerrar()
  const archivos = join(dir, 'partidas')
  const [nombre] = readdirSync(archivos)
  assert.doesNotMatch(readFileSync(join(archivos, nombre), 'utf8'), /alias-|Prueba|foto|token/)
  assert.equal(preparar(dir, 3).s.opciones.hayPartida, false)
  // Una partida del tablero anterior, con otro recorrido, no se ofrece para continuar.
  const completa = JSON.parse(readFileSync(join(archivos, nombre), 'utf8'))
  writeFileSync(join(archivos, nombre), JSON.stringify({ ...completa, recorrido: undefined }))
  assert.equal(preparar(dir, 2).s.opciones.hayPartida, false)
  writeFileSync(join(archivos, nombre), JSON.stringify(completa))
  const vuelta = preparar(dir, 2)
  assert.equal(vuelta.s.estadoJugador('alias-0').preparacion.reanudar, true)
  assert.equal(vuelta.s.estadoHost().opciones.rapido, true)
  assert.equal(vuelta.s.estadoHost().opciones.fichas, undefined)
  vuelta.jugar()
  assert.deepEqual(vuelta.s.juego.serializar(), antes)
  vuelta.s.input('alias-0', { tipo: INPUT.VOTO, valor: 'ficha-0' }, 2)
  assert.equal(vuelta.s.juego.fichas[0][0], 0)
})

test('las reglas solo aceptan una opción booleana y no se admiten cuatro CPU', t => {
  const { s } = preparar(directorio(t), 1)
  for (const datos of [{ rapido: 1 }, { barreras: false, seguras: true }, { hayPartida: true }]) {
    assert.equal(validaAccion({ accion: ACCION.OPCIONES_APP, datos }), false)
    s.accion(ACCION.OPCIONES_APP, datos)
  }
  assert.equal(s.opciones.rapido, false)
  assert.equal(s.opciones.barreras, true)
  assert.equal(s.opciones.hayPartida, false)
  s.elegirJugadores({ perfiles: ['alias-0'], cpu: Array(4).fill({ dificultad: 'normal' }) })
  assert.equal(s.cpus.length, 0)
})

for (const cantidad of [1, 2, 3, 4, 5]) {
  test('Parchís termina y retira el guardado con ' + cantidad + ' humanos simulados', t => {
    const dir = directorio(t)
    const { s, jugar, avanzar } = preparar(dir, cantidad)
    s.accion(ACCION.OPCIONES_APP, { rapido: true })
    jugar()
    assert.equal(s.cpus.length, cantidad === 1 ? 1 : 0)
    assert.equal(s.juego.colores, cantidad === 5 ? 6 : 4)
    for (let i = 0; i < 3000 && s.fase === FASE.JUGANDO; i++) avanzar()
    assert.equal(s.fase, FASE.RESULTADOS)
    assert.equal(s.marcador[0].puntos, 100)
    assert.equal(s.marcador.filter(j => j.puntos > 0).length, 1)
    assert.deepEqual(readdirSync(join(dir, 'partidas')), [])
    s.accion(ACCION.SIGUIENTE)
    assert.equal(s.fase, FASE.MENU)
  })
}

// Decisión de Koldo: el Parchís vale por partida; sus puntos no suman a la noche.
test('el Parchís no suma a los puntos de la noche', t => {
  const { s, jugar } = preparar(directorio(t), 2)
  s.accion(ACCION.OPCIONES_APP, { rapido: true })
  jugar()
  for (const j of s.jugadoresElegidos) j.puntos = 100
  s.finalizar(undefined, true)
  assert.equal(s.fase, FASE.RESULTADOS)
  assert.deepEqual({ ...s.sala.puntosNoche }, {})
})

// El atril de la tele usa el color de las fichas de cada jugador mientras se juega.
test('Parchís da a la tele el color de atril de las fichas de cada jugador', t => {
  const { s, jugar } = preparar(directorio(t), 3)
  s.accion(ACCION.OPCIONES_APP, { rapido: true })
  jugar()
  const { coloresAtril, jugadores } = s.juego.getHostState().juego.estado
  assert.deepEqual(Object.keys(coloresAtril), jugadores.map(j => j.id))
  for (const color of Object.values(coloresAtril)) assert.match(color, /^#[0-9a-f]{6}$/)
  assert.equal(new Set(Object.values(coloresAtril)).size, 3)
})
