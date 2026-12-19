import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crearCtxFalso } from './ayudas/ctx-falso.js'
import { crearContenidoDeSesion } from '../core/servidor/sesion.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'
import QueEsEsto from '../apps/buzzi/minijuegos/que-es-esto/server.js'
import QuienEsMasProbable from '../apps/buzzi/minijuegos/quien-es-mas-probable/server.js'

const humanos = ['ana', 'bea', 'carlos'].map(id => ({ id, nombre: id, conectado: true }))
function crear(Clase, id, jugadores = humanos, prueba = false) {
  const dir = mkdtempSync(join(tmpdir(), 'f3-contenido-'))
  let tiempo = 0
  let semilla = 17
  const azar = () => (semilla = semilla * 48271 % 2147483647) / 2147483647
  const contenido = crearContenidoDeSesion({ dirSaves: dir, aleatorio: azar })
  const { ctx, registro } = crearCtxFalso({ jugadores, opciones: { prueba }, ahora: () => tiempo, aleatorio: azar })
  ctx.contenido = contenido.paraMinijuego(id, prueba)
  const juego = new Clase(ctx)
  juego.init()
  return { juego, ctx, registro, contenido, avanzar(ms) { tiempo += ms; juego.tick(tiempo) },
    ahora: () => tiempo, limpiar() { rmSync(dir, { recursive: true, force: true }) } }
}

test('bancos incluyen originales y mínimos únicos de contenido', () => {
  const imagenes = JSON.parse(readFileSync(new URL('../apps/buzzi/data/que-es-esto/elementos.json', import.meta.url)))
  const frases = JSON.parse(readFileSync(new URL('../apps/buzzi/data/quien-es-mas-probable/frases.json', import.meta.url)))
  assert.equal(imagenes.length, 120)
  assert.equal(imagenes.filter(x => x.nivel === 'facil').length, 60)
  assert.equal(imagenes.filter(x => x.nivel === 'normal').length, 60)
  assert.equal(new Set(imagenes.map(x => x.id)).size, 120)
  assert.ok(imagenes.some(x => x.id === 'perro'))
  assert.equal(frases.length, 120)
  assert.equal(new Set(frases.map(x => x.texto)).size, 120)
  assert.ok(frases.some(x => x.texto.includes('calcetines de distinto color')))
})

test('diez partidas consecutivas no repiten imágenes ni frases, incluso tras volver a cargar el historial', t => {
  const dirSaves = mkdtempSync(join(tmpdir(), 'bancos-f3-'))
  t.after(() => rmSync(dirSaves, { recursive: true, force: true }))
  for (const [id, Clase] of [['que-es-esto', QueEsEsto], ['quien-es-mas-probable', QuienEsMasProbable]]) {
    const vistos = new Set()
    for (let partida = 0; partida < 10; partida++) {
      let ahora = 0
      const { ctx, registro } = crearCtxFalso({ jugadores: humanos, ahora: () => ahora })
      ctx.contenido = crearContenidoDeSesion({ dirSaves }).paraMinijuego(id, false)
      const juego = new Clase(ctx)
      juego.init()
      for (let ronda = 0; ronda < 5; ronda++) {
        const elemento = juego.elemento ?? juego.frase
        assert.ok(elemento.id && !vistos.has(elemento.id))
        vistos.add(elemento.id)
        ahora += 20000
        juego.tick(ahora)
        ahora += 4000
        juego.tick(ahora)
      }
      assert.equal(registro.terminado, true)
    }
    assert.equal(vistos.size, 50)
  }
})

test('imagen progresa, valida colores y revela sin mostrar la solución antes', t => {
  const p = crear(QueEsEsto, 'que-es-esto')
  t.after(p.limpiar)
  assert.equal(p.juego.getHostState().respuesta, null)
  assert.equal(p.juego.getPlayerState('ana').mando.modo, MANDO.COLORES)
  assert.equal(p.contenido.restante('que-es-esto/elementos'), 119)
  p.avanzar(6000)
  assert.equal(p.juego.getHostState().visibles, 3)
  const correcto = p.juego.elemento.opciones.indexOf(p.juego.elemento.respuesta)
  p.juego.onPlayerInput('ana', { tipo: INPUT.COLOR, valor: 9 }, p.ahora())
  assert.equal(p.juego.respuestas.size, 0)
  p.juego.onPlayerInput('ana', { tipo: INPUT.COLOR, valor: correcto }, p.ahora())
  p.juego.onPlayerInput('ana', { tipo: INPUT.COLOR, valor: correcto }, p.ahora())
  assert.equal(p.registro.puntos.length, 1)
  p.avanzar(14000)
  assert.equal(p.juego.getHostState().respuesta, p.juego.elemento.respuesta)
  const primero = p.juego.elemento.id
  p.avanzar(3000)
  assert.notEqual(p.juego.elemento.id, primero)
  assert.equal(p.contenido.restante('que-es-esto/elementos'), 118)
})

test('ronda de prueba usa demo aislada y no consume banco real', t => {
  const p = crear(QueEsEsto, 'que-es-esto', humanos, true)
  t.after(p.limpiar)
  assert.equal(p.juego.elemento.id, 'demo-estrella-magica')
  assert.equal(p.contenido.restante('que-es-esto/elementos'), 120)
  p.avanzar(20000)
  p.avanzar(3000)
  assert.equal(p.registro.terminado, true)
})

test('CPU de imagen responde con acción válida y retardo', t => {
  const p = crear(QueEsEsto, 'que-es-esto', [{ id: 'cpu', cpu: true, conectado: true }])
  t.after(p.limpiar)
  assert.equal(p.juego.turnoCpu('cpu', 'normal'), null)
  p.avanzar(8000)
  const accion = p.juego.turnoCpu('cpu', 'normal')
  assert.equal(accion.tipo, INPUT.COLOR)
  assert.ok(accion.valor >= 0 && accion.valor <= 3)
  p.juego.onPlayerInput('cpu', accion, p.ahora())
  assert.equal(p.juego.fase, 'resultados')
})

test('votación secreta, mayoría y empate se validan en servidor', t => {
  const p = crear(QuienEsMasProbable, 'quien-es-mas-probable')
  t.after(p.limpiar)
  const votar = (id, valor) => p.juego.onPlayerInput(id, { tipo: INPUT.VOTO, valor }, p.ahora())
  assert.equal(p.juego.getPlayerState('ana').mando.modo, MANDO.VOTAR)
  votar('ana', 'bea')
  votar('ana', 'carlos')
  votar('intruso', 'bea')
  votar('bea', 'desconocido')
  assert.deepEqual(p.juego.getHostState().resultados, [])
  assert.equal(p.juego.votos.size, 1)
  votar('bea', 'bea')
  votar('carlos', 'ana')
  assert.equal(p.juego.fase, 'resultados')
  assert.deepEqual(p.registro.puntos.map(x => x.jugadorId), ['ana', 'bea'])
  p.avanzar(4000)
  assert.equal(p.contenido.restante('quien-es-mas-probable/frases'), 118)
  votar('ana', 'bea')
  votar('bea', 'ana')
  votar('carlos', 'carlos')
  assert.equal(p.registro.puntos.length, 5)
})

test('con 2 personas y una CPU, la CPU vota y puede ser votada', t => {
  const grupo = [...humanos.slice(0, 2), { id: 'cpu', nombre: 'CPU', conectado: true, cpu: true }]
  const p = crear(QuienEsMasProbable, 'quien-es-mas-probable', grupo)
  t.after(p.limpiar)
  assert.deepEqual(p.juego.getPlayerState('ana').mando.opciones.map(({ valor }) => valor), ['ana', 'bea', 'cpu'])
  assert.equal(p.juego.turnoCpu('cpu'), null, 'la CPU espera como una persona')
  p.avanzar(5000)
  const voto = p.juego.turnoCpu('cpu')
  assert.equal(voto.tipo, INPUT.VOTO)
  p.juego.onPlayerInput('cpu', voto, p.ahora())
  p.juego.onPlayerInput('ana', { tipo: INPUT.VOTO, valor: 'cpu' }, p.ahora())
  assert.equal(p.juego.fase, 'votando', 'falta el voto de Bea')
  p.juego.onPlayerInput('bea', { tipo: INPUT.VOTO, valor: 'cpu' }, p.ahora())
  assert.equal(p.juego.fase, 'resultados')
  assert.equal(p.juego.turnoCpu('cpu'), null)
})

test('votación termina por plazo y demo no consume contenido', t => {
  const p = crear(QuienEsMasProbable, 'quien-es-mas-probable', humanos, true)
  t.after(p.limpiar)
  assert.equal(p.contenido.restante('quien-es-mas-probable/frases'), 120)
  p.avanzar(20000)
  assert.equal(p.juego.fase, 'resultados')
  assert.deepEqual(p.registro.puntos, [])
  p.avanzar(4000)
  assert.equal(p.registro.terminado, true)
})
