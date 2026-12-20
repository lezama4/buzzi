// Fotos de familia: reglas comunes al servidor (validación) y a las pantallas que las suben.
// Las fotos solo viven en el directorio de datos del portátil; aquí no hay ninguna.

export const MAX_FOTOS_FAMILIA = 40
// Caras necesarias para un tablero de Quién es quién (como mucho se usan 24).
export const MIN_CARAS_QUIEN = 8
export const MAX_CARAS_QUIEN = 24
// Fotos de bebé necesarias para «¿Quién es el bebé?», de al menos dos personas distintas.
export const MIN_FOTOS_BEBE = 3
export const MAX_NOMBRE_FOTO = 24

// Rasgos opcionales de una cara: con ellos la CPU puede preguntar y responder.
// Un valor `true` es una casilla; una lista, las opciones posibles.
export const RASGOS_FAMILIA = Object.freeze({
  nino: true,
  gafas: true,
  barba: true,
  pendiente: true,
  gesto: ['sonríe', 'serio'],
  ojos: ['marrones', 'verdes', 'azules'],
  pelo: ['negro', 'castaño', 'rubio', 'pelirrojo', 'blanco'],
  peinado: ['liso', 'rizado'],
})

export const ETIQUETAS_RASGOS = Object.freeze({
  nino: 'Es un niño o una niña',
  gafas: 'Lleva gafas',
  barba: 'Tiene barba',
  pendiente: 'Lleva pendientes',
  gesto: 'Gesto',
  ojos: 'Ojos',
  pelo: 'Color del pelo',
  peinado: 'Pelo',
})

const NOMBRE = /^[\p{L}\p{N}][\p{L}\p{N} .'-]*$/u
const esRegistro = valor => valor !== null && typeof valor === 'object' && Object.getPrototypeOf(valor) === Object.prototype

function normalizarRasgos(rasgos) {
  if (rasgos === undefined || rasgos === null) return null
  const campos = Object.keys(RASGOS_FAMILIA)
  if (!esRegistro(rasgos) || Object.keys(rasgos).length !== campos.length) return undefined
  const limpio = {}
  for (const campo of campos) {
    const admitidos = RASGOS_FAMILIA[campo]
    const valor = rasgos[campo]
    const valido = admitidos === true ? typeof valor === 'boolean' : admitidos.includes(valor)
    if (!valido) return undefined
    limpio[campo] = valor
  }
  return limpio
}

// Devuelve { nombre, rasgos, bebeDe } ya limpio, o null si algo no encaja.
// `perfiles` es la lista de ids de perfil válidos para «foto de bebé de…».
export function normalizarFicha(ficha, perfiles) {
  if (!esRegistro(ficha) || typeof ficha.nombre !== 'string') return null
  const nombre = ficha.nombre.trim().replace(/\s+/g, ' ')
  if (!nombre || nombre.length > MAX_NOMBRE_FOTO || !NOMBRE.test(nombre)) return null
  const rasgos = normalizarRasgos(ficha.rasgos)
  if (rasgos === undefined) return null
  const bebeDe = ficha.bebeDe ?? null
  if (bebeDe !== null && !(typeof bebeDe === 'string' && perfiles.includes(bebeDe))) return null
  return { nombre, rasgos, bebeDe }
}
