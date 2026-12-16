import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'

for (const nombre of ['instalar.ps1', 'lanzar.ps1', 'ejecutar.cjs', 'KabiGames.cmd']) {
  test(`el instalador ${nombre} no incluye secretos ni rutas de desarrollo`, async () => {
    const texto = await readFile(new URL(`../../instalador/${nombre}`, import.meta.url), 'utf8')
    assert.ok(texto.length > 0)
    assert.doesNotMatch(texto, /\/home\/|\/Users\/|-----BEGIN [A-Z ]*PRIVATE KEY-----|ghp_[A-Za-z0-9]+/)
  })
}

test('PowerShell puede analizar los scripts', t => {
  if (spawnSync('pwsh', ['-NoProfile', '-Command', 'exit 0']).error?.code === 'ENOENT') return t.skip('pwsh no está instalado')
  for (const nombre of ['instalar.ps1', 'lanzar.ps1']) {
    const resultado = spawnSync('pwsh', ['-NoProfile', '-Command',
      `[void][ScriptBlock]::Create((Get-Content -Raw 'instalador/${nombre}'))`], { encoding: 'utf8' })
    assert.equal(resultado.status, 0, resultado.stderr)
  }
})

test('el coordinador cancela el supervisor y espera el cierre limpio', async t => {
  const { spawn } = await import('node:child_process')
  const { mkdtemp, rm, writeFile, access } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { setTimeout: esperar } = await import('node:timers/promises')
  const dir = await mkdtemp(join(tmpdir(), 'kabigames-lanzador-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const entrada = join(dir, 'supervisor.mjs')
  const listo = join(dir, 'listo')
  const cerrado = join(dir, 'cerrado')
  const senal = join(dir, 'senal')
  await writeFile(entrada, `import { writeFile } from 'node:fs/promises'
export async function iniciarSupervisor({ signal }) {
  await writeFile(${JSON.stringify(listo)}, 'listo')
  return { async cerrar() {
    if (!signal.aborted) throw new Error('Falta cancelación')
    await writeFile(${JSON.stringify(cerrado)}, 'checkpoint')
  } }
}`)
  const hijo = spawn(process.execPath, ['instalador/ejecutar.cjs', dir, entrada, senal, String(process.pid)])
  t.after(() => hijo.kill())
  const fin = Date.now() + 5000
  while (Date.now() < fin) {
    if (await access(listo).then(() => true, () => false)) break
    await esperar(20)
  }
  await access(listo)
  await writeFile(senal, 'cerrar')
  const codigo = await new Promise(resolve => hijo.once('close', resolve))
  assert.equal(codigo, 0)
  await access(cerrado)
  await assert.rejects(access(senal), { code: 'ENOENT' })
})
