import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import JuegoBase from '../../core/compartido/JuegoBase.js'
import { cargarApps } from '../../core/servidor/registro.js'

test('registra BUZZI como app jugable', async () => {
  const ruta = fileURLToPath(new URL('../../apps', import.meta.url))
  const { manifest, Clase } = (await cargarApps(ruta)).get('buzzi')
  assert.equal(manifest.estado, 'disponible')
  assert.equal(manifest.jugadores_min, 1)
  assert.ok(Clase.prototype instanceof JuegoBase)
})

test('registra una app próxima sin importar su servidor', async t => {
  const directorio = await mkdtemp(join(tmpdir(), 'jec-apps-'))
  t.after(() => rm(directorio, { recursive: true, force: true }))
  const ruta = join(directorio, 'bingo')
  await mkdir(ruta)
  const manifest = { id: 'bingo', estado: 'proximamente', jugadores_min: 1, jugadores_max: 5 }
  await writeFile(join(ruta, 'manifest.json'), JSON.stringify(manifest))
  await writeFile(join(ruta, 'server.js'), 'throw new Error("No se debe importar")')
  assert.deepEqual((await cargarApps(directorio)).get('bingo'), { manifest })
})
