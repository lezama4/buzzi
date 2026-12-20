import { test } from 'node:test'
import assert from 'node:assert/strict'
import { colorMedio } from './player.js'

test('el color medio de una foto es un solo número 0xRRGGBB', () => {
  assert.equal(colorMedio(new Uint8ClampedArray([255, 0, 0, 255, 255, 0, 0, 255])), 0xff0000)
  assert.equal(colorMedio(new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255])), 0x808080)
  assert.equal(colorMedio(new Uint8ClampedArray([10, 20, 30, 0])), 0x0a141e)
  assert.equal(colorMedio(new Uint8ClampedArray(0)), 0)
  const color = colorMedio(new Uint8ClampedArray(32 * 32 * 4).fill(255))
  assert.ok(Number.isInteger(color) && color >= 0 && color <= 0xffffff)
})
