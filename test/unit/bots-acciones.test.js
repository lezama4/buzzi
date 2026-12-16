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

test('el bot de Bingo marca solo bolas cantadas y espera si el bombo está en pausa', () => {
  const mando = { modo: MANDO.CARTON, carton: [[1, null, 2], [3, 4, null]], salidos: [1, 2], marcados: [1] }
  assert.deepEqual(elegirInput(mando), { tipo: INPUT.ELEGIR, valor: 2 })
  mando.marcados.push(2)
  assert.equal(elegirInput(mando).valor, 'linea')
  mando.lineaCantada = true
  assert.equal(elegirInput(mando), null)
  mando.salidos.push(3, 4)
  mando.marcados.push(3, 4)
  assert.equal(elegirInput(mando).valor, 'bingo')
  assert.equal(elegirInput({ ...mando, pausa: true }), null)
  assert.equal(elegirInput({ ...mando, bloqueo: true }), null)
})
