import { FASE_CARGA, INPUT, MAX_FOTO_DATOS } from '../compartido/eventos.js'

const MAX_TEXTO = 2048
const MAX_IDENTIFICADOR = 128
const recortar = (valor, minimo, maximo) => Math.min(maximo, Math.max(minimo, valor))

function esIdentificador(valor) {
  return Number.isSafeInteger(valor) ||
    (typeof valor === 'string' && valor.length > 0 && valor.length <= MAX_IDENTIFICADOR)
}

// Foto como data URL JPEG o WebP: forma, tamaño y cabecera de archivo (JPEG "/9j/", WebP "UklG").
const FOTO_DATOS = /^data:image\/(?:jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/

export function esFotoDatos(valor) {
  if (typeof valor !== 'string' || valor.length > MAX_FOTO_DATOS) return false
  const partes = FOTO_DATOS.exec(valor)
  return !!partes && partes[1].length % 4 === 0 && (partes[1].startsWith('/9j/') || partes[1].startsWith('UklG'))
}

// Devuelve solo la acción del juego: ronda, secuencia y tiempo son del transporte.
export function normalizarAccion(datos) {
  if (!datos || Object.getPrototypeOf(datos) !== Object.prototype) return null
  const { tipo, valor, x, y, intensidad, fase } = datos

  switch (tipo) {
    case INPUT.PULSAR:
    case INPUT.CONFIRMAR:
    case INPUT.ACCION:
    case INPUT.SECUNDARIA:
    case INPUT.SALTAR:
      return { tipo }
    case INPUT.FOTO:
      return esFotoDatos(datos.datos) ? { tipo, datos: datos.datos } : null
    case INPUT.COLOR:
      return Number.isInteger(valor) ? { tipo, valor: recortar(valor, 0, 3) } : null
    case INPUT.TEXTO:
      return typeof valor === 'string' && valor.length <= MAX_TEXTO ? { tipo, valor } : null
    case INPUT.VOTO:
    case INPUT.SABOTAJE:
    case INPUT.ELEGIR:
      return esIdentificador(valor) ? { tipo, valor } : null
    case INPUT.MOVER:
    case INPUT.APUNTAR: {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null
      const minimo = tipo === INPUT.MOVER ? -1 : 0
      return { tipo, x: recortar(x, minimo, 1), y: recortar(y, minimo, 1) }
    }
    case INPUT.GIRAR:
      return Number.isFinite(valor) ? { tipo, valor: recortar(valor, -1, 1) } : null
    case INPUT.LANZAR:
      return Number.isFinite(intensidad) ? { tipo, intensidad: recortar(intensidad, 0, 1) } : null
    case INPUT.CARGAR:
      return fase === FASE_CARGA.INICIO || fase === FASE_CARGA.FIN ? { tipo, fase } : null
    default:
      return null
  }
}
