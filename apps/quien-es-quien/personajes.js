import { idDeContenido } from '../../core/servidor/contenido/index.js'

const NOMBRES = [
  'Ada Brújula', 'Beto Chispa', 'Cora Lupa', 'Dino Tiza', 'Ema Olas', 'Fito Nube',
  'Gala Mapa', 'Hugo Tambor', 'Iris Cometa', 'Jano Faro', 'Kira Seta', 'Lolo Sol',
  'Mara Piña', 'Nico Churro', 'Olga Rayo', 'Paco Pompa', 'Queta Lima', 'Rita Pista',
  'Sira Turrón', 'Tito Reloj', 'Uma Papel', 'Vera Dado', 'Wilo Pétalo', 'Yuna Cinta',
]
const PELOS = ['negro', 'castaño', 'pelirrojo', 'azul']
const PEINADOS = ['liso', 'rizado', 'en puntas']

// Los identificadores dependen de rasgos visibles, nunca del número de partida ni del nombre.
export function crearBancoPersonajes() {
  const personajes = []
  for (const pelo of PELOS) {
    for (const peinado of PEINADOS) {
      for (let bits = 0; bits < 64; bits++) {
        const rasgos = { pelo, peinado, gafas: Boolean(bits & 1), sombrero: Boolean(bits & 2),
          barba: Boolean(bits & 4), pendiente: Boolean(bits & 8),
          ojos: bits & 16 ? 'verdes' : 'marrones', gesto: bits & 32 ? 'sonríe' : 'serio' }
        const id = idDeContenido(JSON.stringify(rasgos))
        const firma = Number.parseInt(id.slice(0, 8), 16)
        personajes.push({ id, nombre: '', paleta: firma % 6, piel: Math.floor(firma / 6) % 5, rasgos })
      }
    }
  }
  return personajes
}

export function nombrarPersonajes(personajes) {
  return personajes.map((personaje, indice) => ({ ...personaje, nombre: NOMBRES[indice % NOMBRES.length] }))
}

// La serie solo elige una ventana del banco; no forma parte de la identidad.
export function crearPersonajes(serie = 1) {
  const banco = crearBancoPersonajes()
  const inicio = (Math.max(1, Math.floor(serie)) - 1) * 24 % banco.length
  return nombrarPersonajes(Array.from({ length: 24 }, (_, indice) => banco[(inicio + indice) % banco.length]))
}

export const PREGUNTAS = Object.freeze([
  ['gafas', 'gafas', true, '¿Lleva gafas?'],
  ['sombrero', 'sombrero', true, '¿Lleva sombrero?'],
  ['barba', 'barba', true, '¿Tiene barba?'],
  ['pendiente', 'pendiente', true, '¿Lleva un pendiente?'],
  ['sonrie', 'gesto', 'sonríe', '¿Está sonriendo?'],
  ['ojos-verdes', 'ojos', 'verdes', '¿Tiene los ojos verdes?'],
  ['pelo-negro', 'pelo', 'negro', '¿Tiene el pelo negro?'],
  ['pelo-castano', 'pelo', 'castaño', '¿Tiene el pelo castaño?'],
  ['pelo-azul', 'pelo', 'azul', '¿Tiene el pelo azul?'],
  ['pelirrojo', 'pelo', 'pelirrojo', '¿Es pelirrojo?'],
  ['liso', 'peinado', 'liso', '¿Tiene el pelo liso?'],
  ['rizado', 'peinado', 'rizado', '¿Tiene el pelo rizado?'],
  ['puntas', 'peinado', 'en puntas', '¿Tiene el pelo en puntas?'],
].map(([id, campo, valor, etiqueta]) => Object.freeze({ id, campo, valor, etiqueta })))

export const coincide = (personaje, pregunta) => personaje.rasgos[pregunta.campo] === pregunta.valor

// Preguntas para la colección «Familia»: los rasgos que el anfitrión puede poner a cada foto
// (core/compartido/familia.js). Sin rasgos solo se pregunta en voz alta.
export const PREGUNTAS_FAMILIA = Object.freeze([
  ['nino', 'nino', true, '¿Es un niño o una niña?'],
  ['gafas', 'gafas', true, '¿Lleva gafas?'],
  ['barba', 'barba', true, '¿Tiene barba?'],
  ['pendiente', 'pendiente', true, '¿Lleva pendientes?'],
  ['sonrie', 'gesto', 'sonríe', '¿Está sonriendo?'],
  ['ojos-verdes', 'ojos', 'verdes', '¿Tiene los ojos verdes?'],
  ['ojos-azules', 'ojos', 'azules', '¿Tiene los ojos azules?'],
  ['pelo-negro', 'pelo', 'negro', '¿Tiene el pelo negro?'],
  ['pelo-castano', 'pelo', 'castaño', '¿Tiene el pelo castaño?'],
  ['pelo-rubio', 'pelo', 'rubio', '¿Tiene el pelo rubio?'],
  ['pelirrojo', 'pelo', 'pelirrojo', '¿Es pelirrojo?'],
  ['pelo-blanco', 'pelo', 'blanco', '¿Tiene el pelo blanco?'],
  ['rizado', 'peinado', 'rizado', '¿Tiene el pelo rizado?'],
].map(([id, campo, valor, etiqueta]) => Object.freeze({ id, campo, valor, etiqueta })))
