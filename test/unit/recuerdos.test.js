import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { crearRecuerdos } from '../../core/servidor/recuerdos.js'

test('los recuerdos sobreviven a un reinicio y un archivo roto no impide jugar', t => {
  const dir = mkdtempSync(join(tmpdir(), 'recuerdos-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  crearRecuerdos(dir).guardar('ultimaRapida', ['semaforo', 'garabato'])
  // Un servidor nuevo (tras reiniciar el portátil) lee lo guardado.
  assert.deepEqual(crearRecuerdos(dir).leer('ultimaRapida'), ['semaforo', 'garabato'])
  assert.equal(JSON.parse(readFileSync(join(dir, 'recuerdos.json'), 'utf8')).formato, 1)
  writeFileSync(join(dir, 'recuerdos.json'), '{roto')
  assert.equal(crearRecuerdos(dir).leer('ultimaRapida'), undefined)
})

test('un recuerdos.json con forma rara o un disco que no deja escribir no impiden jugar', t => {
  const dir = mkdtempSync(join(tmpdir(), 'recuerdos-'))
  t.after(() => {
    chmodSync(dir, 0o700)
    rmSync(dir, { recursive: true, force: true })
  })
  for (const contenido of ['{"recuerdos":null}', '{"recuerdos":"hola"}', '{"recuerdos":[1,2]}', 'null', '7']) {
    writeFileSync(join(dir, 'recuerdos.json'), contenido)
    assert.equal(crearRecuerdos(dir).leer('ultimaRapida'), undefined, contenido)
  }
  // Disco lleno o de solo lectura: el recuerdo vale para esta noche aunque no llegue al archivo.
  const avisos = t.mock.method(console, 'warn', () => {})
  const recuerdos = crearRecuerdos(dir)
  chmodSync(dir, 0o500)
  recuerdos.guardar('ultimaRapida', ['semaforo'])
  recuerdos.guardar('ultimaRapida', ['garabato'])
  assert.deepEqual(recuerdos.leer('ultimaRapida'), ['garabato'])
  assert.equal(avisos.mock.callCount(), 1)
})
