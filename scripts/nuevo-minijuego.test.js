import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { crearJuego } from './nuevo-minijuego.js'

test('el nuevo generador conserva la plantilla y admite nombre', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'kabi-minijuego-'))
  try {
    mkdirSync(join(raiz, 'scripts'), { recursive: true })
    cpSync('scripts/plantilla', join(raiz, 'scripts', 'plantilla'), { recursive: true })
    crearJuego('mi-juego', { raiz, nombre: 'Mi juego' })
    const meta = JSON.parse(readFileSync(join(raiz, 'apps/buzzi/minijuegos/mi-juego/meta.json'), 'utf8'))
    assert.equal(meta.nombre, 'Mi juego')
  } finally {
    rmSync(raiz, { recursive: true, force: true })
  }
})

test('el alias obsoleto avisa sin necesidad de crear archivos', () => {
  const proceso = spawnSync(process.execPath, ['scripts/nuevo-juego.js'], { encoding: 'utf8' })
  assert.notEqual(proceso.status, 0)
  assert.match(proceso.stderr, /obsoleto/)
})

test('la CLI admite el nombre como argumento posicional', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'kabi-minijuego-cli-'))
  try {
    mkdirSync(join(raiz, 'scripts'), { recursive: true })
    cpSync('scripts/plantilla', join(raiz, 'scripts', 'plantilla'), { recursive: true })
    const script = join(process.cwd(), 'scripts', 'nuevo-minijuego.js')
    const proceso = spawnSync(process.execPath, [script, 'mi-juego', 'Juego de prueba'], { cwd: raiz, encoding: 'utf8' })
    assert.equal(proceso.status, 0, proceso.stderr)
    const meta = JSON.parse(readFileSync(join(raiz, 'apps/buzzi/minijuegos/mi-juego/meta.json'), 'utf8'))
    assert.equal(meta.nombre, 'Juego de prueba')
  } finally {
    rmSync(raiz, { recursive: true, force: true })
  }
})
