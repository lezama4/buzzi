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
import { Partida } from './partida.js'
import { ipsLan } from './red.js'
import { cargarJuegos, ID_JUEGO } from './registro.js'
import { Salas } from './salas.js'

const raiz = fileURLToPath(new URL('../../', import.meta.url))
const cliente = join(raiz, 'core', 'cliente')
const buzzi = join(raiz, 'apps', 'buzzi')
const config = JSON.parse(readFileSync(join(raiz, 'config.json'), 'utf8'))
const archivosJuego = new Set(['host.js', 'host.css', 'player.js', 'player.css', 'meta.json'])

export async function arrancar({
  puerto = Number(process.env.PORT ?? config.puerto),
  dirJuegos = join(buzzi, 'minijuegos'),
} = {}) {
  const directorio = resolve(dirJuegos)
  const registro = await cargarJuegos(directorio)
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

  const salas = new Salas({
    maxJugadores: config.maxJugadores, plataforma: config.plataforma,
    ips: ipsLan(networkInterfaces()), puerto,
  })

  function preparar(sala) {
    sala.mandos = new Map()
    sala.partida = new Partida({
      sala, registro, partidaRapida: config.partidaRapida,
      notificar: () => {
        const fase = sala.fase
        const host = sala.host && sala.partida.estadoHost()
        const mandos = [...sala.mandos].map(([id, mando]) => [mando, sala.partida.estadoJugador(id)])
        // Si un getter cerró la ronda, el cambio de fase ya notificó a todos.
        if (fase !== sala.fase) return
        if (host) sala.host.emit(EV.HOST_ESTADO, host)
        for (const [mando, estado] of mandos) mando.emit(EV.JUGADOR_ESTADO, estado)
      },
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

    function desvincular() {
      if (esTele()) sala.host = null
      if (esMando()) {
        sala.mandos.delete(jugadorId)
        // Salas elige al siguiente anfitrión conectado antes de publicar el cambio.
        salas.desconectar(sala, jugadorId)
        if (!cerrando) sala.partida.cambioJugadores()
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
      sala.partida.notificar()
    })

    socket.on(EV.HOST_ELEGIR_IP, (datos, ack) => {
      if (!esTele() || !salas.elegirIp(sala, datos?.ip)) return responder(ack, { ok: false })
      responder(ack, { ok: true, urls: sala.urls })
      sala.partida.notificar()
    })

    socket.on(EV.JUGADOR_UNIRSE, (datos, ack) => {
      if (esTele()) return responder(ack, { ok: false, error: 'sala-no-existe' })
      const resultado = salas.unirse(datos ?? {})
      if (!resultado.ok) return responder(ack, resultado)
      if (sala !== resultado.sala || jugadorId !== resultado.jugadorId) desvincular()
      sala = resultado.sala
      jugadorId = resultado.jugadorId
      const anterior = sala.mandos.get(jugadorId)
      sala.mandos.set(jugadorId, socket)
      // Al cerrar la conexión vieja no se marca al jugador como desconectado.
      if (anterior && anterior !== socket) anterior.disconnect(true)
      responder(ack, { ok: true, jugadorId })
      sala.partida.cambioJugadores()
    })

    socket.on(EV.HOST_ACCION, datos => {
      if (esTele()) sala.partida.accion(datos?.accion, datos?.datos)
    })
    socket.on(EV.ANFITRION_ACCION, datos => {
      if (esMando() && jugadorId === sala.anfitrionId) sala.partida.accion(datos?.accion, datos?.datos)
    })
    socket.on(EV.JUGADOR_ENTENDIDO, () => {
      if (esMando()) sala.partida.entendido(jugadorId)
    })
    socket.on(EV.JUGADOR_INPUT, input => {
      const t = Date.now()
      if (esMando()) sala.partida.input(jugadorId, input, t)
    })
    socket.on('disconnect', desvincular)
  })

  // El mismo reloj del servidor hace avanzar las cortinillas y los minijuegos.
  const intervalo = setInterval(() => {
    for (const sala of salas.salas.values()) sala.partida.tick()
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
            for (const sala of salas.salas.values()) sala.partida.cerrarRonda()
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
