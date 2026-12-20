import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { crearCtxFalso } from './ayudas/ctx-falso.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'
import QueSuena from '../apps/buzzi/minijuegos/que-suena/server.js'
import { recetas, tocar } from '../apps/buzzi/minijuegos/que-suena/host.js'

const sonidos = JSON.parse(readFileSync(new URL('../apps/buzzi/data/que-suena/sonidos.json', import.meta.url), 'utf8'))
const demo = JSON.parse(readFileSync(new URL('../apps/buzzi/data/que-suena/demo.json', import.meta.url), 'utf8'))
const jugadores = [{ id: 'a', conectado: true }, { id: 'b', conectado: true, cpu: true }]

test('tres sonidos por partida y al menos veinte partidas seguidas sin repetir', () => {
  const { ctx } = crearCtxFalso({ jugadores, contenido: { sonidos } })
  const partidas = Math.floor(sonidos.length / 3)
  assert.ok(partidas >= 20)
  const vistos = new Set()
  for (let partida = 0; partida < partidas; partida++) {
    const juego = new QueSuena(ctx)
    juego.init()
    for (let i = 0; i < 3; i++) {
      const estado = juego.getHostState()
      assert.equal(estado.ronda, i + 1)
      assert.equal(estado.respuesta, null)
      assert.equal(estado.opciones.length, 4)
      vistos.add(estado.sonido)
      juego.tick(juego.hasta)
      assert.ok(juego.getHostState().respuesta)
      juego.tick(juego.hasta)
    }
  }
  assert.equal(vistos.size, partidas * 3)
  assert.equal(ctx.contenido.restante('sonidos'), sonidos.length - partidas * 3)
})

test('cada sonido del banco y de la demo tiene su receta, y no sobra ninguna receta', () => {
  const ids = [...sonidos, ...demo].map(sonido => sonido.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.deepEqual(Object.keys(recetas).sort(), ids.sort())
  for (const receta of Object.values(recetas)) assert.equal(typeof receta, 'function')
})

test('las opciones no se repiten y la respuesta se distingue de las demás', () => {
  for (const sonido of [...sonidos, ...demo]) {
    assert.equal(new Set(sonido.opciones).size, 4, sonido.id)
    assert.equal(sonido.opciones.filter(opcion => opcion === sonido.respuesta).length, 1, sonido.id)
  }
})

test('la pista llega en la segunda escucha y el servidor excluye respuestas inválidas, repetidas y tardías', () => {
  let ahora = 0
  const { ctx, registro } = crearCtxFalso({ jugadores, contenido: { sonidos }, ahora: () => ahora })
  const juego = new QueSuena(ctx)
  juego.init()
  const color = { tipo: INPUT.COLOR, valor: juego.opciones.indexOf(juego.sonido.respuesta) }
  assert.equal(juego.turnoCpu('b', 'normal'), null)
  juego.onPlayerInput('a', color, -1)
  juego.onPlayerInput('a', color, 14000)
  juego.onPlayerInput('otro', color, 1000)
  juego.onPlayerInput('a', { tipo: INPUT.COLOR, valor: 4 }, 1000)
  assert.equal(registro.puntos.length, 0)
  ahora = 5000
  juego.tick(ahora)
  const { mando } = juego.getPlayerState('a')
  assert.equal(mando.modo, MANDO.COLORES)
  assert.equal(mando.texto, juego.sonido.pista)
  juego.onPlayerInput('a', color, ahora)
  juego.onPlayerInput('a', color, ahora)
  assert.deepEqual(registro.puntos.map(p => p.puntos), [80])
  ahora = 7000
  juego.onPlayerInput('b', juego.turnoCpu('b', 'normal'), ahora)
  assert.equal(juego.getHostState().respuesta, juego.sonido.respuesta)
  assert.equal(juego.getPlayerState('a').mando.modo, MANDO.ESPERA)
})

test('sin audio o sin motivo conocido, la vista puede mostrar la pista en silencio', () => {
  assert.equal(tocar('tren', null), null)
  assert.equal(tocar('desconocido', {}), null)
})
