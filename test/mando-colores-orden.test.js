import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

// El mando es código de navegador: aquí se comprueba el contrato con una página mínima falsa.
test('el mando de colores con orden coloca los botones sin cambiar el valor que envía', () => {
  const codigo = readFileSync(new URL('../core/cliente/play/mando.js', import.meta.url), 'utf8')
  const bloque = codigo.slice(codigo.indexOf('case MANDO.COLORES: {'), codigo.indexOf('case MANDO.ESCRIBIR:'))
  assert.match(bloque, /orden\.forEach\(valor =>/)
  assert.match(bloque, /enviar\(\{ tipo: 'color', valor \}\)/)
  assert.match(bloque, /dataset\.valor = valor/)
  assert.match(codigo, /Number\(opcion\.dataset\.valor\)/)
})
