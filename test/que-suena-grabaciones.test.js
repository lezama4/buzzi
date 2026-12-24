import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'

const carpeta = new URL('../apps/buzzi/data/que-suena/', import.meta.url)
const limpio = texto => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

test('cada grabación existe, tiene autor y el autor no chiva la respuesta', () => {
  const sonidos = JSON.parse(readFileSync(new URL('sonidos.json', carpeta)))
  const creditos = readFileSync(new URL('../CREDITOS-SONIDOS.md', carpeta), 'utf8')
  const reales = sonidos.filter(({ audio }) => audio)
  assert.ok(reales.length >= 40)
  assert.deepEqual(reales.map(({ audio }) => audio).sort(), readdirSync(new URL('audios/', carpeta)).sort())
  for (const { id, credito, respuesta } of reales) {
    assert.ok(credito?.includes(' · '), id)
    assert.ok(!limpio(credito).includes(limpio(respuesta)), id)
    assert.ok(creditos.includes('| ' + id + ' |'), id)
  }
})
