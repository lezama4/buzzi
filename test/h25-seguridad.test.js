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

test('1a. probar códigos de sala desde varios sockets de una IP acaba en rechazo; la familia entra y reconecta sin freno', { timeout: 10000 }, async t => {
  const { conectar } = await servidor(t)
  const tele = await conectar()
  const { sala } = await pedir(tele, EV.HOST_CREAR_SALA, {})

  // Cinco móviles entran y reconectan seguido con su token: nada de eso cuenta como fallo.
  for (const perfilId of PERFILES) {
    const mando = await conectar()
    const alta = await pedir(mando, EV.JUGADOR_UNIRSE, { sala, perfilId })
    assert.equal(alta.ok, true)
    for (let vuelta = 0; vuelta < 2; vuelta++) {
      const otro = await conectar()
      assert.equal((await pedir(otro, EV.JUGADOR_PERFILES, { sala })).ok, true)
      assert.equal((await pedir(otro, EV.JUGADOR_UNIRSE, { sala, perfilId, tokenDispositivo: alta.tokenDispositivo })).ok, true)
    }
  }

  // El atacante reparte los intentos entre sockets para esquivar el límite por conexión.
  const primero = await conectar()
  const segundo = await conectar()
  for (const codigo of ['ZZZA', 'ZZZB', 'ZZZC']) {
    assert.deepEqual(await pedir(primero, EV.JUGADOR_PERFILES, { sala: codigo }), { ok: false, error: 'sala-no-existe' })
  }
  for (const codigo of ['ZZZD', 'ZZZE']) {
    assert.deepEqual(await pedir(segundo, EV.JUGADOR_UNIRSE, { sala: codigo, perfilId: 'leire' }), { ok: false, error: 'sala-no-existe' })
  }
  const tercero = await conectar()
  const frenado = { ok: false, error: 'demasiados-intentos' }
  // Ni acertando el código se entera de que existe.
  assert.deepEqual(await pedir(tercero, EV.JUGADOR_PERFILES, { sala }), frenado)
  assert.deepEqual(await pedir(tercero, EV.JUGADOR_PERFILES, { sala: 'ZZZF' }), frenado)
  assert.deepEqual(await pedir(tercero, EV.JUGADOR_UNIRSE, { sala, perfilId: 'leire' }), frenado)
})

test('1b y 1c. fotos de familia: el móvil solo sube, y solo se sirven las caras del tablero en juego', { timeout: 15000 }, async t => {
  let caras
  let bebe
  const { conectar } = await servidor(t, dirDatos => {
    const familia = crearFamilia({ dirDatos, perfiles: cargarPerfiles() })
    caras = Array.from({ length: 8 }, (_, numero) =>
      familia.guardar({ datos: caraSintetica(numero), nombre: 'Cara ' + (numero + 1), rasgos: RASGOS }).id)
    bebe = familia.guardar({ datos: caraSintetica(9, { bebe: true }), nombre: 'Bebé', bebeDe: 'amets' }).id
  })
  const tele = await conectar()
  const { sala } = await pedir(tele, EV.HOST_CREAR_SALA, {})
  const anfitrion = await conectar()
  const invitado = await conectar()
  assert.equal((await pedir(anfitrion, EV.JUGADOR_UNIRSE, { sala, perfilId: 'leire' })).ok, true)
  assert.equal((await pedir(invitado, EV.JUGADOR_UNIRSE, { sala, perfilId: 'amets' })).ok, true)

  // 1c. El anfitrión sube, pero ni ve las fichas ni puede cambiarlas o borrarlas desde el móvil.
  const lista = await pedir(anfitrion, EV.FAMILIA_LISTA, {})
  assert.deepEqual([lista.ok, lista.soloSubir, lista.fotos, lista.total, lista.perfiles.length], [true, true, [], 9, 5])
  const sinPermiso = { ok: false, error: 'no-autorizado' }
  assert.deepEqual(await pedir(anfitrion, EV.FAMILIA_EDITAR, { id: caras[0], nombre: 'Otra' }), sinPermiso)
  assert.deepEqual(await pedir(anfitrion, EV.FAMILIA_BORRAR, { id: caras[0] }), sinPermiso)
  assert.deepEqual(await pedir(invitado, EV.FAMILIA_LISTA, {}), sinPermiso)
  assert.deepEqual(await pedir(invitado, EV.FAMILIA_GUARDAR, { datos: caraSintetica(10), nombre: 'Colada' }), sinPermiso)
  const subida = await pedir(anfitrion, EV.FAMILIA_GUARDAR, { datos: caraSintetica(10), nombre: 'Nueva', rasgos: RASGOS })
  assert.equal(subida.ok, true)

  // 1b. Sin partida con fotos de familia no se sirve ninguna, ni al anfitrión.
  for (const mando of [anfitrion, invitado]) {
    assert.deepEqual(await pedir(mando, EV.FAMILIA_FOTO, { id: caras[0] }), { ok: false, error: 'foto-invalida' })
  }

  // La tele elige Quién es quién con la colección «Familia» y empieza el duelo.
  const dirigir = (accion, datos) => tele.emit(EV.HOST_ACCION, { accion, datos })
  const estados = on(tele, EV.HOST_ESTADO, { signal: AbortSignal.timeout(10000) })
  let faseAnterior
  dirigir(ACCION.EMPEZAR)
  for await (const [estado] of estados) {
    const cambio = estado.fase !== faseAnterior
    faseAnterior = estado.fase
    if (estado.fase === FASE.JUGANDO && estado.faseJuego !== FASE.EXPLICACION) break
    if (estado.fase === FASE.MENU) {
      if (estado.seleccion === 'quien-es-quien') dirigir(ACCION.MENU_OK)
      else dirigir(ACCION.MENU_MOVER, { dx: 1, dy: 0 })
    }
    if (estado.fase === FASE.PREPARAR && cambio) {
      dirigir(ACCION.OPCIONES_APP, { coleccion: 'familia' })
      dirigir(ACCION.MENU_OK)
    }
    if ((estado.faseJuego ?? estado.fase) === FASE.EXPLICACION && cambio) dirigir(ACCION.SALTAR)
  }
  const cara = await pedir(invitado, EV.FAMILIA_FOTO, { id: caras[0] })
  assert.equal(cara.ok, true)
  assert.deepEqual(Buffer.from(cara.datos), caraSintetica(0))
  assert.equal((await pedir(invitado, EV.FAMILIA_FOTO, { id: subida.id })).ok, true)
  // La foto de bebé existe, pero no está en este tablero.
  assert.deepEqual(await pedir(invitado, EV.FAMILIA_FOTO, { id: bebe }), { ok: false, error: 'foto-invalida' })
  assert.deepEqual(await pedir(anfitrion, EV.FAMILIA_FOTO, { id: bebe }), { ok: false, error: 'foto-invalida' })

  // Al volver al menú las caras dejan de servirse.
  dirigir(ACCION.VOLVER_MENU)
  for await (const [estado] of estados) if (estado.fase === FASE.MENU) break
  assert.deepEqual(await pedir(invitado, EV.FAMILIA_FOTO, { id: caras[0] }), { ok: false, error: 'foto-invalida' })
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

test('2. Socket.IO rechaza un Host ajeno (DNS rebinding) aunque el Origin coincida', { timeout: 8000 }, async t => {
  const { app, conectar, rechazada } = await servidor(t)
  const ajeno = { extraHeaders: { Host: `evil.example:${app.puerto}`, Origin: `http://evil.example:${app.puerto}` } }
  assert.equal(await rechazada(ajeno), true)
  assert.equal(await rechazada({ ...ajeno, transports: ['polling'] }), true)
  // Con su nombre de siempre, la tele sigue entrando (por localhost y por 127.0.0.1).
  const tele = await conectar({ extraHeaders: { Origin: `http://localhost:${app.puerto}` } }, `http://localhost:${app.puerto}`)
  assert.equal((await pedir(tele, EV.HOST_CREAR_SALA, {})).ok, true)
  await conectar({ transports: ['polling'] })
})

test('3. la reserva de quien nunca jugó caduca en 10 min; la de quien jugaba sigue 7 días', () => {
  let ahora = 1_000_000
  const salas = new Salas({ fecha: () => ahora })
  const sala = salas.crear()
  const curioso = salas.unirse({ sala: sala.codigo, perfilId: 'leire' })
  const jugador = salas.unirse({ sala: sala.codigo, perfilId: 'amets' })
  // Empieza una partida con Amets conectado; Leire se había ido antes.
  salas.desconectar(sala, 'leire')
  salas.marcarJugando(sala)
  salas.desconectar(sala, 'amets')

  ahora += 9 * MINUTO
  assert.deepEqual(salas.reservasVigentes(sala), ['leire', 'amets'])
  // Dentro del plazo, el curioso recupera su perfil con su token.
  assert.equal(salas.unirse({ sala: sala.codigo, perfilId: 'leire', tokenDispositivo: curioso.tokenDispositivo }).ok, true)
  salas.desconectar(sala, 'leire')

  ahora += 11 * MINUTO
  assert.deepEqual(salas.reservasVigentes(sala), ['amets'])
  assert.equal(salas.tarjetas(sala.codigo).perfiles.find(({ id }) => id === 'leire').ocupado, false)
  assert.equal(salas.unirse({ sala: sala.codigo, perfilId: 'leire', tokenDispositivo: curioso.tokenDispositivo }).ok, false)
  // Otro móvil puede quedarse el perfil abandonado; el del jugador sigue guardado para él.
  assert.equal(salas.unirse({ sala: sala.codigo, perfilId: 'leire' }).ok, true)
  assert.equal(salas.unirse({ sala: sala.codigo, perfilId: 'amets' }).ok, false)

  ahora += 6 * 24 * 60 * MINUTO
  assert.equal(salas.unirse({ sala: sala.codigo, perfilId: 'amets', tokenDispositivo: jugador.tokenDispositivo }).ok, true)
  // Un mando conectado no pierde su perfil por estar mucho rato quieto en el menú.
  const quieto = salas.unirse({ sala: sala.codigo, perfilId: 'belen' })
  ahora += 60 * MINUTO
  assert.equal(salas.reservasVigentes(sala).includes('belen'), true)
  assert.equal(salas.unirse({ sala: sala.codigo, perfilId: 'belen', tokenDispositivo: quieto.tokenDispositivo }).ok, true)
})

test('3. el checkpoint recuerda quién jugó y un checkpoint antiguo conserva la reserva larga', t => {
  const dirDatos = mkdtempSync(join(tmpdir(), 'h25-checkpoint-'))
  t.after(() => rmSync(dirDatos, { recursive: true, force: true }))
  let ahora = 1_000_000
  const salas = new Salas({ fecha: () => ahora })
  const sala = salas.crear()
  sala.mandos = new Map()
  salas.unirse({ sala: sala.codigo, perfilId: 'amets' })
  salas.marcarJugando(sala)
  salas.unirse({ sala: sala.codigo, perfilId: 'leire' })
  // Atxitxe viene de una versión anterior: su dispositivo no tiene el campo nuevo.
  salas.unirse({ sala: sala.codigo, perfilId: 'atxitxe' })
  delete sala.dispositivos.get('atxitxe').jugo
  for (const id of ['amets', 'leire', 'atxitxe']) salas.desconectar(sala, id)
  assert.equal(guardarCheckpoint(dirDatos, sala, ahora), true)

  ahora += 11 * MINUTO
  const recuperada = recuperarSala(new Salas({ fecha: () => ahora }), cargarCheckpoint(dirDatos, ahora), ahora)
  assert.deepEqual([...recuperada.dispositivos.keys()].sort(), ['amets', 'atxitxe'])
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

test('4. la cuarta conexión desde una misma IP de la LAN se rechaza', { timeout: 8000 }, async t => {
  const [ip] = ipsLan(networkInterfaces())
  if (!ip) return t.skip('Este equipo no tiene IP de LAN para probarlo.')
  const { app, conectar, rechazada } = await servidor(t)
  const origen = `http://${ip}:${app.puerto}`
  for (let numero = 0; numero < 3; numero++) await conectar({}, origen)
  assert.equal(await rechazada({}, origen), true)
  // El portátil sigue entrando.
  await conectar()
})
