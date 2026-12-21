import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { ACCION, FASE, INPUT } from '../core/compartido/eventos.js'
import { normalizarAccion } from '../core/entrada/acciones.js'
import { directorioDatos } from '../core/servidor/datos.js'
import { cargarApps } from '../core/servidor/registro.js'
import { Sesion } from '../core/servidor/sesion.js'
import { crearAzar } from '../scripts/bots.js'

const apps = await cargarApps('apps')
const ids = Array.from({ length: 5 }, (_, indice) => `ficticio-${indice}`)

function preparar(idsJugadores, ahora, azar, puntosNoche = {}) {
  const jugadores = idsJugadores.map((id, indice) => ({
    id, nombre: `Alias ${indice + 1}`, conectado: true, puntos: 0, control: 'sencillo',
  }))
  const sala = { jugadores, anfitrionId: idsJugadores[0], puntosNoche,
    dispositivos: new Map(idsJugadores.map(id => [id, {}])) }
  const sesion = new Sesion({ apps, sala, dirDatos: directorioDatos(), ahora, aleatorio: azar })
  sesion.presentador = { decir() {}, limpiar() {}, tick() {} }
  sesion.accion(ACCION.EMPEZAR)
  for (let i = 0; i < apps.size && sesion.seleccion !== 'parchis'; i++) {
    sesion.accion(ACCION.MENU_MOVER, { dx: 1 })
  }
  sesion.accion(ACCION.MENU_OK)
  assert.equal(sesion.fase, FASE.PREPARAR)
  return sesion
}

function jugar(sesion, jugadores) {
  sesion.accion(ACCION.MENU_OK)
  assert.equal(sesion.fase, FASE.EXPLICACION)
  for (const id of jugadores) sesion.entendido(id)
  assert.equal(sesion.fase, FASE.JUGANDO)
}

function entradaOfrecida(sesion, id) {
  const { mando, estado } = sesion.estadoJugador(id)
  const opciones = mando?.sencillo?.opciones ?? []
  if (!opciones.length) return null
  // Se elige una ficha legal adelantada, sin alterar el dado ni el tablero.
  const ordenadas = [...opciones].sort((a, b) => {
    const fichaA = /^ficha-(\d)$/.exec(a.input?.valor ?? '')
    const fichaB = /^ficha-(\d)$/.exec(b.input?.valor ?? '')
    return fichaA && fichaB ? estado.fichas[Number(fichaB[1])] - estado.fichas[Number(fichaA[1])] : 0
  })
  const input = normalizarAccion(ordenadas[0].input)
  assert.ok(input)
  return input
}

test('Parchís normal de cinco continúa una elección guardada y termina una sola vez', { timeout: 30000 }, t => {
  const dir = mkdtempSync(join(tmpdir(), 'continuidad-parchis-'))
  const anterior = process.env.BUZZI_DATOS
  process.env.BUZZI_DATOS = dir
  const sesiones = []
  t.after(() => {
    sesiones.forEach(sesion => sesion.cerrar())
    if (anterior === undefined) delete process.env.BUZZI_DATOS
    else process.env.BUZZI_DATOS = anterior
    rmSync(dir, { recursive: true, force: true })
  })
  const errores = t.mock.method(console, 'error', () => {})
  let hora = 0
  const reloj = () => hora
  const azar = crearAzar(34)
  const primera = preparar(ids, reloj, azar)
  sesiones.push(primera)
  assert.equal(primera.opciones.rapido, false)
  jugar(primera, ids)
  const inicial = primera.estadoHost().juego.estado
  assert.equal(inicial.colores, 6)
  assert.equal(inicial.anillo, 102)
  assert.deepEqual(inicial.jugadores.map(j => j.id), ids)
  assert.ok(inicial.jugadores.every(j => j.fichas.length === 4))

  let acciones = 0
  while (primera.fase === FASE.JUGANDO && primera.estadoHost().juego.estado.fase !== 'elegir' && acciones < 1000) {
    const turno = primera.estadoHost().juego.estado.turno
    const input = entradaOfrecida(primera, ids[turno])
    assert.ok(input, 'Debe ofrecerse una acción al jugador activo')
    hora += 100
    primera.input(ids[turno], input, hora)
    primera.tick()
    acciones++
  }
  assert.equal(primera.fase, FASE.JUGANDO)
  assert.equal(primera.estadoHost().juego.estado.fase, 'elegir')
  const antes = primera.juego.serializar()
  const turnoGuardado = antes.turno
  const elecciones = primera.estadoJugador(ids[turnoGuardado]).mando.sencillo.opciones
  assert.ok(elecciones.length > 1 && elecciones.every(opcion => opcion.input.tipo === INPUT.VOTO && opcion.input.valor.startsWith('ficha-')))
  const carpeta = join(dir, 'partidas')
  const archivos = readdirSync(carpeta)
  assert.equal(archivos.length, 1)
  const archivo = join(carpeta, archivos[0])
  const guardado = JSON.parse(readFileSync(archivo, 'utf8'))
  assert.deepEqual(guardado, { ...antes, formato: 1 })
  primera.cerrar()

  const otrosIds = [...ids.slice(0, 4), 'ficticio-distinto']
  const otro = preparar(otrosIds, reloj, azar)
  sesiones.push(otro)
  assert.equal(otro.opciones.hayPartida, false)
  otro.accion(ACCION.OPCIONES_APP, { reanudar: true })
  assert.notEqual(otro.opciones.reanudar, true)
  otro.cerrar()
  const reordenados = [ids[1], ids[0], ...ids.slice(2)]
  const otroOrden = preparar(reordenados, reloj, azar)
  sesiones.push(otroOrden)
  assert.equal(otroOrden.opciones.hayPartida, false)
  otroOrden.cerrar()
  assert.deepEqual(JSON.parse(readFileSync(archivo, 'utf8')), guardado)

  const reanudada = preparar(ids, reloj, azar)
  sesiones.push(reanudada)
  assert.equal(reanudada.opciones.hayPartida, true)
  assert.equal(reanudada.opciones.reanudar, true)
  assert.equal(reanudada.opciones.rapido, false)
  jugar(reanudada, ids)
  assert.deepEqual(reanudada.juego.serializar(), antes)
  assert.deepEqual(reanudada.estadoHost().juego.estado.jugadores.map(j => j.id), ids)
  reanudada.input('ficticio-distinto', elecciones[0].input, hora)
  assert.deepEqual(reanudada.juego.serializar(), antes)

  while (reanudada.fase === FASE.JUGANDO && acciones < 30000) {
    // Con la partida ganada nadie tiene nada que pulsar: la tele enseña al ganador unos segundos.
    if (reanudada.juego.finalizada) {
      hora += 4000
      reanudada.tick()
      continue
    }
    const turno = reanudada.estadoHost().juego.estado.turno
    const input = entradaOfrecida(reanudada, ids[turno])
    assert.ok(input, 'Debe ofrecerse una acción al jugador activo')
    hora += 100
    reanudada.input(ids[turno], input, hora)
    reanudada.tick()
    acciones++
  }
  assert.equal(reanudada.fase, FASE.RESULTADOS, `Sin terminar tras ${acciones} acciones`)
  assert.equal(reanudada.marcador.length, 5)
  assert.deepEqual(reanudada.marcador.map(j => j.puntos).sort((a, b) => a - b), [0, 0, 0, 0, 100])
  const puntos = { ...reanudada.sala.puntosNoche }
  // El Parchís vale por partida (decisión de Koldo): no suma a la noche.
  assert.equal(Object.values(puntos).reduce((a, b) => a + b, 0), 0)
  assert.deepEqual(readdirSync(carpeta), [])
  reanudada.tick()
  reanudada.input(ids[turnoGuardado], elecciones[0].input, hora)
  assert.deepEqual(reanudada.sala.puntosNoche, puntos)
  reanudada.accion(ACCION.SIGUIENTE)
  assert.equal(reanudada.fase, FASE.MENU)
  assert.deepEqual(reanudada.sala.puntosNoche, puntos)
  assert.deepEqual(readdirSync(carpeta), [])
  assert.deepEqual(errores.mock.calls, [])
  t.diagnostic(`${acciones} acciones ofrecidas, ${hora / 1000} s simulados`)
})
