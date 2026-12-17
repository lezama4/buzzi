import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { repartirEquipos } from '../apps/buzzi/equipos.js'
import DibujaEnEquipo from '../apps/buzzi/minijuegos/pictionary-equipos/server.js'
import { adaptarMando } from '../core/entrada/mandos.js'
import { INPUT, MANDO, NIVEL } from '../core/compartido/eventos.js'

const humano = (id, nivel = NIVEL.ADULTO) => ({ id, nombre: id, nivel, conectado: true, puntos: 0 })
const cpu = id => ({ ...humano(id), cpu: true })
const color = valor => ({ tipo: INPUT.COLOR, valor })
const dibujo = [{ id: 'linea', puntos: [{ x: 0.1, y: 0.2 }, { x: 0.3, y: 0.4 }] }]
const palabras = ['Cometa', 'Tambor', 'Pato', 'Nave'].map((palabra, i) => ({ id: 'p' + i, palabra }))

function equipo(sol, luna) {
  return [
    { id: 'sol', nombre: 'Equipo Sol', miembros: sol },
    { id: 'luna', nombre: 'Equipo Luna', miembros: luna },
  ]
}

function preparar(jugadores, { equipos, azar = () => 0, banco = palabras } = {}) {
  let ahora = 0
  let final = 0
  const mostradas = []
  const anotaciones = []
  const juego = new DibujaEnEquipo({
    jugadores: () => jugadores, ahora: () => ahora, aleatorio: azar, opciones: { equipos },
    contenido: {
      elegir(coleccion, { n }) {
        assert.equal(coleccion, 'palabras')
        return banco.slice(0, n)
      },
      mostrado: (coleccion, id) => mostradas.push([coleccion, id]),
    },
    actualizar() {},
    sumarPuntos(id, puntos) {
      anotaciones.push([id, puntos])
      jugadores.find(jugador => jugador.id === id).puntos += puntos
    },
    terminar() { final++ },
  })
  juego.init()
  return {
    juego, mostradas, anotaciones, get final() { return final },
    tick(t) { ahora = t; juego.tick(t) },
  }
}

test('el reparto equilibra tamaños, mezcla niveles y no separa a los humanos de todos sus pares', () => {
  const cuatro = [humano('a', NIVEL.NINO), humano('b', NIVEL.NINO), humano('c'), humano('d')]
  const dos = repartirEquipos(cuatro, () => 0)
  assert.deepEqual(dos.map(({ id }) => id), ['sol', 'luna'])
  for (const { miembros } of dos) {
    assert.equal(miembros.length, 2)
    assert.equal(miembros.filter(id => id === 'a' || id === 'b').length, 1)
  }
  assert.notDeepEqual(dos, repartirEquipos(cuatro, () => 0.999))
  const cinco = [humano('a'), humano('b'), humano('c'), cpu('cpu-1'), cpu('cpu-2')]
  const reparto = repartirEquipos(cinco, () => 0.3)
  assert.deepEqual(reparto.map(({ miembros }) => miembros.length).sort(), [2, 3])
  assert.deepEqual(reparto.map(({ miembros }) => miembros.filter(id => id.startsWith('cpu-')).length), [1, 1])
  assert.equal(new Set(reparto.flatMap(({ miembros }) => miembros)).size, cinco.length)
})

test('el banco real conserva las 300 palabras y la demo es un banco separado', async () => {
  const datos = nombre => new URL('../apps/buzzi/data/pictionary-equipos/' + nombre, import.meta.url)
  const real = JSON.parse(await readFile(datos('palabras.json'), 'utf8'))
  const demo = JSON.parse(await readFile(datos('demo.json'), 'utf8'))
  assert.equal(new Set(real.map(({ palabra }) => palabra)).size, 300)
  assert.equal(real.filter(({ nivel }) => nivel === 'facil').length, 150)
  assert.equal(real.filter(({ nivel }) => nivel === 'normal').length, 150)
  assert.ok(demo.length >= 4)
})

test('dos humanos cooperan: nadie salvo el dibujante conoce la respuesta antes de elegir', () => {
  const entorno = preparar([humano('a'), humano('b')])
  const { juego, anotaciones, mostradas } = entorno
  assert.equal(juego.getHostState().cooperativo, true)
  assert.equal(juego.getPlayerState('a').mando.texto, 'Cometa')
  assert.deepEqual(mostradas, [['palabras', 'p0']])
  assert.equal(juego.getPlayerState('b').mando.modo, MANDO.ESPERA)
  assert.ok(!JSON.stringify(juego.getHostState()).includes('Cometa'))
  juego.trazos('b', dibujo, 100)
  assert.equal(juego.getHostState().dibujo.length, 0)
  juego.trazos('a', dibujo, 100)
  const opciones = juego.getPlayerState('b').mando
  assert.equal(opciones.modo, MANDO.COLORES)
  assert.equal(adaptarMando(opciones, 'sencillo').sencillo.opciones.length, 4)
  assert.equal(opciones.correcta, undefined)
  assert.equal(mostradas.length, 4)
  juego.getPlayerState('b')
  assert.equal(mostradas.length, 4, 'no se vuelve a marcar el mismo contenido')
  juego.onPlayerInput('a', color(0), 200)
  assert.deepEqual(anotaciones, [])
  juego.onPlayerInput('b', color(0), 200)
  juego.onPlayerInput('b', color(0), 201)
  assert.deepEqual(anotaciones, [['a', 60], ['b', 60]])
  assert.equal(juego.getHostState().equipos[0].puntos, 60)
  assert.equal(juego.getHostState().resultado.palabra, 'Cometa')
  entorno.tick(1400)
  assert.equal(juego.getPlayerState('b').mando.modo, MANDO.DIBUJAR, 'los dos dibujan por turno')
})

test('un equipo de una persona dibuja con apoyo virtual y el rival puede robar', () => {
  const azar = [0, 0.99]
  const entorno = preparar([humano('a'), humano('b'), humano('c')], {
    equipos: equipo(['a'], ['b', 'c']), azar: () => azar.shift() ?? 0,
  })
  const { juego, anotaciones } = entorno
  juego.trazos('a', dibujo, 100)
  assert.equal(juego.getPlayerState('b').mando.modo, MANDO.ESPERA)
  entorno.tick(7199)
  assert.equal(juego.getHostState().fase, 'dibuja')
  entorno.tick(7200)
  assert.equal(juego.getHostState().fase, 'robo')
  assert.equal(juego.getPlayerState('a').mando.modo, MANDO.ESPERA)
  assert.equal(juego.getPlayerState('b').mando.modo, MANDO.COLORES)
  assert.equal(juego.getPlayerState('c').mando.modo, MANDO.COLORES)
  assert.ok(!JSON.stringify(juego.getHostState()).includes('Cometa'))
  juego.onPlayerInput('b', color(0), 7201)
  juego.onPlayerInput('c', color(0), 7202)
  assert.deepEqual(anotaciones, [['b', 35], ['c', 35]])
  assert.equal(juego.getHostState().equipos[1].puntos, 35)
  assert.equal(juego.getHostState().resultado.motivo, 'robo')
})

test('dos humanos y una CPU compiten: la CPU solo adivina tras recibir dibujo', () => {
  const entorno = preparar([humano('a'), humano('b'), cpu('cpu-1')], {
    equipos: equipo(['a', 'cpu-1'], ['b']),
  })
  const { juego, anotaciones } = entorno
  assert.equal(juego.getHostState().cooperativo, false)
  assert.equal(juego.turnoCpu('cpu-1', 'dificil'), null)
  juego.trazos('cpu-1', dibujo, 30)
  assert.equal(juego.getHostState().dibujo.length, 0)
  juego.trazos('a', dibujo, 100)
  entorno.tick(100)
  assert.equal(juego.turnoCpu('cpu-1', 'dificil'), null)
  entorno.tick(1200)
  const accion = juego.turnoCpu('cpu-1', 'dificil')
  assert.deepEqual(accion, color(0))
  juego.onPlayerInput('cpu-1', accion, 1200)
  assert.deepEqual(anotaciones, [['a', 60], ['cpu-1', 60]])
  entorno.tick(2400)
  assert.equal(juego.getPlayerState('b').mando.modo, MANDO.DIBUJAR)
})

test('sin suficientes humanos o palabras nuevas no se inicia una ronda que no se pueda jugar', () => {
  const uno = preparar([humano('a'), cpu('cpu-1'), cpu('cpu-2')])
  assert.equal(uno.final, 1)
  const sinPalabras = preparar([humano('a'), humano('b')], { banco: palabras.slice(0, 1) })
  assert.equal(sinPalabras.juego.getHostState().resultado.motivo, 'sin-contenido')
  sinPalabras.tick(1200)
  assert.equal(sinPalabras.final, 1)
})
