import assert from 'node:assert/strict'
import test from 'node:test'
import { explicar, mover } from '../supervisor/archivos.js'

const fallo = code => Object.assign(new Error(code), { code })

test('mover insiste mientras el antivirus tiene el archivo y no esconde otros errores', async () => {
  let veces = 0
  await mover('a', 'b', { pausa: 1, renombrar: async () => { if (++veces < 4) throw fallo('EPERM') } })
  assert.equal(veces, 4)
  await assert.rejects(mover('a', 'b', { pausa: 1, intentos: 3, renombrar: async () => { veces++; throw fallo('EBUSY') } }), { code: 'EBUSY' })
  assert.equal(veces, 7)
  await assert.rejects(mover('a', 'b', { renombrar: async () => { veces++; throw fallo('ENOENT') } }), { code: 'ENOENT' })
  assert.equal(veces, 8)
})

test('el motivo se cuenta en una línea y sin claves', () => {
  const error = Object.assign(new Error('Git: no se pudo consultar estable'), { detalle: 'fatal: https://yo:secreta@x.test/r\nfin' })
  assert.equal(explicar(error), 'Git: no se pudo consultar estable · fatal: https://***@x.test/r | fin')
})
