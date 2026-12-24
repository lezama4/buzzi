import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'

for (const nombre of ['instalar.ps1', 'https.ps1', 'lanzar.ps1', 'ejecutar.cjs', 'KabiGames.cmd', 'INSTALAR.cmd', 'ACTIVAR-SENSORES.cmd']) {
  test(`el instalador ${nombre} no incluye secretos ni rutas de desarrollo`, async () => {
    const texto = await readFile(new URL(`../../instalador/${nombre}`, import.meta.url), 'utf8')
    assert.ok(texto.length > 0)
    assert.doesNotMatch(texto, /\/home\/|\/Users\/|-----BEGIN [A-Z ]*PRIVATE KEY-----|ghp_[A-Za-z0-9]+/)
  })
}

test('PowerShell puede analizar los scripts', t => {
  if (spawnSync('pwsh', ['-NoProfile', '-Command', 'exit 0']).error?.code === 'ENOENT') return t.skip('pwsh no está instalado')
  for (const nombre of ['instalar.ps1', 'https.ps1', 'lanzar.ps1']) {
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

test('el instalador lleva todo lo que el supervisor lee de su carpeta en la primera instalación', async () => {
  const { readdir } = await import('node:fs/promises')
  const instalador = await readFile(new URL('../../instalador/instalar.ps1', import.meta.url), 'utf8')
  const supervisor = new URL('../../supervisor/', import.meta.url)
  const leidos = new Set()
  for (const nombre of (await readdir(supervisor)).filter(archivo => archivo.endsWith('.js'))) {
    const fuente = await readFile(new URL(nombre, supervisor), 'utf8')
    for (const [, archivo] of fuente.matchAll(/new URL\('\.\/([^']+)', import\.meta\.url\)/g)) leidos.add(archivo)
  }
  assert.ok(leidos.has('clave-publica.pem'))
  for (const archivo of leidos) {
    if (archivo.endsWith('.js')) continue
    const copia = instalador.split('\n').find(linea => linea.includes('Copy-Item') && linea.includes(`'${archivo}'`))
    assert.ok(copia, `instalar.ps1 no copia supervisor/${archivo}`)
  }
})

test('los .cmd de doble clic no se cierran sin dejar leer el error', async () => {
  for (const nombre of ['INSTALAR.cmd', 'ACTIVAR-SENSORES.cmd', 'ACTIVAR-NAN.cmd']) {
    const texto = await readFile(new URL(`../../instalador/${nombre}`, import.meta.url), 'latin1')
    assert.match(texto, /\r\npause\r\n$/)
    // Sin tildes ni saltos de línea de Linux: la consola de Windows los estropea.
    assert.doesNotMatch(texto, /[^\x00-\x7f]|[^\r]\n/)
  }
})

test('KabiGames.cmd no termina la ruta en barra invertida y comilla: Windows las juntaría', async () => {
  const texto = await readFile(new URL('../../instalador/KabiGames.cmd', import.meta.url), 'latin1')
  assert.match(texto, /-Raiz "%~dp0\."/)
  assert.doesNotMatch(texto, /%~dp0"\s*$/m)
})

test('si el supervisor falla, el motivo queda escrito para el lanzador', async t => {
  const { mkdtemp, mkdir, rm, writeFile } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = await mkdtemp(join(tmpdir(), 'kabigames-motivo-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await mkdir(join(dir, 'datos'))
  const entrada = join(dir, 'supervisor.mjs')
  await writeFile(entrada, `export async function iniciarSupervisor() {
    throw Object.assign(new Error('No hay versión'), { code: 'EPERM', detalle: 'https://usuario:clave@github.com' })
  }`)
  const { status } = spawnSync(process.execPath, ['instalador/ejecutar.cjs', dir, entrada, join(dir, 'senal'), String(process.pid)])
  assert.equal(status, 1)
  assert.equal(await readFile(join(dir, 'datos', 'ultimo-error.txt'), 'utf8'), 'No hay versión · EPERM · https://***@github.com')
})

test('instalar y lanzar usan Git for Windows aunque haya otro Git delante', async () => {
  const [instalar, lanzar] = await Promise.all(['instalar.ps1', 'lanzar.ps1'].map(nombre =>
    readFile(new URL(`../../instalador/${nombre}`, import.meta.url), 'utf8')))
  const buscar = texto => texto.slice(texto.indexOf('function Buscar-Git'), texto.indexOf('$env:Path = '))
  assert.ok(buscar(instalar).includes('GitForWindows'))
  assert.equal(buscar(instalar), buscar(lanzar), 'los dos buscan igual')
  // El cambio tiene que estar hecho antes de usar Git y de abrir el supervisor, que hereda la ruta.
  assert.ok(instalar.indexOf('$env:Path = ') < instalar.indexOf('git.exe ls-remote'))
  assert.ok(lanzar.indexOf('$env:Path = ') < lanzar.indexOf('Start-Process -FilePath $nodo'))
  assert.doesNotMatch(instalar, /Get-Command git/)
})

test('activar una clave conserva las demás y nunca la escribe en pantalla', async () => {
  for (const [nombre, clave] of [['https.ps1', 'CLOUDFLARE_DNS_API_TOKEN'], ['nan.ps1', 'NAN_API_KEY']]) {
    const texto = await readFile(new URL(`../../instalador/${nombre}`, import.meta.url), 'utf8')
    assert.ok(texto.includes(`-notmatch '^\\s*${clave}\\s*='`), nombre)
    assert.ok(texto.includes(`(@($otras) + "${clave}=$clave")`), nombre)
    assert.ok(texto.includes('-AsSecureString') && texto.includes('icacls.exe'), nombre)
    assert.doesNotMatch(texto, /Write-Host[^\n]*\$clave/)
  }
})
