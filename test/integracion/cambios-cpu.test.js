import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { io } from 'socket.io-client'
import { ACCION, EV, FASE } from '../../core/compartido/eventos.js'
import { arrancar } from '../../core/servidor/index.js'

test('Socket.IO: los cambios consecutivos de CPU conservan la selección del servidor', { timeout: 10000 }, async t => {
  const dirDatos = await mkdtemp(join(tmpdir(), 'buzzi-cambios-cpu-'))
  const sockets = []
  let app
  t.after(async () => {
    for (const socket of sockets) socket.disconnect()
    await app?.cerrar()
    await rm(dirDatos, { recursive: true, force: true })
  })

  app = await arrancar({ puerto: 0, dirDatos })
  const origen = 'http://127.0.0.1:' + app.puerto
  async function conectar() {
    const socket = io(origen, { autoConnect: false, reconnection: false, transports: ['websocket'] })
    sockets.push(socket)
    const conectado = once(socket, 'connect', { signal: AbortSignal.timeout(3000) })
    socket.connect()
    await conectado
    return socket
  }

  const tele = await conectar()
  let estadoTele
  tele.on(EV.HOST_ESTADO, estado => { estadoTele = estado })
  const { ok, sala } = await tele.timeout(2000).emitWithAck(EV.HOST_CREAR_SALA, {})
  assert.equal(ok, true)

  const mando = await conectar()
  let estadoMando
  mando.on(EV.JUGADOR_ESTADO, estado => { estadoMando = estado })
  const perfilId = 'atxitxe'
  const unido = await mando.timeout(2000).emitWithAck(EV.JUGADOR_UNIRSE, { sala, perfilId })
  assert.equal(unido.ok, true)

  const desdeMando = (accion, datos) => mando.emit(EV.ANFITRION_ACCION, { accion, datos })
  const cambioCpu = (tipo, datos) => ({ perfiles: [], cambioCpu: { tipo, ...datos } })
  // El acuse del mismo socket llega después de procesar los cambios anteriores.
  const esperarCambios = socket => socket.timeout(2000).emitWithAck(EV.JUGADOR_PERFILES, { sala })

  desdeMando(ACCION.EMPEZAR)
  desdeMando(ACCION.MENU_OK)
  desdeMando(ACCION.ELEGIR_JUGADORES, { perfiles: [perfilId], cpu: [{ dificultad: 'normal' }] })
  await esperarCambios(mando)
  assert.equal(estadoMando.fase, FASE.PREPARAR)
  assert.deepEqual(estadoMando.preparacion.cpu, [{ dificultad: 'normal' }])

  desdeMando(ACCION.ELEGIR_JUGADORES, cambioCpu('anadir'))
  desdeMando(ACCION.ELEGIR_JUGADORES, cambioCpu('dificultad', { indice: 0, dificultad: 'dificil' }))
  await esperarCambios(mando)
  const dosCpus = [{ dificultad: 'dificil' }, { dificultad: 'normal' }]
  assert.deepEqual(estadoMando.preparacion.cpu, dosCpus)
  assert.deepEqual(estadoMando.preparacion.participantes, [perfilId])

  tele.emit(EV.HOST_ACCION, { accion: ACCION.ELEGIR_JUGADORES, datos: cambioCpu('dificultad', { indice: 2, dificultad: 'facil' }) })
  await esperarCambios(tele)
  assert.deepEqual(estadoTele.cpu, dosCpus)
  assert.ok(estadoTele.errorPreparacion)

  for (let i = 0; i < 3; i++) {
    tele.emit(EV.HOST_ACCION, { accion: ACCION.ELEGIR_JUGADORES, datos: cambioCpu('anadir') })
  }
  await esperarCambios(tele)
  assert.deepEqual(estadoTele.participantes, [perfilId])
  assert.equal(estadoTele.cpu.length, 4)
  assert.ok(estadoTele.errorPreparacion)
})
