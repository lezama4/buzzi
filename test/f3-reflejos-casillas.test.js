import assert from 'node:assert/strict'
import test from 'node:test'
import Cazador from '../apps/buzzi/minijuegos/cazador/server.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'

function partida(Clase, prueba = false, aleatorio = () => 0) {
  let ahora = 0
  let finales = 0
  const jugadores = [
    { id: 'amets', nombre: 'Amets', conectado: true },
    { id: 'cpu-1', nombre: 'Robotín', conectado: true, cpu: true },
  ]
  const puntos = new Map()
  const juego = new Clase({
    jugadores: () => jugadores, ahora: () => ahora, opciones: { prueba },
    aleatorio,
    actualizar() {}, eventoHost() {},
    sumarPuntos(id, cantidad) { puntos.set(id, (puntos.get(id) ?? 0) + cantidad) },
    terminar() { finales++ },
  })
  juego.init()
  return {
    juego, jugadores, puntos, get finales() { return finales },
    tick(t) { ahora = t; juego.tick(t) },
  }
}

const color = valor => ({ tipo: INPUT.COLOR, valor })

test('Cazador: el servidor decide objetivo, ventana y puntos; la CPU usa la misma acción', () => {
  // Preparar, objetivo, tres del reparto de botones, error de la CPU y su demora.
  const tiradas = [0, 0, 0.9, 0.9, 0.9, 0.5, 0]
  const entorno = partida(Cazador, false, () => tiradas.shift() ?? 0)
  const { juego, puntos } = entorno
  juego.onPlayerInput('amets', color(0), 649)
  assert.equal(puntos.size, 0)
  assert.equal(juego.getHostState().objetivo, null)
  entorno.tick(650)
  assert.equal(juego.getHostState().objetivo, 0)
  assert.equal(juego.getPlayerState('amets').mando.modo, MANDO.COLORES)
  juego.onPlayerInput('amets', color(0), 649)
  juego.onPlayerInput('amets', color(0), 3850)
  assert.equal(puntos.size, 0)
  juego.onPlayerInput('amets', color(0), 650)
  juego.onPlayerInput('amets', color(0), 651)
  assert.deepEqual([...puntos], [['amets', 100]])
  assert.equal(juego.turnoCpu('cpu-1', 'dificil'), null)
  entorno.tick(1030)
  const accion = juego.turnoCpu('cpu-1', 'dificil')
  assert.deepEqual(accion, color(0))
  juego.onPlayerInput('cpu-1', accion, 1030)
  assert.ok(puntos.get('cpu-1') >= 40 && puntos.get('cpu-1') < 100)
  entorno.tick(1031)
  assert.equal(juego.getHostState().fase, 'marcas')
  entorno.tick(2031)
  entorno.tick(2681)
  assert.equal(juego.getHostState().objetivo, 1)
  juego.onPlayerInput('amets', color(0), 2681)
  juego.onPlayerInput('amets', color(1), 2682)
  assert.equal(puntos.get('amets'), 100, 'solo un intento por luz')
})

test('Cazador: la ronda de prueba termina aun si nadie responde', () => {
  const entorno = partida(Cazador, true)
  entorno.tick(650)
  entorno.tick(3850)
  assert.equal(entorno.juego.getHostState().fase, 'marcas')
  entorno.tick(4850)
  entorno.tick(5850)
  assert.equal(entorno.finales, 1)
})
