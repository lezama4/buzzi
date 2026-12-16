import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crearContenido, idDeContenido, normalizar } from '../../core/servidor/contenido/index.js'

// Aísla el historial de cada prueba.
function conDirectorio(comprobar) {
  const dirSaves = mkdtempSync(join(tmpdir(), 'contenido-'))
  try {
    comprobar(dirSaves)
  } finally {
    rmSync(dirSaves, { recursive: true, force: true })
  }
}

test('normaliza texto y genera identificadores estables', () => {
  assert.equal(normalizar('¿Quién es MÁS  rápido?'), 'quien es mas rapido')
  assert.equal(idDeContenido('Hola!'), idDeContenido('hola'))
  assert.match(idDeContenido('hola'), /^[0-9a-f]{12}$/)
})

test('excluye lo mostrado, deduplica y persiste el historial sin temporal', () => {
  conDirectorio(dirSaves => {
    const servicio = crearContenido({ dirSaves, ahora: () => new Date('2020-01-02T00:00:00Z') })
    const elementos = [{ texto: 'Hola!' }, { texto: 'hola' }, { texto: 'Adiós' }]
    servicio.cargar('frases', elementos)
    assert.equal(servicio.restante('frases'), 2)
    servicio.mostrado('frases', idDeContenido('hola'))
    assert.equal(servicio.restante('frases'), 1)
    assert.deepEqual(servicio.elegir('frases', 5).map(elemento => elemento.texto), ['Adiós'])
    const guardado = JSON.parse(readFileSync(join(dirSaves, 'historial-familia.json'), 'utf8'))
    assert.equal(guardado.formato, 1)
    assert.equal(guardado.historial.frases[idDeContenido('hola')], '2020-01-02T00:00:00.000Z')
    assert.ok(!readdirSync(dirSaves).some(archivo => archivo.endsWith('.tmp')))
    const otro = crearContenido({ dirSaves })
    otro.cargar('frases', elementos)
    assert.equal(otro.restante('frases'), 1)
  })
})

test('lee el historial anterior a D1 sin perder las marcas al volver a guardar', () => {
  conDirectorio(dirSaves => {
    const archivo = join(dirSaves, 'historial-familia.json')
    writeFileSync(archivo, JSON.stringify({ formato: { a: '2020-01-02T00:00:00.000Z' } }))
    const servicio = crearContenido({ dirSaves })
    servicio.cargar('formato', [{ id: 'a' }, { id: 'b' }])
    assert.deepEqual(servicio.elegir('formato', 5).map(({ id }) => id), ['b'])
    servicio.mostrado('formato', 'b')
    const guardado = JSON.parse(readFileSync(archivo, 'utf8'))
    assert.equal(guardado.formato, 1)
    assert.equal(guardado.historial.formato.a, '2020-01-02T00:00:00.000Z')
    assert.ok(guardado.historial.formato.b)
  })
})

test('filtra por nivel y por criterio adicional', () => {
  conDirectorio(dirSaves => {
    const servicio = crearContenido({ dirSaves })
    servicio.cargar('juego', [
      { id: 'a', nivel: 'facil' }, { id: 'b', nivel: 'normal' },
      { id: 'c', nivel: 'todos' }, { id: 'd' },
    ])
    const opciones = { nivel: 'facil', filtro: elemento => elemento.id !== 'c' }
    assert.equal(servicio.restante('juego', opciones), 2)
    assert.deepEqual(servicio.elegir('juego', 4, opciones).map(elemento => elemento.id).sort(), ['a', 'd'])
  })
})

test('el mismo azar produce el mismo orden sin marcar elementos', () => {
  conDirectorio(dirSaves => {
    const primero = crearContenido({ dirSaves, aleatorio: () => 0.25 })
    const segundo = crearContenido({ dirSaves, aleatorio: () => 0.25 })
    const elementos = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    primero.cargar('juego', elementos)
    segundo.cargar('juego', elementos)
    assert.deepEqual(primero.elegir('juego', 3), segundo.elegir('juego', 3))
    assert.equal(primero.restante('juego'), 3)
  })
})

test('conserva un historial corrupto y empieza vacío', () => {
  conDirectorio(dirSaves => {
    writeFileSync(join(dirSaves, 'historial-familia.json'), '{')
    const servicio = crearContenido({ dirSaves })
    servicio.cargar('juego', [{ id: 'a' }])
    assert.equal(servicio.restante('juego'), 1)
    assert.ok(readdirSync(dirSaves).some(archivo => archivo.startsWith('historial-familia.json.roto-')))
  })
})

test('reinicia una colección o todo el historial', () => {
  conDirectorio(dirSaves => {
    const servicio = crearContenido({ dirSaves })
    servicio.cargar('uno', [{ id: 'a' }])
    servicio.cargar('dos', [{ id: 'b' }])
    servicio.mostrado('uno', 'a')
    servicio.mostrado('dos', 'b')
    servicio.reiniciar('uno')
    assert.equal(servicio.restante('uno'), 1)
    assert.equal(servicio.restante('dos'), 0)
    servicio.reiniciar('todo')
    assert.equal(servicio.restante('dos'), 1)
  })
})

test('mantiene historiales independientes al cambiar de perfil', () => {
  conDirectorio(dirSaves => {
    const servicio = crearContenido({ dirSaves })
    servicio.cargar('juego', [{ id: 'a' }])
    servicio.mostrado('juego', 'a')
    servicio.cambiarPerfil('otro')
    assert.equal(servicio.perfil(), 'otro')
    assert.equal(servicio.restante('juego'), 1)
    servicio.cambiarPerfil('familia')
    assert.equal(servicio.restante('juego'), 0)
  })
})
