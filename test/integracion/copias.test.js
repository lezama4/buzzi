import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crearCopia } from '../../supervisor/copias.js'

async function preparar(t) {
  const datos = await mkdtemp(join(tmpdir(), 'kabigames-test-copias-'))
  t.after(() => rm(datos, { recursive: true, force: true }))
  return datos
}

test('la copia diaria se restaura, excluye copias y no se duplica', async t => {
  const datos = await preparar(t)
  await mkdir(join(datos, 'fotos'))
  await mkdir(join(datos, '.copia-vieja'))
  await writeFile(join(datos, 'fotos', 'familia.txt'), 'foto')
  await writeFile(join(datos, 'fotos', 'niño.txt'), 'álbum')
  await writeFile(join(datos, '.copia-vieja', 'privado'), 'anterior')
  const fecha = new Date(2026, 11, 16)
  assert.equal(await crearCopia(datos, fecha), true)
  assert.equal(await crearCopia(datos, fecha), false)
  assert.deepEqual(await readdir(join(datos, 'copias')), ['2026-12-16.zip'])
  const destino = join(datos, 'restauracion')
  await mkdir(destino)
  const archivo = join(datos, 'copias', '2026-12-16.zip')
  if (process.platform === 'win32') execFileSync('tar', ['-xf', archivo, '-C', destino])
  else execFileSync('unzip', ['-qq', archivo, '-d', destino])
  assert.equal(await readFile(join(destino, 'fotos', 'familia.txt'), 'utf8'), 'foto')
  assert.equal(await readFile(join(destino, 'fotos', 'niño.txt'), 'utf8'), 'álbum')
  assert.deepEqual(await readdir(destino), ['fotos'])
})

test('conserva solo las 14 copias más recientes', async t => {
  const datos = await preparar(t)
  await writeFile(join(datos, 'archivo'), 'contenido')
  for (let dia = 1; dia <= 16; dia++) await crearCopia(datos, new Date(2026, 0, dia))
  const copias = (await readdir(join(datos, 'copias'))).sort()
  assert.equal(copias.length, 14)
  assert.equal(copias[0], '2026-01-03.zip')
  assert.equal(copias.at(-1), '2026-01-16.zip')
})

test('admite datos vacíos y no sigue enlaces simbólicos', async t => {
  const datos = await preparar(t)
  assert.equal(await crearCopia(datos, new Date(2026, 0, 1)), true)
  if (process.platform === 'win32') return
  const { symlink } = await import('node:fs/promises')
  await symlink('/tmp', join(datos, 'enlace'))
  await assert.rejects(crearCopia(datos, new Date(2026, 0, 2)), /Tipo de archivo/)
  assert.deepEqual(await readdir(join(datos, 'copias')), ['2026-01-01.zip'])
})

test('una copia fallida no borra los respaldos existentes', async t => {
  if (process.platform === 'win32') return t.skip('La simulación usa un ejecutable de Unix')
  const datos = await preparar(t)
  const programas = await mkdtemp(join(tmpdir(), 'kabigames-herramientas-'))
  t.after(() => rm(programas, { recursive: true, force: true }))
  await mkdir(join(datos, 'copias'))
  await writeFile(join(datos, 'archivo'), 'contenido')
  await writeFile(join(datos, 'copias', '2026-01-01.zip'), 'copia anterior')
  await writeFile(join(programas, 'zip'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
  const anterior = process.env.PATH
  process.env.PATH = programas
  try {
    await assert.rejects(crearCopia(datos, new Date(2026, 0, 2)))
  } finally {
    process.env.PATH = anterior
  }
  assert.deepEqual(await readdir(join(datos, 'copias')), ['2026-01-01.zip'])
})
