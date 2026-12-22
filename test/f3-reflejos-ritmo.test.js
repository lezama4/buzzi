import assert from 'node:assert/strict'
import test from 'node:test'
import MachacaBoton from '../apps/buzzi/minijuegos/machaca-boton/server.js'
import Cazador from '../apps/buzzi/minijuegos/cazador/server.js'
import SimonDice from '../apps/buzzi/minijuegos/simon-dice/server.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'

function partida(Clase, jugadores, prueba = false) {
  let ahora = 0
  let finales = 0
  const puntos = new Map()
  const juego = new Clase({
    jugadores: () => jugadores, ahora: () => ahora, opciones: { prueba },
    aleatorio: () => 0.9,
    actualizar() {},
    sumarPuntos(id, cantidad) { puntos.set(id, (puntos.get(id) ?? 0) + cantidad) },
    terminar() { finales++ },
  })
  juego.init()
  return {
    juego, puntos, get finales() { return finales },
    tick(t) { ahora = t; juego.tick(t) },
  }
}

test('el perfil asistido lleva ventaja en los juegos de apretar rápido', () => {
  const atxitxe = { id: 'atxitxe', nombre: 'Atxitxe', conectado: true, asistido: true }
  const amets = { id: 'amets', nombre: 'Amets', conectado: true }
  const machaca = partida(MachacaBoton, [atxitxe, amets])
  machaca.tick(1600)
  for (const { id } of [atxitxe, amets]) {
    for (const t of [1700, 1900]) machaca.juego.onPlayerInput(id, { tipo: INPUT.PULSAR }, t)
  }
  assert.deepEqual([...machaca.puntos], [['atxitxe', 3], ['amets', 2]])
  assert.deepEqual(machaca.juego.getHostState().jugadores.map(({ toques }) => toques), [3, 2])

  const cazador = partida(Cazador, [atxitxe, amets])
  cazador.tick(2000)
  const luz = { tipo: INPUT.COLOR, valor: cazador.juego.objetivo }
  cazador.juego.onPlayerInput('atxitxe', luz, 3000)
  cazador.juego.onPlayerInput('amets', luz, 2000)
  assert.equal(cazador.puntos.get('atxitxe'), cazador.puntos.get('amets'))
  assert.equal(cazador.puntos.get('atxitxe'), 100)
})

const humano = { id: 'amets', nombre: 'Amets', conectado: true }
const cpu = { id: 'cpu-1', nombre: 'Robotín', conectado: true, cpu: true }

test('Machaca: cuenta solo toques separados y dentro de su ventana autoritativa', () => {
  const entorno = partida(MachacaBoton, [humano, cpu])
  const { juego, puntos } = entorno
  const pulsar = { tipo: INPUT.PULSAR }
  juego.onPlayerInput(humano.id, pulsar, 1499)
  assert.equal(puntos.size, 0)
  entorno.tick(1600)
  juego.onPlayerInput(humano.id, pulsar, 1599)
  juego.onPlayerInput('otro', pulsar, 1600)
  juego.onPlayerInput(humano.id, pulsar, 1600)
  juego.onPlayerInput(humano.id, pulsar, 1684)
  juego.onPlayerInput(humano.id, pulsar, 1685)
  juego.onPlayerInput(humano.id, pulsar, 9600)
  assert.deepEqual([...puntos], [[humano.id, 2]])

  assert.equal(juego.turnoCpu(cpu.id, 'dificil'), null)
  entorno.tick(2000)
  const accion = juego.turnoCpu(cpu.id, 'dificil')
  assert.deepEqual(accion, pulsar)
  juego.onPlayerInput(cpu.id, accion, 2000)
  assert.equal(puntos.get(cpu.id), 1)
  entorno.tick(9600)
  entorno.tick(10000)
  assert.equal(entorno.finales, 1)
})

test('Simón: muestra la secuencia antes de admitir entradas y puntúa solo el orden correcto', () => {
  const entorno = partida(SimonDice, [humano, cpu], true)
  const { juego, puntos } = entorno
  const color = { tipo: INPUT.COLOR, valor: 3 }
  assert.equal(juego.getPlayerState(humano.id).mando.modo, MANDO.ESPERA)
  juego.onPlayerInput(humano.id, color, 0)
  assert.equal(puntos.size, 0)
  assert.equal(juego.getHostState().color, 3)
  entorno.tick(600)
  assert.equal(juego.getHostState().color, null)
  entorno.tick(1700)
  assert.equal(juego.getPlayerState(humano.id).mando.modo, MANDO.COLORES)
  assert.ok(!Object.hasOwn(juego.getHostState(), 'secuencia'))
  juego.onPlayerInput(humano.id, color, 1699)
  juego.onPlayerInput(humano.id, color, 1700)
  juego.onPlayerInput(humano.id, color, 1701)
  juego.onPlayerInput(humano.id, { tipo: INPUT.COLOR, valor: 0 }, 1820)
  assert.equal(puntos.get(humano.id), 20)
  assert.equal(juego.getPlayerState(humano.id).mando.hecho, true)

  assert.equal(juego.turnoCpu(cpu.id, 'dificil'), null)
  for (const t of [2300, 2900]) {
    entorno.tick(t)
    const accion = juego.turnoCpu(cpu.id, 'dificil')
    assert.deepEqual(accion, color)
    juego.onPlayerInput(cpu.id, accion, t)
  }
  assert.equal(puntos.get(cpu.id), 65)
  entorno.tick(3000)
  assert.deepEqual(juego.getHostState().secuencia, [3, 3])
  entorno.tick(4100)
  assert.equal(entorno.finales, 1)
})

test('Simón: con un mando sin respuesta el plazo no bloquea la partida de prueba', () => {
  const entorno = partida(SimonDice, [humano], true)
  entorno.tick(1700)
  entorno.tick(11700)
  assert.equal(entorno.juego.getHostState().fase, 'repaso')
  entorno.tick(12800)
  assert.equal(entorno.finales, 1)
})
