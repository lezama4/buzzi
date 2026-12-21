import test from 'node:test'
import assert from 'node:assert/strict'
import { duracionGlobo } from '../core/compartido/globo.js'

test('el globo dura 4 s mínimo, ~1 s cada 3 palabras y 7 s máximo', () => {
  assert.equal(duracionGlobo('Hola'), 4000)
  assert.equal(duracionGlobo(Array(18).fill('a').join(' ')), 6000)
  assert.equal(duracionGlobo(Array(60).fill('a').join(' ')), 7000)
  assert.equal(duracionGlobo(undefined), 4000)
})
