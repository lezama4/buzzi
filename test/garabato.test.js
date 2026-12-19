import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import Garabato from '../apps/buzzi/minijuegos/garabato/server.js'
import { validarGarabato } from '../scripts/validar.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'
import { adaptarMando } from '../core/entrada/mandos.js'

const GARABATO = { id: 'z', nombre: 'Zeta', trazos: [[{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 }]] }
const trazo = id => [{ id, puntos: [{ x: 0.2, y: 0.2 }, { x: 0.4, y: 0.4 }] }]

function preparar(humanos, cpus = 0) {
  let ahora = 0
  const puntos = new Map()
  const estado = { final: 0 }
  const jugadores = [
    ...Array.from({ length: humanos }, (_, i) => ({ id: 'j' + i, nombre: 'J' + i, conectado: true, cpu: false })),
    ...Array.from({ length: cpus }, (_, i) => ({ id: 'cpu-' + i, nombre: 'Bot', conectado: true, cpu: true })),
  ]
  const juego = new Garabato({
    jugadores: () => jugadores, ahora: () => ahora, opciones: {}, aleatorio: () => 0.5,
    contenido: {
      elegir: (coleccion, { n, filtro }) => coleccion === 'garabatos' ? [GARABATO]
        : Array.from({ length: n }, (_, i) => ({ id: 't' + i, texto: 'Titulo ' + i })).filter(filtro),
      mostrado() {},
    },
    sumarPuntos: (id, p) => puntos.set(id, (puntos.get(id) ?? 0) + p), actualizar() {}, terminar() { estado.final++ },
  })
  juego.init()
  return { juego, puntos, estado, tick: t => { ahora = t; juego.tick(t) }, input: (id, input) => juego.onPlayerInput(id, input, ahora) }
}

test('todos reciben el garabato y no pueden modificarlo', () => {
  const { juego } = preparar(2)
  assert.deepEqual(juego.getPlayerState('j0').mando.dibujo, juego.getPlayerState('j1').mando.dibujo)
  juego.trazos('j0', [{ id: 'g0', puntos: [{ x: 0.5, y: 0.5 }] }], 10)
  assert.equal(juego.dibujos.get('j0')[0].puntos.length, 2)
  juego.trazos('j0', trazo('abc'), 10)
  assert.equal(juego.getPlayerState('j0').mando.dibujo.length, 2)
  assert.equal(juego.getPlayerState('j1').mando.dibujo.length, 1)
})

test('partida completa con 2 humanos y CPU: votos, puntos y sin votar lo propio', () => {
  const { juego, puntos, estado, tick, input } = preparar(2, 1)
  juego.trazos('j0', trazo('abc'), 0)
  tick(45000)
  assert.equal(juego.fase, 'titulos')
  assert.equal(puntos.get('j0'), 30)
  assert.equal(puntos.has('j1'), false)
  assert.ok(juego.dibujos.get('cpu-0').some(({ id }) => id.startsWith('cpu')))
  assert.equal(juego.getPlayerState('j0').mando.sugerencias.length, 3)
  input('j0', { tipo: INPUT.TEXTO, valor: '  Mi   título ' })
  input('j1', { tipo: INPUT.TEXTO, valor: '   ' })
  assert.equal(juego.fase, 'titulos')
  input('j1', { tipo: INPUT.TEXTO, valor: 'Otro' })
  tick(45100)
  assert.equal(juego.fase, 'votando')
  const miLetra = juego.orden.find(({ id }) => id === 'j0').letra
  assert.equal(juego.getPlayerState('j0').mando.opciones.length, 2)
  input('j0', { tipo: INPUT.VOTO, valor: miLetra })
  assert.equal(juego.votos.has('j0'), false)
  const letraJ1 = juego.orden.find(({ id }) => id === 'j1').letra
  input('j0', { tipo: INPUT.VOTO, valor: letraJ1 })
  input('j1', { tipo: INPUT.VOTO, valor: letraJ1 })
  assert.equal(juego.votos.has('j1'), false)
  input('j1', { tipo: INPUT.VOTO, valor: juego.orden.find(({ id }) => id === 'j0').letra })
  tick(45200)
  assert.equal(juego.fase, 'resultado')
  const host = juego.getHostState()
  assert.equal(host.dibujos.find(({ letra }) => letra === miLetra).titulo, 'Mi título')
  assert.equal(host.dibujos.reduce((s, d) => s + d.votos, 0), 3)
  tick(60000)
  assert.equal(estado.final, 1)
})

test('sin título se muestra "Sin título" y el control sencillo ofrece las sugerencias y los votos', () => {
  const { juego, tick } = preparar(2)
  tick(45000)
  tick(60000)
  assert.equal(juego.fase, 'votando')
  assert.equal(juego.getHostState().dibujos[0].titulo, 'Sin título')
  assert.equal(adaptarMando(juego.getPlayerState('j0').mando, 'sencillo').sencillo.opciones.length, 1)
  const titulo = preparar(2)
  titulo.tick(45000)
  const mando = titulo.juego.getPlayerState('j0').mando
  assert.equal(mando.modo, MANDO.ESCRIBIR)
  assert.equal(adaptarMando(mando, 'sencillo').sencillo.opciones.length, 3)
})

test('los bancos son válidos y hay al menos 25 garabatos', async () => {
  for (const nombre of ['garabatos', 'titulos', 'demo']) {
    const lista = JSON.parse(await readFile(new URL(`../apps/buzzi/data/garabato/${nombre}.json`, import.meta.url), 'utf8'))
    assert.deepEqual(validarGarabato(lista), [], nombre)
    if (nombre === 'garabatos') assert.ok(lista.length >= 25)
  }
})
