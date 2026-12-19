import test from 'node:test'
import assert from 'node:assert/strict'
import { puestoDe } from '../../core/cliente/host/plato.js'

// El marcador llega ordenado de mayor a menor puntuación.
const puestos = marcador => marcador.map((_, indice) => puestoDe(marcador, indice))

test('los empatados comparten puesto y el siguiente salta', () => {
  const marcador = [{ puntos: 390 }, { puntos: 390 }, { puntos: 390 }, { puntos: 200 }]
  assert.deepEqual(puestos(marcador), [1, 1, 1, 4])
})

test('sin empates, cada uno su puesto', () => {
  const marcador = [{ puntos: 300 }, { puntos: 200 }, { puntos: 100 }]
  assert.deepEqual(puestos(marcador), [1, 2, 3])
})

test('el orden de la lista no cambia el puesto de un empate', () => {
  const a = [{ puntos: 390 }, { puntos: 390 }]
  const b = [...a].reverse()
  assert.deepEqual(puestos(a), puestos(b))
})
