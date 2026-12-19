import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { crearBancoPersonajes } from '../apps/quien-es-quien/personajes.js'
import QuienEsQuien from '../apps/quien-es-quien/server.js'
import { ACCION, FASE, INPUT } from '../core/compartido/eventos.js'
import { Sesion } from '../core/servidor/sesion.js'

const manifest = JSON.parse(readFileSync(new URL('../apps/quien-es-quien/manifest.json', import.meta.url), 'utf8'))
const PERSONAJES = 'quien-es-quien/personajes'
const TABLEROS = 'recorridos/quien-es-quien'
const banco = crearBancoPersonajes()
const firma = ids => createHash('sha256').update(JSON.stringify([...ids].sort())).digest('hex')

function temporal(t) {
  const dirDatos = mkdtempSync(join(tmpdir(), 'quien-tableros-'))
  t.after(() => rmSync(dirDatos, { recursive: true, force: true }))
  const archivo = join(dirDatos, 'historial-familia.json')
  return { dirDatos, archivo, historial: () => JSON.parse(readFileSync(archivo, 'utf8')).historial }
}

function sesion(t, dirDatos, reloj = { ms: 0 }) {
  const jugadores = ['a', 'b'].map(id => ({
    id, nombre: 'Alias ficticio ' + id, avatar: '⭐', cpu: false, conectado: true, puntos: 0, control: 'normal',
  }))
  const sala = { codigo: 'QAAA', jugadores, dispositivos: new Map(jugadores.map(j => [j.id, {}])),
    anfitrionId: 'a', puntosNoche: {} }
  const apps = new Map([[manifest.id, { manifest, Clase: QuienEsQuien }]])
  const instancia = new Sesion({
    sala, apps, registro: new Map(), dirDatos, ahora: () => reloj.ms, aleatorio: () => .9999,
  })
  instancia.presentador = { decir() {}, limpiar() {}, tick() {} }
  t.after(() => instancia.cerrar())
  return instancia
}

function empezar(instancia) {
  if (instancia.fase === FASE.SALA) instancia.accion(ACCION.EMPEZAR)
  instancia.accion(ACCION.MENU_OK)
  assert.equal(instancia.fase, FASE.PREPARAR)
  instancia.accion(ACCION.MENU_OK)
  if (instancia.fase === FASE.EXPLICACION) instancia.accion(ACCION.SALTAR)
  assert.equal(instancia.fase, FASE.JUGANDO)
}

function ver(instancia) {
  const a = instancia.estadoJugador('a').estado
  const b = instancia.estadoJugador('b').estado
  const ids = a.tablero.map(({ id }) => id)
  assert.deepEqual(b.tablero.map(({ id }) => id), ids)
  assert.equal(a.tablero.length, 24)
  assert.equal(new Set(ids).size, 24)
  assert.notEqual(a.secreto, b.secreto)
  assert.ok(ids.includes(a.secreto) && ids.includes(b.secreto))
  assert.ok(!JSON.stringify(instancia.estadoHost()).includes(a.secreto))
  assert.ok(!JSON.stringify(instancia.estadoHost()).includes(b.secreto))
  return { ids, secretos: [a.secreto, b.secreto] }
}

test('dos sesiones, mismos 24 IDs iniciales en orden distinto: protege el conjunto sin sortear otros secretos', t => {
  const { dirDatos, historial } = temporal(t)
  const primera = sesion(t, dirDatos)
  empezar(primera)
  const a = ver(primera)
  assert.deepEqual(a.ids, banco.slice(0, 24).map(p => p.id))
  primera.cerrar()

  const segunda = sesion(t, dirDatos)
  empezar(segunda)
  const b = ver(segunda)
  assert.notEqual(firma(a.ids), firma(b.ids))
  assert.deepEqual([...a.secretos, ...b.secretos], banco.slice(0, 4).map(p => p.id))
  assert.ok(b.ids.includes(banco[24].id))
  segunda.input('a', { tipo: INPUT.VOTO, valor: 'descartar:' + banco[24].id }, 0)
  assert.equal(segunda.estadoJugador('a').estado.tablero.find(p => p.id === banco[24].id).descartado, true)
  assert.deepEqual(new Set(Object.keys(historial()[TABLEROS])), new Set([firma(a.ids), firma(b.ids)]))
  assert.deepEqual(new Set(Object.keys(historial()[PERSONAJES])), new Set([...a.secretos, ...b.secretos]))
})

test('diez partidas en dos sesiones: firmas únicas y solo se consumen los veinte secretos mostrados', t => {
  const { dirDatos, historial } = temporal(t)
  const tableros = new Set()
  const secretos = new Set()
  for (let bloque = 0; bloque < 2; bloque++) {
    const reloj = { ms: 0 }
    const partida = sesion(t, dirDatos, reloj)
    for (let i = 0; i < 5; i++) {
      empezar(partida)
      const mostrado = ver(partida)
      tableros.add(firma(mostrado.ids))
      for (const id of mostrado.secretos) secretos.add(id)
      assert.deepEqual(ver(partida), mostrado)
      const portavoz = ['a', 'b'].find(id => partida.estadoJugador(id).estado.puedeAdivinar)
      const rival = partida.estadoJugador(portavoz === 'a' ? 'b' : 'a').estado.secreto
      partida.input(portavoz, { tipo: INPUT.VOTO, valor: 'adivinar:' + rival }, reloj.ms)
      reloj.ms += 4000
      partida.tick()
      assert.equal(partida.fase, FASE.RESULTADOS)
      partida.accion(ACCION.SIGUIENTE)
      assert.equal(partida.fase, FASE.MENU)
    }
    partida.cerrar()
  }
  assert.equal(tableros.size, 10)
  assert.equal(secretos.size, 20)
  assert.deepEqual(new Set(Object.keys(historial()[TABLEROS])), tableros)
  assert.deepEqual(new Set(Object.keys(historial()[PERSONAJES])), secretos)
  assert.doesNotMatch(JSON.stringify(historial()[TABLEROS]), /Alias|foto|secreto|rasgos/)
})

test('solo el primer mando autorizado registra el tablero; mirar la tele o abandonar no consume contenido', t => {
  const { dirDatos, archivo, historial } = temporal(t)
  const partida = sesion(t, dirDatos)
  empezar(partida)
  assert.equal(partida.estadoHost().juego.estado.equipos[0].levantadas, 24)
  const juego = partida.juego
  juego.getPlayerState('intruso')
  partida.input('a', { tipo: INPUT.VOTO, valor: 'descartar:' + banco[0].id }, 0)
  assert.equal(partida.estadoHost().juego.estado.equipos[0].levantadas, 24)
  assert.equal(existsSync(archivo), false)
  partida.accion(ACCION.VOLVER_MENU)
  assert.equal(existsSync(archivo), false)

  empezar(partida)
  const a = partida.estadoJugador('a').estado
  assert.deepEqual(Object.keys(historial()[PERSONAJES]), [a.secreto])
  assert.deepEqual(Object.keys(historial()[TABLEROS]), [firma(a.tablero.map(p => p.id))])
})

test('si los 16 candidatos de recorrido ya existen, se rechaza sin publicar ni consumir secretos', t => {
  const { dirDatos, archivo, historial } = temporal(t)
  const coincidencias = Object.fromEntries(Array.from({ length: 16 }, (_, i) => {
    const ids = [...banco.slice(0, 2), ...banco.slice(i + 2, i + 24)].map(p => p.id)
    return [firma(ids), '2026-01-01T00:00:00.000Z']
  }))
  writeFileSync(archivo, JSON.stringify({ formato: 1, historial: { [TABLEROS]: coincidencias } }))
  const partida = sesion(t, dirDatos)
  empezar(partida)
  assert.throws(() => partida.juego.getPlayerState('a'), /No se pudo generar un recorrido nuevo/)
  assert.deepEqual(historial(), { [TABLEROS]: coincidencias })
})
