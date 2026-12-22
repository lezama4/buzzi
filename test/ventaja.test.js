import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import CajaFuerte from '../apps/buzzi/minijuegos/caja-fuerte/server.js'
import InflaElGlobo from '../apps/buzzi/minijuegos/infla-el-globo/server.js'
import PasaLaBomba from '../apps/buzzi/minijuegos/pasa-la-bomba/server.js'
import SimonDice from '../apps/buzzi/minijuegos/simon-dice/server.js'
import TorreDeTortitas from '../apps/buzzi/minijuegos/torre-de-tortitas/server.js'
import { puestoQueCobra, tiempoQueCuenta, VENTAJA } from '../apps/buzzi/ventaja.js'
import { INPUT } from '../core/compartido/eventos.js'

const leire = { id: 'leire', nombre: 'Leire', conectado: true }
const amets = { id: 'amets', nombre: 'Amets', conectado: true }
const atxitxe = { id: 'atxitxe', nombre: 'Atxitxe', conectado: true, asistido: true }

function partida(Clase, jugadores) {
  let ahora = 0
  const puntos = new Map()
  const juego = new Clase({
    jugadores: () => jugadores, ahora: () => ahora, opciones: {}, aleatorio: () => 0.5,
    actualizar() {}, eventoHost() {}, eventoJugador() {}, terminar() {},
    sumarPuntos(id, cantidad) { puntos.set(id, (puntos.get(id) ?? 0) + cantidad) },
  })
  juego.init()
  return { juego, puntos, tick(t) { ahora = t; juego.tick(t) } }
}

test('solo el perfil asistido cobra por un puesto mejor y con menos tiempo', () => {
  const ctx = { jugadores: () => [leire, atxitxe] }
  assert.deepEqual([1, 2, 3, 5].map(puesto => puestoQueCobra(ctx, 'atxitxe', puesto)), [1, 1, 1, 3])
  assert.equal(puestoQueCobra(ctx, 'leire', 3), 3)
  assert.equal(tiempoQueCuenta(ctx, 'atxitxe', 10000), 10000 - VENTAJA.ELEGIR_MS)
  assert.equal(tiempoQueCuenta(ctx, 'atxitxe', 1000), 0)
  assert.equal(tiempoQueCuenta(ctx, 'leire', 10000), 10000)
})

test('Atxitxe es el único perfil de la familia con ventaja', () => {
  const perfiles = JSON.parse(readFileSync(new URL('../config/jugadores.json', import.meta.url)))
  assert.deepEqual(perfiles.filter(({ asistido }) => asistido).map(({ id }) => id), ['atxitxe'])
})

test('Caja fuerte: el tercero asistido cobra como el primero, pero la tele enseña su puesto', () => {
  const { juego, puntos } = partida(CajaFuerte, [leire, amets, atxitxe])
  for (const { id } of [leire, amets, atxitxe]) {
    const cerradura = juego.cerraduras.get(id)
    cerradura.rueda = cerradura.secreto
    juego.intentarAbrir(id, cerradura, 0)
  }
  assert.deepEqual([...puntos.values()], [100, 70, 100])
  assert.equal(juego.getHostState().jugadores.find(({ jugadorId }) => jugadorId === 'atxitxe').puesto, 3)
})

test('Infla el globo, Torre y turnos con reloj: más aire, tortita más lenta y más tiempo', () => {
  const globos = partida(InflaElGlobo, [leire, atxitxe])
  globos.tick(3100)
  for (const id of ['leire', 'atxitxe']) globos.juego.onPlayerInput(id, { tipo: INPUT.PULSAR }, 3200)
  assert.equal(globos.juego.globos.get('atxitxe').aire, globos.juego.globos.get('leire').aire * VENTAJA.AIRE)

  const { juego: torre } = partida(TorreDeTortitas, [leire, atxitxe])
  assert.equal(torre.vaiven(torre.jugadores.get('atxitxe')), torre.vaiven(torre.jugadores.get('leire')) * VENTAJA.VAIVEN)

  const plazo = jugadores => {
    const simon = partida(SimonDice, jugadores)
    simon.tick(2000)
    return simon.juego.hasta
  }
  assert.equal(plazo([leire, atxitxe]) - plazo([leire, amets]), VENTAJA.RESPUESTA_MS)

  const { juego: patata } = partida(PasaLaBomba, [leire, atxitxe])
  const primero = patata.hastaInactividad - patata.desde
  patata.siguiente(0)
  const segundo = patata.hastaInactividad - patata.desde
  assert.equal(Math.abs(primero - segundo), VENTAJA.RESPUESTA_MS)
})
