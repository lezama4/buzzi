import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crearContenidoDeSesion } from '../core/servidor/sesion.js'
import { validarMentiroso } from '../scripts/validar.js'

const leer = nombre => JSON.parse(readFileSync(new URL('../apps/buzzi/data/el-mentiroso/' + nombre, import.meta.url), 'utf8'))

test('el banco cumple el formato y cada dato tiene fuente, verificación y mentiras de sobra', () => {
  const banco = leer('preguntas.json')
  assert.deepEqual(validarMentiroso(banco), [])
  assert.ok(banco.length >= 15)
  assert.deepEqual(validarMentiroso(leer('demo.json')), [])
  for (const { pregunta, respuesta, sugerencias_nino, falsas_cpu, fuente, verificado } of banco) {
    assert.ok(fuente && verificado === true, pregunta)
    assert.ok(falsas_cpu.length >= 6, pregunta)
    assert.equal(new Set(falsas_cpu).size, falsas_cpu.length, pregunta)
    assert.ok(!falsas_cpu.includes(respuesta), pregunta)
    assert.ok(sugerencias_nino.every(texto => falsas_cpu.includes(texto)), pregunta)
  }
})

test('la verdad no se distingue por ser la única respuesta más larga o más corta', () => {
  const banco = leer('preguntas.json')
  let masLarga = 0
  for (const { respuesta, falsas_cpu } of banco) {
    if (falsas_cpu.every(texto => texto.length < respuesta.length)) masLarga++
  }
  assert.ok(masLarga <= banco.length / 3)
})

test('el selector ofrece todo el banco y el historial impide repetir', t => {
  const dirSaves = mkdtempSync(join(tmpdir(), 'mentiroso-'))
  t.after(() => rmSync(dirSaves, { recursive: true, force: true }))
  const contenido = crearContenidoDeSesion({ dirSaves })
  const banco = contenido.paraMinijuego('el-mentiroso', false)
  const total = leer('preguntas.json').length
  const lote = banco.elegir('preguntas', 100)
  assert.equal(lote.length, total)
  assert.equal(new Set(lote.map(p => p.id)).size, total)
  for (const p of lote) banco.mostrado('preguntas', p.id)
  assert.equal(contenido.restanteMinijuego('el-mentiroso'), 0)
  assert.deepEqual(banco.elegir('preguntas', 1), [])
})
