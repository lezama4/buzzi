// Reacciones de quien espera: regla del mando, validación y límite de frecuencia en el servidor.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { io } from 'socket.io-client'
import { EV, FASE, MANDO } from '../core/compartido/eventos.js'
import { INTERVALO_REACCION, puedeReaccionar, REACCIONES } from '../core/compartido/reacciones.js'
import { arrancar } from '../core/servidor/index.js'
import { validaReaccion } from '../core/servidor/seguridad.js'

const estado = (modo, extra = {}, mando = {}) => ({ fase: FASE.JUGANDO, faseJuego: FASE.JUGANDO, mando: { modo, ...mando }, ...extra })

test('el mando ofrece reacciones solo a quien no tiene nada que hacer', () => {
  assert.equal(puedeReaccionar(estado(MANDO.ESPERA)), true)
  assert.equal(puedeReaccionar(estado(MANDO.BLOQUEADO)), true)
  assert.equal(puedeReaccionar(estado(MANDO.REACCIONES)), true)
  assert.equal(puedeReaccionar(estado(MANDO.VOTAR, {}, { hecho: true })), true, 'quien termina antes')
  assert.equal(puedeReaccionar(estado(MANDO.FANTASMA)), true, 'eliminado sin trampas')
  assert.equal(puedeReaccionar(estado(MANDO.PULSADOR, { espectador: true })), true)
  assert.equal(puedeReaccionar(estado(MANDO.ESPERA, { faseJuego: FASE.MARCADOR })), true, 'resultado')
  assert.equal(puedeReaccionar(estado(MANDO.ESPERA, { fase: FASE.PODIO, faseJuego: null })), true)
  // Con algo que hacer en el juego, o fuera de la partida, no se ofrecen.
  assert.equal(puedeReaccionar(estado(MANDO.PULSADOR)), false)
  assert.equal(puedeReaccionar(estado(MANDO.VOTAR)), false)
  assert.equal(puedeReaccionar(estado(MANDO.FANTASMA, {}, { sabotajes: [{ valor: 'a' }] })), false)
  assert.equal(puedeReaccionar(estado(MANDO.ESPERA, { fase: FASE.MENU, faseJuego: null })), false)
  assert.equal(puedeReaccionar(null), false)
  // Los juegos 3D son de otro equipo: allí no se enganchan (todavía).
  for (const id of ['penaltis', 'carriles', 'karts', 'obstaculos', 'barracas']) {
    assert.equal(puedeReaccionar(estado(MANDO.ESPERA, { app: { id } })), false, id)
  }
  assert.equal(puedeReaccionar(estado(MANDO.ESPERA, { app: { id: 'parchis' } })), true)
})

test('solo se aceptan los emojis de la lista, sin campos de más', () => {
  for (const emoji of REACCIONES) assert.equal(validaReaccion({ emoji }), true)
  const malos = [null, 'hola', [], {}, { emoji: '💩' }, { emoji: 'x'.repeat(5000) }, { emoji: ['👏'] },
    { emoji: '👏', puntos: 100 }, { emoji: '👏👏' }, JSON.parse('{"__proto__":{"emoji":"👏"}}')]
  for (const malo of malos) assert.equal(validaReaccion(malo), false, JSON.stringify(malo))
})

test('la reacción sale en la tele, como mucho una cada 2 s por mando, y no cambia la partida', async t => {
  const dirDatos = await mkdtemp(join(tmpdir(), 'buzzi-reacciones-'))
  const app = await arrancar({ puerto: 0, dirDatos })
  const sockets = []
  t.after(async () => {
    for (const socket of sockets) socket.disconnect()
    await app.cerrar()
    await rm(dirDatos, { recursive: true, force: true })
  })
  async function conectar() {
    const socket = io(`http://127.0.0.1:${app.puerto}`, { reconnection: false, transports: ['websocket'] })
    sockets.push(socket)
    await once(socket, 'connect')
    return socket
  }
  const tele = await conectar()
  const sala = await tele.timeout(2000).emitWithAck(EV.HOST_CREAR_SALA, {})
  const mando = await conectar()
  const otro = await conectar()
  const intruso = await conectar()
  assert.equal((await mando.timeout(2000).emitWithAck(EV.JUGADOR_UNIRSE, { sala: sala.sala, perfilId: 'leire' })).ok, true)
  assert.equal((await otro.timeout(2000).emitWithAck(EV.JUGADOR_UNIRSE, { sala: sala.sala, perfilId: 'amets' })).ok, true)

  const recibidas = []
  let estados = 0
  tele.on(EV.HOST_EVENTO, ({ tipo, datos }) => { if (tipo === EV.REACCION) recibidas.push(datos) })
  // Un ping de ida y vuelta por cada socket garantiza que el servidor ya procesó lo anterior.
  const asentar = async () => {
    for (const socket of [mando, otro, intruso]) await socket.timeout(2000).emitWithAck(EV.JUGADOR_PERFILES, { sala: sala.sala })
    await new Promise(ok => setTimeout(ok, 50))
  }
  await asentar()
  tele.on(EV.HOST_ESTADO, () => estados++)

  // Ráfaga: solo pasa la primera. Las inválidas y las de quien no está en la sala, ninguna.
  for (let i = 0; i < 20; i++) mando.emit(EV.JUGADOR_REACCION, { emoji: REACCIONES[0] })
  otro.emit(EV.JUGADOR_REACCION, { emoji: '💩' })
  otro.emit(EV.JUGADOR_REACCION, { emoji: REACCIONES[1], puntos: 999 })
  otro.emit(EV.JUGADOR_REACCION, null)
  intruso.emit(EV.JUGADOR_REACCION, { emoji: REACCIONES[2] })
  await asentar()
  assert.deepEqual(recibidas, [{ jugadorId: 'leire', emoji: REACCIONES[0] }])
  // Las inválidas no gastan el turno: la primera buena de otro mando entra.
  otro.emit(EV.JUGADOR_REACCION, { emoji: REACCIONES[1] })
  await asentar()
  assert.deepEqual(recibidas.at(-1), { jugadorId: 'amets', emoji: REACCIONES[1] })

  await new Promise(ok => setTimeout(ok, INTERVALO_REACCION))
  mando.emit(EV.JUGADOR_REACCION, { emoji: REACCIONES[3] })
  await asentar()
  assert.equal(recibidas.length, 3)
  assert.equal(estados, 0, 'las reacciones no publican estado nuevo ni tocan puntos')
})
