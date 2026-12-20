// Rima asonante aproximada: vocales desde la sílaba tónica de la última palabra.
// Sirve para comprobar que los cantes del bingo riman con el nombre del número dicho en voz alta.
const UNIDADES = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve']
const ESPECIALES = { 10: 'diez', 11: 'once', 12: 'doce', 13: 'trece', 14: 'catorce', 15: 'quince', 20: 'veinte' }
const DECENAS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa']
const TILDES = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u' }
const FUERTES = 'aeo'

// La rima solo depende del final: «veintidós» y «treinta y dos» acaban como «dos».
export function nombreDelNumero(numero) {
  if (ESPECIALES[numero]) return ESPECIALES[numero]
  if (numero % 10 === 0) return DECENAS[numero / 10]
  return UNIDADES[numero % 10]
}

// Núcleos silábicos de una palabra: { vocal, tonica } en orden.
function nucleos(palabra) {
  // «qu» y «gu» ante e/i no suenan; la «y» final suena como «i».
  const limpia = palabra.replace(/([qg])u([eiéí])/g, '$1$2').replace(/y$/, 'i')
  const lista = []
  let anterior = false
  for (const letra of limpia) {
    const base = TILDES[letra] ?? (letra === 'ü' ? 'u' : letra)
    if (!'aeiou'.includes(base)) {
      anterior = false
      continue
    }
    const acentuada = letra in TILDES
    const fuerte = FUERTES.includes(base) || acentuada
    const ultimo = lista.at(-1)
    // Un diptongo comparte núcleo: se queda con la vocal fuerte.
    if (anterior && ultimo && !(fuerte && ultimo.fuerte)) {
      if (fuerte || !ultimo.fuerte) Object.assign(ultimo, { vocal: base, fuerte })
      ultimo.tonica ||= acentuada
    } else lista.push({ vocal: base, fuerte, tonica: acentuada })
    anterior = true
  }
  return lista
}

export function rima(texto) {
  const palabras = texto.toLowerCase().match(/[a-záéíóúüñ]+/g)
  if (!palabras) return ''
  const palabra = palabras.at(-1)
  const lista = nucleos(palabra)
  let tonica = lista.findIndex(nucleo => nucleo.tonica)
  // Sin tilde: llana si acaba en vocal, n o s; aguda en el resto.
  if (tonica < 0) tonica = /[aeiouns]$/.test(palabra) ? Math.max(0, lista.length - 2) : lista.length - 1
  return lista.slice(tonica).map(nucleo => nucleo.vocal).join('-')
}

export const rimaCon = (numero, texto) => rima(texto) === rima(nombreDelNumero(numero))
