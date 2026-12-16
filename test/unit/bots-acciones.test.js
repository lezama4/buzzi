import assert from 'node:assert/strict'
import { test } from 'node:test'
import { INPUT, MANDO } from '../../core/compartido/eventos.js'
import { elegirInput } from '../../scripts/bots.js'

test('el bot elige el valor de una ficha de la rejilla', () => {
  const mando = { modo: MANDO.REJILLA, opciones: [{ valor: 12 }, { valor: 'ficha-verde' }] }
  assert.deepEqual(elegirInput(mando, () => 0), { tipo: INPUT.ELEGIR, valor: 12 })
  assert.deepEqual(elegirInput(mando, () => 0.75), { tipo: INPUT.ELEGIR, valor: 'ficha-verde' })
})

test('el bot descarta opciones inválidas y mandos ya completados', () => {
  const azar = () => 0
  assert.equal(elegirInput({ modo: MANDO.REJILLA, opciones: [] }, azar), null)
  assert.equal(elegirInput({ modo: MANDO.REJILLA, opciones: [{ valor: {} }] }, azar), null)
  assert.equal(elegirInput({ modo: MANDO.REJILLA, opciones: [{ valor: 1 }], hecho: true }, azar), null)
})
