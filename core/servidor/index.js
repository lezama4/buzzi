import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import QRCode from 'qrcode'
import { Server } from 'socket.io'
import { EV } from '../compartido/eventos.js'
import { Sesion } from './sesion.js'
import { ipsLan } from './red.js'
import { cargarApps, cargarJuegos, ID_JUEGO } from './registro.js'
import { Salas } from './salas.js'

const raiz = fileURLToPath(new URL('../../', import.meta.url))
const cliente = join(raiz, 'core', 'cliente')
const directorioApps = join(raiz, 'apps')
const buzzi = join(directorioApps, 'buzzi')
const config = JSON.parse(readFileSync(join(raiz, 'config.json'), 'utf8'))
const archivosApp = new Set(['host.js', 'host.css', 'player.js', 'player.css', 'manifest.json'])
const archivosJuego = new Set(['host.js', 'host.css', 'player.js', 'player.css', 'meta.json'])

export async function arrancar({
  puerto = Number(process.env.PORT ?? config.puerto),
  dirJuegos = join(buzzi, 'minijuegos'),
} = {}) {
  const directorio = resolve(dirJuegos)
  const registro = await cargarJuegos(directorio)
  const apps = await cargarApps(directorioApps)
  const app = express()

  for (const vista of ['host', 'play']) {
    app.get(`/${vista}`, (_req, res) => res.sendFile(join(cliente, vista, 'index.html')))
  }
  app.use('/core/compartido', express.static(join(raiz, 'core', 'compartido')))
  app.use('/core/cliente', express.static(cliente))
  // Solo se publican las vistas del juego, nunca su código de servidor.
  app.get('/apps/buzzi/minijuegos/:id/:archivo', (req, res, next) => {
    const { id, archivo } = req.params
    if (!ID_JUEGO.test(id) || !archivosJuego.has(archivo)) return res.sendStatus(404)
    res.sendFile(`${id}/${archivo}`, { root: directorio }, (error) => {
      // player.js y player.css son opcionales: su ausencia es un 404 normal.
      if (error?.status === 404) res.sendStatus(404)
      else if (error) next(error)
    })
  })
  app.get('/apps/buzzi/data/:id/svg/:archivo', (req, res) => {
    const { id, archivo } = req.params
    if (!ID_JUEGO.test(id) || !/^[\w-]+\.svg$/i.test(archivo)) return res.sendStatus(404)
    res.sendFile(`${id}/svg/${archivo}`, { root: join(buzzi, 'data') })
  })
  app.get('/apps/:id/:archivo', (req, res, next) => {
    const { id, archivo } = req.params
    if (!apps.has(id) || !archivosApp.has(archivo)) return res.sendStatus(404)
    res.sendFile(`${id}/${archivo}`, { root: directorioApps }, error => {
      if (error?.status === 404) res.sendStatus(404)
      else if (error) next(error)
    })
  })
  app.get('/api/apps', (_req, res) => res.json([...apps.values()].map(({ manifest }) => manifest)))
  app.get('/api/minijuegos', (_req, res) => res.json([...registro.values()].map(({ meta }) => meta)))
  app.get('/qr.svg', async (req, res) => {
    const { texto } = req.query
    if (typeof texto !== 'string' || !texto.trim() || texto.length > 1024) return res.sendStatus(400)
    try {
      res.type('svg').send(await QRCode.toString(texto, { type: 'svg' }))
    } catch {
      res.sendStatus(400)
    }
  })

  const servidor = createServer(app)
  const io = new Server(servidor)
  servidor.listen(puerto, '0.0.0.0')
  await once(servidor, 'listening')
  puerto = servidor.address().port

  const salas = new Salas({ plataforma: config.plataforma, ips: ipsLan(networkInterfaces()), puerto })

  function preparar(sala) {
    sala.mandos = new Map()
    const publicar = () => {
      const version = sala.sesion.version
      const host = sala.host && sala.sesion.estadoHost()
      const mandos = [...sala.mandos].map(([id, mando]) => [mando, sala.sesion.estadoJugador(id)])
      // Si un getter cerró la ronda, el cambio de fase ya notificó a todos.
      if (version !== sala.sesion.version) return
      if (host) sala.host.emit(EV.HOST_ESTADO, host)
      for (const [mando, estado] of mandos) mando.emit(EV.JUGADOR_ESTADO, estado)
    }
    const liberar = perfilId => {
      if (!salas.liberar(sala, perfilId)) return false
      const mando = sala.mandos.get(perfilId)
      sala.mandos.delete(perfilId)
      mando?.emit(EV.JUGADOR_EVENTO, { tipo: 'perfil-liberado' })
      return true
    }
    sala.sesion = new Sesion({
      sala, apps, registro, partidaRapida: config.partidaRapida, publicar, liberar,
      eventoHost: (tipo, datos) => sala.host?.emit(EV.HOST_EVENTO, { tipo, datos }),
      eventoJugador: (id, tipo, datos) => sala.mandos.get(id)?.emit(EV.JUGADOR_EVENTO, { tipo, datos }),
    })
    return sala
  }

  let cerrando
  io.on('connection', socket => {
    let sala
    let jugadorId
    // Una conexión reemplazada deja de tener autoridad antes de que llegue su disconnect.
    const esTele = () => sala?.host === socket
    const esMando = () => sala?.mandos.get(jugadorId) === socket
    const responder = (ack, datos) => { if (typeof ack === 'function') ack(datos) }

    function desvincular(liberar = false) {
      if (esTele()) sala.host = null
      if (esMando()) {
        sala.mandos.delete(jugadorId)
        // Salas elige al siguiente anfitrión conectado antes de publicar el cambio.
        if (liberar) salas.liberar(sala, jugadorId)
        else salas.desconectar(sala, jugadorId)
        if (!cerrando) sala.sesion.cambioJugadores()
      }
      sala = undefined
      jugadorId = undefined
    }

    socket.on(EV.HOST_CREAR_SALA, (datos, ack) => {
      if (typeof datos === 'function') [datos, ack] = [{}, datos]
      if (esMando()) return responder(ack, { ok: false })
      const destino = salas.buscar(datos?.sala) ?? preparar(salas.crear())
      if (sala !== destino) desvincular()
      sala = destino
      const anterior = sala.host
      sala.host = socket
      // Conserva una sola tele activa: el socket reemplazado ya no puede mandar.
      if (anterior && anterior !== socket) anterior.disconnect(true)
      const { codigo, urls, ips, ipElegida } = sala
      responder(ack, { ok: true, sala: codigo, urls, ips, ipElegida })
      sala.sesion.notificar()
    })

    socket.on(EV.HOST_ELEGIR_IP, (datos, ack) => {
      if (!esTele() || !salas.elegirIp(sala, datos?.ip)) return responder(ack, { ok: false })
      responder(ack, { ok: true, urls: sala.urls })
      sala.sesion.notificar()
    })

    socket.on(EV.JUGADOR_PERFILES, (datos, ack) => responder(ack, salas.tarjetas(datos?.sala)))
    socket.on(EV.JUGADOR_SALIR, () => { if (esMando()) desvincular(true) })

    socket.on(EV.JUGADOR_UNIRSE, (datos, ack) => {
      if (esTele()) return responder(ack, { ok: false, error: 'sala-no-existe' })
      const destino = salas.buscar(datos?.sala)
      if (!destino) return responder(ack, { ok: false, error: 'sala-no-existe' })
      if (esMando() && (destino !== sala || datos?.perfilId !== jugadorId)) {
        return responder(ack, { ok: false, error: 'perfil-ocupado' })
      }
      const resultado = salas.unirse(datos ?? {})
      if (!resultado.ok) return responder(ack, resultado)
      if (sala !== resultado.sala || jugadorId !== resultado.jugadorId) desvincular()
      sala = resultado.sala
      jugadorId = resultado.jugadorId
      const anterior = sala.mandos.get(jugadorId)
      sala.mandos.set(jugadorId, socket)
      // Al cerrar la conexión vieja no se marca al jugador como desconectado.
      if (anterior && anterior !== socket) anterior.disconnect(true)
      responder(ack, { ok: true })
      sala.sesion.cambioJugadores()
    })

    socket.on(EV.HOST_ACCION, datos => {
      if (esTele()) sala.sesion.accion(datos?.accion, datos?.datos)
    })
    socket.on(EV.ANFITRION_ACCION, datos => {
      if (esMando() && jugadorId === sala.anfitrionId) sala.sesion.accion(datos?.accion, datos?.datos)
    })
    socket.on(EV.JUGADOR_ENTENDIDO, () => {
      if (esMando()) sala.sesion.entendido(jugadorId)
    })
    socket.on(EV.JUGADOR_INPUT, input => {
      const t = Date.now()
      if (esMando()) sala.sesion.input(jugadorId, input, t)
    })
    socket.on('disconnect', () => desvincular())
  })

  // El mismo reloj del servidor hace avanzar las cortinillas y los minijuegos.
  const intervalo = setInterval(() => {
    for (const sala of salas.salas.values()) sala.sesion.tick()
  }, 100)

  for (const ip of salas.ips) {
    console.log(`Tele: http://${ip}:${puerto}/host · Mandos: http://${ip}:${puerto}/play`)
  }

  return {
    servidor,
    puerto,
    cerrar() {
      if (!cerrando) {
        // Detén los ticks antes de limpiar los juegos y cerrar las conexiones.
        clearInterval(intervalo)
        cerrando = Promise.resolve().then(async () => {
          try {
            for (const sala of salas.salas.values()) sala.sesion.cerrar()
          } finally {
            await io.close()
          }
        })
      }
      return cerrando
    },
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await arrancar()
}
