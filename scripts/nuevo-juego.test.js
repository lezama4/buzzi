import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crearJuego } from './nuevo-juego.js'

// Aísla cada prueba y conserva la plantilla real del proyecto.
function conRaiz(comprobar) {
  const raiz = mkdtempSync(join(tmpdir(), 'jec-minijuego-'))
  try {
    mkdirSync(join(raiz, 'scripts'), { recursive: true })
    cpSync('scripts/plantilla', join(raiz, 'scripts', 'plantilla'), { recursive: true })
    comprobar(raiz)
  } finally {
    rmSync(raiz, { recursive: true, force: true })
  }
}

test('crea siete archivos con los marcadores sustituidos', () => {
  conRaiz(raiz => {
    crearJuego('mi-juego', { raiz, nombre: 'Mi "juego"' })
    const carpeta = join(raiz, 'apps/buzzi/minijuegos/mi-juego')
    assert.deepEqual(readdirSync(carpeta).sort(), [
      'host.css', 'host.js', 'meta.json', 'player.css', 'player.js', 'server.js', 'server.test.js',
    ])
    for (const archivo of readdirSync(carpeta)) {
      assert.ok(!readFileSync(join(carpeta, archivo), 'utf8').includes('{{'))
    }
    const meta = JSON.parse(readFileSync(join(carpeta, 'meta.json'), 'utf8'))
    assert.equal(meta.id, 'mi-juego')
    assert.equal(meta.nombre, 'Mi "juego"')
  })
})

test('conserva una ficha existente', () => {
  conRaiz(raiz => {
    const carpeta = join(raiz, 'apps/buzzi/minijuegos/mi-juego')
    mkdirSync(carpeta, { recursive: true })
    writeFileSync(join(carpeta, 'meta.json'), 'contenido existente')
    crearJuego('mi-juego', { raiz })
    assert.equal(readFileSync(join(carpeta, 'meta.json'), 'utf8'), 'contenido existente')
  })
})

for (const id of ['Mal', 'a', '1juego', 'con espacio']) {
  test(`rechaza el identificador ${id}`, () => {
    conRaiz(raiz => assert.throws(() => crearJuego(id, { raiz }), /id/))
  })
}
