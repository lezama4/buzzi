import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { INPUT, MANDO, MAX_FOTO_DATOS } from '../core/compartido/eventos.js'
import { normalizarAccion, esFotoDatos } from '../core/entrada/acciones.js'
import { validaInput } from '../core/servidor/seguridad.js'
import { FOTO_DE_PRUEBA } from '../scripts/bots.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'
import FotoReto from '../apps/buzzi/minijuegos/foto-reto/server.js'

const retos = Array.from({ length: 5 }, (_, i) => ({ id: `r${i}`, texto: `Reto ${i}` }))
const humano = id => ({ id, nombre: id, conectado: true, puntos: 0 })

function crear(jugadores, opciones = {}) {
  let tiempo = 0
  const { ctx, registro } = crearCtxFalso({ jugadores, opciones, contenido: { retos }, ahora: () => tiempo, aleatorio: () => 0 })
  const juego = new FotoReto(ctx)
  juego.init()
  return { juego, registro, ctx, avanzar: ms => { tiempo += ms; juego.tick(tiempo) }, t: () => tiempo }
}
const foto = { tipo: INPUT.FOTO, datos: FOTO_DE_PRUEBA }

test('validación de fotos: solo data URL JPEG/WebP acotado', () => {
  assert.equal(esFotoDatos(FOTO_DE_PRUEBA), true)
  assert.equal(esFotoDatos('data:image/webp;base64,UklGRg=='), true)
  for (const malo of ['data:image/png;base64,iVBORw0K', 'data:image/jpeg;base64,AAAA', 'hola', 5, null,
    'data:image/jpeg;base64,/9j/' + 'A'.repeat(MAX_FOTO_DATOS), 'data:image/jpeg;base64,/9j/<script>']) {
    assert.equal(esFotoDatos(malo), false)
  }
  assert.deepEqual(normalizarAccion({ tipo: INPUT.FOTO, datos: FOTO_DE_PRUEBA, extra: 1 }), foto)
  assert.equal(normalizarAccion({ tipo: INPUT.FOTO, datos: 'x' }), null)
  assert.equal(validaInput({ tipo: 'foto', datos: FOTO_DE_PRUEBA }), true)
  assert.equal(validaInput({ tipo: 'foto', datos: 'x' }), false)
})

test('el banco tiene al menos 30 retos distintos', () => {
  const lista = JSON.parse(readFileSync(new URL('../apps/buzzi/data/foto-reto/retos.json', import.meta.url)))
  assert.ok(lista.length >= 30)
  assert.equal(new Set(lista.map(r => r.texto)).size, lista.length)
})

test('flujo: fotos anónimas, voto ajeno, CPU vota, puntos y borrado', () => {
  const { juego, registro, t } = crear([humano('a'), humano('b'), { id: 'cpu', nombre: 'CPU', cpu: true, conectado: true }], { prueba: true })
  assert.equal(juego.getPlayerState('a').mando.modo, MANDO.FOTO)
  juego.onPlayerInput('a', foto, t())
  assert.equal(juego.getPlayerState('a').mando.hecho, true)
  juego.onPlayerInput('b', { tipo: INPUT.SALTAR }, t())
  assert.equal(juego.fase, 'votando')
  assert.equal(juego.getPlayerState('a').mando.modo, MANDO.ESPERA)
  const estado = juego.getHostState()
  assert.equal(estado.fotos.length, 1)
  assert.equal(estado.fotos[0].nombre, undefined)
  // b vota la foto A; el voto de la CPU ya estaba; a no puede votar la suya.
  juego.onPlayerInput('a', { tipo: INPUT.VOTO, valor: 'A' }, t())
  assert.equal(juego.votos.has('a'), false)
  juego.onPlayerInput('b', { tipo: INPUT.VOTO, valor: 'A' }, t())
  assert.equal(juego.fase, 'resultado')
  assert.equal(juego.getHostState().fotos[0].votos, 2)
  // Prueba: ctx falso no suma. Se comprueba la petición de puntos.
  assert.equal(registro.puntos.filter(p => p.jugadorId === 'a').length, 2)
  assert.equal(registro.puntos.some(p => p.jugadorId === 'b'), false)
  juego.end()
  assert.equal(juego.fotos.size, 0)
})

test('sin fotos se salta la votación y se termina', () => {
  const { juego, registro, avanzar } = crear([humano('a'), humano('b')], { prueba: true })
  avanzar(41000)
  assert.equal(juego.fase, 'resultado')
  assert.deepEqual(juego.getHostState().fotos, [])
  avanzar(9000)
  assert.equal(registro.terminado, true)
})

test('entradas fuera de fase o tarde se ignoran', () => {
  const { juego, avanzar, t } = crear([humano('a'), humano('b')])
  avanzar(40000)
  juego.onPlayerInput('a', foto, t())
  assert.equal(juego.fotos.size, 0)
})

test('con la primera foto, a los demás les quedan 25 s y no el plazo entero', () => {
  const { juego, avanzar, t } = crear([humano('a'), humano('b'), humano('c')])
  avanzar(5000)
  juego.onPlayerInput('a', foto, t())
  avanzar(10000)
  juego.onPlayerInput('b', foto, t())
  // La segunda foto no alarga la espera de quien la hizo primero.
  avanzar(14900)
  assert.equal(juego.fase, 'foto')
  avanzar(100)
  assert.equal(juego.fase, 'votando')
  assert.equal(juego.fotos.size, 2)
})
