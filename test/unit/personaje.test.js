import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { caratulaDe } from '../../core/cliente/host/caratulas.js'
import { bocaEn, CARAS, crearPersonaje } from '../../core/cliente/host/personaje.js'

test('todos los juegos del menú tienen carátula propia y sin nada de fuera', () => {
  const apps = new URL('../../apps/', import.meta.url)
  const dibujos = new Set()
  for (const id of readdirSync(apps).filter(id => existsSync(new URL(id + '/manifest.json', apps)))) {
    const dibujo = caratulaDe(id)
    assert.ok(dibujo, id)
    assert.doesNotMatch(dibujo, /https?:|<image|<script|\son\w+=/i, id)
    dibujos.add(dibujo)
  }
  assert.ok(dibujos.size >= 9)
  assert.equal(caratulaDe('nuevo'), null)
  assert.equal(caratulaDe('toString'), null)
})

test('el presentador mueve la boca al hablar, pone la cara que toca y vuelve a la suya', t => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  let hora = 0
  let sonando = false
  const nodo = { dataset: {} }
  const personaje = crearPersonaje(nodo, { sonando: () => sonando, ahora: () => hora })
  const pasar = ms => { for (let i = 0; i < ms / 110; i++) { hora += 110; t.mock.timers.tick(110) } }
  assert.equal(nodo.dataset.boca, 'normal')
  personaje.decir('Hola, familia')
  const bocas = new Set()
  for (let i = 0; i < 6; i++) { pasar(110); bocas.add(nodo.dataset.boca) }
  assert.ok(bocas.size >= 3)
  pasar(1000)
  assert.equal(nodo.dataset.habla, 'false')
  personaje.poner('sorpresa', 500)
  assert.equal(nodo.dataset.boca, 'sorpresa')
  pasar(700)
  assert.equal(nodo.dataset.cara, 'normal')
  sonando = true
  pasar(110)
  assert.equal(nodo.dataset.habla, 'true')
  sonando = false
  personaje.poner('no existe')
  assert.equal(nodo.dataset.cara, 'normal')
  for (const cara of CARAS) assert.equal(bocaEn(cara, false, 3), cara)
})
