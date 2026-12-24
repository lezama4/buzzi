import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { crearPlato3d } from '../core/cliente/host/plato3d.js'

test('sin WebGL 2 el plató avisa y la tele se queda con los atriles planos', () => {
  assert.throws(() => crearPlato3d({ getContext: () => null }), /WebGL 2/)
})

test('cada perfil de la familia tiene su figura en el plató', () => {
  const fuente = readFileSync(new URL('../core/cliente/host/plato3d.js', import.meta.url), 'utf8')
  const aspectos = fuente.slice(fuente.indexOf('const ASPECTOS'), fuente.indexOf('const ASPECTO_CPU'))
  const perfiles = JSON.parse(readFileSync(new URL('../config/jugadores.json', import.meta.url), 'utf8'))
  for (const { id } of perfiles) assert.match(aspectos, new RegExp(`\\b${id}: \\{`))
})
