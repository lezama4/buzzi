import assert from 'node:assert/strict'
import test from 'node:test'
import Cazador from '../apps/buzzi/minijuegos/cazador/server.js'
import PasaLaBomba from '../apps/buzzi/minijuegos/pasa-la-bomba/server.js'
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

test('Patata caliente: solo el titular puede pasarlo a una vecina; el final cuenta turnos', () => {
  const entorno = partida(PasaLaBomba)
  const { juego, puntos } = entorno
  assert.equal(juego.getHostState().titular, 'Amets')
  assert.deepEqual(juego.getPlayerState('amets').mando.deshabilitados, [0, 2])
  assert.equal(juego.getPlayerState('cpu-1').mando.modo, MANDO.ESPERA)
  juego.onPlayerInput('cpu-1', color(1), 50)
  juego.onPlayerInput('amets', color(2), 80)
  assert.equal(puntos.size, 0)
  juego.onPlayerInput('amets', color(1), 100)
  assert.equal(juego.getHostState().casilla, 1)
  assert.equal(juego.getHostState().titular, 'Robotín')
  assert.equal(puntos.get('amets'), 60)

  entorno.tick(100)
  assert.equal(juego.turnoCpu('cpu-1', 'dificil'), null)
  entorno.tick(800)
  const accion = juego.turnoCpu('cpu-1', 'dificil')
  assert.deepEqual(accion, color(2))
  juego.onPlayerInput('cpu-1', accion, 800)
  assert.equal(juego.getHostState().turno, 3)
  assert.equal(puntos.get('cpu-1'), 60)
  juego.onPlayerInput('amets', color(3), 900)
  juego.onPlayerInput('cpu-1', color(0), 1000)
  assert.equal(entorno.finales, 1)
  assert.deepEqual([...puntos], [['amets', 120], ['cpu-1', 120]])
})

test('Patata caliente: la inactividad cede turno sin restar puntos ni acabar la partida', () => {
  const entorno = partida(PasaLaBomba)
  const { juego, puntos, jugadores } = entorno
  entorno.tick(5999)
  assert.equal(juego.getHostState().titular, 'Amets')
  entorno.tick(6000)
  assert.equal(juego.getHostState().titular, 'Robotín')
  assert.equal(juego.getHostState().casilla, 0)
  assert.equal(juego.getHostState().ultimo.sinPase, true)
  assert.equal(puntos.size, 0)
  assert.equal(entorno.finales, 0)

  jugadores[1].conectado = false
  entorno.tick(6100)
  assert.equal(juego.getHostState().titular, 'Amets')
  assert.equal(juego.getHostState().turno, 3)
  juego.onPlayerInput('amets', color(1), 6200)
  assert.equal(juego.getHostState().titular, 'Amets', 'una sola persona también puede seguir pasando')
  assert.equal(juego.getHostState().turno, 4)
  assert.equal(entorno.finales, 0)
})
