import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crearMedidor } from '../../core/servidor/latencia.js'

test('calcula media, percentil 95 y desviación media absoluta', () => {
  const medidor = crearMedidor()
  for (let i = 1; i <= 20; i++) medidor.registrar(i)
  assert.deepEqual(medidor.resumen(), { muestras: 20, media: 10.5, p95: 19, jitter: 5 })
})

test('descarta muestras inválidas y conserva solo la ventana reciente', () => {
  const medidor = crearMedidor({ ventana: 2 })
  assert.equal(medidor.resumen(), null)
  for (const valor of [-1, 5001, NaN, Infinity, '2', null]) medidor.registrar(valor)
  assert.equal(medidor.resumen(), null)
  for (const valor of [1, 2, 4]) medidor.registrar(valor)
  assert.deepEqual(medidor.resumen(), { muestras: 2, media: 3, p95: 4, jitter: 1 })
})
