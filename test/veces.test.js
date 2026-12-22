import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import Partida, { MINIJUEGOS_RAPIDA, sortearRapida } from '../apps/buzzi/server.js'
import { ACCION, FASE } from '../core/compartido/eventos.js'
import { vecesDe } from '../core/compartido/veces.js'
import { cargarApps, cargarJuegos } from '../core/servidor/registro.js'
import { Salas } from '../core/servidor/salas.js'
import { validaAccion } from '../core/servidor/seguridad.js'
import { Sesion } from '../core/servidor/sesion.js'

const ruta = carpeta => fileURLToPath(new URL('../' + carpeta, import.meta.url))

async function crear(dirDatos) {
  const salas = new Salas()
  const sala = salas.crear()
  for (const perfilId of ['leire', 'amets']) salas.unirse({ sala: sala.codigo, perfilId })
  let hora = 0
  const sesion = new Sesion({
    sala, apps: await cargarApps(ruta('apps')), registro: await cargarJuegos(ruta('apps/buzzi/minijuegos')),
    partidaRapida: ['cazador', 'machaca-boton'], ahora: () => hora, dirDatos,
  })
  sesion.accion(ACCION.EMPEZAR)
  sesion.accion(ACCION.MENU_OK)
  return { sesion, avanzar: ms => { hora += ms; sesion.tick() } }
}

test('un minijuego puesto a tres se juega tres veces seguidas y solo se explica la primera', async t => {
  const dirDatos = mkdtempSync(join(tmpdir(), 'veces-'))
  t.after(() => rmSync(dirDatos, { recursive: true, force: true }))
  const { sesion, avanzar } = await crear(dirDatos)
  sesion.accion(ACCION.OPCIONES_APP, { minijuego: 'machaca-boton', veces: 3 })
  sesion.accion(ACCION.OPCIONES_APP, { modo: 'manual', juegos: ['machaca-boton', 'cazador'] })
  assert.deepEqual(sesion.estadoHost().planBuzzi.veces, { 'machaca-boton': 3 })
  sesion.accion(ACCION.MENU_OK)
  sesion.accion(ACCION.SALTAR)
  const jugado = []
  for (let i = 0; i < 4; i++) {
    const { faseJuego, juego } = sesion.estadoHost()
    assert.equal(faseJuego, FASE.CORTINILLA)
    assert.equal(juego.total, 4)
    avanzar(2500)
    const fase = sesion.estadoHost().faseJuego
    jugado.push([juego.id, juego.repeticion?.vez ?? null, fase])
    if (fase === FASE.EXPLICACION) sesion.accion(ACCION.SALTAR)
    assert.equal(sesion.estadoHost().faseJuego, FASE.JUGANDO)
    sesion.accion(ACCION.SALTAR)
    sesion.accion(ACCION.SIGUIENTE)
  }
  assert.deepEqual(jugado, [
    ['machaca-boton', 1, FASE.EXPLICACION], ['machaca-boton', 2, FASE.JUGANDO], ['machaca-boton', 3, FASE.JUGANDO],
    ['cazador', null, FASE.EXPLICACION],
  ])
  // Otra noche, con el servidor recién arrancado, sigue puesto; volver a uno lo olvida.
  const otra = (await crear(dirDatos)).sesion
  assert.deepEqual(otra.estadoHost().planBuzzi.veces, { 'machaca-boton': 3 })
  otra.accion(ACCION.OPCIONES_APP, { minijuego: 'machaca-boton', veces: 1 })
  assert.deepEqual(otra.estadoHost().planBuzzi.veces, {})
})

test('la rápida no se alarga: los que se repiten gastan de sus partidas', () => {
  const juegos = Array.from({ length: 20 }, (_, i) => ({ meta: { id: 'j' + i } }))
  let semilla = 0
  const azar = () => (semilla = (semilla + .37) % 1)
  const plan = sortearRapida(juegos, azar, [], () => 3)
  assert.equal(plan.length, MINIJUEGOS_RAPIDA)
  assert.equal(new Set(plan).size, 4)
  assert.equal(new Set(sortearRapida(juegos, azar)).size, MINIJUEGOS_RAPIDA)
})

test('con poco contenido nuevo se juega menos veces en lugar de repetir preguntas', () => {
  const registro = new Map([['x', { meta: { id: 'x', nombre: 'X', jugadores_min: 1, jugadores_max: 5, usa_contenido: true }, Clase: { elementosPorPartida: 3 } }]])
  const veces = restante => Partida.planificar(registro, ['x'], 3, { modo: 'rapida' }, 0, { restanteMinijuego: () => restante }, { x: 5 }).veces.x
  assert.deepEqual([100, 7, 2].map(veces), [5, 2, 1])
})

test('solo se aceptan de una a cinco veces, y lo guardado que no cuadre vale una', () => {
  const valida = datos => validaAccion({ accion: ACCION.OPCIONES_APP, datos })
  assert.equal(valida({ minijuego: 'cazador', veces: 5 }), true)
  for (const datos of [{ minijuego: 'cazador', veces: 6 }, { minijuego: 'cazador', veces: 0 }, { minijuego: 'cazador', veces: '2' }, { veces: 2 },
    { minijuego: 'cazador', veces: 2, modo: 'rapida' }]) assert.equal(valida(datos), false, JSON.stringify(datos))
  assert.equal(vecesDe({ a: 99 }, 'a'), 1)
  assert.equal(vecesDe(null, 'a'), 1)
  assert.equal(vecesDe({}, 'toString'), 1)
})
