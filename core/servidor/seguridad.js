import { randomBytes, timingSafeEqual } from 'node:crypto'
import { isIP } from 'node:net'
import { ACCION } from '../compartido/eventos.js'
import { REACCIONES } from '../compartido/reacciones.js'
import { esVeces } from '../compartido/veces.js'
import { normalizarLoteTrazos } from '../entrada/dibujo.js'
import { esFotoDatos } from '../entrada/acciones.js'

export const MAX_MENSAJE = 64 * 1024
export const MAX_CONEXIONES = 10
// Además del tope global: una sola IP de la LAN no puede quedarse con todas las conexiones.
export const MAX_CONEXIONES_IP = 3
export const VIGENCIA_TOKEN = 7 * 24 * 60 * 60 * 1000
// Quien reservó un perfil y se fue sin llegar a jugar lo deja libre enseguida.
export const VIGENCIA_SIN_JUGAR = 10 * 60 * 1000
// Los dispositivos antiguos (sin el campo `jugo`) conservan la reserva larga de siempre.
export const vigenciaReserva = dispositivo => dispositivo.jugo === false ? VIGENCIA_SIN_JUGAR : VIGENCIA_TOKEN

export const nuevoToken = () => randomBytes(16).toString('hex')
export const esToken = valor => typeof valor === 'string' && /^[a-f0-9]{32}$/.test(valor)

export function coincideToken(recibido, esperado) {
  return esToken(recibido) && esToken(esperado) &&
    timingSafeEqual(Buffer.from(recibido, 'hex'), Buffer.from(esperado, 'hex'))
}

export function esLoopback(direccion) {
  if (typeof direccion !== 'string') return false
  const ipv4 = direccion.toLowerCase().startsWith('::ffff:') ? direccion.slice(7) : direccion
  return direccion === '::1' || (isIP(ipv4) === 4 && ipv4.startsWith('127.'))
}

export function puedeSerTele(direccion, tokenTele, tokenEsperado) {
  return esLoopback(direccion) || coincideToken(tokenTele, tokenEsperado)
}

// Contra el DNS rebinding: la cabecera Host debe nombrar al portátil o a una de sus IP de la LAN.
export function hostPermitido(host, ips, puerto) {
  if (typeof host !== 'string') return false
  const nombres = ['localhost', '127.0.0.1', '[::1]', ...ips]
  return nombres.some(nombre => host.toLowerCase() === nombre || host.toLowerCase() === `${nombre}:${puerto}`)
}

// ¿Cabe una conexión nueva desde `direccion`? `conectadas` son las direcciones de las ya abiertas.
// El propio portátil (tele, pruebas) no cuenta para ningún tope.
export function hayCupo(conectadas, direccion) {
  if (esLoopback(direccion)) return true
  const remotas = conectadas.filter(otra => !esLoopback(otra))
  return remotas.length < MAX_CONEXIONES && remotas.filter(otra => otra === direccion).length < MAX_CONEXIONES_IP
}

// Freno por IP para quien prueba códigos de sala: tras `maximo` fallos en `ventana` ms, esa IP
// queda rechazada `castigo` ms. Cambiar de socket no sirve: la cuenta va por dirección.
// ponytail: quien cambie de IP lo esquiva; si importa, hacer el código de sala más largo.
export function frenarFallos(maximo = 5, ventana = 10_000, castigo = 30_000) {
  const fichas = new Map()
  return {
    frenada: (ip, t) => t < (fichas.get(ip)?.hasta ?? -Infinity),
    fallo(ip, t) {
      // La tabla no crece sin fin: se olvidan las IP que llevan un rato sin fallar.
      if (fichas.size > 256) {
        for (const [otra, ficha] of fichas) {
          if (t >= ficha.hasta && t - ficha.tiempos.at(-1) >= ventana) fichas.delete(otra)
        }
      }
      const ficha = fichas.get(ip) ?? { tiempos: [], hasta: -Infinity }
      fichas.set(ip, ficha)
      while (ficha.tiempos.length && t - ficha.tiempos[0] >= ventana) ficha.tiempos.shift()
      ficha.tiempos.push(t)
      if (ficha.tiempos.length >= maximo) ficha.hasta = t + castigo
    },
  }
}

export function originPermitido(origin, host) {
  if (origin === undefined) return true
  if (typeof origin !== 'string' || typeof host !== 'string') return false
  try {
    const url = new URL(origin)
    const destino = new URL(`${url.protocol}//${host}`)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password &&
      url.pathname === '/' && !url.search && !url.hash && !destino.username && !destino.password &&
      destino.pathname === '/' && !destino.search && !destino.hash && url.host === destino.host
  } catch {
    return false
  }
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

export function normalizarEnvioDibujo(datos) {
  if (!esRegistro(datos) || !enteroPositivoOCero(datos.ronda) || !enteroPositivoOCero(datos.seq)) return null
  const trazos = normalizarLoteTrazos(datos.trazos)
  return trazos ? { ronda: datos.ronda, seq: datos.seq, trazos } : null
}

const acciones = new Set(Object.values(ACCION))

export function esOpcionParchis(datos) {
  if (!esRegistro(datos) || Object.keys(datos).length !== 1) return false
  const [clave] = Object.keys(datos)
  return ['rapido', 'seisComoSiete', 'barreras', 'seguras', 'reanudar'].includes(clave) &&
    typeof datos[clave] === 'boolean'
}

export function validaAccion(mensaje) {
  if (!esRegistro(mensaje) || !acciones.has(mensaje.accion) || !admiteOrden(mensaje)) return false
  const { accion, datos } = mensaje
  if (datos !== undefined && !esRegistro(datos)) return false
  switch (accion) {
    case ACCION.MENU_MOVER:
      return !!datos && (Number.isFinite(datos.dx) || Number.isFinite(datos.dy)) &&
        opcional(datos.dx, Number.isFinite) && opcional(datos.dy, Number.isFinite)
    case ACCION.MENU_OK:
      return datos === undefined || Object.keys(datos).length === 0 ||
        (Object.keys(datos).length === 1 && textoAcotado(datos.id, 64))
    case ACCION.NARRANDO:
      return typeof datos?.activo === 'boolean'
    case ACCION.ELEGIR_JUGADORES:
      return identificadores(datos?.perfiles, 5)
    case ACCION.EMPEZAR:
      if (datos === undefined || Object.keys(datos).length === 0) return true
      return datos.modo === 'rapida' || (datos.modo === 'manual' && identificadores(datos.juegos, 100))
    case ACCION.OPCIONES_APP:
      if (!datos) return false
      if (esOpcionParchis(datos)) return true
      if ('modoCarrera' in datos) {
        return Object.keys(datos).length === 1 && ['meta', 'monedas'].includes(datos.modoCarrera)
      }
      if ('coleccion' in datos) {
        return Object.keys(datos).length === 1 && ['personajes', 'familia'].includes(datos.coleccion)
      }
      if ('porEquipos' in datos) return Object.keys(datos).length === 1 && typeof datos.porEquipos === 'boolean'
      if ('veces' in datos) {
        return Object.keys(datos).length === 2 && textoAcotado(datos.minijuego, 64) && esVeces(datos.veces)
      }
      if ('bomba' in datos) return Object.keys(datos).length === 1 && typeof datos.bomba === 'boolean'
      if ('bolas' in datos || 'partidas' in datos) {
        return Object.keys(datos).every(campo => campo === 'bolas' || campo === 'partidas') &&
          opcional(datos.bolas, n => [30, 60, 90].includes(n)) && opcional(datos.partidas, n => n === 1 || n === 3)
      }
      if ('pausa' in datos) return Object.keys(datos).length === 1 && typeof datos.pausa === 'boolean'
      if ('velocidad' in datos) return Object.keys(datos).length === 1 && ['lenta', 'normal', 'rapida'].includes(datos.velocidad)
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
    case 'foto':
      return esFotoDatos(input.datos)
    case 'saltar':
      return true
    case 'texto':
      return typeof input.valor === 'string' && input.valor.length <= 2048
    case 'voto':
    case 'sabotaje':
      return textoAcotado(input.valor, 128) || Number.isSafeInteger(input.valor)
    default:
      return false
  }
}

// Reacción de quien espera: solo un emoji de la lista cerrada, sin campos de más.
export function validaReaccion(datos) {
  return esRegistro(datos) && Object.keys(datos).length === 1 && REACCIONES.includes(datos.emoji)
}

export function limitarAcciones(maximo = 30, ventana = 1000) {
  const tiempos = []
  return t => {
    while (tiempos.length && t - tiempos[0] >= ventana) tiempos.shift()
    if (tiempos.length >= maximo) return false
    tiempos.push(t)
    return true
  }
}
