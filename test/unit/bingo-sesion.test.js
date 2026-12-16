import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ACCION, FASE, MANDO } from '../../core/compartido/eventos.js'
import { Sesion } from '../../core/servidor/sesion.js'
import { validaAccion } from '../../core/servidor/seguridad.js'
import { cargarApps } from '../../core/servidor/registro.js'
import { leerArgumentos } from '../../scripts/bots.js'

test('opciones de Bingo: límites de red y formatos del simulador', () => {
  const valida = datos => validaAccion({ accion: ACCION.OPCIONES_APP, datos })
  for (const bolas of [30, 60, 90]) {
    assert.ok(valida({ bolas }))
    assert.equal(leerArgumentos(['--app', 'bingo', '--bolas', String(bolas)]).bolas, bolas)
  }
  for (const datos of [{ bolas: '30' }, { bolas: 50 }, { bolas: 60, pausa: true }, { pausa: 1 }, { velocidad: 'otra' }]) {
    assert.equal(valida(datos), false)
  }
  assert.ok(valida({ pausa: true }))
  assert.ok(valida({ partidas: 3 }))
  assert.equal(valida({ partidas: 2 }), false)
  assert.equal(valida({ pausa: true, modo: 'rapida' }), false)
  assert.ok(valida({ velocidad: 'rapida' }))
  assert.throws(() => leerArgumentos(['--app', 'bingo', '--bolas', '40']))
  assert.throws(() => leerArgumentos(['--bolas', '60']))
})

test('Bingo conserva el formato del anfitrión, añade un rival a solas y protege el cartón', async () => {
  const apps = await cargarApps('apps')
  const sala = { jugadores: [{ id: 'a', conectado: true, control: 'sencillo' }], anfitrionId: 'a',
    dispositivos: new Map(), puntosNoche: {} }
  const sesion = new Sesion({ sala, apps, registro: new Map() })
  sesion.accion(ACCION.EMPEZAR)
  sesion.accion(ACCION.MENU_MOVER, { dx: 1 })
  sesion.accion(ACCION.MENU_OK)
  assert.equal(sesion.estadoJugador('a').preparacion.bolas, 30)
  sesion.accion(ACCION.OPCIONES_APP, { bolas: 90 })
  sesion.accion(ACCION.OPCIONES_APP, { partidas: 3 })
  assert.equal(sesion.estadoJugador('a').preparacion.partidas, 3)
  sesion.accion(ACCION.OPCIONES_APP, { bolas: 7 })
  assert.equal(sesion.estadoHost().opciones.bolas, 90)
  sesion.accion(ACCION.MENU_OK)
  sesion.entendido('a')
  assert.equal(sesion.fase, FASE.JUGANDO)
  const { mando } = sesion.estadoJugador('a')
  assert.equal(mando.modo, MANDO.CARTON)
  assert.equal(mando.carton[0].length, 9)
  assert.equal(mando.automatico, true)
  const jugadores = sesion.estadoHost().juego.estado.jugadores
  assert.equal(jugadores.length, 2)
  assert.ok(jugadores.every(j => j.carton.flat().every(n => n === null)))
  sesion.accion(ACCION.TERMINAR)
  assert.equal(sesion.fase, FASE.RESULTADOS)
})
