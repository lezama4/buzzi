import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import QuienEsQuien from '../apps/quien-es-quien/server.js'
import { crearBancoPersonajes, coincide, PREGUNTAS } from '../apps/quien-es-quien/personajes.js'
import { EV, INPUT } from '../core/compartido/eventos.js'
import { crearPresentador } from '../core/presentador/index.js'
import { crearContenido } from '../core/servidor/contenido/index.js'

const EQUILIBRADA = 'quien-pregunta-equilibrada'
const DESIGUAL = 'quien-pregunta-desigual'
const BAJA = { prioridad: 'baja' }
const banco = crearBancoPersonajes()

function preparar({ cantidad = 2, cpu = [], intercambiar = false } = {}) {
  const jugadores = Array.from({ length: cantidad }, (_, i) => ({
    id: 'm' + i, nombre: 'Alias ' + i, nivel: i === 0 && !intercambiar ? 'nino' : 'adulto',
    cpu: cpu.includes(i), conectado: true,
  }))
  const elegidos = banco.slice(0, 2)
  let ahora = 0
  const comentarios = []
  const ctx = {
    jugadores: () => jugadores, ahora: () => ahora, aleatorio: () => 0,
    contenido: { elegir: () => intercambiar ? [...elegidos].reverse() : elegidos, mostrado() {} },
    actualizar() {},
    presentador(tipo, opciones) {
      comentarios.push({ tipo, opciones, ultimaPublicada: host().ultima, etapaPublicada: host().etapa })
    },
  }
  const juego = new QuienEsQuien(ctx)
  juego.init()
  const host = () => juego.getHostState().juego.estado
  const enviar = (id, valor) => juego.onPlayerInput(id, { tipo: INPUT.VOTO, valor }, ahora)
  const tablero = () => juego.getPlayerState('m0').estado.tablero
  return {
    ctx, juego, host, tablero, enviar, comentarios,
    avanzar(ms) { ahora += ms; juego.tick(ahora) },
  }
}

test('comenta una vez tras la respuesta aceptada, no al preguntar ni al intentar una respuesta errónea', () => {
  const p = preparar()
  p.enviar('m0', 'pregunta:gafas')
  assert.equal(p.host().etapa, 'responder')
  assert.deepEqual(p.comentarios, [])
  p.enviar('m0', 'respuesta:si')
  p.enviar('m1', 'respuesta:no')
  assert.equal(p.host().etapa, 'responder')
  assert.deepEqual(p.comentarios, [])
  p.enviar('m1', 'respuesta:si')
  assert.deepEqual(p.comentarios, [{
    tipo: EQUILIBRADA, opciones: BAJA,
    ultimaPublicada: { pregunta: '¿Lleva gafas?', respuesta: true, tumbadas: 12 }, etapaPublicada: 'preguntar',
  }])
  p.enviar('m1', 'respuesta:si')
  assert.equal(p.comentarios.length, 1)
  assert.equal(p.host().segundos, null)
})

test('el comentario no cambia con la respuesta contraria, descartes privados, nivel o CPU', () => {
  const duelo = preparar()
  const equipo = preparar({ cpu: [1], intercambiar: true })
  const pregunta = PREGUNTAS.find(({ id }) => id === 'gafas')
  const repartos = [duelo, equipo].map(partida => partida.tablero().filter(personaje => coincide(personaje, pregunta)).length)
  assert.deepEqual(repartos, [12, 12])
  for (const personaje of equipo.tablero().filter(personaje => personaje.rasgos.gafas)) {
    equipo.enviar('m0', 'descartar:' + personaje.id)
  }
  assert.equal(equipo.tablero().filter(personaje => !personaje.descartado && personaje.rasgos.gafas).length, 0)
  duelo.enviar('m0', 'pregunta:gafas')
  equipo.enviar('m0', 'pregunta:gafas')
  duelo.enviar('m1', 'respuesta:si')
  equipo.enviar('m1', 'respuesta:no')
  assert.equal(duelo.host().ultima.respuesta, true)
  assert.equal(equipo.host().ultima.respuesta, false)
  const avisos = [duelo, equipo].map(p => p.comentarios.map(({ tipo, opciones }) => [tipo, opciones]))
  assert.deepEqual(avisos, [[[EQUILIBRADA, BAJA]], [[EQUILIBRADA, BAJA]]])
})

test('un rasgo desigual se comenta al contestar; las preguntas orales no se califican', () => {
  const p = preparar()
  p.enviar('m0', 'oral')
  p.enviar('m1', 'respuesta:si')
  p.enviar('m1', 'oral')
  p.enviar('m0', 'respuesta:no')
  assert.deepEqual(p.host().ultima, { pregunta: 'Pregunta en voz alta', respuesta: false })
  assert.deepEqual(p.comentarios, [])
  p.enviar('m0', 'pregunta:pelo-castano')
  p.avanzar(60 * 60_000)
  assert.equal(p.host().etapa, 'responder')
  assert.deepEqual(p.comentarios, [])
  p.enviar('m1', 'respuesta:no')
  assert.deepEqual(p.comentarios, [{
    tipo: DESIGUAL, opciones: BAJA,
    ultimaPublicada: { pregunta: '¿Tiene el pelo castaño?', respuesta: false }, etapaPublicada: 'preguntar',
  }])
  assert.equal(p.host().turno, 4)
  assert.equal(p.host().segundos, null)
})

test('ambos bancos se emiten por la cola real sin nombres, voz aparte ni susurros', t => {
  const p = preparar()
  const directorio = mkdtempSync(join(tmpdir(), 'quien-comentarios-'))
  t.after(() => rmSync(directorio, { recursive: true, force: true }))
  const frases = Object.fromEntries([EQUILIBRADA, DESIGUAL].map(tipo => {
    const url = new URL('../core/presentador/frases/' + tipo + '.json', import.meta.url)
    return [tipo, JSON.parse(readFileSync(url, 'utf8'))]
  }))
  for (const lista of Object.values(frases)) {
    assert.ok(lista.length > 1)
    assert.ok(lista.every(({ texto, tono }) => tono === 'animo' && texto.length <= 110 && !/[{}]/.test(texto)))
  }
  const tele = []
  const privado = []
  const presentador = crearPresentador({
    banco: frases, ahora: p.ctx.ahora, aleatorio: () => 0,
    contenido: crearContenido({ dirSaves: directorio, perfilHistorial: 'quien-comentarios' }),
    eventoHost: (evento, datos) => tele.push({ evento, datos }),
    eventoJugador: (...args) => privado.push(args),
  })
  p.ctx.presentador = presentador.decir
  p.enviar('m0', 'pregunta:gafas')
  p.enviar('m1', 'respuesta:si')
  p.enviar('m1', 'pregunta:pelo-castano')
  p.enviar('m0', 'respuesta:no')
  assert.equal(tele.length, 1)
  p.avanzar(3999)
  presentador.tick()
  assert.equal(tele.length, 1)
  p.avanzar(1)
  presentador.tick()
  assert.equal(tele.length, 2)
  for (const [i, tipo] of [EQUILIBRADA, DESIGUAL].entries()) {
    assert.equal(tele[i].evento, EV.PRESENTADOR)
    assert.deepEqual(Object.keys(tele[i].datos).sort(), ['animacion', 'texto'])
    assert.ok(frases[tipo].some(({ texto }) => texto === tele[i].datos.texto))
  }
  assert.deepEqual(privado, [])
})
