import assert from 'node:assert/strict'
import { on, once } from 'node:events'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { get } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { io } from 'socket.io-client'
import { EV } from '../../core/compartido/eventos.js'
import { arrancar } from '../../core/servidor/index.js'

const PERFIL = 'leire'
const RUTA = `/fotos/${PERFIL}.jpg`
const FOTO = await readFile(new URL('../fixtures/avatar-prueba.jpg', import.meta.url))
const limite = () => AbortSignal.timeout(3000)
const ack = (socket, evento, datos) => socket.timeout(2000).emitWithAck(evento, datos)
const enviarFoto = (socket, datos = FOTO) => ack(socket, EV.JUGADOR_FOTO, { datos })

async function entorno(t) {
  const dirDatos = await mkdtemp(join(tmpdir(), 'buzzi-fotos-'))
  const sockets = []
  let app
  let origen
  t.after(async () => {
    for (const socket of sockets) socket.disconnect()
    await app?.cerrar()
    await rm(dirDatos, { recursive: true, force: true })
  })

  async function conectar() {
    const socket = io(origen, { autoConnect: false, reconnection: false, transports: ['websocket'] })
    sockets.push(socket)
    const conectado = once(socket, 'connect', { signal: limite() })
    socket.connect()
    await conectado
    return socket
  }

  async function iniciar(datos = {}) {
    await app?.cerrar()
    app = await arrancar({ puerto: 0, dirDatos })
    origen = `http://127.0.0.1:${app.puerto}`
    const tele = await conectar()
    const inicial = once(tele, EV.HOST_ESTADO, { signal: limite() })
    const sala = await ack(tele, EV.HOST_CREAR_SALA, datos)
    assert.equal(sala.ok, true)
    const [estado] = await inicial
    return { tele, sala, estado }
  }

  async function unir(sala, perfilId) {
    const mando = await conectar()
    const estado = once(mando, EV.JUGADOR_ESTADO, { signal: limite() })
    const alta = await ack(mando, EV.JUGADOR_UNIRSE, { sala, perfilId })
    assert.equal(alta.ok, true)
    const [inicial] = await estado
    return { mando, tokenDispositivo: alta.tokenDispositivo, estado: inicial }
  }

  return {
    dirDatos, iniciar, conectar, unir,
    cerrar: () => app.cerrar(),
    pedir: ruta => fetch(origen + ruta, { signal: limite() }),
    async estadoConHost(ruta, host) {
      // La conexión sigue siendo al servidor local; solo cambia el nombre HTTP.
      const consulta = get(origen + ruta, { signal: limite(), headers: { Host: host } })
      const [respuesta] = await once(consulta, 'response')
      respuesta.resume()
      return respuesta.statusCode
    },
  }
}

async function fotoEnEstado(socket, evento, leer, coincide) {
  for await (const [estado] of on(socket, evento, { signal: limite() })) {
    const foto = leer(estado)
    if (coincide(foto)) return foto
  }
}

const fotoHost = estado => estado.jugadores.find(({ id }) => id === PERFIL)?.foto
const fotoMando = estado => estado.yo.foto

test('La foto del perfil se guarda, se publica y se conserva al volver a abrir', async t => {
  const e = await entorno(t)
  const { tele, sala } = await e.iniciar()
  const { mando, estado } = await e.unir(sala.sala, PERFIL)
  assert.equal(estado.yo.foto, null)

  const [enTele, enMando, subida] = await Promise.all([
    fotoEnEstado(tele, EV.HOST_ESTADO, fotoHost, Boolean),
    fotoEnEstado(mando, EV.JUGADOR_ESTADO, fotoMando, Boolean),
    enviarFoto(mando, `data:image/jpeg;base64,${FOTO.toString('base64')}`),
  ])
  assert.equal(subida.ok, true)
  assert.match(enTele, /^\/fotos\/leire\.jpg\?v=\d+$/)
  assert.equal(enMando, enTele)
  const propia = await mando.timeout(5000).emitWithAck(EV.JUGADOR_MI_FOTO)
  assert.deepEqual(Buffer.from(propia.datos), FOTO, 'cada móvil puede ver la foto de su perfil')
  assert.equal((await tele.timeout(5000).emitWithAck(EV.JUGADOR_MI_FOTO)).ok, false, 'sin perfil no hay foto')
  assert.deepEqual(await readdir(join(e.dirDatos, 'fotos')), ['leire.jpg'])
  assert.deepEqual(await readFile(join(e.dirDatos, 'fotos', 'leire.jpg')), FOTO)

  const respuesta = await e.pedir(enTele)
  assert.equal(respuesta.status, 200)
  assert.equal(respuesta.headers.get('content-type'), 'image/jpeg')
  assert.equal(respuesta.headers.get('cache-control'), 'no-store')
  assert.equal(respuesta.headers.get('cross-origin-resource-policy'), 'same-origin')
  assert.deepEqual(Buffer.from(await respuesta.arrayBuffer()), FOTO)
  assert.equal(await e.estadoConHost(enTele, 'juego.example.invalid'), 404)
  assert.equal((await e.pedir('/fotos/perfil-inventado.jpg')).status, 404)
  assert.equal((await e.pedir('/fotos/...jpg')).status, 404)

  const recuperada = await e.iniciar({ sala: sala.sala, tokenTele: sala.tokenTele })
  assert.equal(recuperada.sala.sala, sala.sala)
  assert.equal(fotoHost(recuperada.estado), enTele)

  // El avatar pertenece al perfil, no a la sala guardada de la noche anterior.
  await e.cerrar()
  await rm(join(e.dirDatos, 'sesion.json'))
  const nueva = await e.iniciar()
  const otraNoche = await e.unir(nueva.sala.sala, PERFIL)
  assert.equal(fotoMando(otraNoche.estado), enTele)
})

test('La foto exige un perfil autorizado y el anfitrión puede borrarla', async t => {
  const e = await entorno(t)
  const { tele, sala } = await e.iniciar()
  const { mando: anfitrion } = await e.unir(sala.sala, 'atxitxe')
  const { mando, tokenDispositivo } = await e.unir(sala.sala, PERFIL)
  const sinPerfil = await e.conectar()
  const ocupada = await ack(sinPerfil, EV.JUGADOR_UNIRSE, { sala: sala.sala, perfilId: PERFIL })
  assert.equal(ocupada.error, 'perfil-ocupado')
  assert.equal((await enviarFoto(sinPerfil)).error, 'no-autorizado')
  assert.equal((await enviarFoto(tele)).error, 'no-autorizado')

  assert.equal((await enviarFoto(mando, Buffer.from('No es una foto'))).error, 'foto-invalida')
  assert.equal((await enviarFoto(mando, Buffer.from([0xff, 0xd8, 0xff]))).error, 'foto-invalida')
  assert.equal((await enviarFoto(mando, Buffer.alloc(61 * 1024))).error, 'foto-demasiado-grande')
  assert.equal((await e.pedir(RUTA)).status, 404)
  assert.equal((await enviarFoto(mando)).ok, true)

  const reconectado = await e.conectar()
  assert.equal((await ack(reconectado, EV.JUGADOR_UNIRSE, { sala: sala.sala, perfilId: PERFIL, tokenDispositivo })).ok, true)
  assert.equal((await enviarFoto(reconectado)).error, 'foto-frecuencia')
  assert.equal((await ack(reconectado, EV.ANFITRION_BORRAR_FOTO, { perfilId: PERFIL })).error, 'no-autorizado')
  assert.equal((await e.pedir(RUTA)).status, 200)

  const [enTele, enMando, borrado] = await Promise.all([
    fotoEnEstado(tele, EV.HOST_ESTADO, fotoHost, foto => foto === null),
    fotoEnEstado(reconectado, EV.JUGADOR_ESTADO, fotoMando, foto => foto === null),
    ack(anfitrion, EV.ANFITRION_BORRAR_FOTO, { perfilId: PERFIL }),
  ])
  assert.equal(borrado.ok, true)
  assert.equal(enTele, null)
  assert.equal(enMando, null)
  assert.equal((await e.pedir(RUTA)).status, 404)
  assert.deepEqual(await readdir(join(e.dirDatos, 'fotos')), [])
})
