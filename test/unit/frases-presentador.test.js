import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

const directorio = new URL('../../core/presentador/frases/', import.meta.url)
const minimos = {
  inicio: 20,
  'va-ganando': 20,
  'va-perdiendo': 20,
  remontada: 20,
  'racha-buena': 20,
  'racha-mala': 20,
  casi: 20,
  'fallo-tonto': 20,
  'acierto-espectacular': 20,
  empate: 20,
  tension: 20,
  aburrimiento: 20,
  final: 20,
  podio: 20,
  'bateria-baja': 10,
  chistes: 60,
  // Momentos que se repiten mucho en una noche (parchís, bingo, torneo de Quién es quién): banco amplio.
  comida: 24,
  barrera: 16,
  'tres-seises': 12,
  meta: 12,
  'sin-marca': 20,
  'bingo-falso': 24,
  'bingo-calma': 20,
  'quien-cuadro': 16,
  'quien-duelo': 16,
  'quien-final': 16,
  'quien-fallo': 16,
  'quien-pregunta-equilibrada': 16,
  'quien-pregunta-desigual': 16,
}
const perfiles = ['amets', 'atxitxe', 'belen', 'koldobika', 'leire']
const tonos = ['burla', 'animo', 'chiste', 'rima', 'dato']
const marcadores = ['nombre', 'apodo', 'rival', 'puntos', 'numero']

function leerJson(archivo) {
  return JSON.parse(readFileSync(new URL(archivo, directorio), 'utf8'))
}

// Ignora mayúsculas, tildes y signos para detectar frases repetidas.
function normalizar(texto) {
  return texto.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

test('el banco completo cumple el formato, los mínimos y no repite textos', () => {
  const vistos = new Map()
  function revisarTexto(texto, origen) {
    assert.equal(typeof texto, 'string', origen)
    const clave = normalizar(texto)
    assert.ok(clave && texto.length <= 110, `${origen}: texto vacío o supera los 110 caracteres`)
    // La tele se lee desde el sofá: ninguna frase llega a las 20 palabras.
    assert.ok(texto.trim().split(/\s+/).length < 20, `${origen}: 20 palabras o más`)
    const sinMarcadores = texto.replace(/\{(\w+)\}/g, (completo, nombre) => {
      assert.ok(marcadores.includes(nombre), `${origen}: marcador no permitido ${completo}`)
      return ''
    })
    assert.doesNotMatch(sinMarcadores, /[{}]/, `${origen}: marcador mal formado`)
    assert.ok(!vistos.has(clave), `${origen} repite ${vistos.get(clave)}: ${texto}`)
    vistos.set(clave, origen)
  }

  const archivos = readdirSync(directorio).filter(nombre => nombre.endsWith('.json'))
  for (const tipo of [...Object.keys(minimos), 'rimas']) {
    assert.ok(archivos.includes(`${tipo}.json`), `Falta ${tipo}.json`)
  }
  for (const archivo of archivos) {
    if (archivo === 'rimas.json' || archivo === 'rimas-bingo.json') continue
    const tipo = archivo.slice(0, -5)
    const minimo = minimos[tipo] ?? 1
    const frases = leerJson(archivo)
    assert.ok(Array.isArray(frases) && frases.length >= minimo, `${archivo}: mínimo ${minimo}`)
    for (const [indice, frase] of frases.entries()) {
      const origen = `${archivo} #${indice + 1}`
      revisarTexto(frase?.texto, origen)
      assert.ok(tonos.includes(frase.tono), `${origen}: tono no válido`)
      if (tipo === 'chistes') assert.equal(frase.tono, 'chiste', origen)
    }
  }

  const rimas = leerJson('rimas.json')
  assert.deepEqual(Object.keys(rimas).sort(), perfiles)
  for (const nombre of perfiles) {
    assert.ok(Array.isArray(rimas[nombre]) && rimas[nombre].length >= 10, nombre)
    rimas[nombre].forEach((rima, indice) => revisarTexto(rima, `rimas.json · ${nombre} #${indice + 1}`))
  }

  // Rimas del bingo: para la línea, el bingo y las calmas, con el nombre de cada perfil dentro.
  const rimasBingo = leerJson('rimas-bingo.json')
  assert.deepEqual(Object.keys(rimasBingo).sort(), ['bingo', 'bingo-calma', 'linea'])
  const nombres = { amets: 'Amets', atxitxe: 'Atxitxe', belen: 'Belén', koldobika: 'Koldobika', leire: 'Leire' }
  for (const [momento, porPerfil] of Object.entries(rimasBingo)) {
    assert.deepEqual(Object.keys(porPerfil).sort(), perfiles, momento)
    for (const perfil of perfiles) {
      assert.ok(porPerfil[perfil].length >= 3, `${momento} · ${perfil}`)
      porPerfil[perfil].forEach((rima, indice) => {
        revisarTexto(rima, `rimas-bingo.json · ${momento} · ${perfil} #${indice + 1}`)
        assert.ok(rima.includes(nombres[perfil]), rima)
      })
    }
  }
})
