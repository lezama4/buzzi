import { randomBytes } from 'node:crypto'
import { closeSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync,
  renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { directorioDatos } from './datos.js'

export const MAX_FOTO = 60 * 1024
const MAX_LADO = 256
const INTERVALO_FOTO = 5000
const PREFIJO_JPEG = 'data:image/jpeg;base64,'
const ID_PERFIL = /^[a-z0-9][a-z0-9_-]{0,63}$/

const fallo = error => ({ ok: false, error })
const urlFoto = (id, version) => `/fotos/${id}.jpg?v=${Math.trunc(version)}`

export function convertir(datos) {
  if (Buffer.isBuffer(datos)) return datos
  if (datos instanceof ArrayBuffer) return Buffer.from(datos)
  if (typeof datos !== 'string' || !datos.startsWith(PREFIJO_JPEG)) return null
  const base64 = datos.slice(PREFIJO_JPEG.length)
  if (base64.length > Math.ceil(MAX_FOTO / 3) * 4) return fallo('foto-demasiado-grande')
  if (base64.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return null
  return Buffer.from(base64, 'base64')
}

export function jpegAcotado(datos) {
  const fin = datos.length - 2
  if (fin < 4 || datos[0] !== 0xff || datos[1] !== 0xd8 || datos[2] !== 0xff ||
      datos[fin] !== 0xff || datos[fin + 1] !== 0xd9) return false

  // Lee solo los segmentos anteriores a los píxeles para acotar la imagen antes de servirla.
  let posicion = 2
  let tieneDimensiones = false
  while (posicion + 4 <= fin) {
    if (datos[posicion++] !== 0xff) return false
    while (posicion < fin && datos[posicion] === 0xff) posicion++
    const marcador = datos[posicion++]
    if (posicion + 2 > fin || marcador < 0xc0 || marcador === 0xff ||
        (marcador >= 0xd0 && marcador <= 0xd9)) return false
    const longitud = datos.readUInt16BE(posicion)
    if (longitud < 2 || posicion + longitud > fin) return false

    if (marcador === 0xc0 || marcador === 0xc1 || marcador === 0xc2) {
      if (tieneDimensiones || longitud < 11 || datos[posicion + 2] !== 8) return false
      const alto = datos.readUInt16BE(posicion + 3)
      const ancho = datos.readUInt16BE(posicion + 5)
      const componentes = datos[posicion + 7]
      if (ancho !== alto || ancho < 1 || ancho > MAX_LADO ||
          ![1, 3].includes(componentes) || longitud !== 8 + 3 * componentes) return false
      tieneDimensiones = true
    }
    if (marcador === 0xda) return tieneDimensiones && longitud >= 8 && posicion + longitud < fin
    posicion += longitud
  }
  return false
}

export function escribirFoto(ruta, datos) {
  const temporal = `${ruta}.${randomBytes(8).toString('hex')}.tmp`
  const descriptor = openSync(temporal, 'wx', 0o600)
  let version
  try {
    try {
      writeFileSync(descriptor, datos)
      fsyncSync(descriptor)
      version = fstatSync(descriptor).mtimeMs
    } finally {
      closeSync(descriptor)
    }
    renameSync(temporal, ruta)
    return version
  } catch (error) {
    try { unlinkSync(temporal) } catch { /* La foto anterior queda intacta. */ }
    throw error
  }
}

export function crearFotos({ dirDatos = directorioDatos(), perfiles, ahora = () => performance.now() }) {
  const carpeta = join(dirDatos, 'fotos')
  const ultimas = new Map()

  function rutaFoto(id) {
    if (typeof id !== 'string' || !ID_PERFIL.test(id) || !perfiles.has(id)) return null
    return join(carpeta, `${id}.jpg`)
  }

  function infoFoto(id) {
    const ruta = rutaFoto(id)
    if (!ruta) return null
    try {
      const info = lstatSync(ruta)
      if (info.isFile() && info.size > 0 && info.size <= MAX_FOTO) return { ruta, version: info.mtimeMs }
    } catch { /* El perfil sigue usando su emoji si la foto no está disponible. */ }
    return null
  }

  function fotoPerfil(id) {
    const info = infoFoto(id)
    return info ? urlFoto(id, info.version) : null
  }

  function leerFoto(id) {
    const info = infoFoto(id)
    if (!info) return null
    try {
      const datos = readFileSync(info.ruta)
      if (datos.length <= MAX_FOTO && jpegAcotado(datos)) return datos
    } catch { /* Una foto ilegible nunca se sirve. */ }
    return null
  }

  function guardarFoto(id, entrada) {
    const ruta = rutaFoto(id)
    if (!ruta) return fallo('foto-invalida')
    const datos = convertir(entrada)
    if (datos?.error) return datos
    if (!datos) return fallo('foto-invalida')
    if (datos.length > MAX_FOTO) return fallo('foto-demasiado-grande')
    if (!jpegAcotado(datos)) return fallo('foto-invalida')
    const t = ahora()
    if (t - (ultimas.get(id) ?? -Infinity) < INTERVALO_FOTO) return fallo('foto-frecuencia')
    try {
      mkdirSync(carpeta, { recursive: true, mode: 0o700 })
      const version = escribirFoto(ruta, datos)
      ultimas.set(id, t)
      return { ok: true, foto: urlFoto(id, version) }
    } catch {
      return fallo('foto-no-guardada')
    }
  }

  function borrarFoto(id) {
    const ruta = rutaFoto(id)
    if (!ruta) return fallo('foto-invalida')
    try {
      unlinkSync(ruta)
    } catch (error) {
      if (error.code !== 'ENOENT') return fallo('foto-no-guardada')
    }
    return { ok: true }
  }

  return { fotoPerfil, leerFoto, guardarFoto, borrarFoto }
}
