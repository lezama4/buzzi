import test from 'node:test'
import assert from 'node:assert/strict'
import Parchis from '../apps/parchis/server.js'
import { crearPresentador } from '../core/presentador/index.js'
import { EV, INPUT } from '../core/compartido/eventos.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

function crear(opciones = {}) {
  const jugadores = [0, 1].map(i => ({ id: `p${i}`, conectado: true }))
  const { ctx, registro } = crearCtxFalso({ jugadores, opciones, aleatorio: () => 0.99 })
  const juego = new Parchis(ctx)
  juego.init()
  return { juego, registro }
}

const tipos = registro => registro.presentador.map(evento => evento.tipo)

test('una barrera propia solo se anuncia al formarse y si está activada', () => {
  for (const barreras of [true, false]) {
    const { juego, registro } = crear({ barreras })
    juego.fichas[0] = [4, 6, -1, -1]
    juego.fase = 'elegir'
    juego.dado = 2
    juego.onPlayerInput('p0', { tipo: INPUT.VOTO, valor: 'ficha-0' }, 0)
    assert.deepEqual(tipos(registro), barreras ? ['barrera'] : [])
    juego.tick(0)
    juego.onPlayerInput('p0', { tipo: INPUT.VOTO, valor: 'ficha-0' }, 0)
    assert.deepEqual(tipos(registro), barreras ? ['barrera'] : [])
  }
})

test('compartir segura con rival o intentar un movimiento inválido no anuncia barrera ni comida', () => {
  const { juego, registro } = crear()
  juego.fichas[0] = [6, -1, -1, -1]
  juego.fichas[1] = [58, -1, -1, -1]
  juego.fase = 'elegir'
  juego.dado = 1
  juego.onPlayerInput('p0', { tipo: INPUT.VOTO, valor: 'ficha-1' }, 0)
  juego.onPlayerInput('p0', { tipo: INPUT.VOTO, valor: 'ficha-0' }, 0)
  assert.deepEqual(tipos(registro), [])
  assert.equal(juego.fichas[1][0], 58)
})

test('comida y meta anuncian solo el movimiento real, sin repetir en ticks', () => {
  const captura = crear()
  captura.juego.fichas[0] = [18, 30, -1, -1]
  captura.juego.fichas[1] = [3, -1, -1, -1]
  captura.juego.fase = 'elegir'
  captura.juego.dado = 2
  captura.juego.onPlayerInput('p0', { tipo: INPUT.VOTO, valor: 'ficha-0' }, 0)
  assert.deepEqual(tipos(captura.registro), ['comida'])
  assert.equal(captura.juego.fichas[1][0], -1)
  captura.juego.tick(0)
  assert.deepEqual(tipos(captura.registro), ['comida'])

  const llegada = crear()
  llegada.juego.fichas[0] = [llegada.juego.meta - 2, 20, -1, -1]
  llegada.juego.fase = 'elegir'
  llegada.juego.dado = 2
  llegada.juego.onPlayerInput('p0', { tipo: INPUT.VOTO, valor: 'ficha-0' }, 0)
  assert.equal(llegada.juego.fichas[0][0], llegada.juego.meta)
  assert.deepEqual(tipos(llegada.registro), ['meta'])
  llegada.juego.tick(0)
  assert.deepEqual(tipos(llegada.registro), ['meta'])
})

test('tres seises se anuncian una vez, con ficha movida o sin ninguna fuera', () => {
  for (const tieneFicha of [true, false]) {
    const { juego, registro } = crear()
    if (tieneFicha) juego.fichas[0] = [1, juego.meta, juego.meta, juego.meta]
    juego.tirar()
    juego.tirar()
    assert.deepEqual(tipos(registro), [])
    juego.tirar()
    assert.deepEqual(tipos(registro), ['tres-seises'])
    assert.equal(juego.fichas[0][0], -1)
    assert.equal(juego.turno, 1)
    juego.tick(0)
    assert.deepEqual(tipos(registro), ['tres-seises'])
  }
})

test('los cuatro tipos tienen frases utilizables por el presentador sin nombres', () => {
  for (const tipo of ['comida', 'meta', 'tres-seises', 'barrera']) {
    const colecciones = new Map()
    const contenido = {
      cargar(clave, frases) { colecciones.set(clave, frases) },
      elegir(clave, n, { filtro } = {}) { return (colecciones.get(clave) ?? []).filter(filtro ?? (() => true)).slice(0, n) },
      restante(clave) { return (colecciones.get(clave) ?? []).length },
      mostrado() {},
    }
    const eventos = []
    const presentador = crearPresentador({ contenido, aleatorio: () => 0.9,
      eventoHost: (evento, datos) => eventos.push({ evento, datos }) })
    presentador.decir(tipo, { jugadorId: 'p0' })
    assert.equal(eventos.length, 1, tipo)
    assert.equal(eventos[0].evento, EV.PRESENTADOR)
    assert.ok(eventos[0].datos.texto, tipo)
    assert.doesNotMatch(eventos[0].datos.texto, /[{}]/)
  }
})
