import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cargarJuegos } from '../core/servidor/registro.js'
import { crearContenidoDeSesion } from '../core/servidor/sesion.js'
import Partida from '../apps/buzzi/server.js'

test('la rápida de F4 reserva las cadenas y el dibujo para grupos humanos compatibles', async () => {
  const { partidaRapida } = JSON.parse(readFileSync(new URL('../config.json', import.meta.url)))
  const registro = await cargarJuegos('apps/buzzi/minijuegos')
  const disponibles = (n, conCpu = false) => Partida.elegirMinijuegos(registro, partidaRapida, n, { modo: 'rapida' }, conCpu)
    .map(juego => juego.meta.id)
  for (const n of [1, 2, 3, 4, 5]) {
    const juegos = disponibles(n)
    assert.ok(juegos.includes('zoom-extremo'))
    assert.ok(juegos.includes('que-suena'))
    assert.equal(juegos.includes('dibuja-y-acierta'), n >= 2)
    assert.equal(juegos.includes('telefono-escacharrado'), n >= 3)
    assert.equal(new Set(juegos).size, juegos.length)
  }
  assert.ok(!disponibles(3, true).includes('telefono-escacharrado'))
  assert.ok(!disponibles(3, true).includes('dibuja-y-acierta'))
})

test('Teléfono puede sugerir plantillas después de agotar las frases y no gasta sugerencias en la demo', t => {
  const dirSaves = mkdtempSync(join(tmpdir(), 'buzzi-f4-historial-'))
  t.after(() => rmSync(dirSaves, { recursive: true, force: true }))
  const contenido = crearContenidoDeSesion({ dirSaves })
  const id = 'telefono-escacharrado'
  const banco = contenido.paraMinijuego(id, false)
  const demo = contenido.paraMinijuego(id, true)
  const [ejemplo] = demo.elegir('demo', 1)
  demo.mostrado('demo', ejemplo.id)
  assert.equal(contenido.restanteMinijuego(id), 141)
  for (const frase of banco.elegir('frases', 60)) banco.mostrado('frases', frase.id)
  assert.equal(banco.restante('frases'), 0)
  assert.equal(contenido.restanteMinijuego(id), 81)
  assert.equal(banco.elegir('plantillas', 5).length, 5)
})
