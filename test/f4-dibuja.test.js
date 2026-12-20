import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crearContenidoDeSesion } from '../core/servidor/sesion.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'
import Dibuja from '../apps/buzzi/minijuegos/dibuja-y-acierta/server.js'

const humanos = ['uno', 'dos', 'tres'].map(id => ({ id, nombre: id, conectado: true }))
function crear(jugadores = humanos, opciones = {}) {
  let tiempo = 0
  let semilla = 17
  const palabras = Array.from({ length: 20 }, (_, i) => ({ id: `palabra-${i}`, palabra: `Palabra ${i}` }))
  const { ctx, registro } = crearCtxFalso({ jugadores, opciones, contenido: { palabras }, ahora: () => tiempo,
    aleatorio: () => (semilla = semilla * 48271 % 2147483647) / 2147483647 })
  const mostrados = []
  const marcar = ctx.contenido.mostrado
  ctx.contenido.mostrado = (coleccion, id) => { mostrados.push(id); marcar(coleccion, id) }
  const juego = new Dibuja(ctx)
  juego.init()
  return { ctx, juego, registro, mostrados, ahora: () => tiempo,
    avanzar(ms) { tiempo += ms; juego.tick(tiempo) } }
}
const trazo = [{ id: 'a', puntos: [{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.8 }] }]

test('banco conserva originales y contiene 150 palabras por nivel, sin duplicados normalizados', () => {
  const palabras = JSON.parse(readFileSync(new URL('../apps/buzzi/data/pictionary-equipos/palabras.json', import.meta.url)))
  const normalizar = texto => texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  assert.equal(palabras.length, 300)
  assert.equal(palabras.filter(p => p.nivel === 'facil').length, 150)
  assert.equal(palabras.filter(p => p.nivel === 'normal').length, 150)
  assert.equal(new Set(palabras.map(p => normalizar(p.palabra))).size, 300)
  assert.ok(palabras.some(p => p.palabra === 'Esquí acuático'))
})

test('palabra solo privada para dibujante, respuesta bloqueada hasta primer trazo', () => {
  const { juego, ahora, mostrados } = crear()
  const secreta = juego.objetivo.palabra
  const objetivo = juego.opciones.indexOf(secreta)
  assert.equal(mostrados.length, 1)
  assert.equal(juego.getPlayerState('uno').mando.modo, MANDO.DIBUJAR)
  assert.ok(juego.getPlayerState('uno').mando.texto.includes(secreta))
  assert.equal(JSON.stringify(juego.getHostState()).includes(secreta), false)
  assert.equal(juego.getPlayerState('dos').mando.modo, MANDO.ESPERA)
  juego.onPlayerInput('dos', { tipo: INPUT.COLOR, valor: objetivo }, ahora())
  assert.equal(juego.respuestas.size, 0)
  juego.trazos('dos', trazo, ahora())
  assert.deepEqual(juego.dibujo, [])
  juego.trazos('uno', trazo, ahora())
  assert.equal(juego.getPlayerState('dos').mando.modo, MANDO.COLORES)
  assert.equal(juego.getPlayerState('dos').mando.etiquetas.length, 4)
  assert.equal(juego.getHostState().palabra, null)
})

test('cada participante responde una vez, se puntúa y la galería guarda copias', () => {
  const p = crear()
  const { juego } = p
  const correcta = juego.opciones.indexOf(juego.objetivo.palabra)
  juego.trazos('uno', trazo, p.ahora())
  juego.onPlayerInput('dos', { tipo: INPUT.COLOR, valor: correcta }, p.ahora())
  juego.onPlayerInput('dos', { tipo: INPUT.COLOR, valor: correcta }, p.ahora())
  juego.onPlayerInput('tres', { tipo: INPUT.COLOR, valor: (correcta + 1) % 4 }, p.ahora())
  assert.equal(juego.fase, 'resultado')
  assert.deepEqual(p.registro.puntos.map(x => x.jugadorId), ['dos', 'uno'])
  assert.equal(juego.getHostState().palabra, juego.objetivo.palabra)
  p.avanzar(3000)
  assert.equal(juego.ronda, 2)
  assert.deepEqual(juego.dibujo, [])
  assert.deepEqual(juego.galeria[0].dibujo, trazo)
  p.avanzar(25000)
  p.avanzar(3000)
  p.avanzar(25000)
  p.avanzar(3000)
  const host = juego.getHostState()
  assert.equal(host.fase, 'galeria')
  assert.deepEqual(host.dibujo, [])
  assert.equal(host.galeria.length, 3)
  assert.equal(p.registro.terminado, false)
  p.avanzar(10000)
  assert.equal(p.registro.terminado, true)
})

test('saltos por desconexión y cierre automático dentro de 30 segundos', () => {
  const p = crear()
  p.ctx.jugadores = () => humanos.filter(j => j.id !== 'uno')
  p.avanzar(100)
  assert.equal(p.juego.dibujante, 'dos')
  assert.equal(p.juego.ronda, 2)
  assert.equal(p.juego.galeria.length, 0)
  p.avanzar(25000)
  assert.equal(p.juego.fase, 'resultado')
})

test('ronda de prueba termina tras un único turno', () => {
  const p = crear(humanos, { prueba: true })
  assert.equal(p.mostrados.length, 1)
  p.juego.trazos('uno', trazo, p.ahora())
  p.avanzar(25000)
  p.avanzar(3000)
  assert.equal(p.juego.fase, 'galeria')
  p.avanzar(10000)
  assert.equal(p.registro.terminado, true)
})


test('niños y perfiles sencillos reciben opciones fáciles sin indicar la solución al rival', t => {
  const dirSaves = mkdtempSync(join(tmpdir(), 'dibuja-facil-'))
  t.after(() => rmSync(dirSaves, { recursive: true, force: true }))
  const contenido = crearContenidoDeSesion({ dirSaves })
  for (const perfil of [{ nivel: 'nino' }, { control: 'sencillo' }]) {
    const { ctx } = crearCtxFalso({ jugadores: [{ ...humanos[0], ...perfil }, humanos[1]] })
    ctx.contenido = contenido.paraMinijuego('dibuja-y-acierta', false)
    const juego = new Dibuja(ctx)
    juego.init()
    assert.equal(juego.objetivo.nivel, 'facil')
    assert.equal(juego.getPlayerState('dos').mando.modo, MANDO.ESPERA)
  }
})

test('la demo no consume el banco compartido de palabras', t => {
  const dirSaves = mkdtempSync(join(tmpdir(), 'dibuja-demo-'))
  t.after(() => rmSync(dirSaves, { recursive: true, force: true }))
  const contenido = crearContenidoDeSesion({ dirSaves, aleatorio: () => 0.5 })
  const demo = contenido.paraMinijuego('dibuja-y-acierta', true)
  const real = contenido.paraMinijuego('dibuja-y-acierta', false)
  const candidatos = demo.elegir('palabras', 4)
  assert.equal(candidatos.length, 4)
  assert.ok(candidatos.every(p => p.palabra.includes('mágico') || p.palabra.includes('cartón') || p.palabra.includes('alas') || p.palabra.includes('papel')))
  demo.mostrado('palabras', candidatos[0].id)
  assert.equal(real.restante('palabras'), 300)
  const mostrada = real.elegir('palabras', 1)[0]
  real.mostrado('palabras', mostrada.id)
  assert.equal(real.restante('palabras'), 299)
  assert.equal(contenido.paraMinijuego('pictionary-equipos', false).restante('palabras'), 299)
})

test('si el dibujante no hace ni un trazo en 12 s, el turno se pasa sin esperar los 25 s', () => {
  const p = crear()
  p.avanzar(11900)
  assert.equal(p.juego.fase, 'dibujando')
  p.avanzar(100)
  assert.equal(p.juego.fase, 'resultado')
  assert.deepEqual(p.registro.puntos, [])
  // Con un trazo a tiempo el turno dura lo normal.
  p.avanzar(3000)
  assert.equal(p.juego.fase, 'dibujando')
  p.juego.trazos(p.juego.dibujante, trazo, p.ahora() + 1000)
  p.avanzar(20000)
  assert.equal(p.juego.fase, 'dibujando')
})

test('cuando solo falta uno por contestar, le quedan 8 s como mucho', () => {
  const cuatro = ['uno', 'dos', 'tres', 'cuatro'].map(id => ({ id, nombre: id, conectado: true }))
  const p = crear(cuatro)
  const adivinan = cuatro.map(j => j.id).filter(id => id !== p.juego.dibujante)
  p.avanzar(1000)
  p.juego.trazos(p.juego.dibujante, trazo, p.ahora())
  p.juego.onPlayerInput(adivinan[0], { tipo: INPUT.COLOR, valor: 0 }, p.ahora())
  p.avanzar(9000)
  assert.equal(p.juego.fase, 'dibujando', 'con dos pendientes no hay prisa')
  p.juego.onPlayerInput(adivinan[1], { tipo: INPUT.COLOR, valor: 0 }, p.ahora())
  p.avanzar(7900)
  assert.equal(p.juego.fase, 'dibujando')
  p.avanzar(100)
  assert.equal(p.juego.fase, 'resultado')
})
