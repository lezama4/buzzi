import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import CajaFuerte from '../apps/buzzi/minijuegos/caja-fuerte/server.js'
import InflaElGlobo from '../apps/buzzi/minijuegos/infla-el-globo/server.js'
import MachacaBoton from '../apps/buzzi/minijuegos/machaca-boton/server.js'
import PasaLaBomba from '../apps/buzzi/minijuegos/pasa-la-bomba/server.js'
import SimonDice from '../apps/buzzi/minijuegos/simon-dice/server.js'
import TorreDeTortitas from '../apps/buzzi/minijuegos/torre-de-tortitas/server.js'
import { tiempoQueCuenta, VENTAJA } from '../apps/buzzi/ventaja.js'
import { fileURLToPath } from 'node:url'
import { ACCION, FASE, INPUT } from '../core/compartido/eventos.js'
import { cargarApps, cargarJuegos } from '../core/servidor/registro.js'
import { Salas } from '../core/servidor/salas.js'
import { Sesion } from '../core/servidor/sesion.js'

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

test('solo al perfil asistido se le descuenta tiempo', () => {
  const ctx = { jugadores: () => [leire, atxitxe] }
  assert.equal(tiempoQueCuenta(ctx, 'atxitxe', 10000), 10000 - VENTAJA.ELEGIR_MS)
  assert.equal(tiempoQueCuenta(ctx, 'atxitxe', 1000), 0)
  assert.equal(tiempoQueCuenta(ctx, 'leire', 10000), 10000)
})

test('Atxitxe es el único perfil de la familia con ventaja', () => {
  const perfiles = JSON.parse(readFileSync(new URL('../config/jugadores.json', import.meta.url)))
  assert.deepEqual(perfiles.filter(({ asistido }) => asistido).map(({ id }) => id), ['atxitxe'])
})

test('la ayuda es secreta: ni la tele ni los móviles reciben nada que la delate', async () => {
  const salas = new Salas()
  const sala = salas.crear()
  for (const perfilId of ['atxitxe', 'leire']) salas.unirse({ sala: sala.codigo, perfilId })
  assert.equal(sala.jugadores.find(({ id }) => id === 'atxitxe').asistido, true)
  const ruta = carpeta => fileURLToPath(new URL('../' + carpeta, import.meta.url))
  let hora = 0
  const sesion = new Sesion({
    sala, apps: await cargarApps(ruta('apps')), registro: await cargarJuegos(ruta('apps/buzzi/minijuegos')),
    partidaRapida: ['caja-fuerte'], ahora: () => hora,
  })
  const revisar = () => {
    for (const estado of [sesion.estadoHost(), sesion.estadoJugador('atxitxe'), sesion.estadoJugador('leire')]) {
      assert.doesNotMatch(JSON.stringify(estado), /asistid|ventaja|"margen"/i)
    }
  }
  revisar()
  for (const accion of [ACCION.EMPEZAR, ACCION.MENU_OK, ACCION.MENU_OK, ACCION.SALTAR]) {
    sesion.accion(accion)
    revisar()
  }
  hora += 2500
  sesion.tick()
  sesion.accion(ACCION.SALTAR)
  assert.equal(sesion.estadoHost().faseJuego, FASE.JUGANDO)
  revisar()
})

test('Caja fuerte: abre con más margen, pero el puesto y los puntos que se ven cuadran', () => {
  const { juego, puntos } = partida(CajaFuerte, [leire, amets, atxitxe])
  for (const { id } of [leire, atxitxe]) {
    const cerradura = juego.cerraduras.get(id)
    cerradura.rueda = (cerradura.secreto + 3) % 100
    juego.intentarAbrir(id, cerradura, 0)
  }
  assert.deepEqual([...puntos], [['atxitxe', 100]])
  const visto = juego.getHostState().jugadores
  assert.equal(visto.find(({ jugadorId }) => jugadorId === 'atxitxe').puesto, 1)
  assert.doesNotMatch(JSON.stringify(visto), /margen|asistid/)
})

test('Machaca: el contador de la tele no va de dos en dos', () => {
  const { juego, tick } = partida(MachacaBoton, [atxitxe, leire])
  tick(1600)
  const vistos = []
  for (let i = 0; i < 8; i++) {
    juego.onPlayerInput('atxitxe', { tipo: INPUT.PULSAR }, 1700 + i * 200)
    vistos.push(juego.getHostState().jugadores[0].toques)
  }
  const saltos = new Set(vistos.map((total, i) => total - (vistos[i - 1] ?? 0)))
  assert.deepEqual([...saltos].sort(), [1, 2])
  assert.equal(vistos.at(-1), 14)
})

test('Infla el globo, Torre y turnos con reloj: más aire, más puntería y más tiempo', () => {
  const globos = partida(InflaElGlobo, [leire, atxitxe])
  globos.tick(3100)
  for (const id of ['leire', 'atxitxe']) globos.juego.onPlayerInput(id, { tipo: INPUT.PULSAR }, 3200)
  assert.equal(globos.juego.globos.get('atxitxe').aire, globos.juego.globos.get('leire').aire * VENTAJA.AIRE)

  const { juego: torre } = partida(TorreDeTortitas, [leire, atxitxe])
  assert.equal(torre.vaiven(torre.jugadores.get('atxitxe')), torre.vaiven(torre.jugadores.get('leire')))
  for (const [id, jugador] of torre.jugadores) torre.soltar(id, jugador, 0.7, 0)
  assert.deepEqual([...torre.jugadores.values()].map(({ caidas }) => caidas), [1, 0])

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
