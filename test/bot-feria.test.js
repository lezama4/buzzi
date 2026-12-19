import assert from 'node:assert/strict'
import test from 'node:test'
import { FASE_CARGA, INPUT, MANDO } from '../core/compartido/eventos.js'
import { entradaBarracas } from '../scripts/bots.js'

test('el bot de feria elige una atracción, apunta y lanza o fija el barrido', () => {
  const accion = datos => entradaBarracas(datos, () => .5, 'diana')
  assert.deepEqual(accion({ modo: MANDO.VOTAR, opciones: [{ valor: 'diana' }] }), { tipo: INPUT.VOTO, valor: 'diana' })
  assert.deepEqual(accion({ modo: MANDO.APUNTAR, apuntado: false }), { tipo: INPUT.APUNTAR, x: .5, y: .5 })
  assert.deepEqual(accion({ modo: MANDO.APUNTAR, apuntado: true }), { tipo: INPUT.LANZAR, intensidad: .8 })
  assert.deepEqual(accion({ modo: MANDO.PULSADOR }), { tipo: INPUT.PULSAR })
  assert.equal(accion({ modo: MANDO.APUNTAR, puedeTirar: false }), null)
  for (const cargando of [false, true]) {
    assert.deepEqual(accion({ modo: MANDO.POTENCIA, cargando }), {
      tipo: INPUT.CARGAR, fase: cargando ? FASE_CARGA.FIN : FASE_CARGA.INICIO,
    })
  }
})
