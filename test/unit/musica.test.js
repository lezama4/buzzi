import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { duracionPaso, notasEn, temaPara, TEMAS, variacionDe } from '../../core/cliente/host/musica.js'
import { FASE } from '../../core/compartido/eventos.js'

const carpeta = new URL('../../apps/buzzi/minijuegos/', import.meta.url)
const metas = readdirSync(carpeta).map(id => JSON.parse(readFileSync(new URL(id + '/meta.json', carpeta))))
const jugando = id => {
  const meta = metas.find(meta => meta.id === id)
  return temaPara(FASE.JUGANDO, 'buzzi', { id, meta })
}

test('hay silencio donde hay que escuchar, contar, callar o usar el micro', () => {
  for (const id of ['que-suena', 'tararea', 'voces-locas', 'ritmo-loco', 'cuenta-a-ciegas', 'cosquillas', 'infla-el-globo']) {
    assert.equal(jugando(id), null, id)
    // Su explicación tampoco lleva música: la demostración de algunos suena.
    assert.equal(temaPara(FASE.EXPLICACION, 'buzzi', { id }), null, id)
  }
  assert.equal(temaPara(FASE.JUGANDO, 'bingo', null), null)
  assert.equal(temaPara(FASE.JUGANDO, 'karts', null), null)
})

test('cada pantalla tiene su tema y todos existen', () => {
  assert.equal(temaPara(FASE.SALA), 'sala')
  assert.equal(temaPara(FASE.PODIO), 'final')
  assert.equal(jugando('machaca-boton'), 'movido')
  assert.equal(jugando('el-mentiroso'), 'tranquilo')
  for (const { id } of metas) assert.ok(jugando(id) === null || TEMAS[jugando(id)], id)
})

test('los temas duran, repiten igual y no se salen de notas razonables', () => {
  for (const [tema, { acordes }] of Object.entries(TEMAS)) {
    assert.equal(acordes.length, 16)
    const total = 16 * acordes.length
    assert.ok(total * duracionPaso(tema) > 25, tema)
    // Tres vueltas distintas y vuelta a empezar.
    const vuelta = n => Array.from({ length: total }, (_, paso) => notasEn(tema, n * total + paso))
    assert.deepEqual(vuelta(0), vuelta(3))
    assert.notDeepEqual(vuelta(0), vuelta(1))
    assert.notDeepEqual(vuelta(1), vuelta(2))
    for (let paso = 0; paso < total; paso++) {
      for (const { midi } of notasEn(tema, paso)) assert.ok(midi === undefined || (midi >= 28 && midi <= 96), tema + ' ' + paso)
    }
  }
})

test('cada juego tiene su versión, siempre la misma, y ninguna se sale del registro', () => {
  const versiones = new Set()
  for (const { id } of metas) {
    const variacion = variacionDe(id)
    assert.deepEqual(variacion, variacionDe(id))
    versiones.add(JSON.stringify(variacion))
    const tema = jugando(id)
    if (!tema) continue
    for (let paso = 0; paso < 16 * 16 * 3; paso++) {
      for (const { midi } of notasEn(tema, paso, variacion)) assert.ok(midi === undefined || (midi >= 28 && midi <= 96), id)
    }
  }
  assert.ok(versiones.size > 20, 'versiones distintas: ' + versiones.size)
})
