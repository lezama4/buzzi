import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { copyFile, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { devNull, tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as pausa } from 'node:timers/promises'
import { calcularArchivos } from '../../scripts/publicar.js'
import { iniciarSupervisor } from '../../supervisor/index.js'
import { crearReleases } from '../../supervisor/releases.js'
import { firmar } from '../../supervisor/firma.js'
import { generateKeyPairSync } from 'node:crypto'

const par = () => ({
  privada: generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }),
})
const claves = par()
const clavePublica = (await import('../../supervisor/firma.js')).publicaDesdePrivada(claves.privada)

const v1 = 'v2026.12.16-1'
const v2 = 'v2026.12.16-2'
const tiemposPrueba = {
  consulta: 50, reintentoMaximo: 400, reintentoActivacion: 30,
  checkpoint: 100, aviso: 25, salud: 800, sondeoSalud: 20,
}
const ajustesGit = {
  GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_COUNT: '0',
  GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: 'file',
}
const gitAnterior = new Map()

before(() => {
  // El servidor falso y Git solo conocen las rutas temporales de esta prueba.
  const claves = new Set([...Object.keys(ajustesGit),
    ...Object.keys(process.env).filter(clave => clave.toUpperCase().startsWith('GIT_'))])
  for (const clave of claves) {
    gitAnterior.set(clave, process.env[clave])
    delete process.env[clave]
  }
  Object.assign(process.env, ajustesGit)
})

after(() => {
  for (const [clave, valor] of gitAnterior) {
    if (valor === undefined) delete process.env[clave]
    else process.env[clave] = valor
  }
})

const json = ruta => readFile(ruta, 'utf8').then(JSON.parse)

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

async function esperar(comprobar, mensaje, limite = 8000) {
  const hasta = performance.now() + limite
  while (performance.now() < hasta) {
    const resultado = await comprobar()
    if (resultado) return resultado
    await pausa(20)
  }
  assert.fail(mensaje)
}

async function entorno(t) {
  const temporal = await mkdtemp(join(tmpdir(), 'buzzi-d3-'))
  let supervisor
  t.after(async () => {
    try {
      await supervisor?.cerrar()
    } finally {
      await rm(temporal, { recursive: true, force: true })
    }
  })
  const raiz = join(temporal, 'instalacion')
  const remoto = join(temporal, 'estable.git')
  const fuentes = join(temporal, 'fuentes')
  const releases = join(raiz, 'releases')
  const datos = join(raiz, 'datos')
  await mkdir(join(fuentes, 'core', 'servidor'), { recursive: true })
  git(temporal, 'init', '--bare', remoto)
  git(fuentes, 'init', '--initial-branch=estable')
  git(fuentes, 'config', 'user.name', 'Pruebas BUZZI')
  git(fuentes, 'config', 'user.email', 'pruebas@example.invalid')
  await writeFile(join(fuentes, '.gitattributes'), '* -text\n')
  await writeFile(join(fuentes, 'package.json'), '{"type":"module"}\n')
  await copyFile(new URL('../fixtures/supervisor/servidor.js', import.meta.url),
    join(fuentes, 'core', 'servidor', 'index.js'))

  // Se usa el mismo puerto para todas las versiones, como en la instalación real.
  const reserva = createServer().listen(0, '127.0.0.1')
  await once(reserva, 'listening')
  const { port: puerto } = reserva.address()
  await new Promise((ok, error) => reserva.close(fallo => fallo ? error(fallo) : ok()))
  const origen = `http://127.0.0.1:${puerto}`

  async function publicar(version, { firma = 'buena', protocolo = 1, formatoDatos = 1, migrar = false, corrupto = false, extra = false } = {}) {
    const ajustes = join(fuentes, 'ajustes.json')
    const rutaExtra = join(fuentes, 'sin-checksum.txt')
    await rm(rutaExtra, { force: true })
    await writeFile(ajustes, JSON.stringify({ migrar }))
    const release = {
      version, protocolo, formatoDatos, commit: 'a'.repeat(40), fecha: '2026-12-16T10:00:00.000Z',
      node: '>=20', dependencias: 'b'.repeat(64), archivos: calcularArchivos(fuentes),
    }
    const manifiesto = Buffer.from(JSON.stringify(release))
    await writeFile(join(fuentes, 'release.json'), manifiesto)
    const bytesFirma = firma === 'otra' ? firmar(manifiesto, par().privada) : firmar(manifiesto, claves.privada)
    if (firma !== 'ausente') await writeFile(join(fuentes, 'release.json.firma'), `${bytesFirma}\n`)
    else await rm(join(fuentes, 'release.json.firma'), { force: true })
    if (firma === 'alterada') await writeFile(join(fuentes, 'release.json'), manifiesto.toString().replace('"protocolo":1', '"protocolo":1 '))
    if (corrupto) await writeFile(ajustes, '{}')
    if (extra) await writeFile(rutaExtra, 'Archivo no incluido en el manifiesto')
    git(fuentes, 'add', '-A')
    git(fuentes, 'commit', '-m', `Fixture ${version}`)
    git(fuentes, 'push', remoto, 'estable')
    return git(fuentes, 'rev-parse', 'HEAD')
  }

  async function iniciar(tiempos = {}) {
    supervisor = await iniciarSupervisor({ raiz, remoto, clavePublica, puerto, tiempos: { ...tiemposPrueba, ...tiempos } })
    return supervisor
  }

  async function cerrar() {
    await supervisor?.cerrar()
    supervisor = undefined
  }

  async function consultar(ruta, cambios) {
    const opciones = { signal: AbortSignal.timeout(500) }
    if (cambios) Object.assign(opciones, { method: 'POST', body: JSON.stringify(cambios) })
    try {
      const respuesta = await fetch(origen + ruta, opciones)
      return respuesta.ok ? await respuesta.json() : null
    } catch {
      return null
    }
  }

  const salud = () => consultar('/salud')
  const prueba = cambios => consultar('/prueba', cambios)
  const esperarVersion = version => esperar(async () => {
    const respuesta = await salud()
    return respuesta?.version === version && respuesta
  }, `No arrancó ${version}`)
  return { raiz, remoto, releases, datos, publicar, iniciar, cerrar, salud, prueba, esperarVersion }
}

test('Instala, prepara y actualiza sin perder el punto seguro entre IPC', { timeout: 20000 }, async t => {
  const e = await entorno(t)
  await e.publicar(v1)
  await mkdir(join(e.releases, 'interrumpida.tmp'), { recursive: true })
  const supervisor = await e.iniciar()
  assert.deepEqual(await e.esperarVersion(v1), { ok: true, version: v1, protocolo: 1, checkpoint: false })
  assert.deepEqual((await readdir(e.releases)).sort(), ['estado.json', v1])
  const estadoIPC = await esperar(async () => (await e.prueba())?.supervisor, 'El servidor no recibió el estado por IPC')
  assert.equal(estadoIPC.tipo, 'estado-supervisor')

  await e.publicar(v2, { protocolo: 2 })
  await esperar(async () => (await e.prueba())?.disponible === v2, 'No se anunció la versión preparada')
  assert.equal(supervisor.estado().preparada, v2)
  assert.equal((await e.prueba()).peticiones, 0)
  assert.equal((await e.salud()).version, v1)

  assert.ok(await e.prueba({ seguro: true, ignorarCheckpoint: true, perderPuntoAlConfirmar: true }))
  const abortada = await esperar(async () => {
    const estado = await e.prueba()
    return estado?.peticiones >= 2 && !estado.seguro && estado
  }, 'No reintentó tras un checkpoint sin respuesta')
  assert.equal(abortada.avisos, 0)
  assert.equal(supervisor.estado().actual, v1)
  assert.equal((await e.salud()).version, v1)

  assert.ok(await e.prueba({ seguro: true }))
  assert.deepEqual(await e.esperarVersion(v2), { ok: true, version: v2, protocolo: 2, checkpoint: true })
  assert.deepEqual(await json(join(e.releases, 'estado.json')), { actual: v2, anterior: v1 })
  assert.equal((await json(join(e.datos, 'sesion.json'))).formato, 1)
})

test('Descarta checksums incorrectos y archivos adicionales; conserva tres versiones', { timeout: 20000 }, async t => {
  const e = await entorno(t)
  const releases = crearReleases({ raiz: e.raiz, remoto: e.remoto, clavePublica })
  await releases.iniciar()
  const corrupta = await e.publicar(v1, { corrupto: true })
  assert.equal(await releases.detectar(), corrupta)
  await assert.rejects(releases.preparar(corrupta))
  const extra = await e.publicar(v2, { extra: true })
  await assert.rejects(releases.preparar(extra))
  assert.deepEqual(await releases.listar(), [])
  assert.deepEqual(await readdir(e.releases), [])

  const versiones = [3, 4, 9, 10].map(numero => `v2026.12.16-${numero}`)
  for (const version of versiones) {
    const sha = await e.publicar(version)
    assert.equal((await releases.preparar(sha)).version, version)
  }
  const [antigua, anterior, actual, preparada] = versiones
  assert.deepEqual((await releases.listar()).map(release => release.version), [preparada, actual, anterior, antigua])
  await releases.limpiar({ actual, anterior }, preparada)
  assert.deepEqual((await readdir(e.releases)).sort(), [actual, anterior, preparada].sort())
})

test('Si la nueva versión no recupera la sesión, restaura datos y evita reinstalarla', { timeout: 20000 }, async t => {
  const e = await entorno(t)
  await e.publicar(v1)
  const supervisor = await e.iniciar()
  await e.esperarVersion(v1)
  await writeFile(join(e.datos, 'perfil.json'), '{"puntos":42}')
  await e.publicar(v2, { formatoDatos: 2, migrar: true })
  await esperar(() => supervisor.estado().preparada === v2, 'No preparó la versión con cambio de formato')
  assert.ok(await e.prueba({ seguro: true }))

  const archivoFallidas = join(e.datos, 'fallidas.json')
  const fallidas = await esperar(() => json(archivoFallidas).catch(() => null), 'No registró la versión fallida')
  assert.ok(fallidas.versiones.includes(v2))
  assert.deepEqual(await e.esperarVersion(v1), { ok: true, version: v1, protocolo: 1, checkpoint: true })
  assert.deepEqual(await json(join(e.datos, 'perfil.json')), { puntos: 42 })
  await assert.rejects(readFile(join(e.datos, 'migrado.json')), { code: 'ENOENT' })
  assert.deepEqual(await json(join(e.datos, `.copia-${v2}`, 'perfil.json')), { puntos: 42 })
  assert.deepEqual(await json(join(e.releases, 'estado.json')), { actual: v1, anterior: null })

  await e.cerrar()
  const reabierto = await e.iniciar()
  await e.esperarVersion(v1)
  assert.ok(await e.prueba({ seguro: true }))
  await pausa(tiemposPrueba.consulta * 3)
  assert.equal(reabierto.estado().actual, v1)
  assert.equal(reabierto.estado().preparada, null)
  assert.equal((await e.prueba()).peticiones, 0)
})

test('Activa una release ya preparada al abrir, aunque el remoto no esté disponible', { timeout: 20000 }, async t => {
  const e = await entorno(t)
  await e.publicar(v1)
  await e.iniciar()
  await e.esperarVersion(v1)
  await e.cerrar()
  const releases = crearReleases({ raiz: e.raiz, remoto: e.remoto, clavePublica })
  await releases.iniciar()
  await releases.preparar(await e.publicar(v2))
  await rename(e.remoto, `${e.remoto}.offline`)

  await e.iniciar()
  assert.deepEqual(await e.esperarVersion(v2), { ok: true, version: v2, protocolo: 1, checkpoint: true })
  assert.deepEqual(await json(join(e.releases, 'estado.json')), { actual: v2, anterior: v1 })
})

test('Al abrir busca la versión publicada con el juego cerrado y arranca directamente con ella', { timeout: 20000 }, async t => {
  const e = await entorno(t)
  await e.publicar(v1)
  await e.iniciar()
  await e.esperarVersion(v1)
  await e.cerrar()
  await e.publicar(v2)
  // Las consultas normales no llegan a tiempo: solo puede haberla traído la de la apertura.
  const supervisor = await e.iniciar({ consulta: 60_000 })
  assert.equal(supervisor.estado().actual, v2)
  assert.equal((await e.esperarVersion(v2)).version, v2)
})

test('Si la búsqueda al abrir tarda, arranca con la instalada y la aplica después', { timeout: 20000 }, async t => {
  const e = await entorno(t)
  await e.publicar(v1)
  await e.iniciar()
  await e.esperarVersion(v1)
  await e.cerrar()
  await e.publicar(v2)
  const supervisor = await e.iniciar({ alAbrir: 1 })
  assert.equal(supervisor.estado().actual, v1)
  await esperar(async () => (await e.prueba())?.disponible === v2, 'La descarga no siguió después de abrir')
  assert.equal((await e.salud()).version, v1, 'fuera del menú no se cambia de versión')
  assert.ok(await e.prueba({ seguro: true }))
  await e.esperarVersion(v2)
})

test('El fallo de ls-remote aumenta la espera sin reiniciar al servidor', { timeout: 20000 }, async t => {
  const e = await entorno(t)
  await e.publicar(v1)
  const supervisor = await e.iniciar({ consulta: 100, reintentoMaximo: 400 })
  await e.esperarVersion(v1)
  const { pid } = await e.prueba()
  await rename(e.remoto, `${e.remoto}.offline`)

  await esperar(() => supervisor.estado().proximaConsultaMs === 200, 'No duplicó la primera espera')
  await esperar(() => supervisor.estado().proximaConsultaMs === 400, 'No alcanzó el límite de backoff')
  await pausa(450)
  assert.equal(supervisor.estado().proximaConsultaMs, 400)
  assert.equal((await e.prueba()).pid, pid)

  await rename(`${e.remoto}.offline`, e.remoto)
  await esperar(() => supervisor.estado().proximaConsultaMs === 100, 'No restableció el intervalo normal')
  assert.equal((await e.prueba()).pid, pid)
})

test('El supervisor espera tras cinco relanzamientos en la misma ventana', { timeout: 20000 }, async t => {
  const e = await entorno(t)
  await e.publicar(v1)
  await e.iniciar({ ventanaReinicio: 5000 })
  await e.esperarVersion(v1)
  let { pid } = await e.prueba()

  for (let intento = 0; intento < 5; intento++) {
    await e.prueba({ caer: true })
    const nuevo = await esperar(async () => {
      const estado = await e.prueba()
      return estado && estado.pid !== pid && estado
    }, `No relanzó al servidor por ${intento + 1}.ª vez`)
    pid = nuevo.pid
  }
  await e.prueba({ caer: true })
  await esperar(async () => !(await e.salud()), 'El sexto proceso no salió')
  await pausa(150)
  assert.equal(await e.salud(), null)
})

test('Lee remoto.txt y exige remoto si falta', async t => {
  const e = await entorno(t)
  const releases = crearReleases({ raiz: e.raiz, clavePublica })
  await assert.rejects(releases.iniciar(), /Falta el remoto/)
  await mkdir(join(e.raiz, 'config'), { recursive: true })
  await writeFile(join(e.raiz, 'config', 'remoto.txt'), `${e.remoto}\n`)
  const sha = await e.publicar(v1)
  await releases.iniciar()
  assert.equal(await releases.detectar(), sha)
})

test('Repara una release extraída y dañada', async t => {
  const e = await entorno(t)
  const releases = crearReleases({ raiz: e.raiz, remoto: e.remoto, clavePublica })
  await releases.iniciar()
  const sha = await e.publicar(v1)
  await releases.preparar(sha)
  await writeFile(join(e.releases, v1, 'ajustes.json'), 'dañado')
  assert.equal((await releases.preparar(sha)).version, v1)
  assert.ok(await releases.leer(v1))
})

test('No descarga de nuevo la misma release inválida y aplica backoff', { timeout: 20000 }, async t => {
  const e = await entorno(t)
  await e.publicar(v1)
  const supervisor = await e.iniciar({ consulta: 100, reintentoMaximo: 400 })
  await e.esperarVersion(v1)
  await e.publicar(v2, { corrupto: true })
  await esperar(() => supervisor.estado().proximaConsultaMs === 200, 'No aplicó backoff a la release inválida')
  await pausa(600)
  const log = await readFile(join(e.datos, 'supervisor.log'), 'utf8')
  assert.equal((log.match(/preparación que no pudo verificarse/g) ?? []).length, 1)
  const siguiente = 'v2026.12.16-3'
  await e.publicar(siguiente)
  await esperar(() => supervisor.estado().preparada === siguiente, 'No preparó el nuevo SHA')
})

test('Reintenta rollback bloqueado y recupera el servidor anterior', { timeout: 20000 }, async t => {
  const e = await entorno(t)
  await e.publicar(v1)
  const supervisor = await e.iniciar({ reintentoRollback: 300 })
  await e.esperarVersion(v1)
  await e.publicar(v2, { formatoDatos: 2, migrar: true })
  await esperar(() => supervisor.estado().preparada === v2, 'No preparó v2')
  const bloqueo = join(e.datos, `.restaurar-${v2}.tmp`)
  await mkdir(bloqueo)
  await e.prueba({ seguro: true })
  await esperar(async () => (await readFile(join(e.datos, 'supervisor.log'), 'utf8')).includes('No se pudo completar'), 'No falló rollback')
  await rm(bloqueo, { recursive: true })
  await e.esperarVersion(v1)
  assert.equal(supervisor.estado().actual, v1)
})

test('El cierre solicita checkpoint antes de cerrar el servidor', { timeout: 15000 }, async t => {
  const e = await entorno(t)
  await e.publicar(v1)
  await e.iniciar()
  await e.esperarVersion(v1)
  await e.cerrar()
  assert.equal((await json(join(e.datos, 'sesion.json'))).formato, 1)
})

test('Informa si el puerto sigue ocupado al arrancar', async t => {
  const e = await entorno(t)
  const ocupado = createServer().listen(0)
  await once(ocupado, 'listening')
  t.after(() => new Promise(resolve => ocupado.close(resolve)))
  await assert.rejects(iniciarSupervisor({ raiz: e.raiz, remoto: e.remoto, puerto: ocupado.address().port,
    tiempos: { puerto: 100 } }), /puerto .* ocupado/)
})


test('Rollback manual espera punto seguro y vuelve a la versión anterior', { timeout: 20000 }, async t => {
  const e = await entorno(t)
  await e.publicar(v1)
  await e.iniciar()
  await e.esperarVersion(v1)
  await e.publicar(v2)
  await esperar(async () => (await e.prueba())?.disponible === v2, 'Falta candidata')
  await e.prueba({ seguro: true })
  await e.esperarVersion(v2)
  await e.prueba({ seguro: false })
  await e.prueba({ rollback: true })
  await pausa(250)
  assert.equal((await e.salud()).version, v2)
  await e.prueba({ seguro: true })
  await e.esperarVersion(v1)
  await pausa(250)
  assert.equal((await e.salud()).version, v1)
  assert.ok((await json(join(e.datos, 'fallidas.json'))).versiones.includes(v2))
})

test('Rollback manual fallido recupera la versión actual sin bucle de reinicios', { timeout: 20000 }, async t => {
  const e = await entorno(t)
  await e.publicar(v1, { migrar: true })
  await e.iniciar()
  await e.esperarVersion(v1)
  await e.publicar(v2)
  await esperar(async () => (await e.prueba())?.disponible === v2, 'Falta candidata')
  await e.prueba({ seguro: true })
  await e.esperarVersion(v2)
  await e.prueba({ seguro: true, rollback: true })
  await esperar(async () => {
    try { return (await json(join(e.datos, 'fallidas.json'))).versiones.includes(v1) } catch { return false }
  }, 'La versión anterior no se descartó')
  const recuperada = await e.esperarVersion(v2)
  assert.equal(recuperada.checkpoint, true)
  const pid = (await e.prueba()).pid
  await pausa(400)
  assert.equal((await e.prueba()).pid, pid)
})

test('Rechaza releases con firma ausente, alterada o de otra clave', async t => {
  const e = await entorno(t)
  const releases = crearReleases({ raiz: e.raiz, remoto: e.remoto, clavePublica })
  await releases.iniciar()
  assert.equal((await releases.preparar(await e.publicar(v1))).version, v1)
  for (const [version, firma] of [['v2026.12.16-2', 'ausente'], ['v2026.12.16-3', 'alterada'], ['v2026.12.16-4', 'otra']]) {
    const sha = await e.publicar(version, { firma })
    await assert.rejects(releases.preparar(sha), /Firma/, firma)
  }
  assert.deepEqual((await releases.listar()).map(release => release.version), [v1])
})
