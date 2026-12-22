import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { caratulaDe } from '../../core/cliente/host/caratulas.js'
import { dibujoDe, GRUPOS, moverEnRejilla, repartirEnGrupos } from '../../core/cliente/host/fichas.js'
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

test('cada minijuego tiene ficha propia y un solo grupo, y cada grupo cabe en la tele', () => {
  const ids = readdirSync(new URL('../../apps/buzzi/minijuegos/', import.meta.url))
  const repartidos = GRUPOS.flatMap(({ juegos }) => juegos)
  assert.deepEqual([...repartidos].sort(), [...ids].sort())
  for (const { nombre, juegos } of GRUPOS) assert.ok(juegos.length <= 12, nombre)
  assert.equal(new Set(ids.map(dibujoDe)).size, ids.length)
  for (const id of ids) assert.doesNotMatch(dibujoDe(id) ?? 'https:', /https?:|<image|<script|\son\w+=/i, id)
})

test('los grupos sin juegos no salen y uno nuevo cae en el último', () => {
  const grupos = repartirEnGrupos([{ id: 'semaforo' }, { id: 'recien-hecho' }])
  assert.deepEqual(grupos.map(({ id, juegos }) => [id, juegos.map(({ id }) => id)]), [['reflejos', ['semaforo']], ['risas', ['recien-hecho']]])
})

test('las flechas siguen la rejilla y avisan de por dónde se sale', () => {
  assert.deepEqual(moverEnRejilla(1, 10, 4, 'ArrowDown'), { indice: 5 })
  // La última fila va coja: desde una columna sin nada debajo se cae en la última ficha.
  assert.deepEqual(moverEnRejilla(7, 10, 4, 'ArrowDown'), { indice: 9 })
  assert.deepEqual(moverEnRejilla(9, 10, 4, 'ArrowDown'), { salir: 1, vertical: true })
  assert.deepEqual(moverEnRejilla(2, 10, 4, 'ArrowUp'), { salir: -1, vertical: true })
  assert.deepEqual(moverEnRejilla(9, 10, 4, 'ArrowRight'), { salir: 1, vertical: false })
  assert.deepEqual(moverEnRejilla(0, 10, 4, 'ArrowLeft'), { salir: -1, vertical: false })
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
