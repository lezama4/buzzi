import { once } from 'node:events'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'

const { version, protocolo } = JSON.parse(readFileSync('release.json', 'utf8'))
const { migrar } = JSON.parse(readFileSync('ajustes.json', 'utf8'))
const datos = process.env.BUZZI_DATOS
const archivoSesion = join(datos, 'sesion.json')
const checkpoint = existsSync(archivoSesion) && !migrar

let seguro = false
let bloqueado = false
let ignorarCheckpoint = false
let perderPuntoAlConfirmar = false
const estado = { disponible: null, peticiones: 0, avisos: 0, supervisor: null }

if (migrar) {
  writeFileSync(join(datos, 'perfil.json'), '{"puntos":0}')
  writeFileSync(join(datos, 'migrado.json'), '{}')
}

const enviar = mensaje => process.send?.(mensaje)
function puntoSeguro(valor) {
  seguro = valor
  enviar({ tipo: 'seguro', seguro })
}

process.on('message', mensaje => {
  switch (mensaje.tipo) {
    case 'salir':
      servidor.close(() => process.exit(0))
      break
    case 'actualizacion-lista':
      estado.disponible = mensaje.version
      break
    case 'checkpoint':
      estado.peticiones++
      if (ignorarCheckpoint) {
        ignorarCheckpoint = false
        break
      }
      if (perderPuntoAlConfirmar) {
        perderPuntoAlConfirmar = false
        puntoSeguro(false)
      }
      writeFileSync(archivoSesion, JSON.stringify({ formato: 1, actualizado: Date.now() }))
      enviar({ tipo: 'checkpoint-ok', intento: mensaje.intento })
      break
    case 'mejorando':
      estado.avisos++
      if (!seguro) break
      bloqueado = true
      enviar({ tipo: 'mejorando-ok', intento: mensaje.intento })
      break
    case 'cancelar-actualizacion':
      bloqueado = false
      break
    case 'estado-supervisor':
      estado.supervisor = mensaje
      break
  }
})

const servidor = createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json')
  if (req.url === '/salud') {
    res.end(JSON.stringify({ ok: true, version, protocolo, checkpoint }))
    return
  }
  if (req.url !== '/prueba') {
    res.statusCode = 404
    res.end('{}')
    return
  }
  if (req.method === 'POST') {
    const partes = []
    for await (const parte of req) partes.push(parte)
    const cambios = JSON.parse(Buffer.concat(partes).toString('utf8'))
    if (typeof cambios.seguro === 'boolean' && !bloqueado) puntoSeguro(cambios.seguro)
    if (cambios.ignorarCheckpoint) ignorarCheckpoint = true
    if (cambios.perderPuntoAlConfirmar) perderPuntoAlConfirmar = true
    if (cambios.rollback) enviar({ tipo: 'rollback' })
    if (cambios.caer) res.once('finish', () => process.exit(1))
  }
  res.end(JSON.stringify({ ...estado, seguro, bloqueado, pid: process.pid }))
})

servidor.listen(Number(process.env.PORT), '127.0.0.1')
await once(servidor, 'listening')
puntoSeguro(false)
enviar({ tipo: 'estado-supervisor' })
