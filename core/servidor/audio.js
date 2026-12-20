import express from 'express'
import { randomBytes } from 'node:crypto'
import { coincideToken, textoAcotado } from './seguridad.js'

// Clips de voz de los minijuegos con micrófono. Viven SOLO en memoria, ligados a la
// partida en curso; nunca se escriben en disco ni en los registros.
export const MAX_AUDIO = 400 * 1024
const MAX_CLIPS = 12
// Un turno de micrófono es un clip cada varios segundos: diez subidas en diez segundos ya es un mando loco.
const MAX_SUBIDAS = 10
const VENTANA_SUBIDAS = 10_000

// Formatos que reproduce Chrome de escritorio (la tele). Todo lo demás (AMR, 3GP...) se rechaza.
const TIPOS = new Set([
  'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/mpeg', 'audio/mp3',
  'audio/wav', 'audio/x-wav', 'audio/wave',
])

export const tipoBase = cabecera => String(cabecera ?? '').split(';')[0].trim().toLowerCase()
export const tipoPermitido = cabecera => TIPOS.has(tipoBase(cabecera))

// Comprueba la firma del archivo para no servir a la tele algo que no sea audio.
export function pareceAudio(datos) {
  if (!Buffer.isBuffer(datos) || datos.length < 12) return false
  const inicio = datos.subarray(0, 4).toString('latin1')
  return inicio === 'RIFF' || inicio === 'OggS' || datos.subarray(4, 8).toString('latin1') === 'ftyp' ||
    datos.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) ||
    datos.subarray(0, 3).toString('latin1') === 'ID3' || (datos[0] === 0xff && (datos[1] & 0xe0) === 0xe0)
}

export function crearAudio() {
  const clips = new Map()
  return {
    // Un jugador solo tiene un clip a la vez: el nuevo sustituye al anterior.
    guardar(jugadorId, datos, tipo) {
      this.borrarDe(jugadorId)
      while (clips.size >= MAX_CLIPS) clips.delete(clips.keys().next().value)
      const clip = { id: randomBytes(16).toString('hex'), jugadorId, tipo: tipoBase(tipo), bytes: datos.length }
      clips.set(clip.id, { ...clip, datos })
      return clip
    },
    obtener: id => clips.get(id),
    borrar: id => clips.delete(id),
    borrarDe(jugadorId) {
      for (const [id, clip] of clips) if (clip.jugadorId === jugadorId) clips.delete(id)
    },
    limpiar: () => clips.clear(),
    get cantidad() { return clips.size },
  }
}

// POST /api/audio (mando -> servidor) y GET /api/audio/:id (tele). Ver docs en AGENTS.md: el servidor
// manda, así que la identidad se comprueba con el token de dispositivo que dio JUGADOR_UNIRSE.
export function montarAudio(app, { obtenerSala, ahora = () => performance.now() }) {
  // Momentos de las últimas subidas de cada jugador (solo perfiles identificados: como mucho cinco claves).
  const subidas = new Map()
  const identificar = (req, res, next) => {
    const sala = obtenerSala()
    const codigo = req.get('x-sala')
    const jugadorId = req.get('x-jugador')
    const token = req.get('x-token')
    if (!sala || !textoAcotado(codigo, 16) || !textoAcotado(jugadorId, 64) || !textoAcotado(token, 64)) {
      return res.sendStatus(401)
    }
    const dispositivo = sala.dispositivos.get(jugadorId)
    if (sala.codigo !== codigo.toUpperCase() || !dispositivo || !coincideToken(token, dispositivo.token) ||
        !sala.mandos.has(jugadorId)) return res.sendStatus(403)
    req.sala = sala
    req.jugadorId = jugadorId
    next()
  }
  // Todo lo que sigue se decide con las cabeceras: el cuerpo (hasta 400 KB) solo se lee si va a servir.
  const frenar = (req, res, next) => {
    const t = ahora()
    const recientes = (subidas.get(req.jugadorId) ?? []).filter(antes => t - antes < VENTANA_SUBIDAS)
    subidas.set(req.jugadorId, recientes)
    if (recientes.length >= MAX_SUBIDAS) return res.sendStatus(429)
    recientes.push(t)
    next()
  }
  // Solo se acepta mientras el minijuego pide audio a este jugador.
  const turno = (req, res, next) => {
    if (!req.sala.sesion.aceptaAudio(req.jugadorId)) return res.sendStatus(409)
    next()
  }
  const comprobarTipo = (req, res, next) => {
    if (!tipoPermitido(req.get('content-type'))) return res.sendStatus(415)
    if (Number(req.get('content-length')) > MAX_AUDIO) return res.sendStatus(413)
    next()
  }
  const subida = express.raw({ type: () => true, limit: MAX_AUDIO })
  app.post('/api/audio', identificar, frenar, turno, comprobarTipo, subida, (req, res) => {
    const { sala, jugadorId } = req
    if (!Buffer.isBuffer(req.body) || !req.body.length) return res.sendStatus(400)
    if (!pareceAudio(req.body)) return res.sendStatus(415)
    // El turno pudo acabar mientras llegaba el cuerpo: se vuelve a preguntar.
    if (!sala.sesion.aceptaAudio(jugadorId)) return res.sendStatus(409)
    const clip = sala.sesion.audio.guardar(jugadorId, req.body, req.get('content-type'))
    sala.sesion.recibirAudio(jugadorId, clip)
    res.json({ ok: true })
  }, (error, _req, res, _next) => res.sendStatus(error?.status === 413 ? 413 : 400))

  app.get('/api/audio/:id', (req, res) => {
    const clip = /^[a-f0-9]{32}$/.test(req.params.id) ? obtenerSala()?.sesion.audio.obtener(req.params.id) : null
    if (!clip) return res.sendStatus(404)
    res.set({ 'Content-Type': clip.tipo, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
    res.send(clip.datos)
  })
}
