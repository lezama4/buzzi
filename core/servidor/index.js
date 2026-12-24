import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import QRCode from 'qrcode'
import { Server } from 'socket.io'
import { EV, FASE } from '../compartido/eventos.js'
import { normalizarAccion } from '../entrada/acciones.js'
import { normalizarLoteTrazos } from '../entrada/dibujo.js'
import { cargarCheckpoint, guardarCheckpoint, recuperarSala } from './checkpoint.js'
import { directorioDatos } from './datos.js'
import { crearFotos } from './fotos.js'
import { crearHttps } from './https.js'
import { crearNan } from './nan.js'
import { crearFamilia, montarFamilia } from './familia.js'
import { montarAdmin } from './admin.js'
import { montarAudio } from './audio.js'
import { Sesion } from './sesion.js'
import { crearMedidor } from './latencia.js'
import { ipsLan } from './red.js'
import { cargarApps, cargarJuegos, ID_JUEGO } from './registro.js'
import { Salas } from './salas.js'
import {
  admiteOrden, esRegistro, frenarFallos, hayCupo, hostPermitido, limitarAcciones, MAX_MENSAJE,
  normalizarEnvioDibujo, originPermitido,
  puedeSerTele, textoAcotado, validaAccion, validaReaccion,
} from './seguridad.js'
import { INTERVALO_REACCION } from '../compartido/reacciones.js'

const raiz = fileURLToPath(new URL('../../', import.meta.url))
const cliente = join(raiz, 'core', 'cliente')
const directorioApps = join(raiz, 'apps')
const buzzi = join(directorioApps, 'buzzi')
const config = JSON.parse(readFileSync(join(raiz, 'config.json'), 'utf8'))
const archivosApp = new Set(['host.js', 'host.css', 'player.js', 'player.css', 'manifest.json', 'escena3d.js'])
const archivosJuego = new Set(['host.js', 'host.css', 'player.js', 'player.css', 'meta.json'])
const HOST_LOCAL = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i
// Fases sin partida en marcha: se pueden cambiar las fotos y las reservas de perfil aún son cortas.
const FASES_SIN_PARTIDA = [FASE.SALA, FASE.MENU, FASE.PREPARAR]
// Provisional (H25, hasta que Koldo decida): desde el móvil del anfitrión solo se SUBEN fotos de
// familia; verlas, cambiarlas y borrarlas queda en la página /familia del portátil. Con `true` vuelve lo anterior.
const MOVIL_GESTIONA_FAMILIA = false

function cargarVersion() {
  try {
    const { version, protocolo } = JSON.parse(readFileSync(join(raiz, 'release.json'), 'utf8'))
    if (!textoAcotado(version, 80) || !Number.isSafeInteger(protocolo) || protocolo < 1) {
      throw new Error('Versión o protocolo inválidos en release.json')
    }
    return { version, protocolo }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const { version, buzzi } = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8'))
  return { version, protocolo: buzzi?.protocolo ?? 1 }
}

export async function arrancar({
  puerto = Number(process.env.PORT ?? config.puerto),
  dirJuegos = join(buzzi, 'minijuegos'),
  dirDatos = directorioDatos(),
  intervaloPing = 2000,
  https: opcionesHttps = {},
  nan: opcionesNan = {},
  plazoSinUnirse = 15_000,
} = {}) {
  const salirDuranteInicio = () => process.exit(0)
  if (typeof process.send === 'function') {
    if (!process.connected) salirDuranteInicio()
    process.once('disconnect', salirDuranteInicio)
  }
  const directorio = resolve(dirJuegos)
  const registro = await cargarJuegos(directorio)
  const apps = await cargarApps(directorioApps)
  const version = cargarVersion()
  const checkpoint = cargarCheckpoint(dirDatos)
  const app = express()

  app.use((req, res, next) => {
    if (req.method === 'POST' && !originPermitido(req.headers.origin, req.headers.host)) return res.sendStatus(403)
    next()
  })

  montarAdmin(app, { dirDatos, version, obtenerEstado: () => estadoSupervisor, obtenerSala: () => salaActiva, obtenerHttps: () => seguro.estado, obtenerNan: () => { void nan.comprobar(); return nan.estado }, supervisor: () => enviarIPC({ tipo: 'estado-supervisor' }), enviar: { disponible: () => typeof process.send === 'function' && process.connected, rollback: () => enviarIPC({ tipo: 'rollback' }) } })
  montarAudio(app, { obtenerSala: () => salaActiva })
  for (const vista of ['host', 'play']) {
    app.get(`/${vista}`, (_req, res) => res.sendFile(join(cliente, vista, 'index.html')))
  }
  // Página para calibrar micro, sensores y cámara de cada móvil: no entra en ninguna sala.
  app.get('/play/prueba', (_req, res) => res.sendFile(join(cliente, 'play', 'prueba.html')))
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
  for (const [carpeta, forma] of [['fotos', /^[\w-]+\.jpg$/], ['audios', /^[\w-]+\.mp3$/]]) {
    app.get(`/apps/buzzi/data/:id/${carpeta}/:archivo`, (req, res) => {
      const { id, archivo } = req.params
      if (!ID_JUEGO.test(id) || !forma.test(archivo)) return res.sendStatus(404)
      res.sendFile(`${id}/${carpeta}/${archivo}`, { root: join(buzzi, 'data') }, error => {
        if (error && !res.headersSent) res.sendStatus(404)
      })
    })
  }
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
  app.get('/salud', (_req, res) => res.set('Cache-Control', 'no-store').json({ ok: true, ...version, checkpoint: !!checkpoint }))
  app.get('/version', (_req, res) => res.set('Cache-Control', 'no-store').json(version))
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
  const ipsLocales = ipsLan(networkInterfaces())
  const ipMandos = () => salaActiva?.ipElegida ?? ipsLocales[0] ?? '127.0.0.1'
  // Segunda puerta para los móviles, con candado: entrega las peticiones al mismo servidor.
  const seguro = crearHttps({
    dirDatos, dominio: config.https.dominio, ip: ipMandos,
    // Fuera de Windows el 443 pide permisos de administrador: en desarrollo se usa otro.
    puerto: Number(process.env.PUERTO_HTTPS ?? config.https.puerto),
    manejar: (req, res) => servidor.emit('request', req, res),
    manejarUpgrade: (req, socket, cabeza) => servidor.emit('upgrade', req, socket, cabeza),
    alCambiar: ({ estado, detalle }) => {
      console.log(`HTTPS: ${estado}${detalle ? ` (${detalle})` : ''}`)
      if (!salaActiva) return
      salaActiva.seguro = estado
      salaActiva.sesion.notificar()
    },
    ...opcionesHttps,
  })
  // Cada móvil pregunta aquí por dónde entrar. `id` demuestra que las dos puertas son este mismo servidor.
  const idServidor = randomUUID()
  app.get('/api/conexion', (_req, res) => res.set({ 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' })
    .json({ id: idServidor, http: `http://${ipMandos()}:${puerto}`, https: seguro.url }))
  // Origin y Host deben ser los nuestros: ni otra web ni un nombre ajeno que apunte al portátil.
  const cabecerasPermitidas = req => originPermitido(req.headers.origin, req.headers.host) &&
    (hostPermitido(req.headers.host, ipsLocales, puerto) || seguro.esSuya(req))
  const io = new Server(servidor, {
    maxHttpBufferSize: MAX_MENSAJE,
    allowRequest: (req, continuar) => {
      const conectadas = Object.values(io.engine.clients).map(cliente => cliente.remoteAddress)
      continuar(null, cabecerasPermitidas(req) && hayCupo(conectadas, req.socket.remoteAddress))
    },
  })
  io.engine.use((req, res, next) => {
    if (!cabecerasPermitidas(req)) {
      res.writeHead(403)
      return res.end()
    }
    next()
  })
  const esperasTransporte = new WeakMap()
  io.engine.on('connection', transporte => {
    const espera = setTimeout(() => transporte.close(), plazoSinUnirse)
    esperasTransporte.set(transporte, espera)
    transporte.once('close', () => clearTimeout(espera))
  })
  // La escucha dual admite tanto el localhost IPv6 como las conexiones IPv4 de la LAN.
  servidor.listen(puerto)
  await once(servidor, 'listening')
  puerto = servidor.address().port

  const salas = new Salas({ plataforma: config.plataforma, ips: ipsLocales, puerto })
  const fotos = crearFotos({ dirDatos, perfiles: salas.perfiles })
  app.get('/fotos/:perfilId.jpg', (req, res) => {
    res.set({ 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff' })
    // Los mandos suben fotos por Socket.IO, pero solo la tele del portátil puede leerlas.
    if (!puedeSerTele(req.socket.remoteAddress) || !HOST_LOCAL.test(req.headers.host)) return res.sendStatus(404)
    const foto = fotos.leerFoto(req.params.perfilId)
    if (!foto) return res.sendStatus(404)
    res.type('jpeg').send(foto)
  })
  const familia = crearFamilia({ dirDatos, perfiles: salas.perfiles })
  // Las fotos de familia no se tocan con una partida en marcha: el tablero o la ronda las están usando.
  const familiaEditable = () => !salaActiva || FASES_SIN_PARTIDA.includes(salaActiva.sesion.fase)
  const familiaCambiada = () => {
    salaActiva?.sesion.refrescarFamilia()
    salaActiva?.sesion.notificar()
  }
  montarFamilia(app, { familia, editable: familiaEditable, cambiada: familiaCambiada })
  let salaActiva
  let seguroAnterior
  let faseAnterior
  let actualizacionLista
  let bloqueoActualizacion
  let comprobandoActivacion = process.env.BUZZI_COMPROBANDO_ACTIVACION === '1' && typeof process.send === 'function'
  let estadoSupervisor
  const accionesBloqueadas = () => comprobandoActivacion || !!bloqueoActualizacion
  const enviarIPC = mensaje => {
    if (typeof process.send === 'function' && process.connected) process.send(mensaje, () => {})
  }
  const guardar = () => salaActiva && guardarCheckpoint(dirDatos, salaActiva)

  function estadoSeguro(fase) {
    return !salaActiva || fase === FASE.MENU || fase === FASE.RESULTADOS
  }

  function comprobarFase() {
    const fase = salaActiva?.sesion.fase
    const seguro = estadoSeguro(fase)
    if (fase && !FASES_SIN_PARTIDA.includes(fase)) salas.marcarJugando(salaActiva)
    if (seguro && fase !== faseAnterior) guardar()
    faseAnterior = fase
    if (seguro !== seguroAnterior) enviarIPC({ tipo: 'seguro', seguro })
    seguroAnterior = seguro
  }

  function cancelarActualizacion() {
    if (!bloqueoActualizacion) return
    clearTimeout(bloqueoActualizacion)
    bloqueoActualizacion = undefined
    salaActiva?.host?.emit(EV.HOST_MEJORANDO, { activo: false })
  }

  function recibirIPC(mensaje) {
    const intento = mensaje?.intento
    const correlacion = Number.isSafeInteger(intento) && intento >= 0 ? { intento } : {}
    switch (mensaje?.tipo) {
      case 'salir':
        void salirIPC()
        break
      case 'checkpoint':
        if (!salaActiva || guardar()) enviarIPC({ tipo: 'checkpoint-ok', ...correlacion })
        break
      case 'actualizacion-lista':
        if (!textoAcotado(mensaje.version, 80)) return
        actualizacionLista = { version: mensaje.version }
        salaActiva?.host?.emit(EV.HOST_ACTUALIZACION_LISTA, actualizacionLista)
        break
      case 'mejorando':
        if (!estadoSeguro(salaActiva?.sesion.fase) || bloqueoActualizacion) return
        // Confirma el punto seguro solo tras reservarlo para que no empiece otra partida.
        bloqueoActualizacion = setTimeout(cancelarActualizacion, 15_000).unref()
        salaActiva?.host?.emit(EV.HOST_MEJORANDO, { activo: true })
        enviarIPC({ tipo: 'mejorando-ok', ...correlacion })
        break
      case 'cancelar-actualizacion':
        cancelarActualizacion()
        break
      case 'activacion-confirmada':
        comprobandoActivacion = false
        break
      case 'estado-supervisor': {
        const { actual, anterior, preparada, seguro, proximaConsultaMs } = mensaje
        estadoSupervisor = { actual, anterior, preparada, seguro, proximaConsultaMs }
        break
      }
    }
  }

  function preparar(sala) {
    sala.seguro = seguro.estado.estado
    for (const jugador of sala.jugadores) jugador.foto = fotos.fotoPerfil(jugador.id)
    sala.mandos = new Map()
    const medidores = new Map()
    const avisos = new Map()
    sala.latencia = jugadorId => medidores.get(jugadorId)?.resumen() ?? null
    sala.medirLatencia = (jugadorId, socket) => {
      const inicio = performance.now()
      socket.timeout(1500).emit(EV.PING, {}, error => {
        if (error || sala.mandos.get(jugadorId) !== socket) return
        const ahora = performance.now()
        if (!medidores.has(jugadorId)) medidores.set(jugadorId, crearMedidor())
        const medidor = medidores.get(jugadorId)
        medidor.registrar(ahora - inicio)
        if (medidor.resumen()?.p95 > 60 && ahora - (avisos.get(jugadorId) ?? -Infinity) >= 60000) {
          console.warn(`Latencia elevada para ${jugadorId}: p95 ${medidor.resumen().p95.toFixed(1)} ms`)
          avisos.set(jugadorId, ahora)
        }
      })
    }
    sala.reiniciarLatencia = jugadorId => {
      medidores.delete(jugadorId)
      avisos.delete(jugadorId)
    }
    const publicar = () => {
      comprobarFase()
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
      sala.reiniciarLatencia(perfilId)
      mando?.emit(EV.JUGADOR_EVENTO, { tipo: 'perfil-liberado' })
      guardar()
      return true
    }
    sala.sesion = new Sesion({
      sala, apps, registro, partidaRapida: config.partidaRapida, publicar, liberar, guardar, dirDatos, familia,
      perfilesOcupados: () => salas.reservasVigentes(sala),
      eventoHost: (tipo, datos) => {
        if (tipo === EV.DIBUJO_TRAZOS) {
          // Publicar un trazo es una decisión explícita del juego; nunca un eco del móvil.
          const trazos = normalizarLoteTrazos(datos?.trazos)
          if (!trazos || sala.sesion.fase !== FASE.JUGANDO) return
          sala.host?.emit(EV.HOST_EVENTO, { tipo, datos: { ronda: sala.sesion.ronda, trazos } })
        } else sala.host?.emit(EV.HOST_EVENTO, { tipo, datos })
      },
      eventoJugador: (id, tipo, datos) => sala.mandos.get(id)?.emit(EV.JUGADOR_EVENTO, { tipo, datos }),
    })
    return sala
  }

  if (checkpoint) {
    salaActiva = preparar(recuperarSala(salas, checkpoint))
    // Un checkpoint antiguo no trae `copa` ni `presentador`: la noche sigue sin esa memoria.
    salaActiva.sesion.restaurarMemoria(checkpoint)
    // Sin mandos recuperables, la sala conserva el QR visible para volver a entrar.
    if (salaActiva.jugadores.length) salaActiva.sesion.fase = FASE.MENU
    faseAnterior = salaActiva.sesion.fase
  }
  if (typeof process.send === 'function') {
    process.off('disconnect', salirDuranteInicio)
    process.on('message', recibirIPC)
    process.on('disconnect', salirIPC)
  }
  comprobarFase()

  let cerrando
  const frenoSalas = frenarFallos()
  io.on('connection', socket => {
    clearTimeout(esperasTransporte.get(socket.conn))
    let sala
    let jugadorId
    let rondaAnterior
    let ultimaSecuencia
    const permiteAccion = limitarAcciones()
    const permiteDibujo = limitarAcciones(24)
    const permiteUnion = limitarAcciones(5, 10_000)
    const permiteReaccion = limitarAcciones(1, INTERVALO_REACCION)
    // Un tablero de Quién es quién pide de golpe sus 24 caras.
    const permiteFotoFamilia = limitarAcciones(60)
    // Una conexión reemplazada deja de tener autoridad antes de que llegue su disconnect.
    const esTele = () => sala?.host === socket
    const esMando = () => sala?.mandos.get(jugadorId) === socket
    const responder = (ack, datos) => { if (typeof ack === 'function') ack(datos) }
    let esperaUnion
    function esperarUnion() {
      clearTimeout(esperaUnion)
      esperaUnion = setTimeout(() => {
        if (!esTele() && !esMando()) socket.disconnect(true)
      }, plazoSinUnirse)
    }
    esperarUnion()
    socket.emit(EV.PROTOCOLO, { protocolo: version.protocolo, version: version.version })

    function aceptarAccion(datos, t) {
      if (!permiteAccion(t)) return false
      const ronda = sala.sesion.ronda
      if (datos.ronda !== undefined && datos.ronda !== ronda) return false
      if (ronda !== rondaAnterior) {
        rondaAnterior = ronda
        ultimaSecuencia = undefined
      }
      if (datos.seq !== undefined) {
        if (ultimaSecuencia !== undefined && datos.seq <= ultimaSecuencia) return false
        ultimaSecuencia = datos.seq
      }
      if (esMando()) salas.registrarUso(sala, jugadorId)
      return true
    }

    function desvincular(liberar = false) {
      if (esTele()) sala.host = null
      if (esMando()) {
        sala.mandos.delete(jugadorId)
        // Salas elige al siguiente anfitrión conectado antes de publicar el cambio.
        if (liberar) {
          salas.liberar(sala, jugadorId)
          sala.reiniciarLatencia(jugadorId)
        }
        else salas.desconectar(sala, jugadorId)
        if (!cerrando) {
          guardar()
          sala.sesion.cambioJugadores()
        }
      }
      sala = undefined
      jugadorId = undefined
      rondaAnterior = undefined
      ultimaSecuencia = undefined
    }

    socket.on(EV.HOST_CREAR_SALA, (datos, ack) => {
      if (typeof datos === 'function') [datos, ack] = [{}, datos]
      if (!esRegistro(datos) || (datos.sala !== undefined && !textoAcotado(datos.sala, 16)) ||
          (datos.tokenTele !== undefined && !textoAcotado(datos.tokenTele, 64))) return
      if (esMando() || !puedeSerTele(socket.handshake.address, datos.tokenTele, salaActiva?.tokenTele)) {
        return responder(ack, { ok: false })
      }
      if (!salaActiva) {
        salaActiva = preparar(salas.crear())
        guardar()
      }
      const destino = salaActiva
      if (sala !== destino) desvincular()
      sala = destino
      const anterior = sala.host
      sala.host = socket
      clearTimeout(esperaUnion)
      // Conserva una sola tele activa: el socket reemplazado ya no puede mandar.
      if (anterior && anterior !== socket) anterior.disconnect(true)
      const { codigo, urls, ips, ipElegida, tokenTele } = sala
      responder(ack, { ok: true, sala: codigo, urls, ips, ipElegida, tokenTele })
      if (actualizacionLista) socket.emit(EV.HOST_ACTUALIZACION_LISTA, actualizacionLista)
      if (bloqueoActualizacion) socket.emit(EV.HOST_MEJORANDO, { activo: true })
      sala.sesion.notificar()
    })

    socket.on(EV.HOST_ELEGIR_IP, (datos, ack) => {
      if (!esRegistro(datos) || !textoAcotado(datos.ip, 45)) return
      const anterior = sala?.ipElegida
      if (!esTele() || !aceptarAccion({}, performance.now()) || !salas.elegirIp(sala, datos.ip)) {
        return responder(ack, { ok: false })
      }
      if (sala.ipElegida !== anterior) {
        guardar()
        void seguro.revisar()
      }
      responder(ack, { ok: true, urls: sala.urls })
      sala.sesion.notificar()
    })

    // Quien falla muchos códigos de sala desde una misma IP espera un rato, cambie o no de socket.
    const ip = socket.handshake.address
    const frenada = ack => {
      if (!frenoSalas.frenada(ip, performance.now())) return false
      responder(ack, { ok: false, error: 'demasiados-intentos' })
      return true
    }
    socket.on(EV.JUGADOR_PERFILES, (datos, ack) => {
      if (!esRegistro(datos) || !textoAcotado(datos.sala, 16) || frenada(ack)) return
      const tarjetas = salas.tarjetas(datos.sala)
      if (!tarjetas.ok) frenoSalas.fallo(ip, performance.now())
      responder(ack, tarjetas)
    })
    socket.on(EV.JUGADOR_SALIR, datos => {
      if (esMando() && esRegistro(datos) && Object.keys(datos).length === 0) {
        desvincular(true)
        esperarUnion()
      }
    })

    socket.on(EV.JUGADOR_UNIRSE, (datos, ack) => {
      if (!permiteUnion(performance.now())) return responder(ack, { ok: false, error: 'Espera un momento' })
      if (!esRegistro(datos) || !textoAcotado(datos.sala, 16) || !textoAcotado(datos.perfilId, 64) ||
          (datos.tokenDispositivo !== undefined && !textoAcotado(datos.tokenDispositivo, 64))) return
      if (esTele()) return responder(ack, { ok: false, error: 'sala-no-existe' })
      if (frenada(ack)) return
      const destino = salas.buscar(datos.sala)
      if (!destino) {
        frenoSalas.fallo(ip, performance.now())
        return responder(ack, { ok: false, error: 'sala-no-existe' })
      }
      if (esMando() && (destino !== sala || datos.perfilId !== jugadorId)) {
        return responder(ack, { ok: false, error: 'perfil-ocupado' })
      }
      const resultado = salas.unirse(datos)
      if (!resultado.ok) return responder(ack, resultado)
      if (sala !== resultado.sala || jugadorId !== resultado.jugadorId) desvincular()
      sala = resultado.sala
      jugadorId = resultado.jugadorId
      sala.jugadores.find(({ id }) => id === jugadorId).foto = fotos.fotoPerfil(jugadorId)
      if (!datos.tokenDispositivo) sala.reiniciarLatencia(jugadorId)
      const anterior = sala.mandos.get(jugadorId)
      sala.mandos.set(jugadorId, socket)
      clearTimeout(esperaUnion)
      // Al cerrar la conexión vieja no se marca al jugador como desconectado.
      if (anterior && anterior !== socket) anterior.disconnect(true)
      if (anterior !== socket) guardar()
      responder(ack, { ok: true, tokenDispositivo: resultado.tokenDispositivo })
      sala.sesion.cambioJugadores()
    })

    socket.on(EV.JUGADOR_FOTO, (datos, ack) => {
      if (!esMando()) return responder(ack, { ok: false, error: 'no-autorizado' })
      if (!esRegistro(datos)) return responder(ack, { ok: false, error: 'foto-invalida' })
      if (!permiteAccion(performance.now())) return responder(ack, { ok: false, error: 'foto-frecuencia' })
      const resultado = fotos.guardarFoto(jugadorId, datos.datos)
      if (!resultado.ok) return responder(ack, resultado)
      sala.jugadores.find(({ id }) => id === jugadorId).foto = resultado.foto
      salas.registrarUso(sala, jugadorId)
      responder(ack, resultado)
      sala.sesion.notificar()
    })

    // El móvil no puede abrir /fotos (solo la tele): aquí recibe la de su propio perfil y ninguna otra.
    socket.on(EV.JUGADOR_MI_FOTO, ack => {
      if (!esMando() || !permiteAccion(performance.now())) return responder(ack, { ok: false })
      const datos = fotos.leerFoto(jugadorId)
      responder(ack, datos ? { ok: true, datos } : { ok: false })
    })

    socket.on(EV.ANFITRION_BORRAR_FOTO, (datos, ack) => {
      if (!esTele() && !(esMando() && jugadorId === sala.anfitrionId)) {
        return responder(ack, { ok: false, error: 'no-autorizado' })
      }
      if (!esRegistro(datos)) return responder(ack, { ok: false, error: 'foto-invalida' })
      if (!permiteAccion(performance.now())) return responder(ack, { ok: false, error: 'foto-frecuencia' })
      const resultado = fotos.borrarFoto(datos.perfilId)
      responder(ack, resultado)
      if (!resultado.ok) return
      const jugador = sala.jugadores.find(({ id }) => id === datos.perfilId)
      if (jugador?.foto) {
        jugador.foto = null
        sala.sesion.notificar()
      }
    })

    // Fotos de familia: el anfitrión las sube desde su móvil; verlas todas, cambiarlas y borrarlas es
    // cosa de la tele (y de la página /familia). Los mandos solo ven las de su tablero.
    const subeFamilia = () => esTele() || (esMando() && jugadorId === sala.anfitrionId)
    const gestionaFamilia = () => esTele() || (MOVIL_GESTIONA_FAMILIA && subeFamilia())
    function cambiarFamilia(datos, ack, operacion, permitido = gestionaFamilia) {
      if (!permitido()) return responder(ack, { ok: false, error: 'no-autorizado' })
      if (!esRegistro(datos)) return responder(ack, { ok: false, error: 'foto-invalida' })
      if (!permiteAccion(performance.now())) return responder(ack, { ok: false, error: 'foto-frecuencia' })
      if (!familiaEditable()) return responder(ack, { ok: false, error: 'en-partida' })
      const resultado = operacion(datos)
      responder(ack, resultado)
      if (resultado.ok) familiaCambiada()
    }
    socket.on(EV.FAMILIA_LISTA, (_datos, ack) => {
      if (!subeFamilia()) return responder(ack, { ok: false, error: 'no-autorizado' })
      const resumen = familia.resumen()
      if (gestionaFamilia()) return responder(ack, { ok: true, ...resumen })
      // Al móvil del anfitrión solo le hace falta lo justo para subir: cuántas hay y de quién puede ser un bebé.
      responder(ack, { ok: true, soloSubir: true, fotos: [], total: resumen.fotos.length, max: resumen.max, perfiles: resumen.perfiles })
    })
    socket.on(EV.FAMILIA_GUARDAR, (datos, ack) => cambiarFamilia(datos, ack, entrada => familia.guardar(entrada), subeFamilia))
    socket.on(EV.FAMILIA_EDITAR, (datos, ack) => cambiarFamilia(datos, ack, ({ id, ...ficha }) => familia.editar(id, ficha)))
    socket.on(EV.FAMILIA_BORRAR, (datos, ack) => cambiarFamilia(datos, ack, entrada =>
      Object.keys(entrada).length === 1 ? familia.borrar(entrada.id) : { ok: false, error: 'foto-invalida' }))
    socket.on(EV.FAMILIA_FOTO, (datos, ack) => {
      if (!esTele() && !esMando()) return responder(ack, { ok: false, error: 'no-autorizado' })
      // Solo las caras del tablero que este jugador tiene delante ahora; fuera de esa partida, ninguna.
      const enUso = sala.sesion.juego?.fotosFamilia?.(jugadorId) ?? []
      const foto = esRegistro(datos) && permiteFotoFamilia(performance.now()) && enUso.includes(datos.id)
        ? familia.leer(datos.id) : null
      responder(ack, foto ? { ok: true, datos: foto } : { ok: false, error: 'foto-invalida' })
    })

    socket.on(EV.HOST_ACCION, datos => {
      const t = performance.now()
      if (!accionesBloqueadas() && esTele() && validaAccion(datos) && aceptarAccion(datos, t)) {
        sala.sesion.accion(datos.accion, datos.datos)
      }
    })
    socket.on(EV.ANFITRION_ACCION, datos => {
      const t = performance.now()
      if (!accionesBloqueadas() && esMando() && jugadorId === sala.anfitrionId && validaAccion(datos) && aceptarAccion(datos, t)) {
        sala.sesion.accion(datos.accion, datos.datos)
      }
    })
    socket.on(EV.JUGADOR_ENTENDIDO, datos => {
      const t = performance.now()
      if (esMando() && esRegistro(datos) && admiteOrden(datos) && aceptarAccion(datos, t)) {
        sala.sesion.entendido(jugadorId)
      }
    })
    socket.on(EV.JUGADOR_INPUT, datos => {
      const t = performance.now()
      if (!esMando()) return
      const accion = normalizarAccion(datos)
      if (accion && admiteOrden(datos) && aceptarAccion(datos, t)) {
        sala.sesion.input(jugadorId, accion, t)
      }
    })
    // Reacciones de quien espera (jugadores y espectadores): solo adornan la tele, no tocan la partida.
    socket.on(EV.JUGADOR_REACCION, datos => {
      if (!esMando() || !validaReaccion(datos) || !permiteReaccion(performance.now())) return
      sala.host?.emit(EV.HOST_EVENTO, { tipo: EV.REACCION, datos: { jugadorId, emoji: datos.emoji } })
    })
    socket.on(EV.DIBUJO_TRAZOS, datos => {
      if (!esMando() || accionesBloqueadas() || datos?.ronda !== sala.sesion.ronda) return
      const envio = normalizarEnvioDibujo(datos)
      const t = performance.now()
      if (envio && permiteDibujo(t) && aceptarAccion(envio, t)) {
        sala.sesion.trazos(jugadorId, envio.trazos, t, envio.ronda)
      }
    })
    socket.on('disconnect', () => {
      clearTimeout(esperaUnion)
      desvincular()
    })
  })

  // En segundo plano: el juego no espera al certificado ni a Internet.
  void seguro.revisar()

  // El mismo reloj del servidor hace avanzar las cortinillas y los minijuegos.
  // Frases de la IA para el presentador: se piden de fondo mientras se juega y, si llegan, se usan.
  const nan = crearNan({ ...config.nan, dirDatos, ...opcionesNan })
  void nan.comprobar()
  const intervaloNan = setInterval(async () => {
    const sesion = salaActiva?.sesion
    if (sesion?.fase !== FASE.JUGANDO) return
    const nombre = sesion.estadoHost().juego?.meta?.nombre ?? sesion.app?.manifest.nombre
    const frases = await nan.frases(sesion.presentador.contexto(), nombre)
    // La partida ha podido acabar mientras contestaba.
    if (salaActiva?.sesion === sesion) for (const frase of frases) sesion.presentador.aportar(frase)
  }, 10_000)
  intervaloNan.unref()
  const intervalo = setInterval(() => {
    salaActiva?.sesion.tick()
  }, 100)

  const ping = setInterval(() => {
    if (!salaActiva) return
    for (const [jugadorId, socket] of salaActiva.mandos) salaActiva.medirLatencia(jugadorId, socket)
  }, intervaloPing)

  for (const ip of salas.ips) {
    console.log(`Tele: http://localhost:${puerto}/host · Mandos: http://${ip}:${puerto}/play`)
  }

  function salirIPC() {
    guardar()
    return cerrar().then(() => process.exit(0), () => process.exit(1))
  }

  function cerrar() {
    if (!cerrando) {
      clearInterval(intervalo)
      clearInterval(intervaloNan)
      clearInterval(ping)
      process.off('message', recibirIPC)
      process.off('disconnect', salirIPC)
      cancelarActualizacion()
      cerrando = Promise.resolve().then(async () => {
        try {
          salaActiva?.sesion.cerrar()
        } finally {
          await Promise.all([io.close(), seguro.cerrar()])
        }
      })
    }
    return cerrando
  }

  return {
    servidor,
    puerto,
    get estadoSupervisor() { return estadoSupervisor },
    seguro,
    solicitarEstadoSupervisor: () => enviarIPC({ tipo: 'estado-supervisor' }),
    latencia: id => salaActiva?.latencia(id) ?? null,
    cerrar,
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await arrancar()
}
