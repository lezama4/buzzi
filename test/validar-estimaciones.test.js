import assert from 'node:assert/strict'
import test from 'node:test'
import { VALIDADORES } from '../scripts/validar.js'

test('el validador de estimaciones exige intervalo, nota y procedencia', () => {
  const validar = VALIDADORES['se-acerca-mas/preguntas.json']
  const original = {
    id: 'muestra', nivel: 'normal', pregunta: '¿Cuántas hay?', unidad: 'fichas', escena: 'fichas',
    minimo: 1, maximo: 60, respuesta: 20, fuente: 'Cálculo local', verificado: true,
    nota: 'Eran 20.',
  }
  assert.deepEqual(validar([original]), [])
  for (const cambios of [{ minimo: 22 }, { nota: '' }, { fuente: '' }, { verificado: false }]) {
    assert.ok(validar([{ ...original, ...cambios }]).length)
  }
})
