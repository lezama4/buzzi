import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crearAvisador, posturaDe, POSTURAS } from './player.js'
import { POSTURAS as DEL_SERVIDOR } from './server.js'

test('la gravedad dice la postura; a medias no es ninguna', () => {
  assert.deepEqual(POSTURAS, DEL_SERVIDOR)
  assert.equal(posturaDe(0, 0, 9.8), 0)
  assert.equal(posturaDe(0.5, -0.3, -9.7), 1)
  assert.equal(posturaDe(0, 9.6, 1), 2)
  assert.equal(posturaDe(9.5, 0.4, 0.8), 3)
  assert.equal(posturaDe(-9.5, 0.4, 0.8), 3)
  assert.equal(posturaDe(0, 6.9, 6.9), null)
  // Del revés (cargador hacia arriba) no vale como "de pie".
  assert.equal(posturaDe(0, -9.8, 0), null)
  assert.equal(posturaDe(NaN, 0, 9.8), null)
  assert.equal(posturaDe(undefined, undefined, undefined), null)
})

test('solo avisa cuando la postura cambia respecto a la que conoce el servidor, sin atosigar', () => {
  const enviados = []
  const avisar = crearAvisador(input => enviados.push(input))
  const mando = { orden: [2, 0, 3, 1], postura: null }
  assert.equal(avisar(null, mando, 0), false)
  assert.equal(avisar(3, mando, 0), true)
  // El servidor aún no lo sabe: se repite, pero no antes de 300 ms.
  assert.equal(avisar(3, mando, 100), false)
  assert.equal(avisar(3, mando, 400), true)
  assert.equal(avisar(3, { ...mando, postura: 3 }, 2000), false)
  assert.equal(avisar(1, { postura: 3 }, 3000), false)
  assert.deepEqual(enviados, [{ tipo: 'color', valor: 2 }, { tipo: 'color', valor: 2 }])
})
