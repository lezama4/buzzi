import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { networkInterfaces, tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { io } from 'socket.io-client'
import { Socket as EngineSocket } from 'engine.io-client'
import { ACCION, EV, FASE, INPUT } from '../../core/compartido/eventos.js'
import { arrancar } from '../../core/servidor/index.js'
import { limitarAcciones, originPermitido, puedeSerTele } from '../../core/servidor/seguridad.js'

const PERFIL = 'leire'
const HORA = 3_600_000
const limite = () => AbortSignal.timeout(4000)
const leerJson = async archivo => JSON.parse(await readFile(archivo, 'utf8'))
const httpJson = async (origen, ruta) => {
  const respuesta = await fetch(origen + ruta, { signal: limite() })
  assert.equal(respuesta.status, 200)
  return respuesta.json()
}
const ack = (socket, evento, datos) => socket.timeout(2000).emitWithAck(evento, datos)

async function entorno(t) {
  const dirDatos = await mkdtemp(join(tmpdir(), 'buzzi-d1-'))
  const archivo = join(dirDatos, 'sesion.json')
  const sockets = []
  const servidores = []
  t.after(async () => {
    for (const socket of sockets) socket.disconnect()
    for (const app of servidores.reverse()) await app.cerrar()
    await rm(dirDatos, { recursive: true, force: true })
  })
  async function iniciar(opciones = {}) {
    const app = await arrancar({ puerto: 0, dirDatos, ...opciones })
    servidores.push(app)
    return { app, origen: `http://127.0.0.1:${app.puerto}` }
  }
  function nuevoSocket(origen) {
    const socket = io(origen, { autoConnect: false, reconnection: false, transports: ['websocket'] })
    sockets.push(socket)
    return socket
  }
  async function conectar(origen) {
    const socket = nuevoSocket(origen)
    const conectado = once(socket, 'connect', { signal: limite() })
    socket.connect()
    await conectado
    return socket
  }
  return { dirDatos, archivo, iniciar, conectar, nuevoSocket }
}

function cuando(emisor, evento, cumple) {
  return new Promise((resolve, reject) => {
    const tiempo = setTimeout(() => {
      emisor.off(evento, recibir)
      reject(new Error(`No llegó ${evento} con los datos esperados`))
    }, 3500)
    function recibir(datos) {
      if (!cumple(datos)) return
      clearTimeout(tiempo)
      emisor.off(evento, recibir)
      resolve(datos)
    }
    emisor.on(evento, recibir)
  })
}

const estadoHost = (tele, cumple) => cuando(tele, EV.HOST_ESTADO, cumple)

async function accion(tele, accion, cumple) {
  const estado = estadoHost(tele, cumple)
  tele.emit(EV.HOST_ACCION, { accion })
  return estado
}

test('La tele requiere una conexión local o su propio token', () => {
  const token = 'a'.repeat(32)
  for (const direccion of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
    assert.equal(puedeSerTele(direccion, undefined, token), true)
  }
  const lan = '192.0.2.10'
  assert.equal(puedeSerTele(lan, undefined, token), false)
  assert.equal(puedeSerTele(lan, 'b'.repeat(32), token), false)
  assert.equal(puedeSerTele(lan, token, token), true)
})

test('Se rechazan tokens caducados y no se restaura un checkpoint de más de 12 horas', { timeout: 15000 }, async t => {
  const e = await entorno(t)
  const inicio = await e.iniciar()
  const tele = await e.conectar(inicio.origen)
  const { sala } = await ack(tele, EV.HOST_CREAR_SALA, {})
  const mando = await e.conectar(inicio.origen)
  const alta = await ack(mando, EV.JUGADOR_UNIRSE, { sala, perfilId: PERFIL })
  assert.equal(alta.ok, true)
  await inicio.app.cerrar()

  const viejos = await leerJson(e.archivo)
  viejos.dispositivos[PERFIL].usado -= 8 * 24 * HORA
  await writeFile(e.archivo, JSON.stringify(viejos))
  const conCheckpoint = await e.iniciar()
  assert.equal((await httpJson(conCheckpoint.origen, '/salud')).checkpoint, true)
  const otroMando = await e.conectar(conCheckpoint.origen)
  const intento = await ack(otroMando, EV.JUGADOR_UNIRSE, {
    sala, perfilId: PERFIL, tokenDispositivo: alta.tokenDispositivo,
  })
  assert.deepEqual(intento, { ok: false, error: 'perfil-ocupado' })
  const nuevaAlta = await ack(otroMando, EV.JUGADOR_UNIRSE, { sala, perfilId: PERFIL })
  assert.equal(nuevaAlta.ok, true)
  assert.notEqual(nuevaAlta.tokenDispositivo, alta.tokenDispositivo)
  await conCheckpoint.app.cerrar()

  viejos.actualizado -= 13 * HORA
  await writeFile(e.archivo, JSON.stringify(viejos))
  const sinCheckpoint = await e.iniciar()
  assert.equal((await httpJson(sinCheckpoint.origen, '/salud')).checkpoint, false)
  const sinSala = await e.conectar(sinCheckpoint.origen)
  assert.deepEqual(await ack(sinSala, EV.JUGADOR_PERFILES, { sala }), { ok: false, error: 'sala-no-existe' })
})

test('El servidor filtra acciones malformadas, atrasadas, repetidas y en exceso', { timeout: 12000 }, async t => {
  const e = await entorno(t)
  const { origen } = await e.iniciar({ dirJuegos: 'test/fixtures/minijuegos-limites' })
  const tele = await e.conectar(origen)
  const { sala } = await ack(tele, EV.HOST_CREAR_SALA, {})
  let mando = await e.conectar(origen)
  const { tokenDispositivo } = await ack(mando, EV.JUGADOR_UNIRSE, { sala, perfilId: PERFIL })
  await accion(tele, ACCION.EMPEZAR, e => e.fase === FASE.MENU)
  await accion(tele, ACCION.MENU_OK, e => e.fase === FASE.PREPARAR)
  tele.emit(EV.HOST_ACCION, { accion: ACCION.OPCIONES_APP, datos: { modo: 'manual', juegos: ['medidor'] } })
  await accion(tele, ACCION.MENU_OK, e => e.fase === FASE.EXPLICACION)
  await accion(tele, ACCION.SIGUIENTE, e => e.faseJuego === FASE.CORTINILLA)
  await accion(tele, ACCION.SIGUIENTE, e => e.faseJuego === FASE.EXPLICACION)
  const { ronda } = await accion(tele, ACCION.SALTAR, e => e.faseJuego === FASE.JUGANDO)
  assert.ok(Number.isSafeInteger(ronda) && ronda > 0)

  let pulsaciones
  let movimiento
  tele.on(EV.HOST_ESTADO, e => {
    pulsaciones = e.juego?.estado?.pulsaciones
    movimiento = e.juego?.estado?.movimiento
  })
  const lectura = async () => {
    // Los dos acuses ordenan los paquetes primero en el mando y luego en la tele.
    await ack(mando, EV.JUGADOR_PERFILES, { sala })
    await ack(tele, EV.HOST_CREAR_SALA, { sala })
    return pulsaciones
  }
  mando.emit(EV.JUGADOR_INPUT, ['pulsar'])
  mando.emit(EV.JUGADOR_INPUT, { tipo: 'pulsar', seq: '1' })
  mando.emit(EV.JUGADOR_INPUT, { tipo: 'pulsar', ronda: ronda - 1, seq: 1 })
  mando.emit(EV.JUGADOR_INPUT, { tipo: 'pulsar', ronda, seq: 1 })
  mando.emit(EV.JUGADOR_INPUT, { tipo: 'pulsar', ronda, seq: 1 })
  assert.equal(await lectura(), 1)

  mando.emit(EV.JUGADOR_INPUT, { tipo: INPUT.MOVER, x: '1', y: 0, ronda, seq: 2 })
  await lectura()
  assert.equal(movimiento, undefined)
  mando.emit(EV.JUGADOR_INPUT, { tipo: INPUT.MOVER, x: 1.5, y: -2, ronda, seq: 2, t: 1 })
  await lectura()
  assert.deepEqual(movimiento, { tipo: INPUT.MOVER, x: 1, y: -1 })

  const siguiente = estadoHost(tele, e => e.ronda > ronda)
  mando.emit(EV.JUGADOR_INPUT, { tipo: 'color', valor: 0, ronda, seq: 3 })
  const { ronda: nuevaRonda } = await siguiente
  mando.emit(EV.JUGADOR_INPUT, { tipo: 'pulsar', ronda, seq: 4 })
  mando.emit(EV.JUGADOR_INPUT, { tipo: 'pulsar', ronda: nuevaRonda, seq: 1 })
  assert.equal(await lectura(), 2)

  mando = await e.conectar(origen)
  const volver = await ack(mando, EV.JUGADOR_UNIRSE, { sala, perfilId: PERFIL, tokenDispositivo })
  assert.equal(volver.ok, true)
  for (let seq = 1; seq <= 100; seq++) mando.emit(EV.JUGADOR_INPUT, { tipo: 'pulsar', ronda: nuevaRonda, seq })
  const total = await lectura()
  assert.ok(total > 2 && total <= 32, `Se aceptaron ${total - 2} acciones de la ráfaga`)

  const desconectado = once(mando, 'disconnect', { signal: limite() })
  mando.emit(EV.JUGADOR_INPUT, { tipo: 'texto', valor: 'a'.repeat(64 * 1024) })
  await desconectado
  assert.equal((await httpJson(origen, '/salud')).ok, true)
  await ack(tele, EV.HOST_CREAR_SALA, { sala })
  assert.equal(pulsaciones, total)
})

test('Las conexiones remotas ociosas caducan y no impiden conectar la tele local', { timeout: 12000 }, async t => {
  const direccion = Object.values(networkInterfaces()).flat().find(interfaz => interfaz.family === 'IPv4' && !interfaz.internal)?.address
  if (!direccion) return t.skip('No hay interfaz IPv4 local no loopback')
  const e = await entorno(t)
  const { origen, app } = await e.iniciar({ plazoSinUnirse: 2500 })
  const remoto = `http://${direccion}:${app.puerto}`
  for (let i = 0; i < 10; i++) {
    const local = io(origen, { autoConnect: false, reconnection: false, transports: ['polling'] })
    t.after(() => local.disconnect())
    const conectado = once(local, 'connect', { signal: limite() })
    local.connect()
    await conectado
  }
  const sockets = []
  // H25: una misma IP de la LAN solo puede tener 3 conexiones (el tope global de 10 se prueba en h25-seguridad).
  for (let i = 0; i < 3; i++) sockets.push(await e.conectar(remoto))
  const extra = e.nuevoSocket(remoto)
  const rechazado = once(extra, 'connect_error', { signal: limite() })
  extra.connect()
  await rechazado
  const tele = await e.conectar(origen)
  assert.equal((await ack(tele, EV.HOST_CREAR_SALA, {})).ok, true)
  const desconectados = sockets.map(socket => once(socket, 'disconnect', { signal: limite() }))
  await Promise.all(desconectados)
  const nuevo = await e.conectar(remoto)
  assert.equal(nuevo.connected, true)
  assert.equal(tele.connected, true)
})

test('Un transporte que no abre Socket.IO tampoco conserva una conexión indefinidamente', async t => {
  const e = await entorno(t)
  const { origen } = await e.iniciar({ plazoSinUnirse: 100 })
  const transporte = new EngineSocket(origen, { path: '/socket.io/', transports: ['websocket'] })
  t.after(() => transporte.close())
  await once(transporte, 'open', { signal: limite() })
  await once(transporte, 'close', { signal: limite() })
})

test('Origin debe coincidir con Host en Socket.IO y POST', { timeout: 12000 }, async t => {
  const e = await entorno(t)
  const { origen } = await e.iniciar()
  for (const transport of ['websocket', 'polling']) {
    const socket = io(origen, { autoConnect: false, reconnection: false, transports: [transport],
      extraHeaders: { Origin: 'http://malo.example' } })
    t.after(() => socket.disconnect())
    const rechazado = once(socket, 'connect_error', { signal: limite() })
    socket.connect()
    await rechazado
    const permitido = io(origen, { autoConnect: false, reconnection: false, transports: [transport],
      extraHeaders: { Origin: origen } })
    t.after(() => permitido.disconnect())
    const conectado = once(permitido, 'connect', { signal: limite() })
    permitido.connect()
    await conectado
  }
  const post = await fetch(`${origen}/api/admin/rollback`, { method: 'POST', headers: { Origin: 'http://malo.example' } })
  assert.equal(post.status, 403)
  const sinOrigin = await fetch(`${origen}/ruta-inexistente`, { method: 'POST' })
  assert.equal(sinOrigin.status, 404)
})

test('Un socket solo puede intentar unirse cinco veces cada diez segundos', { timeout: 12000 }, async t => {
  const e = await entorno(t)
  const { origen } = await e.iniciar()
  const tele = await e.conectar(origen)
  const { sala } = await ack(tele, EV.HOST_CREAR_SALA, {})
  const mando = await e.conectar(origen)
  for (let i = 0; i < 5; i++) {
    // Con la sala correcta: los códigos inexistentes los frena además el límite por IP (H25).
    assert.deepEqual(await ack(mando, EV.JUGADOR_UNIRSE, { sala, perfilId: 'nadie' }),
      { ok: false, error: 'perfil-ocupado' })
  }
  assert.deepEqual(await ack(mando, EV.JUGADOR_UNIRSE, { sala, perfilId: PERFIL }),
    { ok: false, error: 'Espera un momento' })
  const tarjetas = await ack(mando, EV.JUGADOR_PERFILES, { sala })
  assert.equal(tarjetas.perfiles.find(perfil => perfil.id === PERFIL).ocupado, false)
})

test('La ventana de uniones se renueva y Origin rechaza valores malformados', () => {
  const permite = limitarAcciones(5, 10_000)
  for (let i = 0; i < 5; i++) assert.equal(permite(i), true)
  assert.equal(permite(9999), false)
  assert.equal(permite(10_000), true)
  assert.equal(originPermitido(undefined, 'localhost:3000'), true)
  assert.equal(originPermitido('http://localhost:3000', 'localhost:3000'), true)
  for (const origin of ['null', 'http://localhost:3001', 'http://localhost:3000/ruta', 'http://localhost:3000.ejemplo']) {
    assert.equal(originPermitido(origin, 'localhost:3000'), false)
  }
})

test('El supervisor recibe el punto seguro y confirma el checkpoint por IPC', { timeout: 12000 }, async t => {
  let hijo
  t.after(async () => {
    if (!hijo?.pid || hijo.exitCode !== null || hijo.signalCode !== null) return
    const salido = once(hijo, 'exit', { signal: limite() })
    hijo.kill()
    await salido
  })
  const e = await entorno(t)
  hijo = fork('core/servidor/index.js', [], {
    env: { ...process.env, PORT: '0', BUZZI_DATOS: e.dirDatos },
    execArgv: [],
    silent: true,
  })
  hijo.stdout.setEncoding('utf8')
  let salida = ''
  const puerto = cuando(hijo.stdout, 'data', trozo => {
    salida += trozo
    return /:(\d+)\/host/.test(salida)
  })
  const inicio = once(hijo, 'message', { signal: limite() })
  await puerto
  assert.deepEqual((await inicio)[0], { tipo: 'seguro', seguro: true })
  const origen = `http://127.0.0.1:${salida.match(/:(\d+)\/host/)[1]}`
  const version = await leerJson('package.json')
  const release = await leerJson('release.json').catch(error => {
    if (error.code !== 'ENOENT') throw error
  })
  const declarada = { version: release?.version ?? version.version, protocolo: release?.protocolo ?? version.buzzi?.protocolo ?? 1 }
  assert.deepEqual(await httpJson(origen, '/version'), declarada)
  assert.deepEqual(await httpJson(origen, '/salud'), { ok: true, ...declarada, checkpoint: false })

  const tele = e.nuevoSocket(origen)
  const protocolo = once(tele, EV.PROTOCOLO, { signal: limite() })
  tele.connect()
  assert.deepEqual((await protocolo)[0], { protocolo: declarada.protocolo, version: declarada.version })
  const salaInsegura = once(hijo, 'message', { signal: limite() })
  const { sala } = await ack(tele, EV.HOST_CREAR_SALA, {})
  assert.deepEqual((await salaInsegura)[0], { tipo: 'seguro', seguro: false })
  const mando = await e.conectar(origen)
  await ack(mando, EV.JUGADOR_UNIRSE, { sala, perfilId: PERFIL })
  const llegadaMenu = once(hijo, 'message', { signal: limite() })
  await accion(tele, ACCION.EMPEZAR, e => e.fase === FASE.MENU)
  assert.deepEqual((await llegadaMenu)[0], { tipo: 'seguro', seguro: true })

  await rm(e.archivo)
  const grabado = once(hijo, 'message', { signal: limite() })
  hijo.send({ tipo: 'checkpoint' })
  assert.deepEqual((await grabado)[0], { tipo: 'checkpoint-ok' })
  const checkpoint = await leerJson(e.archivo)
  assert.equal(checkpoint.formato, 1)
  assert.equal(checkpoint.sala, sala)
  assert.equal(checkpoint.jugadores[0].id, PERFIL)

  const salidaMenu = once(hijo, 'message', { signal: limite() })
  await accion(tele, ACCION.MENU_OK, e => e.fase === FASE.PREPARAR)
  assert.deepEqual((await salidaMenu)[0], { tipo: 'seguro', seguro: false })
})
