import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
