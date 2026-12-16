import assert from 'node:assert/strict'
import test from 'node:test'
import { FASE_CARGA, INPUT } from '../../core/compartido/eventos.js'
import { normalizarAccion } from '../../core/entrada/acciones.js'

test('las acciones sin datos solo conservan el tipo, no los datos de transporte', () => {
  for (const tipo of [INPUT.PULSAR, INPUT.CONFIRMAR, INPUT.ACCION, INPUT.SECUNDARIA, INPUT.SALTAR]) {
    assert.deepEqual(normalizarAccion({ tipo, t: 4, ronda: 1, seq: 3, valor: 0 }), { tipo })
  }
})

test('el color conserva un entero y lo recorta al intervalo de la paleta', () => {
  for (const [valor, esperado] of [[-2, 0], [1, 1], [4, 3]]) {
    assert.deepEqual(normalizarAccion({ tipo: INPUT.COLOR, valor }), { tipo: INPUT.COLOR, valor: esperado })
  }
  for (const valor of [1.5, '2', Infinity, NaN, undefined]) {
    assert.equal(normalizarAccion({ tipo: INPUT.COLOR, valor }), null)
  }
})

test('el texto solo acepta cadenas de hasta 2048 caracteres', () => {
  const valor = 'a'.repeat(2048)
  assert.deepEqual(normalizarAccion({ tipo: INPUT.TEXTO, valor }), { tipo: INPUT.TEXTO, valor })
  for (const invalido of [valor + 'a', 42, null, ['texto']]) {
    assert.equal(normalizarAccion({ tipo: INPUT.TEXTO, valor: invalido }), null)
  }
})

test('voto, sabotaje y elección aceptan identificadores de texto o enteros seguros', () => {
  for (const tipo of [INPUT.VOTO, INPUT.SABOTAJE, INPUT.ELEGIR]) {
    for (const valor of ['a'.repeat(128), 0, 3]) {
      assert.deepEqual(normalizarAccion({ tipo, valor }), { tipo, valor })
    }
    for (const valor of ['', 'a'.repeat(129), 1.5, Number.MAX_SAFE_INTEGER + 1, null, {}, []]) {
      assert.equal(normalizarAccion({ tipo, valor }), null)
    }
  }
})

test('mover, apuntar, girar y lanzar recortan números sin coerción', () => {
  for (const [datos, esperado] of [
    [{ tipo: INPUT.MOVER, x: -2, y: 1.5 }, { tipo: INPUT.MOVER, x: -1, y: 1 }],
    [{ tipo: INPUT.MOVER, x: -0.5, y: 0.1 }, { tipo: INPUT.MOVER, x: -0.5, y: 0.1 }],
    [{ tipo: INPUT.APUNTAR, x: -0.5, y: 2 }, { tipo: INPUT.APUNTAR, x: 0, y: 1 }],
    [{ tipo: INPUT.APUNTAR, x: 0.5, y: 1 }, { tipo: INPUT.APUNTAR, x: 0.5, y: 1 }],
    [{ tipo: INPUT.GIRAR, valor: -2 }, { tipo: INPUT.GIRAR, valor: -1 }],
    [{ tipo: INPUT.GIRAR, valor: 0.4 }, { tipo: INPUT.GIRAR, valor: 0.4 }],
    [{ tipo: INPUT.LANZAR, intensidad: 2 }, { tipo: INPUT.LANZAR, intensidad: 1 }],
    [{ tipo: INPUT.LANZAR, intensidad: -0.3 }, { tipo: INPUT.LANZAR, intensidad: 0 }],
  ]) {
    assert.deepEqual(normalizarAccion(datos), esperado)
  }
  for (const valor of [Infinity, NaN, null, '1', false, undefined]) {
    assert.equal(normalizarAccion({ tipo: INPUT.MOVER, x: valor, y: 0 }), null)
    assert.equal(normalizarAccion({ tipo: INPUT.APUNTAR, x: 0, y: valor }), null)
    assert.equal(normalizarAccion({ tipo: INPUT.GIRAR, valor }), null)
    assert.equal(normalizarAccion({ tipo: INPUT.LANZAR, intensidad: valor }), null)
  }
})

test('la carga solo acepta sus dos fases del contrato', () => {
  for (const fase of [FASE_CARGA.INICIO, FASE_CARGA.FIN]) {
    assert.deepEqual(normalizarAccion({ tipo: INPUT.CARGAR, fase }), { tipo: INPUT.CARGAR, fase })
  }
  for (const fase of ['pausa', 0, null, undefined]) {
    assert.equal(normalizarAccion({ tipo: INPUT.CARGAR, fase }), null)
  }
})

test('se descartan tipos desconocidos y mensajes que no sean registros simples', () => {
  for (const datos of [undefined, null, [], 'pulsar', {}, Object.create({ tipo: INPUT.PULSAR }), { tipo: 'menu-ok' }]) {
    assert.equal(normalizarAccion(datos), null)
  }
})
