import assert from 'node:assert/strict'
import { test } from 'node:test'
import { crearCaricatura, deformarRetrato } from '../../core/cliente/host/caricatura.js'

test('la lupa muestrea el centro y conserva el borde con el mismo resultado en cada pasada', () => {
  const lado = 11
  const indice = (x, y) => (y * lado + x) * 4
  const pixeles = new Uint8ClampedArray(lado * lado * 4).fill(128)
  pixeles.set([170, 128, 128, 127], indice(7, 5))

  const salida = deformarRetrato(pixeles, lado)
  assert.deepEqual(salida, deformarRetrato(pixeles, lado))
  assert.deepEqual([...salida.slice(indice(8, 5), indice(8, 5) + 4)], [183, 126, 126, 127])
  assert.deepEqual(salida.slice(0, 4), pixeles.slice(0, 4))
  assert.deepEqual([...pixeles.slice(indice(7, 5), indice(7, 5) + 4)], [170, 128, 128, 127])
})

test('mantiene el emoji si no se recibe un JPEG', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, {
    headers: { 'Content-Type': 'image/svg+xml' },
  }))
  assert.equal(await crearCaricatura('/fotos/leire.jpg?v=1', '#e53935'), null)
})
