import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import QuienEsQuien from '../apps/quien-es-quien/server.js'
import { coincide, crearBancoPersonajes, crearPersonajes, PREGUNTAS } from '../apps/quien-es-quien/personajes.js'
import { FASE, INPUT, MANDO } from '../core/compartido/eventos.js'
import { validaInput } from '../core/servidor/seguridad.js'

const meta = JSON.parse(readFileSync(new URL('../apps/quien-es-quien/manifest.json', import.meta.url)))

function preparar({ cantidad = 2, cpu = [], azar = () => 0, memoria = new Map() } = {}) {
  const jugadores = Array.from({ length: cantidad }, (_, indice) => ({
    id: 'm' + indice, nombre: 'Perfil ' + indice, cpu: cpu.includes(indice), conectado: true,
  }))
  const premios = []
  const finales = []
  if (!memoria.has('secretos-usados')) memoria.set('secretos-usados', new Set())
  const usados = memoria.get('secretos-usados')
  const banco = crearBancoPersonajes()
  const contenido = {
    elegir(_coleccion, cantidad) { return banco.filter(personaje => !usados.has(personaje.id)).slice(0, cantidad) },
    mostrado(_coleccion, id) { usados.add(id) },
  }
  let ahora = 0
  const juego = new QuienEsQuien({
    meta, memoria, contenido, ahora: () => ahora, aleatorio: azar, jugadores: () => jugadores, actualizar() {},
    sumarPuntos: (id, puntos) => premios.push([id, puntos]),
    terminar: resultados => finales.push(resultados),
  })
  juego.init()
  return {
    juego, jugadores, premios, finales,
    host: () => juego.getHostState().juego.estado,
    jugador: id => juego.getPlayerState(id),
    avanzar(ms) { ahora += ms; juego.tick(ahora) },
    enviar(id, valor) {
      const entrada = { tipo: INPUT.VOTO, valor }
      assert.equal(validaInput(entrada), true)
      juego.onPlayerInput(id, entrada, ahora)
    },
  }
}

test('24 fichas distinguibles por preguntas y reparto sintético renovado por sesión', () => {
  const memoria = new Map()
  const a = preparar({ memoria })
  const primero = a.jugador('m0').estado
  const rival = a.jugador('m1').estado
  const b = preparar({ memoria })
  const segundo = b.jugador('m0').estado
  assert.equal(primero.tablero.length, 24)
  assert.equal(new Set(primero.tablero.map(({ nombre }) => nombre)).size, 24)
  assert.equal(new Set(crearPersonajes().map(personaje => PREGUNTAS.map(pregunta => coincide(personaje, pregunta)).join())).size, 24)
  assert.notEqual(primero.secreto, segundo.secreto)
  assert.notEqual(rival.secreto, segundo.secreto)
  assert.notEqual(primero.secreto, a.jugador('m1').estado.secreto)
  assert.ok(primero.tablero.every(({ id }) => id.length < 20))
})

test('duelo completo: pregunta oral, sí, descarta/restaura, adivina y devuelve marcador', () => {
  const p = preparar()
  const { juego } = p.juego.getHostState()
  const secreto = p.jugador('m0').estado.secreto
  const objetivo = p.jugador('m1').estado.secreto
  const id = p.jugador('m0').estado.tablero[0].id
  assert.equal(juego.meta.id, 'quien-es-quien')
  assert.equal(p.juego.getHostState().fase, FASE.JUGANDO)
  assert.deepEqual(p.host().equipos.map(equipo => equipo.levantadas), [24, 24])
  assert.equal(p.jugador('m0').mando.modo, MANDO.VOTAR)
  assert.equal(p.jugador('m1').mando.modo, MANDO.ESPERA)
  assert.deepEqual(p.jugador('intruso'), { mando: { modo: MANDO.ESPERA, texto: 'Mira la partida en la tele.' } })
  assert.notEqual(secreto, objetivo)
  assert.ok(!JSON.stringify(p.host()).includes(secreto))
  assert.ok(!JSON.stringify(p.host()).includes(objetivo))
  assert.ok(!Object.hasOwn(p.host(), 'tablero'))
  assert.ok(!Object.hasOwn(p.jugador('m0').estado, 'secretoRival'))

  p.enviar('m1', 'oral')
  assert.equal(p.host().etapa, 'preguntar')
  p.enviar('m0', 'descartar:' + id)
  assert.equal(p.host().equipos[0].levantadas, 23)
  assert.ok(p.jugador('m0').estado.tablero.find(personaje => personaje.id === id).descartado)
  assert.ok(!p.jugador('m1').estado.tablero.find(personaje => personaje.id === id).descartado)
  p.enviar('m0', 'restaurar:' + id)
  assert.equal(p.host().equipos[0].levantadas, 24)
  p.enviar('m0', 'oral')
  assert.equal(p.host().etapa, 'responder')
  assert.deepEqual(p.jugador('m1').mando.opciones.map(({ valor }) => valor), ['respuesta:si', 'respuesta:no'])
  p.enviar('m0', 'respuesta:no')
  assert.equal(p.host().etapa, 'responder')
  p.enviar('m1', 'respuesta:si')
  assert.deepEqual(p.host().ultima, { pregunta: 'Pregunta en voz alta', respuesta: true })
  assert.equal(p.host().jugador, 'Perfil 1')
  p.enviar('m1', 'oral')
  p.enviar('m0', 'respuesta:no')
  p.enviar('m0', 'adivinar:' + objetivo)
  assert.equal(p.host().ganador, 'lupa')
  assert.equal(p.host().motivo, 'acierto')
  assert.ok(!JSON.stringify(p.host()).includes(objetivo))
  assert.deepEqual(p.premios, [['m0', 100]])
  p.enviar('m0', 'adivinar:' + objetivo)
  p.avanzar(4000)
  assert.deepEqual(p.finales, [[{ jugadorId: 'm0', puesto: 1, puntos: 100 }, { jugadorId: 'm1', puesto: 2, puntos: 0 }]])
})

test('descartar y restaurar no cambia el turno ni la ronda, y se piensa sin tiempo; un fallo da la victoria inmediata al rival', () => {
  const p = preparar()
  const { id } = p.jugador('m0').estado.tablero[0]
  const inicio = p.juego.ronda
  p.avanzar(60 * 60_000)
  for (const accion of ['descartar', 'restaurar', 'descartar', 'descartar']) p.enviar('m0', accion + ':' + id)
  assert.equal(p.host().segundos, null)
  assert.equal(p.juego.ronda, inicio)
  assert.equal(p.host().equipos[0].levantadas, 23)
  p.enviar('m0', 'adivinar:no-es-personaje')
  assert.equal(p.host().etapa, 'preguntar')
  p.enviar('m0', 'pregunta:gafas')
  for (const valor of ['respuesta:si', 'respuesta:no']) p.enviar('m1', valor)
  assert.equal(p.host().jugador, 'Perfil 1')
  p.enviar('m1', 'adivinar:' + p.jugador('m1').estado.secreto)
  assert.equal(p.host().ganador, 'lupa')
  assert.equal(p.host().motivo, 'fallo')
  assert.deepEqual(p.premios, [['m0', 100]])
})

test('la CPU contesta por rasgos, deduce del tablero y acaba un duelo sin leer el secreto rival', () => {
  const p = preparar({ cpu: [1] })
  assert.ok(!p.jugador('m0').mando.opciones.some(({ valor }) => valor === 'oral'))
  p.enviar('m0', 'oral')
  assert.equal(p.host().etapa, 'preguntar')
  p.enviar('m0', 'pregunta:gafas')
  assert.equal(p.juego.turnoCpu('m1', 'normal'), null)
  p.avanzar(1100)
  const contestacion = p.juego.turnoCpu('m1', 'normal')
  const propioCpu = p.jugador('m1').estado.tablero.find(({ id }) => id === p.jugador('m1').estado.secreto)
  assert.equal(contestacion.valor, propioCpu.rasgos.gafas ? 'respuesta:si' : 'respuesta:no')
  p.enviar('m1', contestacion.valor)
  for (let i = 0; i < 13 && p.host().etapa !== 'resolver'; i++) {
    p.avanzar(1100)
    const entrada = p.juego.turnoCpu('m1', 'normal')
    assert.ok(entrada)
    p.enviar('m1', entrada.valor)
    if (p.host().etapa === 'resolver') break
    for (const valor of ['respuesta:si', 'respuesta:no']) p.enviar('m0', valor)
    p.enviar('m0', p.jugador('m0').mando.opciones.find(({ valor }) => valor.startsWith('pregunta:')).valor)
    p.avanzar(1900)
    p.enviar('m1', p.juego.turnoCpu('m1', 'normal').valor)
  }
  assert.equal(p.host().ganador, 'faro')
  assert.equal(p.host().motivo, 'acierto')
  assert.equal(p.host().equipos[1].levantadas, 1)
  p.avanzar(4000)
  assert.equal(p.finales.length, 1)
})

test('la respuesta tumba sola las caras que no son y respeta lo que se toca a mano', () => {
  const p = preparar()
  const tumbadas = id => p.jugador(id).estado.tablero.filter(({ descartado }) => descartado).map(cara => cara.id)
  const { tablero } = p.jugador('m0').estado
  const secretoRival = tablero.find(({ id }) => id === p.jugador('m1').estado.secreto)
  const caen = tablero.filter(({ rasgos }) => rasgos.gafas !== secretoRival.rasgos.gafas).map(({ id }) => id)
  const manual = tablero.find(({ id, rasgos }) => id !== secretoRival.id && rasgos.gafas === secretoRival.rasgos.gafas).id
  p.enviar('m0', 'descartar:' + manual)
  p.enviar('m0', 'pregunta:gafas')
  assert.deepEqual(tumbadas('m0'), [manual], 'antes de contestar no cae ninguna')
  p.enviar('m1', secretoRival.rasgos.gafas ? 'respuesta:si' : 'respuesta:no')
  assert.deepEqual(new Set(tumbadas('m0')), new Set([manual, ...caen]))
  assert.equal(p.host().ultima.tumbadas, caen.length)
  assert.deepEqual(tumbadas('m1'), [], 'el tablero del rival no se toca')
  p.enviar('m0', 'restaurar:' + caen[0])
  assert.equal(tumbadas('m0').includes(caen[0]), false, 'se puede levantar a mano')
})
