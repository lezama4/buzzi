import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import Ciegas, { garabatoCpu } from '../apps/buzzi/minijuegos/dibujo-a-ciegas/server.js'
import Calca, { calcoCpu } from '../apps/buzzi/minijuegos/calca-la-forma/server.js'
import { puntuarCalco } from '../apps/buzzi/minijuegos/calca-la-forma/precision.js'
import { validarCosasDibujo, validarFormas } from '../scripts/validar.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'
import { adaptarMando } from '../core/entrada/mandos.js'
import { acumularTrazos, normalizarLoteTrazos } from '../core/entrada/dibujo.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

const banco = ruta => JSON.parse(readFileSync(new URL(`../apps/buzzi/data/${ruta}.json`, import.meta.url), 'utf8'))
const CUADRADO = [[{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.2 }, { x: 0.8, y: 0.8 }, { x: 0.2, y: 0.8 }, { x: 0.2, y: 0.2 }]]
const FORMAS = [1, 2, 3].map(dificultad => ({ id: 'f' + dificultad, nombre: 'un cuadrado', dificultad, trazos: CUADRADO }))
const trazo = (id, puntos = [{ x: 0.2, y: 0.2 }, { x: 0.4, y: 0.4 }]) => [{ id, puntos }]

function preparar(Juego, { humanos = 2, cpus = 0, opciones = {}, sencillo = false } = {}) {
  let ahora = 0
  let semilla = 7
  const jugadores = [
    ...Array.from({ length: humanos }, (_, i) => ({ id: 'j' + i, nombre: 'J' + i, conectado: true, cpu: false,
      control: sencillo && !i ? 'sencillo' : 'normal' })),
    ...Array.from({ length: cpus }, (_, i) => ({ id: 'cpu-' + (i + 1), nombre: 'Bot', conectado: true, cpu: true, dificultad: 'normal' })),
  ]
  const { ctx, registro } = crearCtxFalso({ jugadores, opciones, ahora: () => ahora,
    contenido: { cosas: [{ id: 'gato', texto: 'un gato con gafas' }], formas: FORMAS },
    aleatorio: () => (semilla = semilla * 48271 % 2147483647) / 2147483647 })
  const juego = new Juego(ctx)
  juego.init()
  const puntos = id => registro.puntos.filter(p => p.jugadorId === id).reduce((suma, p) => suma + p.puntos, 0)
  return { juego, registro, puntos, tick: t => { ahora = t; juego.tick(t) }, input: (id, input) => juego.onPlayerInput(id, input, ahora) }
}

test('a ciegas: el mando va tapado, la tele ve los dibujos anónimos y en directo sin saturar', () => {
  const { juego, registro, tick } = preparar(Ciegas, { humanos: 3 })
  const mando = juego.getPlayerState('j0').mando
  assert.equal(mando.modo, MANDO.DIBUJAR)
  assert.equal(mando.ciego, true)
  assert.match(mando.texto, /un gato con gafas/)
  // El control sencillo conserva el lienzo a ciegas (trazo grueso en el cliente).
  assert.equal(adaptarMando(mando, 'sencillo').ciego, true)
  const antes = registro.actualizaciones
  juego.trazos('j0', trazo('a1'), 10)
  juego.trazos('j0', trazo('a2'), 20)
  assert.equal(registro.actualizaciones, antes)
  tick(400)
  assert.equal(registro.actualizaciones, antes + 1)
  const host = juego.getHostState()
  assert.deepEqual(host.dibujos.map(({ letra }) => letra), ['A', 'B', 'C'])
  assert.ok(host.dibujos.every(dibujo => !('nombre' in dibujo) && !('id' in dibujo)))
  const letra = juego.orden.find(({ id }) => id === 'j0').letra
  assert.equal(host.dibujos.find(d => d.letra === letra).dibujo.length, 2)
  // Fuera de plazo o de un desconocido no entra nada.
  juego.trazos('j0', trazo('tarde'), 40000)
  juego.trazos('intruso', trazo('x'), 30)
  assert.equal(juego.dibujos.get('j0').length, 2)
})

test('a ciegas: partida con CPU, voto propio rechazado, puntos por terminar, votar y votos', () => {
  const { juego, registro, puntos, tick, input } = preparar(Ciegas, { humanos: 2, cpus: 1 })
  juego.trazos('j0', trazo('a1'), 10)
  tick(20000)
  const cpuEnDirecto = juego.dibujos.get('cpu-1').length
  assert.ok(cpuEnDirecto > 0 && cpuEnDirecto < 4)
  tick(40000)
  assert.equal(juego.fase, 'votando')
  assert.equal(juego.dibujos.get('cpu-1').length, 4)
  assert.equal(puntos('j0'), 30)
  assert.equal(puntos('j1'), 0)
  assert.notEqual(juego.votos.get('cpu-1'), 'cpu-1')
  const letraDe = id => juego.orden.find(opcion => opcion.id === id).letra
  const votar = juego.getPlayerState('j0').mando
  assert.equal(votar.modo, MANDO.VOTAR)
  assert.ok(!votar.opciones.some(({ valor }) => valor === letraDe('j0')))
  assert.equal(adaptarMando(votar, 'sencillo').sencillo.opciones.length, 2)
  input('j0', { tipo: INPUT.VOTO, valor: letraDe('j0') })
  input('j0', { tipo: INPUT.VOTO, valor: 'Z' })
  assert.equal(juego.votos.has('j0'), false)
  input('j0', { tipo: INPUT.VOTO, valor: letraDe('j1') })
  input('j1', { tipo: INPUT.VOTO, valor: letraDe('j0') })
  tick(40100)
  assert.equal(juego.fase, 'resultado')
  const host = juego.getHostState()
  assert.equal(host.dibujos.reduce((suma, d) => suma + d.votos, 0), 3)
  assert.ok(host.dibujos.every(d => typeof d.nombre === 'string'))
  assert.ok(puntos('j0') >= 30 + 20 + 100)
  assert.ok(puntos('j1') >= 20 + 100)
  assert.equal(registro.presentador.length, 1)
  tick(51000)
  assert.equal(registro.terminado, true)
})

test('a ciegas: el garabato de la CPU cabe en un lote válido del lienzo', () => {
  let semilla = 3
  const garabato = garabatoCpu(() => (semilla = semilla * 48271 % 2147483647) / 2147483647)
  assert.equal(acumularTrazos(garabato).length, 4)
  assert.ok(normalizarLoteTrazos(garabato))
})

test('calca: la nota premia precisión y cobertura, y no se puede hacer trampa', () => {
  assert.equal(puntuarCalco(CUADRADO, CUADRADO).porcentaje, 100)
  assert.equal(puntuarCalco(CUADRADO, []).porcentaje, 0)
  // Un puntito perfecto: precisión total, casi nada de cobertura.
  const puntito = puntuarCalco(CUADRADO, [[{ x: 0.2, y: 0.2 }]])
  assert.equal(puntito.precision, 1)
  assert.ok(puntito.porcentaje < 10)
  // Solo media forma: la mitad de cobertura, más o menos.
  const mitad = puntuarCalco(CUADRADO, [CUADRADO[0].slice(0, 3)]).porcentaje
  assert.ok(mitad > 40 && mitad < 65, String(mitad))
  // Emborronar todo el lienzo cubre la forma pero con muy mala precisión.
  const borron = [Array.from({ length: 22 }, (_, i) => ({ x: i % 2 ? 1 : 0, y: i / 21 }))]
  assert.ok(puntuarCalco(CUADRADO, borron).porcentaje < 15)
  // Un calco algo desviado baja la nota; con más tolerancia (control sencillo) baja menos.
  const desviado = [CUADRADO[0].map(({ x, y }) => ({ x: x + 0.03, y: y + 0.03 }))]
  const normal = puntuarCalco(CUADRADO, desviado).porcentaje
  assert.ok(normal > 50 && normal < 90, String(normal))
  assert.ok(puntuarCalco(CUADRADO, desviado, 0.14).porcentaje > normal)
})

test('calca: 3 rondas de dificultad creciente, silueta intocable, puntos = porcentaje y CPU con ruido', () => {
  const { juego, registro, puntos, tick } = preparar(Calca, { humanos: 2, cpus: 1 })
  assert.equal(juego.forma.dificultad, 1)
  const mando = juego.getPlayerState('j0').mando
  assert.equal(mando.modo, MANDO.DIBUJAR)
  assert.equal(mando.dibujo[0].id, 'g0')
  assert.equal(mando.clave, 1)
  juego.trazos('j0', [{ id: 'g0', puntos: [{ x: 0.5, y: 0.5 }] }], 10)
  assert.equal(juego.dibujos.get('j0')[0].puntos.length, 5)
  juego.trazos('j0', trazo('abc', CUADRADO[0]), 100)
  tick(500)
  assert.equal(juego.getHostState().listos, 1)
  tick(15000)
  assert.equal(juego.fase, 'resultado')
  const host = juego.getHostState()
  const nota = id => host.calcos.find(calco => calco.id === id)
  assert.equal(nota('j0').porcentaje, 100)
  assert.equal(nota('j0').ganador, true)
  assert.equal(nota('j1').porcentaje, 0)
  assert.ok(nota('cpu-1').porcentaje > 30 && nota('cpu-1').porcentaje < 100, String(nota('cpu-1').porcentaje))
  assert.equal(puntos('j0'), 100)
  assert.equal(puntos('j1'), 0)
  assert.deepEqual(registro.presentador, [{ tipo: 'acierto-espectacular', opciones: { jugadorId: 'j0' } }])
  assert.match(juego.getPlayerState('j0').mando.texto, /100 %/)
  // Un trazo que llega durante el resultado no cuenta.
  juego.trazos('j0', trazo('tarde'), 15100)
  tick(22000)
  assert.equal(juego.fase, 'calcando')
  assert.equal(juego.forma.dificultad, 2)
  assert.equal(juego.getPlayerState('j0').mando.clave, 2)
  assert.equal(juego.dibujos.get('j0').length, 1)
  tick(37000)
  tick(44000)
  assert.equal(juego.forma.dificultad, 3)
  tick(59000)
  assert.equal(registro.terminado, false)
  tick(66000)
  assert.equal(registro.terminado, true)
})

test('calca: la prueba dura una sola ronda y el calco de la CPU es un lote válido', () => {
  const { juego, registro, tick } = preparar(Calca, { opciones: { prueba: true } })
  assert.equal(juego.getHostState().rondas, 1)
  tick(15000)
  tick(22000)
  assert.equal(registro.terminado, true)
  let semilla = 5
  const calco = calcoCpu(banco('calca-la-forma/formas').find(({ id }) => id === 'espiral').trazos, 0.05, () => (semilla = semilla * 48271 % 2147483647) / 2147483647)
  assert.equal(acumularTrazos(calco).length, 1)
})

test('los bancos son válidos: 40 cosas para dibujar y 30 formas con las tres dificultades', () => {
  const cosas = banco('dibujo-a-ciegas/cosas')
  const formas = banco('calca-la-forma/formas')
  assert.deepEqual(validarCosasDibujo(cosas), [])
  assert.deepEqual(validarCosasDibujo(banco('dibujo-a-ciegas/demo')), [])
  assert.deepEqual(validarFormas(formas), [])
  assert.deepEqual(validarFormas(banco('calca-la-forma/demo')), [])
  assert.ok(cosas.length >= 40)
  assert.ok(formas.length >= 30)
  for (const dificultad of [1, 2, 3]) assert.ok(formas.filter(forma => forma.dificultad === dificultad).length >= 8)
  assert.ok(validarFormas([{ id: 'x', nombre: 'mal', dificultad: 4, trazos: [[{ x: 0, y: 0 }, { x: 2, y: 0 }]] }]).length >= 2)
  // Cada silueta entra entera como fondo del lienzo y deja sitio al calco.
  for (const { trazos } of formas) {
    const fondo = acumularTrazos(trazos.map((puntos, i) => ({ id: 'g' + i, puntos })))
    assert.equal(fondo.length, trazos.length)
  }
})
