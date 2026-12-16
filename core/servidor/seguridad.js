import { randomBytes, timingSafeEqual } from 'node:crypto'
import { ACCION } from '../compartido/eventos.js'

export const MAX_MENSAJE = 64 * 1024
export const MAX_CONEXIONES = 10
export const VIGENCIA_TOKEN = 7 * 24 * 60 * 60 * 1000

export const nuevoToken = () => randomBytes(16).toString('hex')
export const esToken = valor => typeof valor === 'string' && /^[a-f0-9]{32}$/.test(valor)

export function coincideToken(recibido, esperado) {
  return esToken(recibido) && esToken(esperado) &&
    timingSafeEqual(Buffer.from(recibido, 'hex'), Buffer.from(esperado, 'hex'))
}

export function puedeSerTele(direccion, tokenTele, tokenEsperado) {
  return direccion === '127.0.0.1' || direccion === '::1' || direccion === '::ffff:127.0.0.1' ||
    coincideToken(tokenTele, tokenEsperado)
}

export function esRegistro(valor) {
  return valor !== null && typeof valor === 'object' && Object.getPrototypeOf(valor) === Object.prototype
}

export const textoAcotado = (valor, maximo) => typeof valor === 'string' && valor.length > 0 && valor.length <= maximo
const enteroPositivoOCero = valor => Number.isSafeInteger(valor) && valor >= 0
const opcional = (valor, validar) => valor === undefined || validar(valor)
const identificadores = (valor, limite) =>
  Array.isArray(valor) && valor.length <= limite && valor.every(id => textoAcotado(id, 64))

export function admiteOrden(datos) {
  return opcional(datos.ronda, enteroPositivoOCero) && opcional(datos.seq, enteroPositivoOCero)
}

const acciones = new Set(Object.values(ACCION))

export function validaAccion(mensaje) {
  if (!esRegistro(mensaje) || !acciones.has(mensaje.accion) || !admiteOrden(mensaje)) return false
  const { accion, datos } = mensaje
  if (datos !== undefined && !esRegistro(datos)) return false
  switch (accion) {
    case ACCION.MENU_MOVER:
      return !!datos && (Number.isFinite(datos.dx) || Number.isFinite(datos.dy)) &&
        opcional(datos.dx, Number.isFinite) && opcional(datos.dy, Number.isFinite)
    case ACCION.ELEGIR_JUGADORES:
      return identificadores(datos?.perfiles, 5)
    case ACCION.EMPEZAR:
      if (datos === undefined || Object.keys(datos).length === 0) return true
      return datos.modo === 'rapida' || (datos.modo === 'manual' && identificadores(datos.juegos, 100))
    case ACCION.OPCIONES_APP:
      return datos?.modo === 'rapida' || (datos?.modo === 'manual' && identificadores(datos.juegos, 100))
    case ACCION.LIBERAR_PERFIL:
      return textoAcotado(datos?.perfilId, 64)
    default:
      return datos === undefined || Object.keys(datos).length === 0
  }
}

export function validaInput(input) {
  if (!esRegistro(input) || !admiteOrden(input)) return false
  switch (input.tipo) {
    case 'pulsar':
      return true
    case 'color':
      return Number.isInteger(input.valor) && input.valor >= 0 && input.valor <= 3
    case 'texto':
      return typeof input.valor === 'string' && input.valor.length <= 2048
    case 'voto':
    case 'sabotaje':
      return textoAcotado(input.valor, 128) || Number.isSafeInteger(input.valor)
    default:
      return false
  }
}

export function limitarAcciones() {
  const tiempos = []
  return t => {
    while (tiempos.length && t - tiempos[0] >= 1000) tiempos.shift()
    if (tiempos.length >= 30) return false
    tiempos.push(t)
    return true
  }
}
