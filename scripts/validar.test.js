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

const meta = JSON.parse(readFileSync('apps/buzzi/minijuegos/semaforo/meta.json', 'utf8'))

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
  const raiz = mkdtempSync(join(tmpdir(), 'jec-validar-'))
  try {
    mkdirSync(join(raiz, 'apps/buzzi/minijuegos/juego'), { recursive: true })
    mkdirSync(join(raiz, 'apps/buzzi/data'), { recursive: true })
    writeFileSync(join(raiz, 'apps/buzzi/minijuegos/juego', 'meta.json'), '{}')
    writeFileSync(join(raiz, 'apps/buzzi/data', 'roto.json'), '{')
    writeFileSync(join(raiz, 'apps/buzzi/manifest.json'), JSON.stringify({
      id: 'buzzi', nombre: 'BUZZI', icono: '🏆', descripcion_corta: 'Concurso',
      estado: 'disponible', jugadores_min: 1, jugadores_max: 6,
    }))
    const resultado = validarTodo(raiz)
    assert.ok(resultado.errores.some(error => error.startsWith('apps/buzzi/minijuegos/juego/meta.json:')))
    assert.ok(resultado.errores.some(error => error.startsWith('apps/buzzi/data/roto.json:')))
    assert.ok(resultado.errores.includes('apps/buzzi/manifest.json: límites de jugadores inválidos'))
    assert.ok(resultado.errores.includes('apps/buzzi/manifest.json: frase_mando debe ser un texto no vacío'))
  } finally {
    rmSync(raiz, { recursive: true, force: true })
  }
})

test('acepta los datos de la raíz del proyecto', () => {
  const resultado = validarTodo()
  assert.deepEqual(resultado.errores, [])
  assert.ok(resultado.correctos.includes('apps/buzzi/manifest.json'))
  assert.ok(resultado.correctos.includes('apps/buzzi/minijuegos/semaforo/meta.json'))
  assert.ok(resultado.correctos.includes('apps/buzzi/data/que-es-esto/elementos.json'))
})
