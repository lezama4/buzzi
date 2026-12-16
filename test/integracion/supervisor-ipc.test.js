import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { io } from 'socket.io-client'
import { ACCION, EV, FASE } from '../../core/compartido/eventos.js'

const limite = () => ({ signal: AbortSignal.timeout(4000) })
const ack = (socket, evento, datos) => socket.timeout(2000).emitWithAck(evento, datos)
const mensaje = async hijo => (await once(hijo, 'message', limite()))[0]

async function esperarPuerto(hijo) {
  const { signal } = limite()
  let salida = ''
  while (true) {
    const [trozo] = await once(hijo.stdout, 'data', { signal })
    salida += trozo
    const coincidencia = salida.match(/localhost:(\d+)\/host/)
    if (coincidencia) return coincidencia[1]
  }
}

test('El servidor reserva el punto seguro y no admite partidas hasta confirmar la activación', { timeout: 12000 }, async t => {
  const dirDatos = await mkdtemp(join(tmpdir(), 'buzzi-d3-ipc-'))
  const sockets = []
  const hijo = fork('core/servidor/index.js', [], {
    env: { ...process.env, PORT: '0', BUZZI_DATOS: dirDatos, BUZZI_COMPROBANDO_ACTIVACION: '1' },
    execArgv: [],
    silent: true,
  })
  t.after(async () => {
    for (const socket of sockets) socket.disconnect()
    try {
      if (hijo.pid && hijo.exitCode === null && hijo.signalCode === null) {
        const salida = once(hijo, 'exit', limite())
        hijo.kill()
        await salida
      }
    } finally {
      await rm(dirDatos, { recursive: true, force: true })
    }
  })

  const [puerto, estadoInicial] = await Promise.all([esperarPuerto(hijo), mensaje(hijo)])
  assert.deepEqual(estadoInicial, { tipo: 'seguro', seguro: true })
  async function conectar() {
    const socket = io(`http://127.0.0.1:${puerto}`, {
      autoConnect: false, reconnection: false, transports: ['websocket'],
    })
    sockets.push(socket)
    const conectado = once(socket, 'connect', limite())
    socket.connect()
    await conectado
    return socket
  }

  const tele = await conectar()
  const salaInsegura = mensaje(hijo)
  const { ok, sala } = await ack(tele, EV.HOST_CREAR_SALA, {})
  assert.equal(ok, true)
  assert.deepEqual(await salaInsegura, { tipo: 'seguro', seguro: false })
  // El ACK del checkpoint confirma que ya se procesó la petición anterior sin reservar.
  const checkpoint = mensaje(hijo)
  hijo.send({ tipo: 'mejorando', intento: 1 })
  hijo.send({ tipo: 'checkpoint', intento: 2 })
  assert.deepEqual(await checkpoint, { tipo: 'checkpoint-ok', intento: 2 })

  const mando = await conectar()
  assert.equal((await ack(mando, EV.JUGADOR_UNIRSE, { sala, perfilId: 'leire' })).ok, true)
  const cancelacion = mensaje(hijo)
  hijo.send({ tipo: 'cancelar-actualizacion' })
  hijo.send({ tipo: 'checkpoint', intento: 3 })
  assert.deepEqual(await cancelacion, { tipo: 'checkpoint-ok', intento: 3 })
  mando.emit(EV.ANFITRION_ACCION, { accion: ACCION.EMPEZAR })
  await ack(mando, EV.JUGADOR_PERFILES, { sala })
  tele.emit(EV.HOST_ACCION, { accion: ACCION.EMPEZAR })
  const comprobando = once(tele, EV.HOST_ESTADO, limite())
  await ack(tele, EV.HOST_CREAR_SALA, { sala })
  assert.equal((await comprobando)[0].fase, FASE.SALA)

  const confirmacion = mensaje(hijo)
  hijo.send({ tipo: 'activacion-confirmada' })
  hijo.send({ tipo: 'checkpoint', intento: 4 })
  assert.deepEqual(await confirmacion, { tipo: 'checkpoint-ok', intento: 4 })
  const seguro = mensaje(hijo)
  tele.emit(EV.HOST_ACCION, { accion: ACCION.EMPEZAR })
  assert.deepEqual(await seguro, { tipo: 'seguro', seguro: true })

  const avisos = Promise.all([mensaje(hijo), once(tele, EV.HOST_MEJORANDO, limite())])
  hijo.send({ tipo: 'mejorando', intento: 5 })
  assert.deepEqual(await avisos, [{ tipo: 'mejorando-ok', intento: 5 }, [{ activo: true }]])

  mando.emit(EV.ANFITRION_ACCION, { accion: ACCION.MENU_OK })
  await ack(mando, EV.JUGADOR_PERFILES, { sala })
  tele.emit(EV.HOST_ACCION, { accion: ACCION.MENU_OK })
  const bloqueado = once(tele, EV.HOST_ESTADO, limite())
  await ack(tele, EV.HOST_CREAR_SALA, { sala })
  assert.equal((await bloqueado)[0].fase, FASE.MENU)

  const cancelado = once(tele, EV.HOST_MEJORANDO, limite())
  hijo.send({ tipo: 'cancelar-actualizacion' })
  assert.deepEqual(await cancelado, [{ activo: false }])
  const inseguro = mensaje(hijo)
  tele.emit(EV.HOST_ACCION, { accion: ACCION.MENU_OK })
  assert.deepEqual(await inseguro, { tipo: 'seguro', seguro: false })
})

test('El servidor sale limpiamente por IPC y al perder el supervisor', { timeout: 12000 }, async t => {
  for (const modo of ['salir', 'disconnect']) {
    const datos = await mkdtemp(join(tmpdir(), 'buzzi-d3-salida-'))
    const hijo = fork('core/servidor/index.js', [], {
      env: { ...process.env, PORT: '0', BUZZI_DATOS: datos }, execArgv: [], silent: true,
    })
    try {
      await esperarPuerto(hijo)
      const salida = once(hijo, 'exit', limite())
      if (modo === 'salir') hijo.send({ tipo: 'salir' })
      else hijo.disconnect()
      assert.deepEqual(await salida, [0, null])
    } finally {
      if (hijo.exitCode === null && hijo.signalCode === null) hijo.kill()
      await rm(datos, { recursive: true, force: true })
    }
  }
})


test('El servidor no queda huérfano si pierde IPC antes de arrancar', { timeout: 8000 }, async () => {
  const datos = await mkdtemp(join(tmpdir(), 'buzzi-d3-inicio-'))
  const hijo = fork('core/servidor/index.js', [], {
    env: { ...process.env, PORT: '0', BUZZI_DATOS: datos }, execArgv: [], silent: true,
  })
  try {
    const salida = once(hijo, 'exit', limite())
    hijo.disconnect()
    assert.deepEqual(await salida, [0, null])
  } finally {
    if (hijo.exitCode === null && hijo.signalCode === null) hijo.kill()
    await rm(datos, { recursive: true, force: true })
  }
})
