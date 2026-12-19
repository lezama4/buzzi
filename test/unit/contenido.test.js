import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { borrarHistorialesDePresentador, crearContenido, idDeContenido, normalizar } from '../../core/servidor/contenido/index.js'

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

test('si el disco no deja escribir, el contenido sigue sin repetirse durante la noche', t => {
  conDirectorio(dirSaves => {
    const avisos = t.mock.method(console, 'warn', () => {})
    const servicio = crearContenido({ dirSaves })
    servicio.cargar('frases', [{ texto: 'Hola' }, { texto: 'Adiós' }])
    chmodSync(dirSaves, 0o500)
    try {
      // Un juego marca lo mostrado en mitad de la partida: no puede fallar por culpa del disco.
      servicio.mostrado('frases', idDeContenido('hola'))
      servicio.mostrado('frases', idDeContenido('adios'))
      assert.equal(servicio.restante('frases'), 0)
      servicio.reiniciar('frases')
      assert.equal(servicio.restante('frases'), 2)
      assert.equal(avisos.mock.callCount(), 1)
    } finally {
      chmodSync(dirSaves, 0o700)
    }
    // Cuando el disco vuelve, el siguiente cambio se guarda entero.
    servicio.mostrado('frases', idDeContenido('hola'))
    const otro = crearContenido({ dirSaves })
    otro.cargar('frases', [{ texto: 'Hola' }, { texto: 'Adiós' }])
    assert.equal(otro.restante('frases'), 1)
  })
})

test('un historial con forma rara se aparta y se empieza de cero', t => {
  const formas = ['null', '7', '"hola"', '[1,2]', '{"formato":1,"historial":null}', '{"formato":1,"historial":[1]}',
    '{"formato":1,"historial":{"frases":5}}', '{"formato":1,"historial":{"frases":null}}']
  t.mock.method(console, 'warn', () => {})
  for (const forma of formas) {
    conDirectorio(dirSaves => {
      writeFileSync(join(dirSaves, 'historial-familia.json'), forma)
      const servicio = crearContenido({ dirSaves })
      servicio.cargar('frases', [{ texto: 'Hola' }, { texto: 'Adiós' }])
      assert.equal(servicio.restante('frases'), 2, forma)
      servicio.mostrado('frases', idDeContenido('hola'))
      assert.equal(servicio.restante('frases'), 1, forma)
      assert.ok(readdirSync(dirSaves).some(archivo => archivo.includes('.roto-')), forma)
    })
  }
})

test('borra los historiales de presentador de otras noches y respeta el resto', () => {
  conDirectorio(dirSaves => {
    for (const nombre of ['historial-presentador-ABCD.json', 'historial-presentador-WXYZ.json', 'historial-familia.json',
      'historial-presentador.json', 'recuerdos.json']) writeFileSync(join(dirSaves, nombre), '{}')
    borrarHistorialesDePresentador(dirSaves, 'presentador-WXYZ')
    assert.deepEqual(readdirSync(dirSaves).sort(), ['historial-familia.json', 'historial-presentador-WXYZ.json',
      'historial-presentador.json', 'recuerdos.json'])
    // Un directorio que no existe no es un error.
    borrarHistorialesDePresentador(join(dirSaves, 'no-existe'), 'presentador-WXYZ')
  })
})
