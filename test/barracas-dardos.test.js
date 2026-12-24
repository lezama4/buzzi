import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import Barracas from '../apps/barracas/server.js'
import { Dardos, crearDiana, crearGlobos, puntuarDiana } from '../apps/barracas/atracciones/dardos/server.js'
import { registro } from '../apps/barracas/registro.js'
import { ACCION, FASE, INPUT, MANDO } from '../core/compartido/eventos.js'
import { normalizarAccion } from '../core/entrada/acciones.js'
import { Sesion } from '../core/servidor/sesion.js'

const meta = JSON.parse(readFileSync(new URL('../apps/barracas/manifest.json', import.meta.url)))

function preparar({ cantidad = 2, simples = [], cpu = [], anfitrion = 'j0' } = {}) {
  const jugadores = Array.from({ length: cantidad }, (_, i) => ({
    id: 'j' + i, nombre: 'Perfil ' + i, conectado: true, cpu: cpu.includes(i), avatar: '⭐',
    control: simples.includes(i) ? 'sencillo' : 'normal',
  }))
  const recorridos = []
  const premios = []
  const finales = []
  let ahora = 0
  const juego = new Barracas({
    meta, ahora: () => ahora, jugadores: () => jugadores, anfitrionId: () => anfitrion,
    aleatorio: () => .5, actualizar() {}, recorrido(crear) {
      const disposicion = crear()
      recorridos.push(disposicion)
      return disposicion
    },
    sumarPuntos: (id, puntos) => premios.push([id, puntos]), terminar: resultado => finales.push(resultado),
  })
  juego.init()
  return {
    juego, jugadores, finales, premios, recorridos,
    host: () => juego.getHostState().juego.estado,
    mando: id => juego.getPlayerState(id).mando,
    avanzar(ms) { ahora += ms; juego.tick(ahora) },
    entrada(id, input) {
      const normalizada = normalizarAccion(input)
      assert.ok(normalizada)
      juego.onPlayerInput(id, normalizada, ahora)
    },
  }
}

const voto = valor => ({ tipo: INPUT.VOTO, valor })
const apuntar = (x, y) => ({ tipo: INPUT.APUNTAR, x: (x + 1) / 2, y: (y + 1) / 2 })
const lanzar = intensidad => ({ tipo: INPUT.LANZAR, intensidad })
const pulsar = { tipo: INPUT.PULSAR }

test('el registro local carga ambos modos; solo el director elige desde el mando', () => {
  assert.ok(registro.has('globos') && registro.has('diana'))
  const p = preparar({ anfitrion: 'j1' })
  assert.equal(p.mando('j0').modo, MANDO.ESPERA)
  assert.equal(p.mando('j1').modo, MANDO.VOTAR)
  assert.ok(p.mando('j1').opciones.some(({ valor }) => valor === 'globos'))
  p.entrada('j0', voto('diana'))
  p.entrada('j0', voto('terminar'))
  assert.equal(p.host().etapa, 'feria')
  assert.equal(p.finales.length, 0)
  p.juego.accion(ACCION.MENU_MOVER, { dx: 1 })
  assert.equal(p.host().seleccion, 'diana')
  p.juego.accion(ACCION.MENU_MOVER, { dx: -1 })
  p.juego.accion(ACCION.MENU_OK)
  assert.equal(p.host().atraccion, 'globos')
  assert.equal(p.recorridos.length, 1)
  assert.deepEqual(p.host().disposicion, crearGlobos(() => .5))
})

test('Diana respeta centro, anillos dobles/triples y fuera; Globos no repite un globo por puesto', () => {
  const diana = crearDiana(() => 0)
  assert.equal(puntuarDiana(diana, 0, 0), 50)
  assert.equal(puntuarDiana(diana, .10, 0), 25)
  assert.equal(puntuarDiana(diana, .5, 0), 36)
  assert.equal(puntuarDiana(diana, .9, 0), 24)
  assert.equal(puntuarDiana(diana, .95, 0), 0)
  assert.notDeepEqual(diana, crearDiana(() => .5))
  const p = preparar()
  p.entrada('j0', voto('globos'))
  const primero = p.host().disposicion.globos[0]
  for (let tiro = 0; tiro < 2; tiro++) {
    for (const id of ['j0', 'j1']) {
      p.entrada(id, apuntar(primero.x, primero.y))
      p.entrada(id, lanzar(1))
    }
    p.avanzar(300)
  }
  for (const puesto of p.host().jugadores) {
    assert.deepEqual(puesto.rotos, [primero.id])
    assert.equal(puesto.puntos, primero.puntos)
    assert.equal(puesto.ultimo.puntos, 0)
  }
})

test('1, 3 y 5 completan tres tiros paralelos, ganan tickets una sola vez y cierran visita', () => {
  for (const cantidad of [1, 3, 5]) {
    const p = preparar({ cantidad })
    p.entrada('j0', voto('diana'))
    assert.ok(p.host().jugadores.every(({ disparos }) => disparos === 0))
    assert.equal(p.mando('j0').apuntado, false)
    p.entrada('j0', lanzar(1))
    assert.equal(p.host().jugadores[0].disparos, 0)
    for (let tiro = 0; tiro < 3; tiro++) {
      for (const { id } of p.jugadores) {
        p.entrada(id, apuntar(0, 0))
        assert.equal(p.mando(id).apuntado, true)
        p.entrada(id, lanzar(1))
      }
      p.avanzar(300)
    }
    assert.equal(p.host().etapa, 'tickets')
    assert.deepEqual(p.host().tickets.map(({ puntos, puesto }) => [puntos, puesto]), Array.from({ length: cantidad }, () => [15, 1]))
    // Sin más atracciones, el director sale de la feria y la visita se cierra.
    p.avanzar(7000)
    assert.equal(p.host().etapa, 'feria')
    p.entrada('j0', voto('terminar'))
    assert.equal(p.finales.length, 1)
    assert.equal(p.premios.length, cantidad)
  }
})

test('sencillo fija dos ejes con el reloj del servidor y una visita no puede atascarse', () => {
  const p = preparar({ simples: [0] })
  p.entrada('j0', voto('diana'))
  assert.equal(p.mando('j0').barrido, 'x')
  p.entrada('j0', apuntar(0, 0))
  p.entrada('j0', lanzar(1))
  assert.equal(p.host().jugadores[0].disparos, 0)
  p.avanzar(650)
  p.entrada('j0', pulsar)
  assert.equal(p.mando('j0').barrido, 'y')
  p.entrada('j0', pulsar)
  assert.equal(p.host().jugadores[0].disparos, 0)
  p.avanzar(650)
  p.entrada('j0', pulsar)
  assert.equal(p.host().jugadores[0].ultimo.puntos, 50)
  for (let i = 0; i < 3; i++) p.avanzar(9000)
  assert.equal(p.host().etapa, 'tickets')
  p.entrada('j0', voto('terminar'))
  assert.equal(p.finales.length, 1)
})

test('la CPU prepara puntería y lanzamiento en pasos distintos', () => {
  const p = preparar({ cpu: [1] })
  p.entrada('j0', voto('globos'))
  const atraccion = p.juego.juego
  assert.ok(atraccion instanceof Dardos)
  assert.equal(p.juego.turnoCpu('j1', 'normal'), null)
  p.avanzar(1000)
  const mira = p.juego.turnoCpu('j1', 'normal')
  assert.equal(mira.tipo, INPUT.APUNTAR)
  p.entrada('j1', mira)
  p.avanzar(100)
  const tiro = p.juego.turnoCpu('j1', 'normal')
  assert.equal(tiro.tipo, INPUT.LANZAR)
  p.entrada('j1', tiro)
  assert.equal(p.host().jugadores[1].disparos, 1)
})

test('una visita entra por la sesión, entrega tickets en resultados y vuelve al menú general', () => {
  let ahora = 0
  const jugadores = ['a', 'b'].map(id => ({ id, nombre: id, control: 'normal', conectado: true, cpu: false }))
  const sala = { jugadores, anfitrionId: 'a', dispositivos: new Map(jugadores.map(({ id }) => [id, {}])), puntosNoche: {} }
  const sesion = new Sesion({
    sala, apps: new Map([['barracas', { manifest: meta, Clase: Barracas }]]), registro: new Map(),
    ahora: () => ahora, aleatorio: () => .5,
    contenido: { recorrido(id, crear) { assert.equal(id, 'barracas'); return crear() } },
  })
  sesion.presentador = { decir() {}, limpiar() {}, tick() {} }
  sesion.accion(ACCION.EMPEZAR)
  sesion.accion(ACCION.MENU_OK)
  sesion.accion(ACCION.MENU_OK)
  sesion.entendido('a')
  sesion.entendido('b')
  assert.equal(sesion.estadoHost().juego.estado.etapa, 'feria')
  sesion.input('a', voto('diana'), ahora)
  for (let tiro = 0; tiro < 3; tiro++) {
    for (const { id } of jugadores) {
      sesion.input(id, apuntar(0, 0), ahora)
      sesion.input(id, lanzar(1), ahora)
    }
    ahora += 300
    sesion.tick()
  }
  assert.equal(sesion.estadoHost().juego.estado.etapa, 'tickets')
  sesion.accion(ACCION.SIGUIENTE)
  assert.equal(sesion.estadoHost().juego.estado.etapa, 'feria')
  sesion.input('a', { tipo: INPUT.VOTO, valor: 'terminar' }, ahora)
  assert.equal(sesion.fase, FASE.RESULTADOS)
  assert.ok(sesion.estadoHost().marcador.every(({ puntos, tickets }) => puntos === 15 && tickets === 15))
  sesion.accion(ACCION.SIGUIENTE)
  assert.equal(sesion.fase, FASE.MENU)
})

test('la mira tiembla: apuntar al globo no basta, hay que soltar cuando está encima', () => {
  const disposicion = { tipo: 'globos', globos: [{ id: 'g', x: 0, y: 0, radio: .15, puntos: 10 }] }
  const tirar = espera => {
    const juego = new Dardos({ jugadores: [{ id: 'a' }], disposicion, ahora: 0, aleatorio: () => .5 })
    juego.entrada('a', apuntarNormal, espera)
    const { pulso } = juego.estadoMando('a', espera).estado
    juego.entrada('a', lanzar(1), espera)
    const { ultimo } = juego.puestos.get('a')
    assert.deepEqual([ultimo.x, ultimo.y], [pulso.x, pulso.y], 'cae justo donde se ve la mira')
    return ultimo.puntos > 0
  }
  const apuntarNormal = { tipo: INPUT.APUNTAR, x: .5, y: .5 }
  const aciertos = Array.from({ length: 80 }, (_, i) => tirar(100 * i)).filter(Boolean).length
  assert.ok(aciertos > 20 && aciertos < 56, 'aciertos sin mirar el momento: ' + aciertos)
})
