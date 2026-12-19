// Disco lleno o de solo lectura en mitad de la noche: se sigue jugando y no se pierde la partida.
import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { ACCION, FASE } from '../core/compartido/eventos.js'
import { cargarApps, cargarJuegos } from '../core/servidor/registro.js'
import { Salas } from '../core/servidor/salas.js'
import { Sesion } from '../core/servidor/sesion.js'

const absoluta = relativa => fileURLToPath(new URL(relativa, import.meta.url))
const apps = await cargarApps(absoluta('../apps/'))
const registro = await cargarJuegos(absoluta('../apps/buzzi/minijuegos/'))

function crearSesion(dirDatos, codigo = 'ABCD') {
  const ids = ['uno', 'dos', 'tres']
  const perfiles = new Map(ids.map(id => [id, { id, nombre: id, control: 'normal', nivel: 'adulto' }]))
  const salas = new Salas({ perfiles })
  const sala = salas.crear({ codigo })
  for (const id of ids) salas.unirse({ sala: sala.codigo, perfilId: id })
  let hora = 0
  const sesion = new Sesion({ sala, apps, registro, partidaRapida: [...registro.keys()], dirDatos, ahora: () => hora })
  return { sesion, ids, avanzar(ms) { hora += ms; sesion.tick() } }
}

test('la rápida de KabiBuzzi empieza y avanza aunque no se pueda escribir en el directorio de datos', t => {
  const dirDatos = mkdtempSync(join(tmpdir(), 'buzzi-h16-disco-'))
  const errores = t.mock.method(console, 'error', () => {})
  t.mock.method(console, 'warn', () => {})
  const { sesion, ids, avanzar } = crearSesion(dirDatos)
  t.after(() => {
    sesion.cerrar()
    chmodSync(dirDatos, 0o700)
    rmSync(dirDatos, { recursive: true, force: true })
  })
  sesion.accion(ACCION.EMPEZAR)
  for (let i = 0; i < apps.size && sesion.seleccion !== 'buzzi'; i++) sesion.accion(ACCION.MENU_MOVER, { dx: 1 })
  sesion.accion(ACCION.MENU_OK)
  chmodSync(dirDatos, 0o500)
  sesion.accion(ACCION.MENU_OK)
  for (const id of ids) sesion.entendido(id)
  // Guardar la lista de la rápida (recuerdos.json) falla, pero la partida arranca.
  assert.equal(sesion.fase, FASE.JUGANDO)
  // Se saltan todos los minijuegos: cada uno elige y marca contenido al empezar, sin poder guardarlo.
  for (let paso = 0; paso < 400 && sesion.fase === FASE.JUGANDO; paso++) {
    avanzar(2600)
    const estado = sesion.estadoHost()
    if (estado.faseJuego === FASE.EXPLICACION) for (const id of ids) sesion.entendido(id)
    else if (estado.faseJuego === FASE.JUGANDO) sesion.accion(ACCION.SALTAR)
    else if (estado.faseJuego === FASE.MARCADOR) sesion.accion(ACCION.SIGUIENTE)
  }
  assert.equal(sesion.fase, FASE.RESULTADOS)
  assert.deepEqual(errores.mock.calls.map(llamada => String(llamada.arguments[0])), [])
})

test('el presentador escribe en el directorio de datos de la sesión y se borran sus historiales de otras noches', t => {
  const dirDatos = mkdtempSync(join(tmpdir(), 'buzzi-h16-presentador-'))
  t.after(() => rmSync(dirDatos, { recursive: true, force: true }))
  for (const codigo of ['QQQQ', 'ABCD']) writeFileSync(join(dirDatos, `historial-presentador-${codigo}.json`), '{"formato":1,"historial":{}}')
  const { sesion } = crearSesion(dirDatos)
  t.after(() => sesion.cerrar())
  // El de la noche anterior desaparece; el de esta sala (p. ej. tras un reinicio en punto seguro) sigue.
  assert.deepEqual(readdirSync(dirDatos), ['historial-presentador-ABCD.json'])
  const leer = () => readFileSync(join(dirDatos, 'historial-presentador-ABCD.json'), 'utf8')
  const antes = leer()
  for (let i = 0; i < 20; i++) {
    sesion.presentador.decir('inicio', { jugadorId: 'uno', prioridad: 'alta' })
    sesion.presentador.tick()
  }
  assert.notEqual(leer(), antes, 'el presentador no guardó su frase en el directorio de la sesión')
})
