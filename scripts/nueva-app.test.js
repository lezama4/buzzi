import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { crearApp } from './nueva-app.js'
import { validarManifest } from './validar.js'
import { cargarApps } from '../core/servidor/registro.js'
import { Sesion } from '../core/servidor/sesion.js'
import { ACCION, FASE } from '../core/compartido/eventos.js'

test('genera una app y su test se ejecuta en una raíz temporal', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'kabi-app-'))
  try {
    mkdirSync(join(raiz, 'core', 'compartido'), { recursive: true })
    cpSync('core/compartido/JuegoBase.js', join(raiz, 'core', 'compartido', 'JuegoBase.js'))
    writeFileSync(join(raiz, 'package.json'), '{"type":"module"}')
    const destino = crearApp('mi-app', { raiz, nombre: 'Mi "app"' })
    const manifest = JSON.parse(readFileSync(join(destino, 'manifest.json'), 'utf8'))
    assert.deepEqual(validarManifest(manifest, 'mi-app'), [])
    assert.equal(manifest.nombre, 'Mi "app"')
    assert.equal(manifest.estado, 'proximamente')
    const prueba = spawnSync(process.execPath, ['--test', join(destino, 'server.test.js')], { encoding: 'utf8' })
    assert.equal(prueba.status, 0, prueba.stderr + prueba.stdout)
    assert.throws(() => crearApp('mi-app', { raiz }), /ya existe/)
    for (const id of ['a', 'Mal', '../salida', '1app']) assert.throws(() => crearApp(id, { raiz }), /id/)
  } finally {
    rmSync(raiz, { recursive: true, force: true })
  }
})

test('el catálogo permite jugar a las apps disponibles y mantiene las próximas bloqueadas', async () => {
  const apps = await cargarApps(join(process.cwd(), 'apps'))
  const sala = { jugadores: [], dispositivos: new Map(), puntosNoche: {} }
  const sesion = new Sesion({ sala, apps, registro: new Map(), partidaRapida: [] })
  assert.equal(sesion.seleccion, 'buzzi')
  assert.deepEqual([...apps.keys()], [
    'buzzi', 'bingo', 'quien-es-quien', 'penaltis', 'parchis', 'barracas', 'obstaculos', 'carriles', 'karts',
  ])
  sesion.fase = FASE.MENU
  assert.equal(apps.get('bingo').manifest.estado, 'disponible')
  assert.equal(apps.get('quien-es-quien').manifest.estado, 'disponible')
  assert.equal(apps.get('barracas').manifest.estado, 'disponible')
  assert.equal(apps.get('parchis').manifest.estado, 'disponible')
  assert.equal(apps.get('penaltis').manifest.estado, 'disponible')
  for (const id of ['obstaculos', 'carriles', 'karts']) {
    const app = apps.get(id)
    assert.equal(app.manifest.estado, 'proximamente')
    assert.equal(app.manifest.admite_cpu, true)
    assert.ok(sesion.estadoHost().apps.some(manifest => manifest.id === id))
    sesion.seleccion = id
    sesion.accion(ACCION.MENU_OK)
    assert.equal(sesion.fase, FASE.MENU)
    assert.equal(sesion.app, null)
  }
})
