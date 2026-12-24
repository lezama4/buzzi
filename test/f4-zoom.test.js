import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crearCtxFalso } from './ayudas/ctx-falso.js'
import { crearContenidoDeSesion } from '../core/servidor/sesion.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'
import Zoom from '../apps/buzzi/minijuegos/zoom-extremo/server.js'

function preparar(t, jugadores = [{ id: 'a', conectado: true }], prueba = false) {
  const dirSaves = mkdtempSync(join(tmpdir(), 'zoom-'))
  t.after(() => rmSync(dirSaves, { recursive: true, force: true }))
  let hora = 0
  let semilla = 17
  const azar = () => (semilla = semilla * 48271 % 2147483647) / 2147483647
  const servicio = crearContenidoDeSesion({ dirSaves, aleatorio: azar })
  const { ctx, registro } = crearCtxFalso({ jugadores, opciones: { prueba }, ahora: () => hora, aleatorio: azar })
  ctx.contenido = servicio.paraMinijuego('zoom-extremo', prueba)
  return { ctx, registro, servicio, avanzar(juego, ms) { hora += ms; juego.tick(hora) }, ahora: () => hora }
}

test('banco permite diez partidas de cinco imágenes sin repetir', t => {
  const banco = JSON.parse(readFileSync(new URL('../apps/buzzi/data/zoom-extremo/elementos.json', import.meta.url)))
  assert.ok(banco.length >= 30)
  assert.equal(new Set(banco.map(x => x.id)).size, banco.length)
  assert.ok(banco.every(x => x.opciones.length === 4 && x.opciones.includes(x.respuesta) && x.emoji))
  const p = preparar(t)
  const mostrados = new Set()
  for (let partida = 0; partida < 10; partida++) {
    const juego = new Zoom(p.ctx)
    juego.init()
    for (let ronda = 0; ronda < 5; ronda++) {
      assert.equal(mostrados.has(juego.elemento.id), false)
      mostrados.add(juego.elemento.id)
      const valor = juego.elemento.opciones.indexOf(juego.elemento.respuesta)
      juego.onPlayerInput('a', { tipo: INPUT.COLOR, valor }, p.ahora())
      p.avanzar(juego, 3000)
    }
    assert.equal(juego.terminado, true)
  }
  assert.equal(mostrados.size, 50)
})

test('el banco no repite imágenes ni identificadores de ¿Qué es esto? ni de las demos', () => {
  const leer = ruta => JSON.parse(readFileSync(new URL(ruta, import.meta.url)))
  const zoom = leer('../apps/buzzi/data/zoom-extremo/elementos.json')
  const otras = [
    ...leer('../apps/buzzi/data/que-es-esto/elementos.json'),
    ...leer('../apps/buzzi/data/que-es-esto/demo.json'),
    ...leer('../apps/buzzi/data/zoom-extremo/demo.json'),
  ]
  assert.equal(zoom.length, 60)
  assert.equal(zoom.filter(x => x.nivel === 'facil').length, 30)
  assert.equal(zoom.filter(x => x.nivel === 'normal').length, 30)
  for (const campo of ['id', 'emoji']) {
    const existentes = new Set(otras.map(x => x[campo]))
    assert.equal(new Set(zoom.map(x => x[campo])).size, 60)
    assert.deepEqual(zoom.filter(x => existentes.has(x[campo])), [])
  }
})

test('el zoom se aleja, se oculta la solución y premia antes que después', t => {
  const p = preparar(t, [{ id: 'a', conectado: true }, { id: 'b', conectado: true }])
  const juego = new Zoom(p.ctx)
  juego.init()
  const cerca = juego.elemento.foto ? 7 : 4
  assert.equal(juego.getHostState().zoom, cerca)
  assert.equal(juego.getHostState().respuesta, null)
  assert.equal(juego.getPlayerState('a').mando.modo, MANDO.COLORES)
  const valor = juego.elemento.opciones.indexOf(juego.elemento.respuesta)
  juego.onPlayerInput('a', { tipo: INPUT.COLOR, valor }, p.ahora())
  p.avanzar(juego, 10000)
  assert.ok(juego.getHostState().zoom < cerca)
  juego.onPlayerInput('b', { tipo: INPUT.COLOR, valor }, p.ahora())
  assert.ok(p.registro.puntos[0].puntos > p.registro.puntos[1].puntos)
  assert.equal(juego.getHostState().zoom, 1)
  assert.equal(juego.getHostState().respuesta, juego.elemento.respuesta)
})

test('CPU espera y emite una acción válida; se rechazan entradas repetidas e inválidas', t => {
  const p = preparar(t, [{ id: 'cpu', conectado: true, cpu: true }, { id: 'a', conectado: true }])
  const juego = new Zoom(p.ctx)
  juego.init()
  assert.equal(juego.turnoCpu('cpu', 'dificil'), null)
  juego.onPlayerInput('a', { tipo: INPUT.COLOR, valor: 8 }, p.ahora())
  assert.equal(juego.respuestas.size, 0)
  p.avanzar(juego, 5000)
  const accion = juego.turnoCpu('cpu', 'dificil')
  assert.equal(accion.tipo, INPUT.COLOR)
  juego.onPlayerInput('cpu', accion, p.ahora())
  juego.onPlayerInput('cpu', accion, p.ahora())
  assert.equal(juego.respuestas.size, 1)
})

test('demo aislada no consume ninguna imagen real', t => {
  const p = preparar(t, undefined, true)
  const juego = new Zoom(p.ctx)
  juego.init()
  assert.equal(juego.elemento.id, 'demo-cometa-zoom')
  assert.equal(p.servicio.paraMinijuego('zoom-extremo', false).restante('elementos'), 60)
  p.avanzar(juego, 20000)
  p.avanzar(juego, 3000)
  assert.equal(juego.terminado, true)
  assert.equal(p.servicio.paraMinijuego('zoom-extremo', false).restante('elementos'), 60)
})

test('cada foto existe, cita a su autor y la cita no dice la respuesta', () => {
  const plano = texto => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  for (const juego of ['que-es-esto', 'zoom-extremo']) {
    const base = new URL(`../apps/buzzi/data/${juego}/`, import.meta.url)
    const banco = JSON.parse(readFileSync(new URL('elementos.json', base)))
    const conFoto = banco.filter(({ foto }) => foto)
    assert.ok(conFoto.length >= banco.length - 1)
    for (const { foto, credito, respuesta } of conFoto) {
      assert.ok(readFileSync(new URL('fotos/' + foto, base)).length > 5000, foto)
      assert.match(credito, / · /)
      assert.equal(plano(credito).includes(plano(respuesta)), false, credito)
    }
  }
})
