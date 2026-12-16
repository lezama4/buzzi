// Comprueba que el contrato de eventos se carga y no tiene nombres repetidos.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EV } from '../core/compartido/eventos.js'

test('los eventos no se repiten', () => {
  const valores = Object.values(EV)
  assert.equal(new Set(valores).size, valores.length)
})
