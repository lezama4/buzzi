import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { MINIJUEGOS_RAPIDA, sortearRapida } from '../apps/buzzi/server.js'
import { ACCION, FASE } from '../core/compartido/eventos.js'
import { vecesDe } from '../core/compartido/veces.js'
import { crearContenido } from '../core/servidor/contenido/index.js'
import { cargarApps, cargarJuegos } from '../core/servidor/registro.js'
import { Salas } from '../core/servidor/salas.js'
import { validaAccion } from '../core/servidor/seguridad.js'
import { crearContenidoDeSesion, Sesion } from '../core/servidor/sesion.js'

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

test('nada se recorta: cinco juegos a cinco son veinticinco partidas y la rápida respeta las veces', async () => {
  const cinco = ['machaca-boton', 'cazador', 'semaforo', 'que-ha-contestado', 'el-mentiroso']
  const { sesion } = await crear()
  for (const minijuego of cinco) sesion.accion(ACCION.OPCIONES_APP, { minijuego, veces: 5 })
  sesion.accion(ACCION.OPCIONES_APP, { modo: 'manual', juegos: cinco })
  sesion.accion(ACCION.MENU_OK)
  sesion.accion(ACCION.SALTAR)
  assert.equal(sesion.estadoHost().juego.total, 25)

  const juegos = Array.from({ length: 20 }, (_, i) => ({ meta: { id: 'j' + i } }))
  let semilla = 0
  const azar = () => (semilla = (semilla + .37) % 1)
  const plan = sortearRapida(juegos, azar, [], () => 3)
  assert.equal(new Set(plan).size, MINIJUEGOS_RAPIDA)
  assert.equal(plan.length, MINIJUEGOS_RAPIDA * 3)
})

test('cuando se acaba lo nuevo vuelve lo más antiguo, y solo lo justo', t => {
  const dirSaves = mkdtempSync(join(tmpdir(), 'renovar-'))
  t.after(() => rmSync(dirSaves, { recursive: true, force: true }))
  let dia = 0
  const contenido = crearContenido({ dirSaves, aleatorio: () => 0, ahora: () => new Date(2026, 0, ++dia) })
  contenido.cargar('x/cosas', ['a', 'b', 'c', 'd', 'e'].map(id => ({ id })))
  for (const id of ['c', 'a', 'e', 'b']) contenido.mostrado('x/cosas', id)
  contenido.renovar('x/cosas', 1)
  assert.deepEqual(contenido.elegir('x/cosas', 9).map(({ id }) => id), ['d'])
  contenido.renovar('x/cosas', 3)
  assert.deepEqual(contenido.elegir('x/cosas', 9).map(({ id }) => id).sort(), ['a', 'c', 'd'])
  contenido.renovar('x/cosas', 99)
  assert.equal(contenido.restante('x/cosas'), 5)
})

test('ningún minijuego con banco propio se queda sin contenido aunque ya haya salido todo', async t => {
  const dirSaves = mkdtempSync(join(tmpdir(), 'gastado-'))
  t.after(() => rmSync(dirSaves, { recursive: true, force: true }))
  const contenido = crearContenidoDeSesion({ dirSaves, aleatorio: () => 0.5 })
  const registro = await cargarJuegos(ruta('apps/buzzi/minijuegos'))
  for (const [id, { meta, Clase }] of registro) {
    if (!contenido.renovable(id)) continue
    const juego = contenido.paraMinijuego(id, false)
    const gastar = nombre => { for (const { id } of juego.elegir(nombre, { n: 9999 })) juego.mostrado(nombre, id) }
    for (const nombre of ['elementos', 'preguntas', 'datos', 'frases', 'palabras', 'cosas', 'garabatos', 'titulos', 'formas', 'retos', 'sonidos',
      'canciones', 'combinaciones', 'plantillas']) gastar(nombre)
    const necesarias = Clase.elementosPorPartida ?? 1
    contenido.renovarMinijuego(id, necesarias)
    assert.ok(contenido.restanteMinijuego(id) >= Math.min(necesarias, 1), meta.nombre)
  }
})

test('solo se aceptan de una a nueve veces, y lo guardado que no cuadre vale una', () => {
  const valida = datos => validaAccion({ accion: ACCION.OPCIONES_APP, datos })
  assert.equal(valida({ minijuego: 'cazador', veces: 9 }), true)
  for (const datos of [{ minijuego: 'cazador', veces: 10 }, { minijuego: 'cazador', veces: 0 }, { minijuego: 'cazador', veces: '2' }, { veces: 2 },
    { minijuego: 'cazador', veces: 2, modo: 'rapida' }]) assert.equal(valida(datos), false, JSON.stringify(datos))
  assert.equal(vecesDe({ a: 99 }, 'a'), 1)
  assert.equal(vecesDe(null, 'a'), 1)
  assert.equal(vecesDe({}, 'toString'), 1)
})
