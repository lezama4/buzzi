import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validarMeta, validarQueEsEsto, validarQuienEsMasProbable, validarMentiroso, validarTelefono, validarPictionary, validarTodo } from './validar.js'

const meta = JSON.parse(readFileSync('games/semaforo/meta.json', 'utf8'))
test('validarMeta comprueba la ficha', () => {
  assert.deepEqual(validarMeta(meta, 'semaforo'), [])
  assert.ok(validarMeta({ ...meta, id: 'otro' }, 'semaforo').length)
  assert.ok(validarMeta({ ...meta, jugadores_max: 9 }, 'semaforo').length)
})
const casos = [
  [validarQueEsEsto, { id:'a', nivel:'facil', emoji:'🐱', respuesta:'gato', opciones:['gato','perro','pez','oso'] }, { id:'a', nivel:'malo' }],
  [validarQuienEsMasProbable, { texto:'hola' }, { texto:' ' }],
  [validarTelefono, { texto:'hola' }, { texto:' ' }],
  [validarMentiroso, { pregunta:'cuánto', respuesta:'uno', sugerencias_nino:['dos','tres','cuatro'] }, { pregunta:'cuánto', respuesta:'uno', sugerencias_nino:['uno','tres','cuatro'] }],
  [validarPictionary, { palabra:'gato', nivel:'facil' }, { palabra:'gato', nivel:'malo' }],
]
for (const [validar, bueno, malo] of casos) test(validar.name, () => {
  assert.deepEqual(validar([bueno]), [])
  assert.ok(validar([malo]).length)
  assert.ok(validar([]).length)
  assert.ok(validar([bueno, bueno]).length)
})
test('validarTodo detecta meta incorrecto y JSON roto', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'pulsa-validar-'))
  try { mkdirSync(join(raiz,'games','juego'), { recursive:true }); mkdirSync(join(raiz,'data'), { recursive:true }); writeFileSync(join(raiz,'games','juego','meta.json'), '{}'); writeFileSync(join(raiz,'data','roto.json'), '{'); assert.equal(validarTodo(raiz).errores.length > 1, true) } finally { rmSync(raiz, { recursive:true, force:true }) }
})
test('validarTodo acepta el proyecto', () => assert.deepEqual(validarTodo().errores, []))
