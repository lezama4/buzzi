import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ACCION, FASE } from '../core/compartido/eventos.js'
import { Sesion } from '../core/servidor/sesion.js'
import { idDeContenido } from '../core/servidor/contenido/index.js'
import { crearBancoPersonajes, crearPersonajes } from '../apps/quien-es-quien/personajes.js'
import QuienEsQuien from '../apps/quien-es-quien/server.js'
import { retrato } from '../apps/quien-es-quien/player.js'

const manifest = JSON.parse(readFileSync(new URL('../apps/quien-es-quien/manifest.json', import.meta.url)))
const COLECCION = 'quien-es-quien/personajes'

function crearSesion(dirDatos, cantidad = 2) {
  const jugadores = Array.from({ length: cantidad }, (_, i) => ({
    id: `prueba-${i}`, nombre: `Invitado ${i}`, avatar: '⭐', cpu: false, conectado: true, puntos: 0, control: 'normal',
  }))
  const sala = { codigo: 'ABCD', jugadores, dispositivos: new Map(jugadores.map(jugador => [jugador.id, {}])),
    anfitrionId: jugadores[0].id, puntosNoche: {} }
  const apps = new Map([['quien-es-quien', { manifest, Clase: QuienEsQuien }]])
  const sesion = new Sesion({ sala, apps, registro: new Map(), partidaRapida: [], dirDatos, ahora: () => 0, aleatorio: () => 0 })
  sesion.presentador = { decir() {}, limpiar() {}, tick() {} }
  return sesion
}

function empezar(sesion) {
  if (sesion.fase === FASE.SALA) sesion.accion(ACCION.EMPEZAR)
  sesion.accion(ACCION.MENU_OK)
  assert.equal(sesion.fase, FASE.PREPARAR)
  sesion.accion(ACCION.MENU_OK)
  if (sesion.fase === FASE.EXPLICACION) sesion.accion(ACCION.SALTAR)
}

function secretos(sesion) {
  const a = sesion.estadoJugador('prueba-0').estado
  const b = sesion.estadoJugador('prueba-1').estado
  for (const tablero of [a.tablero, b.tablero]) {
    assert.equal(tablero.length, 24)
    assert.equal(new Set(tablero.map(p => p.id)).size, 24)
    assert.equal(new Set(tablero.map(p => p.nombre)).size, 24)
    assert.equal(new Set(tablero.map(p => JSON.stringify(p.rasgos))).size, 24)
  }
  assert.notEqual(a.secreto, b.secreto)
  assert.equal(Object.hasOwn(a, 'secretoRival'), false)
  assert.equal(Object.hasOwn(b, 'secretoRival'), false)
  const host = JSON.stringify(sesion.estadoHost())
  assert.ok(!host.includes(a.secreto) && !host.includes(b.secreto))
  return [a.secreto, b.secreto]
}

test('768 identidades dependen solo de rasgos y no de la serie ni del nombre', () => {
  const banco = crearBancoPersonajes()
  assert.equal(banco.length, 768)
  assert.equal(new Set(banco.map(p => p.id)).size, 768)
  assert.equal(new Set(banco.map(p => JSON.stringify(p.rasgos))).size, 768)
  assert.ok(banco.every(p => p.id === idDeContenido(JSON.stringify(p.rasgos))))
  const primera = crearPersonajes(1)
  const repetida = crearPersonajes(33)
  assert.deepEqual(primera.map(p => p.id), repetida.map(p => p.id))
  assert.deepEqual(primera.map(p => p.rasgos), repetida.map(p => p.rasgos))
})

test('partidas consecutivas y dos Sesion comparten historial, sin marcar los distractores', t => {
  const dir = mkdtempSync(join(tmpdir(), 'quien-historial-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const archivo = join(dir, 'historial-familia.json')
  const primera = crearSesion(dir)
  empezar(primera)
  assert.equal(primera.fase, FASE.JUGANDO)
  assert.equal(existsSync(archivo), false)
  const [a, b] = secretos(primera)
  let datos = JSON.parse(readFileSync(archivo, 'utf8'))
  assert.deepEqual(new Set(Object.keys(datos.historial[COLECCION])), new Set([a, b]))
  primera.accion(ACCION.VOLVER_MENU)
  empezar(primera)
  const [c, d] = secretos(primera)
  assert.equal(new Set([a, b, c, d]).size, 4)
  datos = JSON.parse(readFileSync(archivo, 'utf8'))
  assert.equal(Object.keys(datos.historial[COLECCION]).length, 4)
  primera.cerrar()
  const segunda = crearSesion(dir)
  empezar(segunda)
  const [e, f] = secretos(segunda)
  assert.equal(new Set([a, b, c, d, e, f]).size, 6)
  datos = JSON.parse(readFileSync(archivo, 'utf8'))
  assert.equal(Object.keys(datos.historial[COLECCION]).length, 6)
  assert.ok(!JSON.stringify(datos).includes('Invitado'))
  segunda.cerrar()
})

test('un secreto no enviado no se marca; el secreto CPU se registra al mostrarse la partida', t => {
  const dir = mkdtempSync(join(tmpdir(), 'quien-abandono-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const archivo = join(dir, 'historial-familia.json')
  const partida = crearSesion(dir)
  empezar(partida)
  const primer = partida.estadoJugador('prueba-0').estado.secreto
  let datos = JSON.parse(readFileSync(archivo, 'utf8'))
  assert.deepEqual(Object.keys(datos.historial[COLECCION]), [primer])
  partida.cerrar()
  const otra = crearSesion(join(dir, 'cpu'), 1)
  empezar(otra)
  assert.equal(otra.cpus.length, 1)
  otra.estadoJugador('prueba-0')
  datos = JSON.parse(readFileSync(join(dir, 'cpu', 'historial-familia.json'), 'utf8'))
  assert.equal(Object.keys(datos.historial[COLECCION]).length, 2)
  otra.cerrar()
})

test('con dos secretos restantes aún se juega; con cero se bloquea en preparación', t => {
  const dir = mkdtempSync(join(tmpdir(), 'quien-agotado-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const banco = crearBancoPersonajes()
  const historial = Object.fromEntries(banco.slice(0, -2).map(p => [p.id, '2026-01-01T00:00:00.000Z']))
  writeFileSync(join(dir, 'historial-familia.json'), JSON.stringify({ formato: 1, historial: { [COLECCION]: historial } }))
  const primera = crearSesion(dir)
  assert.equal(primera.contenido.restante(COLECCION), 2)
  empezar(primera)
  assert.equal(primera.fase, FASE.JUGANDO)
  const [a, b] = secretos(primera)
  assert.deepEqual(new Set([a, b]), new Set(banco.slice(-2).map(p => p.id)))
  assert.equal(primera.contenido.restante(COLECCION), 0)
  primera.cerrar()
  const segunda = crearSesion(dir)
  empezar(segunda)
  assert.equal(segunda.fase, FASE.PREPARAR)
  assert.match(segunda.errorPreparacion, /No quedan dos personajes secretos nuevos/)
  assert.equal(segunda.juego, null)
  segunda.cerrar()
})

test('con un único secreto disponible no inicia ni consume el último', t => {
  const dir = mkdtempSync(join(tmpdir(), 'quien-unico-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const banco = crearBancoPersonajes()
  const historial = Object.fromEntries(banco.slice(0, -1).map(p => [p.id, '2026-01-01T00:00:00.000Z']))
  writeFileSync(join(dir, 'historial-familia.json'), JSON.stringify({ formato: 1, historial: { [COLECCION]: historial } }))
  const sesion = crearSesion(dir)
  empezar(sesion)
  assert.equal(sesion.fase, FASE.PREPARAR)
  assert.match(sesion.errorPreparacion, /No quedan dos personajes secretos nuevos/)
  assert.equal(sesion.contenido.restante(COLECCION), 1)
  sesion.cerrar()
})


test('los 24 retratos reales del tablero son SVG diferentes', t => {
  const dir = mkdtempSync(join(tmpdir(), 'quien-retratos-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const sesion = crearSesion(dir)
  empezar(sesion)
  const tablero = sesion.estadoJugador('prueba-0').estado.tablero
  const anterior = globalThis.document
  globalThis.document = { createElementNS: (_ns, tipo) => ({
    tipo, atributos: {}, hijos: [],
    setAttribute(clave, valor) { this.atributos[clave] = String(valor) },
    append(...hijos) { this.hijos.push(...hijos) },
  }) }
  t.after(() => { globalThis.document = anterior })
  const retratos = tablero.map(personaje => JSON.stringify(retrato(personaje)))
  assert.equal(new Set(retratos).size, 24)
  assert.ok(retratos.every(retrato => !/https?:|href|image|script/.test(retrato)))
  sesion.cerrar()
})
