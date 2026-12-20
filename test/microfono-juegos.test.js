import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import Tararea from '../apps/buzzi/minijuegos/tararea/server.js'
import VocesLocas from '../apps/buzzi/minijuegos/voces-locas/server.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'
import { crearAudio } from '../core/servidor/audio.js'
import { adaptarMando } from '../core/entrada/mandos.js'
import { VOCES } from '../apps/buzzi/minijuegos/voces-locas/voces.js'
import { validarCanciones, validarFrasesVoces, validarVoces } from '../scripts/validar.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

const datos = nombre => JSON.parse(readFileSync(new URL('../apps/buzzi/data/' + nombre, import.meta.url), 'utf8'))
const CANCION = { id: 'c1', titulo: 'Cumpleaños feliz', falsas: ['Pimpón', 'Jingle Bells', 'Noche de paz'], estilo: 'x' }
const gente = (cantidad, cpus = 0) => Array.from({ length: cantidad + cpus }, (_, i) => ({
  id: i < cantidad ? 'p' + i : 'cpu-' + (i - cantidad), nombre: 'N' + i, avatar: '⭐', conectado: true, puntos: 0, cpu: i >= cantidad,
}))

function montar(Clase, { jugadores, contenido, prueba = false, azar = () => 0.3 }) {
  let reloj = 0
  const audio = crearAudio()
  const { ctx, registro } = crearCtxFalso({
    jugadores, contenido, ahora: () => reloj, aleatorio: azar, opciones: { prueba },
  })
  ctx.audio = audio
  const juego = new Clase(ctx)
  juego.init()
  let n = 0
  return {
    juego, registro, audio,
    avanzar(ms) { reloj += ms; juego.tick(reloj) },
    subir(id) { return juego.onAudio(id, audio.guardar(id, Buffer.from('RIFF....WAVEdata'), 'audio/wav')) },
    mando: id => juego.getPlayerState(id).mando,
    puntos: id => registro.puntos.filter(p => p.jugadorId === id).reduce((s, p) => s + p.puntos, 0),
    voto: (id, valor) => juego.onPlayerInput(id, { tipo: INPUT.VOTO, valor }, reloj + (n++)),
    color: (id, valor) => juego.onPlayerInput(id, { tipo: INPUT.COLOR, valor }, reloj),
    get ahora() { return reloj },
  }
}

test('los bancos cumplen mínimos y formato', () => {
  const canciones = datos('tararea/canciones.json')
  assert.ok(canciones.length >= 30)
  assert.deepEqual(validarCanciones(canciones), [])
  assert.deepEqual(validarCanciones(datos('tararea/demo.json')), [])
  assert.ok(VOCES.length >= 12)
  assert.deepEqual(validarVoces(VOCES), [])
  assert.ok(datos('voces-locas/frases.json').length >= 30)
  assert.deepEqual(validarFrasesVoces(datos('voces-locas/frases.json')), [])
  const titulos = new Set(canciones.map(({ titulo }) => titulo))
  assert.equal(titulos.size, canciones.length)
  assert.deepEqual(validarCanciones([{ id: 'a', estilo: 'x', titulo: 'A', falsas: ['A', 'B', 'C'] }]), ['[0]: las falsas deben ser distintas del título'])
})

test('Tararea: el secreto solo lo ve quien tararea, y acertar da puntos a ambos', () => {
  const t = montar(Tararea, { jugadores: gente(3), contenido: { canciones: [CANCION] } })
  assert.equal(t.mando('p0').modo, MANDO.GRABAR)
  assert.match(t.mando('p0').titulo, /Cumpleaños feliz/)
  assert.equal(t.mando('p1').modo, MANDO.ESPERA)
  assert.ok(!JSON.stringify(t.juego.getPlayerState('p1')).includes('Cumpleaños'))
  assert.ok(!JSON.stringify(t.juego.getHostState()).includes('Cumpleaños'))
  assert.equal(t.juego.aceptaAudio('p1'), false)
  assert.equal(t.juego.aceptaAudio('p0'), true)
  t.subir('p0')
  assert.equal(t.juego.aceptaAudio('p0'), false)
  const host = t.juego.getHostState()
  assert.equal(host.fase, 'adivinar')
  assert.match(host.audio, /^\/api\/audio\/[a-f0-9]{32}$/)
  const mando = t.mando('p1')
  assert.equal(mando.modo, MANDO.COLORES)
  assert.equal(mando.etiquetas.length, 4)
  assert.ok(mando.etiquetas.includes('Cumpleaños feliz'))
  assert.equal(adaptarMando(mando, 'sencillo').sencillo.tipo, 'opciones', 'el mando sencillo también sirve')
  const correcta = mando.etiquetas.indexOf('Cumpleaños feliz')
  t.color('p0', correcta)
  assert.equal(t.juego.getHostState().fase, 'adivinar', 'quien tararea no responde')
  t.color('p1', correcta)
  t.color('p1', (correcta + 1) % 4)
  t.color('p2', (correcta + 1) % 4)
  assert.equal(t.juego.getHostState().fase, 'revelar')
  assert.equal(t.puntos('p1'), 100)
  assert.equal(t.puntos('p2'), 0)
  assert.equal(t.puntos('p0'), 50)
  assert.equal(t.juego.getHostState().respuesta, 'Cumpleaños feliz')
})

test('Tararea: sin micro o sin tiempo se salta el turno con humor y rotan los turnos', () => {
  const canciones = [CANCION, { ...CANCION, id: 'c2' }, { ...CANCION, id: 'c3' }]
  const t = montar(Tararea, { jugadores: gente(3), contenido: { canciones } })
  t.voto('p0', 'sin-micro')
  assert.equal(t.juego.getHostState().fase, 'saltado')
  assert.ok(t.registro.presentador.some(({ tipo }) => tipo === 'sin-micro'))
  t.avanzar(3600)
  assert.equal(t.juego.getHostState().tarareadorId, 'p1')
  t.avanzar(27000)
  assert.equal(t.juego.getHostState().fase, 'saltado', 'el tiempo agotado también salta')
  t.avanzar(3600)
  assert.equal(t.juego.getHostState().tarareadorId, 'p2')
  t.voto('p2', 'sin-micro')
  t.avanzar(3600)
  assert.equal(t.registro.terminado, true)
  assert.equal(t.registro.puntos.length, 0)
})

test('Tararea: la CPU solo adivina (al azar) y nunca tararea', () => {
  const t = montar(Tararea, { jugadores: gente(2, 1), contenido: { canciones: [CANCION] }, azar: () => 0.9 })
  assert.equal(t.juego.humanos.includes('cpu-0'), false)
  assert.equal(t.juego.turnoCpu('cpu-0'), null, 'no actúa mientras graban')
  t.subir('p0')
  assert.equal(t.juego.turnoCpu('cpu-0'), null, 'espera un poco')
  t.avanzar(10000)
  const jugada = t.juego.turnoCpu('cpu-0')
  assert.equal(jugada.tipo, INPUT.COLOR)
  assert.ok(jugada.valor >= 0 && jugada.valor <= 3)
})

test('Voces locas: misma frase, voces distintas, clips anónimos y puntos por votos y participar', () => {
  const t = montar(Voces(), { jugadores: gente(3, 1), contenido: { frases: [{ id: 'f1', texto: 'Hola pato' }, { id: 'f2', texto: 'Otra' }] } })
  const mandos = ['p0', 'p1', 'p2'].map(id => t.mando(id))
  assert.ok(mandos.every(m => m.modo === MANDO.GRABAR && m.texto.includes('Hola pato')))
  assert.equal(new Set(mandos.map(m => m.titulo)).size, 3, 'cada uno tiene una voz distinta')
  assert.equal(t.mando('cpu-0').modo, MANDO.ESPERA)
  assert.match(t.mando('cpu-0').texto, /CPU no graba/)
  assert.ok(!JSON.stringify(t.juego.getHostState()).match(/robot|pirata/i), 'la tele no destapa las voces antes de votar')
  t.subir('p0')
  t.subir('p1')
  t.voto('p2', 'sin-micro')
  const host = t.juego.getHostState()
  assert.equal(host.fase, 'escuchar')
  assert.deepEqual(host.letras, ['A', 'B'])
  assert.match(host.audio, /^\/api\/audio\//)
  assert.equal(t.mando('p0').modo, MANDO.REACCIONES, 'mientras suenan los clips, reacciones')
  t.avanzar(2 * 6500 + 100)
  assert.equal(t.juego.getHostState().fase, 'votar')
  const [a, b] = t.juego.letras
  const ajeno = id => t.juego.opcionesDe(id)[0].letra
  assert.ok(!t.juego.opcionesDe(a.id).some(({ letra }) => letra === a.letra), 'no se puede votar la propia')
  t.voto(a.id, a.letra)
  assert.equal(t.juego.votos.has(a.id), false)
  t.voto(a.id, ajeno(a.id))
  t.voto('p2', a.letra)
  t.voto('p2', b.letra)
  t.avanzar(1000)
  t.juego.turnoCpu('cpu-0')
  t.avanzar(14000)
  const revelado = t.juego.getHostState()
  assert.equal(revelado.fase, 'revelar')
  // a recibe el voto de p2 (el segundo voto de p2 no cuenta) y b el de a; la CPU puede añadir otro.
  assert.ok(t.puntos(a.id) >= 150)
  assert.ok(t.puntos(b.id) >= 150)
  assert.equal(t.puntos('p2'), 0)
  assert.equal(revelado.resultados[0].votos >= revelado.resultados[1].votos, true)
  assert.ok(revelado.resultados[0].voz.nombre)
})

test('Voces locas: cuando graba el primero, los demás tienen 15 s y no el plazo entero', () => {
  const t = montar(Voces(), { jugadores: gente(3), contenido: { frases: [{ id: 'f1', texto: 'Hola' }, { id: 'f2', texto: 'Adiós' }] } })
  t.avanzar(4000)
  t.subir('p0')
  assert.equal(t.mando('p0').hecho, true)
  t.avanzar(14900)
  assert.equal(t.juego.getHostState().fase, 'grabar')
  t.subir('p1')
  // El segundo clip no vuelve a alargar la espera del primero.
  t.avanzar(200)
  assert.equal(t.juego.getHostState().fase, 'escuchar')
  assert.equal(t.juego.letras.length, 2)
})

test('Voces locas: si nadie graba pronto, el plazo sigue siendo de 28 s', () => {
  const t = montar(Voces(), { jugadores: gente(2), contenido: { frases: [{ id: 'f1', texto: 'Hola' }, { id: 'f2', texto: 'Adiós' }] } })
  t.avanzar(25000)
  t.subir('p0')
  t.avanzar(2900)
  assert.equal(t.juego.getHostState().fase, 'grabar')
  t.avanzar(200)
  assert.equal(t.juego.getHostState().fase, 'escuchar')
})

test('Voces locas: sin clips se salta la ronda; los clips se borran al terminar', () => {
  const t = montar(Voces(), { jugadores: gente(2), contenido: { frases: [{ id: 'f1', texto: 'Hola' }, { id: 'f2', texto: 'Adiós' }] } })
  t.voto('p0', 'sin-micro')
  t.voto('p1', 'sin-micro')
  assert.equal(t.juego.getHostState().fase, 'saltado')
  t.avanzar(3600)
  assert.equal(t.juego.getHostState().ronda, 2)
  t.subir('p0')
  assert.equal(t.audio.cantidad, 1)
  t.juego.end()
  assert.equal(t.audio.cantidad, 0)
  assert.equal(t.registro.puntos.length, 0)
})

function Voces() { return VocesLocas }
