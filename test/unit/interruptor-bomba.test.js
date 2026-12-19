import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { ACCION, MANDO } from '../../core/compartido/eventos.js'
import { validaAccion } from '../../core/servidor/seguridad.js'
import { cargarApps, cargarJuegos } from '../../core/servidor/registro.js'
import { Salas } from '../../core/servidor/salas.js'
import { Sesion } from '../../core/servidor/sesion.js'

const ruta = ruta => fileURLToPath(new URL(ruta, import.meta.url))

test('seguridad: OPCIONES_APP acepta solo { bomba: boolean }', () => {
  for (const datos of [{ bomba: true }, { bomba: false }]) assert.equal(validaAccion({ accion: ACCION.OPCIONES_APP, datos }), true)
  for (const datos of [{ bomba: 'si' }, { bomba: true, x: 1 }, { bomba: true, porEquipos: true }]) {
    assert.equal(validaAccion({ accion: ACCION.OPCIONES_APP, datos }), false)
  }
})

async function crear() {
  const salas = new Salas()
  const sala = salas.crear()
  for (const id of ['atxitxe', 'leire']) salas.unirse({ sala: sala.codigo, perfilId: id })
  const registro = await cargarJuegos(ruta('../fixtures/minijuegos'))
  const apps = await cargarApps(ruta('../../apps'))
  apps.set('bingo', { manifest: { id: 'bingo', estado: 'proximamente' } })
  const sesion = new Sesion({ sala, apps, registro, partidaRapida: ['eco'], ahora: () => 100, liberar: id => salas.liberar(sala, id) })
  sesion.accion(ACCION.EMPEZAR)
  sesion.accion(ACCION.MENU_OK)
  return sesion
}

test('sesión: la bomba se guarda en buzzi, sale en la preparación y llega al juego', async () => {
  const sesion = await crear()
  assert.equal(sesion.preparacion().bomba, false)
  sesion.accion(ACCION.OPCIONES_APP, { bomba: true })
  assert.equal(sesion.preparacion().bomba, true)
  // Elegir minijuegos no la apaga.
  sesion.accion(ACCION.OPCIONES_APP, { modo: 'rapida' })
  assert.equal(sesion.preparacion().bomba, true)
  sesion.accion(ACCION.ELEGIR_JUGADORES, { perfiles: ['atxitxe', 'leire'] })
  sesion.accion(ACCION.MENU_OK)
  sesion.entendido('atxitxe')
  sesion.entendido('leire')
  assert.equal(sesion.juego.usarBomba, true)
})

test('sesión: sin activarla, la partida no usa la bomba', async () => {
  const sesion = await crear()
  sesion.accion(ACCION.ELEGIR_JUGADORES, { perfiles: ['atxitxe', 'leire'] })
  sesion.accion(ACCION.MENU_OK)
  sesion.entendido('atxitxe')
  sesion.entendido('leire')
  assert.equal(sesion.juego.usarBomba, false)
})

test('sesión: con bomba activada, al final de la partida estalla; sin activar, no', async () => {
  for (const activar of [true, false]) {
    const sesion = await crear()
    if (activar) sesion.accion(ACCION.OPCIONES_APP, { bomba: true })
    sesion.accion(ACCION.ELEGIR_JUGADORES, { perfiles: ['atxitxe', 'leire'] })
    sesion.accion(ACCION.MENU_OK)
    sesion.entendido('atxitxe')
    sesion.entendido('leire')
    sesion.juego.accion(ACCION.SIGUIENTE)
    sesion.juego.accion(ACCION.SALTAR)
    for (let i = 0; i < 3; i++) sesion.juego.onPlayerInput('atxitxe', { tipo: 'pulsar' }, 100)
    const marcador = sesion.juego.getHostState().marcador
    assert.equal(marcador.filter(f => f.bomba).length, activar ? 1 : 0)
  }
})
