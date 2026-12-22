import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import Partida from '../apps/buzzi/server.js'
import { animarPuntosMarcador, textoPlanBuzzi } from '../apps/buzzi/host.js'
import { ACCION, FASE } from '../core/compartido/eventos.js'
import { Sesion, crearContenidoDeSesion } from '../core/servidor/sesion.js'

function minijuego(id, datos = {}) {
  return { meta: { id, nombre: id, jugadores_min: 1, jugadores_max: 5, ...datos } }
}

test('la rápida distingue reto, duelo y normal, y conserva el filtro de CPU', () => {
  const registro = new Map([
    ['semaforo', minijuego('semaforo', { jugadores_min: 2, admite_cpu: true })],
    ['duelo', minijuego('duelo', { jugadores_min: 2, jugadores_max: 2, admite_cpu: true })],
    ['grupo', minijuego('grupo', { jugadores_min: 3 })],
  ])
  const rapida = ['ausente', 'grupo', 'duelo', 'semaforo']
  const decidir = (cantidad, conCpu) => {
    const plan = Partida.planificar(registro, rapida, cantidad, { modo: 'rapida' }, conCpu)
    return [plan.modo, plan.juegos.map(({ meta }) => meta.id)]
  }
  assert.deepEqual(decidir(1, false), ['reto', ['semaforo']])
  assert.deepEqual(decidir(2, true), ['duelo', ['duelo', 'semaforo']])
  assert.deepEqual(decidir(3, false), ['normal', ['grupo', 'semaforo']])
  assert.deepEqual(decidir(3, true), ['normal', ['semaforo']])

  const manual = Partida.planificar(registro, rapida, 3, { modo: 'manual', juegos: ['semaforo', 'grupo'] }, false)
  assert.deepEqual(manual.juegos.map(({ meta }) => meta.id), ['semaforo', 'grupo'])
})

test('el plan advierte cuando hay poco contenido y no sustituye un minijuego agotado en manual', () => {
  const registro = new Map([
    ['agotado', minijuego('agotado', { usa_contenido: true })],
    ['justo', minijuego('justo', { usa_contenido: true })],
    ['sin-banco', minijuego('sin-banco', { usa_contenido: true })],
    ['semaforo', minijuego('semaforo', { usa_contenido: false })],
  ])
  const ids = [...registro.keys()]
  const contenido = { restanteMinijuego: id => ({ agotado: 0, justo: 1, semaforo: 0 })[id] ?? null }
  const rapida = Partida.planificar(registro, ids, 3, { modo: 'rapida' }, false, contenido)
  assert.deepEqual(rapida.juegos.map(({ meta }) => meta.id), ['justo', 'semaforo'])
  assert.deepEqual(rapida.avisos.map(({ id, restante }) => [id, restante]), [
    ['agotado', 0], ['justo', 1], ['sin-banco', 0],
  ])
  assert.match(textoPlanBuzzi(rapida, true), /agotado: ya no le quedan cosas nuevas\. No saldrá en la partida rápida\./)
  assert.match(textoPlanBuzzi(rapida, true), /justo: solo le queda una cosa nueva/)

  const manual = Partida.planificar(registro, ids, 3, { modo: 'manual', juegos: ['semaforo', 'agotado'] }, false, contenido)
  assert.match(manual.error, /Ya no quedan cosas nuevas en: agotado/)
  assert.deepEqual(manual.juegos, [])
})

test('el aviso se calcula en partidas, no en elementos individuales', () => {
  const entrada = { ...minijuego('imagenes', { usa_contenido: true }), Clase: { elementosPorPartida: 5 } }
  const registro = new Map([['imagenes', entrada]])
  const plan = n => Partida.planificar(registro, ['imagenes'], 1, { modo: 'rapida' }, false, { restanteMinijuego: () => n })
  assert.match(textoPlanBuzzi(plan(9), true), /no llega para dos partidas/)
  assert.equal(plan(10).avisos.length, 0)
})

test('un juego con todo ya visto se puede elegir igual: vuelve lo más antiguo', t => {
  const dirSaves = mkdtempSync(join(tmpdir(), 'buzzi-f3-'))
  t.after(() => rmSync(dirSaves, { recursive: true, force: true }))
  const contenido = crearContenidoDeSesion({ dirSaves, aleatorio: () => 0.5 })
  const clave = 'que-es-esto/elementos'
  const [ultimo, ...anteriores] = contenido.elegir(clave, { n: contenido.restante(clave) })
  assert.ok(ultimo)
  for (const { id } of anteriores) contenido.mostrado(clave, id)
  assert.equal(contenido.restanteMinijuego('que-es-esto'), 1)

  const sesion = new Sesion({
    sala: { jugadores: [{ id: 'atxitxe', conectado: true }], anfitrionId: 'atxitxe' },
    apps: new Map([['buzzi', { Clase: Partida,
      manifest: { id: 'buzzi', estado: 'disponible', jugadores_min: 1, jugadores_max: 5 } }]]),
    registro: new Map([['que-es-esto', minijuego('que-es-esto', { usa_contenido: true })]]),
    partidaRapida: ['que-es-esto'], contenido, perfilesOcupados: () => [],
  })
  sesion.preparar()
  sesion.accion(ACCION.OPCIONES_APP, { modo: 'manual', juegos: ['que-es-esto'] })
  contenido.mostrado(clave, ultimo.id)
  assert.equal(contenido.restanteMinijuego('que-es-esto'), 0)
  assert.deepEqual(sesion.estadoHost().planBuzzi.avisos, [])
  sesion.accion(ACCION.MENU_OK)
  assert.equal(sesion.fase, FASE.EXPLICACION)
  contenido.renovarMinijuego('que-es-esto', 1)
  const vuelven = contenido.elegir(clave, { n: 99 }).map(({ id }) => id)
  assert.ok(vuelven.length >= 1)
  assert.ok(!vuelven.includes(ultimo.id), 'lo último que salió no vuelve el primero')
})

test('los puntos del marcador pasan del valor anterior al nuevo sin tocar el resultado', () => {
  const frames = []
  const celda = { textContent: '90 pts', isConnected: true }
  const lista = { querySelectorAll: () => [celda], closest: () => null }
  const valores = [{ puntosAntes: 10, puntos: 90 }]
  const matchMediaAnterior = globalThis.matchMedia
  const frameAnterior = globalThis.requestAnimationFrame
  try {
    globalThis.matchMedia = () => ({ matches: false })
    globalThis.requestAnimationFrame = callback => frames.push(callback)
    animarPuntosMarcador(lista, valores)
    assert.equal(celda.textContent, '10 pts')
    frames.shift()(performance.now() + 700)
    assert.ok(parseInt(celda.textContent, 10) > 10 && parseInt(celda.textContent, 10) < 90)
    frames.shift()(performance.now() + 2000)
    assert.equal(celda.textContent, '90 pts')
    assert.equal(frames.length, 0)
    assert.deepEqual(valores, [{ puntosAntes: 10, puntos: 90 }])

    globalThis.matchMedia = () => ({ matches: true })
    animarPuntosMarcador(lista, valores)
    assert.equal(celda.textContent, '90 pts')
    assert.equal(frames.length, 0)
  } finally {
    if (matchMediaAnterior === undefined) delete globalThis.matchMedia
    else globalThis.matchMedia = matchMediaAnterior
    if (frameAnterior === undefined) delete globalThis.requestAnimationFrame
    else globalThis.requestAnimationFrame = frameAnterior
  }
})
