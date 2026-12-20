// H25: endurecimiento tras la revisión de seguridad (códigos de sala, fotos de familia, Host,
// reservas de perfil y cupo de conexiones por IP). Las fotos son JPEG sintéticos.
import assert from 'node:assert/strict'
import { on, once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { networkInterfaces, tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { io } from 'socket.io-client'
import { ACCION, EV, FASE } from '../core/compartido/eventos.js'
import { cargarCheckpoint, guardarCheckpoint, recuperarSala } from '../core/servidor/checkpoint.js'
import { crearFamilia } from '../core/servidor/familia.js'
import { arrancar } from '../core/servidor/index.js'
import { cargarPerfiles } from '../core/servidor/perfiles.js'
import { ipsLan } from '../core/servidor/red.js'
import { Salas } from '../core/servidor/salas.js'
import * as seguridad from '../core/servidor/seguridad.js'
import { caraSintetica } from '../scripts/jpeg-sintetico.js'

const RASGOS = { nino: false, gafas: true, barba: false, pendiente: false, gesto: 'sonríe', ojos: 'verdes', pelo: 'rubio', peinado: 'liso' }
const PERFILES = ['atxitxe', 'leire', 'belen', 'amets', 'koldobika']
const MINUTO = 60 * 1000
const pedir = (socket, evento, datos) => socket.timeout(3000).emitWithAck(evento, datos)

async function servidor(t, preparar = () => {}) {
  const dirDatos = mkdtempSync(join(tmpdir(), 'h25-seguridad-'))
  preparar(dirDatos)
  const app = await arrancar({ puerto: 0, dirDatos })
  const sockets = []
  t.after(async () => {
    for (const socket of sockets) socket.disconnect()
    await app.cerrar()
    rmSync(dirDatos, { recursive: true, force: true })
  })
  // `abrir` no espera a conectar: sirve para comprobar conexiones que el servidor rechaza.
  const abrir = (opciones = {}, origen = `http://127.0.0.1:${app.puerto}`) => {
    const socket = io(origen, { reconnection: false, transports: ['websocket'], ...opciones })
    sockets.push(socket)
    return socket
  }
  const conectar = async (opciones, origen) => {
    const socket = abrir(opciones, origen)
    await once(socket, 'connect', { signal: AbortSignal.timeout(3000) })
    return socket
  }
  const rechazada = async (opciones, origen) => {
    const [motivo] = await Promise.race([
      once(abrir(opciones, origen), 'connect_error'),
      once(abrir(opciones, origen), 'connect').then(() => ['conectó']),
    ])
    return motivo !== 'conectó'
  }
  return { app, conectar, rechazada, dirDatos }
}

test('1a. freno por IP: 5 fallos en 10 s cierran esa IP 30 s y no molestan a las demás', () => {
  const freno = seguridad.frenarFallos()
  for (let fallo = 0; fallo < 4; fallo++) freno.fallo('10.0.0.9', fallo * 100)
  assert.equal(freno.frenada('10.0.0.9', 400), false)
  freno.fallo('10.0.0.9', 500)
  assert.equal(freno.frenada('10.0.0.9', 600), true)
  assert.equal(freno.frenada('10.0.0.7', 600), false)
  assert.equal(freno.frenada('10.0.0.9', 30_499), true)
  assert.equal(freno.frenada('10.0.0.9', 30_500), false)
  // Fallos sueltos (un código mal tecleado de vez en cuando) nunca frenan.
  for (let fallo = 0; fallo < 20; fallo++) freno.fallo('10.0.0.5', fallo * 3000)
  assert.equal(freno.frenada('10.0.0.5', 60_000), false)
})

test('2. Host: solo el portátil y sus IP de la LAN, con nuestro puerto', () => {
  const ips = ['192.168.1.20']
  for (const host of ['localhost:3000', 'LOCALHOST:3000', '127.0.0.1:3000', '[::1]:3000', '192.168.1.20:3000', 'localhost']) {
    assert.equal(seguridad.hostPermitido(host, ips, 3000), true, host)
  }
  for (const host of ['evil.example', 'evil.example:3000', 'localhost:4000', '192.168.1.21:3000', 'localhost.evil.example:3000',
    '192.168.1.20:3000.evil.example', '', undefined, 3000]) {
    assert.equal(seguridad.hostPermitido(host, ips, 3000), false, String(host))
  }
})

test('4. cupo de conexiones: 3 por IP además de las 10 de toda la LAN', () => {
  const movil = '192.168.1.50'
  assert.equal(seguridad.hayCupo([movil, movil], movil), true)
  assert.equal(seguridad.hayCupo([movil, movil, movil], movil), false)
  assert.equal(seguridad.hayCupo([movil, movil, movil], '192.168.1.51'), true)
  const llena = Array.from({ length: 10 }, (_, numero) => '192.168.1.' + (60 + numero))
  assert.equal(seguridad.hayCupo(llena, '192.168.1.51'), false)
  // La tele y las pruebas del propio portátil no gastan cupo ni se quedan fuera.
  assert.equal(seguridad.hayCupo(llena, '127.0.0.1'), true)
  assert.equal(seguridad.hayCupo(['::1', '127.0.0.1', '::ffff:127.0.0.1', movil, movil], movil), true)
})
