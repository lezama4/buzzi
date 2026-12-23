import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { siguienteVersion, calcularArchivos } from './publicar.js'

test('obtiene la siguiente versión local ignorando otros días', () => {
  const fecha = new Date(2026, 11, 16)
  assert.equal(siguienteVersion(fecha, []), 'v2026.12.16-1')
  assert.equal(siguienteVersion(fecha, ['v2026.12.16-1', 'v2026.12.16-2', 'v2026.12.15-8']), 'v2026.12.16-3')
})

test('ordena rutas y calcula hashes sin incluir release.json', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'publicar-'))
  try {
    mkdirSync(join(raiz, 'carpeta'))
    writeFileSync(join(raiz, 'carpeta', 'b'), 'hola')
    writeFileSync(join(raiz, 'a'), 'mundo')
    writeFileSync(join(raiz, 'release.json'), '{}')
    const archivos = calcularArchivos(raiz)
    assert.deepEqual(Object.keys(archivos), ['a', 'carpeta/b'])
    assert.equal(archivos['carpeta/b'], createHash('sha256').update('hola').digest('hex'))
  } finally {
    rmSync(raiz, { recursive: true, force: true })
  }
})

import { execFileSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { copiarFuentes, publicar } from './publicar.js'
import { generateKeyPairSync } from 'node:crypto'
import { publicaDesdePrivada, verificarFirma } from '../supervisor/firma.js'

// Par de claves solo para las pruebas; la privada se guarda fuera del repo temporal.
const privada = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' })
const carpetaClaves = mkdtempSync(join(tmpdir(), 'publicar-claves-'))
const clavePrivada = join(carpetaClaves, 'firma.pem')
writeFileSync(clavePrivada, privada)

// Crea un repositorio aislado que nunca puede afectar a las ramas reales.
function repositorio(comprobar) {
  const raiz = mkdtempSync(join(tmpdir(), 'publicar-repo-'))
  const git = (...argumentos) => execFileSync('git', argumentos, { cwd: raiz, encoding: 'utf8', stdio: 'pipe' }).trim()
  try {
    git('init', '-b', 'main')
    git('config', 'user.name', 'Pruebas')
    git('config', 'user.email', 'pruebas@example.invalid')
    const paquete = { name: 'prueba', version: '1.0.0', buzzi: { protocolo: 1, formatoDatos: 1 } }
    writeFileSync(join(raiz, 'package.json'), JSON.stringify(paquete))
    writeFileSync(join(raiz, 'package-lock.json'), JSON.stringify({
      name: 'prueba', version: '1.0.0', lockfileVersion: 3,
      packages: { '': { name: 'prueba', version: '1.0.0' } },
    }))
    writeFileSync(join(raiz, 'config.json'), '{}')
    writeFileSync(join(raiz, '.gitignore'), 'worktrees/\n')
    for (const carpeta of ['config', 'core', 'apps', 'supervisor', 'instalador', 'docs', 'scripts']) mkdirSync(join(raiz, carpeta))
    mkdirSync(join(raiz, 'core', 'test'))
    writeFileSync(join(raiz, 'core', 'servidor.js'), 'servidor')
    writeFileSync(join(raiz, 'core', 'servidor.test.js'), 'prueba')
    writeFileSync(join(raiz, 'core', 'test', 'datos'), 'prueba')
    writeFileSync(join(raiz, 'supervisor', 'index.js'), 'supervisor')
    writeFileSync(join(raiz, 'supervisor', 'clave-publica.pem'), publicaDesdePrivada(privada))
    writeFileSync(join(raiz, 'instalador', 'instalar.ps1'), 'instalador')
    writeFileSync(join(raiz, 'docs', 'documento'), 'documento')
    writeFileSync(join(raiz, 'scripts', 'herramienta'), 'herramienta')
    git('add', '.')
    git('commit', '-m', 'inicial')
    comprobar(raiz, git)
  } finally {
    rmSync(raiz, { recursive: true, force: true })
  }
}

test('selecciona archivos sin pruebas ni herramientas', () => {
  repositorio(raiz => {
    const destino = join(raiz, 'worktrees', 'copia')
    mkdirSync(destino, { recursive: true })
    copiarFuentes(raiz, destino)
    assert.ok(existsSync(join(destino, 'core', 'servidor.js')))
    assert.ok(existsSync(join(destino, 'supervisor', 'index.js')))
    assert.ok(existsSync(join(destino, 'instalador', 'instalar.ps1')))
    for (const ruta of ['core/test', 'core/servidor.test.js', 'docs', 'scripts']) {
      assert.equal(existsSync(join(destino, ruta)), false, ruta)
    }
  })
})

test('publica un manifiesto íntegro y rechaza una segunda publicación idéntica', () => {
  repositorio((raiz, git) => {
    const release = publicar({ raiz, puertas: () => {}, clavePrivada, ahora: () => new Date(2026, 11, 16) })
    const destino = join(raiz, 'worktrees', '.estable')
    const manifiesto = JSON.parse(readFileSync(join(destino, 'release.json'), 'utf8'))
    assert.deepEqual(manifiesto.archivos, calcularArchivos(destino))
    assert.deepEqual(Object.keys(manifiesto.archivos), Object.keys(manifiesto.archivos).sort())
    assert.equal(manifiesto.version, release.version)
    const firma = readFileSync(join(destino, 'release.json.firma'), 'utf8')
    assert.ok(verificarFirma(readFileSync(join(destino, 'release.json')), firma, publicaDesdePrivada(privada)))
    assert.equal(git('tag', '--list'), release.version)
    assert.throws(() => publicar({ raiz, puertas: () => {}, clavePrivada }), /Nada que publicar/)
    // Tras "Nada que publicar" el árbol estable queda limpio y se puede publicar un cambio.
    assert.equal(git('-C', destino, 'status', '--porcelain'), '')
    writeFileSync(join(raiz, 'config.json'), '{"cambio":true}\n')
    git('commit', '-qam', 'cambio')
    const segunda = publicar({ raiz, puertas: () => {}, clavePrivada, ahora: () => new Date(2026, 11, 16) })
    assert.equal(segunda.version, 'v2026.12.16-2')
  })
})

test('rechaza ramas distintas de main y cambios sin confirmar', () => {
  repositorio((raiz, git) => {
    git('switch', '-c', 'otra')
    assert.throws(() => publicar({ raiz, puertas: () => {}, clavePrivada }), /main/)
    git('switch', 'main')
    writeFileSync(join(raiz, 'sucio'), 'cambio')
    assert.throws(() => publicar({ raiz, puertas: () => {}, clavePrivada }), /limpio/)
    assert.equal(git('tag', '--list'), '')
    assert.equal(git('branch', '--list', 'estable'), '')
  })
})

test('sin clave o con una clave que no casa no se publica nada', () => {
  repositorio((raiz, git) => {
    assert.throws(() => publicar({ raiz, puertas: () => {}, clavePrivada: join(carpetaClaves, 'no-existe.pem') }), /clave de firma/)
    const otra = join(carpetaClaves, 'otra.pem')
    writeFileSync(otra, generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }))
    assert.throws(() => publicar({ raiz, puertas: () => {}, clavePrivada: otra }), /no casa/)
    assert.equal(git('tag', '--list'), '')
    assert.equal(git('branch', '--list', 'estable'), '')
  })
})

test('las dependencias se publican sin los enlaces de .bin', () => {
  repositorio(raiz => {
    const huella = createHash('sha256').update(readFileSync(join(raiz, 'package-lock.json'))).digest('hex')
    const modulos = join(raiz, 'worktrees', '.deps', huella, 'node_modules')
    mkdirSync(join(modulos, '.bin'), { recursive: true })
    mkdirSync(join(modulos, 'paquete'))
    writeFileSync(join(modulos, 'paquete', 'index.js'), 'paquete')
    symlinkSync('../paquete/index.js', join(modulos, '.bin', 'orden'))
    const { archivos } = publicar({ raiz, puertas: () => {}, clavePrivada })
    assert.ok(archivos['node_modules/paquete/index.js'])
    assert.equal(Object.keys(archivos).some(ruta => ruta.includes('.bin')), false)
  })
})
