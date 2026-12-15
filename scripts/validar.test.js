import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  validarMeta,
  validarQueEsEsto,
  validarQuienEsMasProbable,
  validarMentiroso,
  validarTelefono,
  validarPictionary,
  validarTodo,
} from './validar.js'

const meta = JSON.parse(readFileSync('games/semaforo/meta.json', 'utf8'))

test('acepta una ficha válida', () => {
  assert.deepEqual(validarMeta(meta, 'semaforo'), [])
})

test('rechaza una ficha con identificador distinto de la carpeta', () => {
  assert.ok(validarMeta({ ...meta, id: 'otro' }, 'semaforo').length)
})

test('rechaza una ficha con demasiados jugadores', () => {
  assert.ok(validarMeta({ ...meta, jugadores_max: 9 }, 'semaforo').length)
})

const casos = [
  {
    nombre: 'qué es esto',
    validar: validarQueEsEsto,
    bueno: {
      id: 'a', nivel: 'facil', emoji: '🐱', respuesta: 'gato', opciones: ['gato', 'perro', 'pez', 'oso'],
    },
    malo: { id: 'a', nivel: 'malo' },
  },
  {
    nombre: 'quién es más probable', validar: validarQuienEsMasProbable,
    bueno: { texto: 'hola' }, malo: { texto: ' ' },
  },
  { nombre: 'teléfono', validar: validarTelefono, bueno: { texto: 'hola' }, malo: { texto: ' ' } },
  {
    nombre: 'el mentiroso',
    validar: validarMentiroso,
    bueno: { pregunta: 'cuánto', respuesta: 'uno', sugerencias_nino: ['dos', 'tres', 'cuatro'] },
    malo: { pregunta: 'cuánto', respuesta: 'uno', sugerencias_nino: ['uno', 'tres', 'cuatro'] },
  },
  {
    nombre: 'Pictionary',
    validar: validarPictionary,
    bueno: { palabra: 'gato', nivel: 'facil' },
    malo: { palabra: 'gato', nivel: 'malo' },
  },
]

for (const { nombre, validar, bueno, malo } of casos) {
  test(`${nombre}: acepta un elemento válido`, () => {
    assert.deepEqual(validar([bueno]), [])
  })
  test(`${nombre}: rechaza un elemento inválido`, () => {
    assert.ok(validar([malo]).length)
  })
  test(`${nombre}: rechaza una lista vacía`, () => {
    assert.ok(validar([]).length)
  })
  test(`${nombre}: rechaza elementos duplicados`, () => {
    assert.ok(validar([bueno, bueno]).length)
  })
}

test('detecta una ficha incorrecta y un JSON roto', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'pulsa-validar-'))
  try {
    mkdirSync(join(raiz, 'games', 'juego'), { recursive: true })
    mkdirSync(join(raiz, 'data'), { recursive: true })
    writeFileSync(join(raiz, 'games', 'juego', 'meta.json'), '{}')
    writeFileSync(join(raiz, 'data', 'roto.json'), '{')
    assert.equal(validarTodo(raiz).errores.length > 1, true)
  } finally {
    rmSync(raiz, { recursive: true, force: true })
  }
})

test('acepta los datos de la raíz del proyecto', () => {
  assert.deepEqual(validarTodo().errores, [])
})
