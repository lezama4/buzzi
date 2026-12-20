import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  CLAVE_FACTOR_MICRO, COLOR, INCLINAR, POSTURA, SOPLIDO,
  factorParaSoplido, factorValido, guardarFactorMicro, intensidadSoplido, leerFactorMicro,
  normalizarInclinacion, parecido, posturaDe, volumenDe,
} from '../core/compartido/calibracion.js'
import * as sensores from '../core/cliente/play/sensores.js'
import * as globo from '../apps/buzzi/minijuegos/infla-el-globo/player.js'
import * as ponlo from '../apps/buzzi/minijuegos/ponlo-asi/player.js'
import * as cazaServidor from '../apps/buzzi/minijuegos/caza-el-color/server.js'
import { colorMasParecido, estadoSensor, porcentaje, TEXTO_ESTADO } from '../core/cliente/play/prueba.js'

function almacen(inicial = {}) {
  const datos = new Map(Object.entries(inicial))
  return {
    getItem: clave => datos.get(clave) ?? null,
    setItem: (clave, valor) => datos.set(clave, String(valor)),
    removeItem: clave => datos.delete(clave),
  }
}

test('los valores de calibración no han cambiado al unificarlos', () => {
  assert.deepEqual(INCLINAR, { GRADOS_MAXIMOS: 15, ZONA_MUERTA: 0.12, SUAVIZADO: 0.35, UMBRAL: 0.04 })
  assert.equal(SOPLIDO.UMBRAL, 0.12)
  assert.equal(SOPLIDO.TOPE, 0.5)
  assert.equal(SOPLIDO.TAMANO_FFT, 1024)
  assert.deepEqual(SOPLIDO.MICRO, { echoCancellation: false, noiseSuppression: false, autoGainControl: false })
  assert.equal(POSTURA.GRAVEDAD_MINIMA, 7.5)
  assert.deepEqual(COLOR, { LADO_FOTO: 32, TOLERANCIA_TONO: 60, VIVEZA_PLENA: 0.45, BRILLO_PLENO: 0.35 })
})

test('los juegos usan el módulo común: mismas funciones y mismos valores', () => {
  assert.equal(sensores.normalizar, normalizarInclinacion)
  assert.equal(sensores.GRADOS_MAXIMOS, INCLINAR.GRADOS_MAXIMOS)
  assert.equal(sensores.ZONA_MUERTA, INCLINAR.ZONA_MUERTA)
  assert.equal(globo.volumenDe, volumenDe)
  assert.equal(globo.UMBRAL, SOPLIDO.UMBRAL)
  assert.equal(globo.TOPE, SOPLIDO.TOPE)
  assert.equal(ponlo.posturaDe, posturaDe)
  assert.equal(ponlo.GRAVEDAD_MINIMA, POSTURA.GRAVEDAD_MINIMA)
  assert.equal(cazaServidor.parecido, parecido)
})

test('ningún juego ni la página de prueba repiten un umbral en su código', () => {
  const archivos = [
    'core/cliente/play/sensores.js',
    'core/cliente/play/prueba.js',
    'apps/buzzi/minijuegos/infla-el-globo/player.js',
    'apps/buzzi/minijuegos/ponlo-asi/player.js',
    'apps/buzzi/minijuegos/caza-el-color/player.js',
    'apps/buzzi/minijuegos/caza-el-color/server.js',
  ]
  const propios = /(GRADOS_MAXIMOS|ZONA_MUERTA|SUAVIZADO|GRAVEDAD_MINIMA|TOLERANCIA_TONO|VIVEZA_PLENA|BRILLO_PLENO|TOPE|LADO(_FOTO)?)\s*=\s*[\d.]/
  for (const archivo of archivos) {
    const texto = readFileSync(new URL('../' + archivo, import.meta.url), 'utf8')
    assert.ok(texto.includes('compartido/calibracion.js'), archivo + ' importa la calibración común')
    assert.equal(propios.test(texto), false, archivo + ' no define umbrales propios')
  }
})

test('el soplido se normaliza entre el umbral y el tope', () => {
  assert.equal(intensidadSoplido(0), 0)
  assert.equal(intensidadSoplido(SOPLIDO.UMBRAL), 0)
  assert.equal(intensidadSoplido((SOPLIDO.UMBRAL + SOPLIDO.TOPE) / 2), 0.5)
  assert.equal(intensidadSoplido(SOPLIDO.TOPE), 1)
  assert.equal(intensidadSoplido(3), 1)
  assert.equal(volumenDe([]), 0)
  assert.equal(volumenDe([0.5, -0.5, 0.5, -0.5]), 0.5)
})

test('el ajuste del micro deja el soplido más fuerte en el tope, dentro de unos límites', () => {
  assert.equal(factorParaSoplido(0.25), 2)
  assert.equal(factorParaSoplido(1), 0.5)
  assert.equal(factorParaSoplido(0.01), 4) // un micro casi sordo no multiplica el ruido sin fin
  assert.equal(factorParaSoplido(0), 1)
  assert.equal(factorParaSoplido(NaN), 1)
  assert.equal(intensidadSoplido(0.25 * factorParaSoplido(0.25)), 1)
  assert.equal(factorValido('abc'), 1)
  assert.equal(factorValido(-2), 1)
  assert.equal(factorValido(99), 4)
})

test('el ajuste del micro se guarda en el móvil y sobrevive a datos rotos', () => {
  const caja = almacen()
  assert.equal(leerFactorMicro(caja), 1)
  assert.equal(guardarFactorMicro(2, caja), true)
  assert.equal(caja.getItem(CLAVE_FACTOR_MICRO), '2')
  assert.equal(leerFactorMicro(caja), 2)
  guardarFactorMicro(1, caja)
  assert.equal(caja.getItem(CLAVE_FACTOR_MICRO), null)
  assert.equal(leerFactorMicro(almacen({ [CLAVE_FACTOR_MICRO]: '<script>' })), 1)
  assert.equal(leerFactorMicro(undefined), 1)
  assert.equal(leerFactorMicro({ getItem() { throw new Error('bloqueado') } }), 1)
  assert.equal(guardarFactorMicro(2, { setItem() { throw new Error('lleno') } }), false)
})

test('el medidor de Infla el globo envía lo mismo que enseña la página', () => {
  const enviados = []
  const medir = globo.crearMedidor(input => enviados.push(input))
  medir(0.31, 0)
  assert.equal(enviados.at(-1).intensidad, intensidadSoplido(0.31))
})

test('postura: el límite es GRAVEDAD_MINIMA en cada eje', () => {
  const justo = POSTURA.GRAVEDAD_MINIMA
  assert.equal(posturaDe(0, 0, justo), null)
  assert.equal(posturaDe(0, 0, justo + 0.1), 0)
  assert.equal(posturaDe(0, 0, -justo - 0.1), 1)
  assert.equal(posturaDe(0, justo + 0.1, 0), 2)
  assert.equal(posturaDe(-justo - 0.1, 0, 0), 3)
  assert.equal(posturaDe(5, 5, 5), null)
})

test('estado de cada sensor: funciona, sin permiso, sin HTTPS o no disponible', () => {
  assert.equal(estadoSensor({ seguro: false, soportado: true, datos: true }), 'sin-https')
  assert.equal(estadoSensor({ seguro: true, soportado: false }), 'no-disponible')
  assert.equal(estadoSensor({ seguro: true, soportado: true, permiso: 'denied' }), 'sin-permiso')
  assert.equal(estadoSensor({ seguro: true, soportado: true, permiso: 'granted', datos: true }), 'funciona')
  assert.equal(estadoSensor({ seguro: true, soportado: true }), 'esperando')
  assert.equal(estadoSensor({ seguro: true, soportado: true, agotado: true }), 'no-disponible')
  for (const estado of ['sin-https', 'no-disponible', 'sin-permiso', 'funciona', 'esperando', 'parado']) assert.ok(TEXTO_ESTADO[estado])
})

test('la página de prueba sitúa los valores en la barra y nombra el color más parecido', () => {
  assert.equal(porcentaje(0, -10, 10), 50)
  assert.equal(porcentaje(99, 0, 0.7), 100)
  assert.equal(porcentaje(-99, 0, 0.7), 0)
  assert.deepEqual(colorMasParecido(0x00ff00), { nombre: 'verde', parecido: 100 })
  assert.equal(colorMasParecido(0x101010).parecido, 0)
})
