import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { io } from 'socket.io-client'
import { ACCION, EV, FASE, MANDO } from '../core/compartido/eventos.js'
import { crearAudio, MAX_AUDIO, pareceAudio, tipoPermitido } from '../core/servidor/audio.js'
import { arrancar } from '../core/servidor/index.js'
import { wavDePrueba } from '../scripts/bots.js'

const limite = () => AbortSignal.timeout(5000)

test('el almacén guarda un clip por jugador, lo sirve y lo vacía', () => {
  const audio = crearAudio()
  const primero = audio.guardar('a', Buffer.from('uno'), 'audio/webm;codecs=opus')
  assert.equal(primero.tipo, 'audio/webm')
  const segundo = audio.guardar('a', Buffer.from('dos'), 'audio/wav')
  assert.equal(audio.obtener(primero.id), undefined, 'el clip nuevo sustituye al anterior')
  assert.equal(audio.obtener(segundo.id).datos.toString(), 'dos')
  for (let i = 0; i < 30; i++) audio.guardar('j' + i, Buffer.from('x'), 'audio/wav')
  assert.ok(audio.cantidad <= 12, 'la memoria está acotada')
  audio.limpiar()
  assert.equal(audio.cantidad, 0)
})

test('solo se aceptan formatos de audio que la tele reproduce y con firma válida', () => {
  assert.ok(tipoPermitido('audio/webm;codecs=opus'))
  assert.ok(tipoPermitido('audio/mp4'))
  assert.ok(!tipoPermitido('audio/3gpp'))
  assert.ok(!tipoPermitido('audio/amr'))
  assert.ok(!tipoPermitido('text/html'))
  assert.ok(pareceAudio(wavDePrueba()))
  assert.ok(!pareceAudio(Buffer.from('<html><body>hola mundo</body></html>')))
})

async function esperar(socket, condicion) {
  const inicial = socket.ultimo
  if (inicial && condicion(inicial)) return inicial
  return new Promise((resolver, rechazar) => {
    const plazo = setTimeout(() => rechazar(new Error('Estado no recibido')), 8000)
    const alRecibir = estado => {
      if (!condicion(estado)) return
      clearTimeout(plazo)
      socket.off(socket.evento, alRecibir)
      resolver(estado)
    }
    socket.on(socket.evento, alRecibir)
  })
}

test('POST /api/audio exige identidad, tamaño y tipo, y todo se borra al terminar el minijuego', async t => {
  const dirDatos = await mkdtemp(join(tmpdir(), 'buzzi-audio-'))
  const app = await arrancar({ puerto: 0, dirDatos })
  const origen = `http://127.0.0.1:${app.puerto}`
  const sockets = []
  t.after(async () => {
    for (const socket of sockets) socket.disconnect()
    await app.cerrar()
    await rm(dirDatos, { recursive: true, force: true })
  })
  const conectar = async evento => {
    const socket = io(origen, { reconnection: false, transports: ['websocket'] })
    sockets.push(socket)
    socket.evento = evento
    socket.on(evento, estado => { socket.ultimo = estado })
    await once(socket, 'connect', { signal: limite() })
    return socket
  }
  const tele = await conectar(EV.HOST_ESTADO)
  const { sala } = await tele.timeout(3000).emitWithAck(EV.HOST_CREAR_SALA, {})
  const { perfiles } = await tele.timeout(3000).emitWithAck(EV.JUGADOR_PERFILES, { sala })
  const mandos = []
  for (const { id } of perfiles.slice(0, 2)) {
    const socket = await conectar(EV.JUGADOR_ESTADO)
    const alta = await socket.timeout(3000).emitWithAck(EV.JUGADOR_UNIRSE, { sala, perfilId: id })
    assert.equal(alta.ok, true)
    mandos.push({ socket, id, token: alta.tokenDispositivo })
  }
  const identidad = (m, extra = {}) => ({ 'X-Sala': sala, 'X-Jugador': m.id, 'X-Token': m.token, ...extra })
  const subir = (cabeceras, cuerpo = wavDePrueba(), tipo = 'audio/wav') => fetch(origen + '/api/audio', {
    method: 'POST', headers: { 'Content-Type': tipo, ...cabeceras }, body: cuerpo,
  })

  // Sin identidad o con identidad falsa nada entra, ni siquiera fuera de partida.
  assert.equal((await subir({})).status, 401)
  assert.equal((await subir(identidad(mandos[0], { 'X-Token': 'a'.repeat(32) }))).status, 403)
  assert.equal((await subir(identidad(mandos[0], { 'X-Jugador': 'intruso' }))).status, 403)
  assert.equal((await subir(identidad(mandos[0], { 'X-Sala': 'ZZZZ' }))).status, 403)
  assert.equal((await subir(identidad(mandos[0]))).status, 409, 'sin minijuego que lo pida no se acepta')

  // Se lanza Tararea con el anfitrión.
  const anfitrion = mandos[0].socket
  const dirigir = (accion, datos) => anfitrion.emit(EV.ANFITRION_ACCION, { accion, datos })
  dirigir(ACCION.EMPEZAR)
  await esperar(tele, e => e.fase === FASE.MENU)
  dirigir(ACCION.MENU_OK)
  await esperar(tele, e => e.fase === FASE.PREPARAR)
  dirigir(ACCION.OPCIONES_APP, { modo: 'manual', juegos: ['tararea'] })
  dirigir(ACCION.MENU_OK)
  await esperar(tele, e => e.fase === FASE.EXPLICACION)
  for (const { socket } of mandos) socket.emit(EV.JUGADOR_ENTENDIDO, {})
  await esperar(tele, e => e.faseJuego === FASE.EXPLICACION)
  for (const { socket } of mandos) socket.emit(EV.JUGADOR_ENTENDIDO, {})
  const grabando = await esperar(mandos[0].socket, e => e.mando?.modo === MANDO.GRABAR)
  assert.equal(grabando.mando.maxSegundos, 8)

  // El que no tararea no puede subir; el formato, la firma y el tamaño se validan antes.
  assert.equal((await subir(identidad(mandos[1]))).status, 409)
  assert.equal((await subir(identidad(mandos[0]), Buffer.from('x'), 'text/plain')).status, 415)
  assert.equal((await subir(identidad(mandos[0]), wavDePrueba(), 'audio/3gpp')).status, 415)
  assert.equal((await subir(identidad(mandos[0]), Buffer.from('<html>no soy audio</html>'))).status, 415)
  const enorme = Buffer.alloc(MAX_AUDIO + 1024)
  wavDePrueba().copy(enorme)
  assert.equal((await subir(identidad(mandos[0]), enorme)).status, 413)

  // El clip válido llega a la tele por una URL efímera.
  const valido = wavDePrueba(500)
  assert.equal((await subir(identidad(mandos[0]), valido)).status, 200)
  const enAdivinar = await esperar(tele, e => e.juego?.estado?.audio)
  const url = enAdivinar.juego.estado.audio
  assert.match(url, /^\/api\/audio\/[a-f0-9]{32}$/)
  const clip = await fetch(origen + url)
  assert.equal(clip.status, 200)
  assert.equal(clip.headers.get('content-type'), 'audio/wav')
  assert.deepEqual(Buffer.from(await clip.arrayBuffer()), valido)
  assert.equal((await fetch(origen + '/api/audio/' + 'f'.repeat(32))).status, 404)
  assert.equal((await subir(identidad(mandos[0]))).status, 409, 'ya no se pide más audio')

  // Al terminar el minijuego el clip desaparece de la memoria.
  tele.emit(EV.HOST_ACCION, { accion: ACCION.SALTAR })
  await esperar(tele, e => e.faseJuego === FASE.MARCADOR)
  assert.equal((await fetch(origen + url)).status, 404)
  assert.deepEqual((await readdir(dirDatos)).filter(nombre => /wav|webm|audio/.test(nombre)), [], 'nada de audio en disco')
})

test('POST /api/audio rechaza por identidad, turno y frecuencia antes de leer el cuerpo', async t => {
  const { default: express } = await import('express')
  const { montarAudio } = await import('../core/servidor/audio.js')
  let hora = 0
  let pide = false
  const guardados = []
  const sala = {
    codigo: 'ABCD', dispositivos: new Map([['uno', { token: 'a'.repeat(32) }], ['dos', { token: 'b'.repeat(32) }]]),
    mandos: new Map([['uno', {}], ['dos', {}]]),
    sesion: {
      aceptaAudio: () => pide, recibirAudio() {},
      audio: { guardar: (id, datos) => { guardados.push(id); return { id: 'x', bytes: datos.length } } },
    },
  }
  const app = express()
  // Si algo llega a leer el cuerpo antes de tiempo, este contador lo delata.
  let leidos = 0
  app.use((req, _res, next) => {
    const escuchar = req.on
    req.on = function (evento, ...resto) {
      if (evento === 'data') leidos++
      return escuchar.call(this, evento, ...resto)
    }
    next()
  })
  montarAudio(app, { obtenerSala: () => sala, ahora: () => hora })
  const servidor = app.listen(0, '127.0.0.1')
  await once(servidor, 'listening')
  t.after(() => servidor.close())
  const origen = `http://127.0.0.1:${servidor.address().port}`
  const subir = (id = 'uno', tipo = 'audio/wav') => fetch(origen + '/api/audio', {
    method: 'POST', body: wavDePrueba(),
    headers: { 'Content-Type': tipo, 'X-Sala': 'ABCD', 'X-Jugador': id, 'X-Token': (id === 'uno' ? 'a' : 'b').repeat(32) },
  }).then(respuesta => respuesta.status)

  // Sin turno de micrófono manda el 409, aunque el tipo tampoco valga: ni se mira ni se lee el cuerpo.
  assert.equal(await subir('uno', 'text/plain'), 409)
  assert.equal(await subir('uno'), 409)
  assert.equal(leidos, 0, 'no se lee el cuerpo de quien no tiene el turno')
  pide = true
  assert.equal(await subir('uno', 'text/plain'), 415)
  assert.equal(leidos, 0)
  assert.equal(await subir('uno'), 200)
  assert.ok(leidos > 0)

  // Diez peticiones en diez segundos por jugador; la undécima espera, y no afecta a los demás.
  const estados = []
  for (let i = 0; i < 8; i++) estados.push(await subir('uno'))
  assert.deepEqual(estados.slice(0, 6), Array(6).fill(200))
  assert.deepEqual(estados.slice(6), [429, 429])
  assert.equal(guardados.length, 7)
  assert.equal(await subir('dos'), 200)
  hora += 10_000
  assert.equal(await subir('uno'), 200)
})
