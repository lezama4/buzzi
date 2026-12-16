import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { get } from 'node:http'
import { join } from 'node:path'
import test from 'node:test'
import express from 'express'
import { montarAdmin } from '../../core/servidor/admin.js'
import { arrancar } from '../../core/servidor/index.js'

async function preparar(t, direccion = '127.0.0.1') {
  const dirDatos = await mkdtemp(join(tmpdir(), 'admin-'))
  await mkdir(join(dirDatos, 'copias'))
  await writeFile(join(dirDatos, 'copias', '2026-12-16.zip'), 'copia')
  await writeFile(join(dirDatos, 'fallidas.json'), JSON.stringify({ formato: 1, versiones: ['v2026.12.16-1', '/secreto/clave', 'secreto'] }))
  await writeFile(join(dirDatos, 'supervisor.log'), 'Versión v2026.12.16-1 descartada; se restauró la instalación anterior.\n')
  const app = express()
  app.use((req, _res, next) => { Object.defineProperty(req.socket, 'remoteAddress', { value: direccion }); next() })
  let solicitadas = 0
  let disponible = true
  let fase = 'jugando'
  const sala = { jugadores: [{ id: 'leire', nombre: 'Leire' }], mandos: new Map([['leire', {}]]),
    latencia: () => ({ media: 50, p95: 61, jitter: 8 }), sesion: { get fase() { return fase } } }
  montarAdmin(app, { dirDatos, version: { version: 'v2026.12.16-2' },
    obtenerEstado: () => ({ anterior: 'v2026.12.16-1', preparada: 'v2026.12.16-3', secreto: '/clave' }),
    obtenerSala: () => sala, supervisor: () => {},
    enviar: { disponible: () => disponible, rollback: () => { solicitadas++ } } })
  const servidor = app.listen(0, '127.0.0.1')
  await new Promise(resolve => servidor.once('listening', resolve))
  t.after(async () => { await new Promise(resolve => servidor.close(resolve)); await rm(dirDatos, { recursive: true, force: true }) })
  return { url: `http://127.0.0.1:${servidor.address().port}`, dirDatos, solicitadas: () => solicitadas,
    setFase: valor => { fase = valor }, sinSupervisor: () => { disponible = false } }
}

test('Admin rechaza accesos desde fuera de loopback y hosts no locales', async t => {
  const e = await preparar(t, '192.168.1.40')
  for (const ruta of ['/admin', '/api/admin', '/api/admin/rollback', '/core/cliente/admin/admin.js']) {
    assert.equal((await fetch(e.url + ruta, { method: ruta.endsWith('rollback') ? 'POST' : 'GET' })).status, 403)
  }
})

test('Admin muestra datos acotados, latencia y aplaza rollback sin supervisor falso', async t => {
  const e = await preparar(t)
  const respuesta = await fetch(e.url + '/api/admin')
  const texto = await respuesta.text()
  assert.ok(!texto.includes(e.dirDatos) && !texto.includes('/clave') && !texto.includes('secreto'))
  const datos = JSON.parse(texto)
  assert.deepEqual(datos.fallidas, ['v2026.12.16-1'])
  assert.match(datos.aviso, /v2026\.12\.16-1/)
  assert.deepEqual(datos.copias, [{ fecha: '2026-12-16', tamano: 5 }])
  assert.equal(datos.dispositivos[0].aviso, true)
  assert.equal((await fetch(e.url + '/api/admin/rollback', { method: 'POST' })).status, 403)
  assert.equal((await fetch(e.url + '/api/admin/rollback', { method: 'POST', headers: { 'X-KabiGames-Admin': '1', Origin: 'https://atacante.example' } })).status, 403)
  const opciones = { method: 'POST', headers: { 'X-KabiGames-Admin': '1' } }
  const pendiente = await fetch(e.url + '/api/admin/rollback', opciones)
  assert.equal(pendiente.status, 202)
  assert.match((await pendiente.json()).mensaje, /próximo punto seguro/)
  assert.equal(e.solicitadas(), 1)
  e.sinSupervisor()
  const sin = await fetch(e.url + '/api/admin/rollback', opciones)
  assert.equal(sin.status, 503)
  assert.equal((await sin.json()).mensaje, 'No hay supervisor')
})

test('Servidor real sirve admin y rechaza host ajeno', async t => {
  const datos = await mkdtemp(join(tmpdir(), 'admin-real-'))
  const servidor = await arrancar({ puerto: 0, dirDatos: datos })
  t.after(async () => { await servidor.cerrar(); await rm(datos, { recursive: true, force: true }) })
  const url = `http://127.0.0.1:${servidor.puerto}`
  assert.equal((await fetch(url + '/admin')).status, 200)
  const codigo = await new Promise((resolve, reject) => get(url + '/api/admin', { headers: { host: 'atacante.example' } }, res => { res.resume(); resolve(res.statusCode) }).on('error', reject))
  assert.equal(codigo, 403)
})
