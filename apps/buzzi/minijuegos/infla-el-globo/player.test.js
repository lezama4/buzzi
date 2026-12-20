import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crearMedidor, volumenDe, UMBRAL, TOPE } from './player.js'
import { normalizarAccion } from '../../../../core/entrada/acciones.js'

test('el volumen RMS de un bloque en silencio es 0 y el de una onda cuadrada, su altura', () => {
  assert.equal(volumenDe(new Float32Array(8)), 0)
  assert.ok(Math.abs(volumenDe([0.5, -0.5, 0.5, -0.5]) - 0.5) < 1e-9)
  assert.equal(volumenDe([]), 0)
})

test('por debajo del umbral no envía nada; soplando envía números entre 0 y 1 y repite el latido', () => {
  const enviados = []
  const medir = crearMedidor(input => enviados.push(input))
  assert.equal(medir(UMBRAL / 2, 0), false)
  assert.equal(medir(TOPE * 3, 100), true)
  // Mismo volumen: calla hasta que toca el latido.
  assert.equal(medir(TOPE * 3, 200), false)
  assert.equal(medir(TOPE * 3, 400), true)
  // Al dejar de soplar avisa una vez y vuelve a callar.
  assert.equal(medir(0, 500), true)
  assert.equal(medir(0, 2000), false)
  assert.deepEqual(enviados.map(({ intensidad }) => intensidad), [1, 1, 0])
  for (const input of enviados) {
    assert.deepEqual(Object.keys(input), ['tipo', 'intensidad'])
    assert.deepEqual(normalizarAccion(input), input)
  }
})
