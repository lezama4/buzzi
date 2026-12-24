import { test } from 'node:test'
import assert from 'node:assert/strict'
import { activarSensores, crearSeguidor, INTERVALO_MS, normalizar, UMBRAL } from '../../core/cliente/play/sensores.js'
import { INPUT, MANDO } from '../../core/compartido/eventos.js'
import { normalizarAccion } from '../../core/entrada/acciones.js'
import { adaptarMando } from '../../core/entrada/mandos.js'

function seguidor(eje = 'mover') {
  const enviados = []
  const s = crearSeguidor({ eje, enviar: dato => enviados.push(dato) })
  return { s, enviados }
}

test('normaliza: zona muerta, salto continuo y tope en ±15°', () => {
  assert.equal(normalizar(0), 0)
  assert.equal(normalizar(1.5), 0)
  assert.equal(normalizar(15), 1)
  assert.equal(normalizar(-40), -1)
  assert.ok(normalizar(2.2) > 0 && normalizar(2.2) < 0.05)
})

test('la primera lectura es la calma y el filtro suaviza hasta el valor final', () => {
  const { s, enviados } = seguidor()
  s.leer(60, 5)
  s.muestrear(0)
  assert.equal(enviados.length, 0)
  s.leer(60, 20) // 15° a la derecha
  let t = 0
  for (let i = 0; i < 12; i++) s.muestrear(t += INTERVALO_MS)
  assert.ok(enviados.length > 2, 'suaviza en varios envíos')
  assert.equal(enviados[0].tipo, INPUT.MOVER)
  assert.ok(enviados[0].x < enviados.at(-1).x)
  assert.ok(enviados.at(-1).x > 0.9 && enviados.at(-1).y === 0)
})

test('no envía por debajo del umbral ni más de 20 veces por segundo', () => {
  const { s, enviados } = seguidor()
  s.leer(0, 0)
  s.muestrear(0)
  s.leer(0, 20)
  for (let t = 1; t <= 1000; t++) s.muestrear(t) // llamadas cada ms: el límite lo pone el seguidor
  assert.ok(enviados.length <= 1000 / INTERVALO_MS + 1)
  const antes = enviados.length
  for (let t = 1001; t <= 2000; t += INTERVALO_MS) s.muestrear(t) // ya estable: nada nuevo
  assert.equal(enviados.length, antes)
  assert.ok(UMBRAL > 0)
})

test('al soltar vuelve a 0 y lo envía una vez', () => {
  const { s, enviados } = seguidor()
  s.leer(0, 0)
  s.muestrear(0)
  s.leer(0, 15)
  let t = 0
  for (let i = 0; i < 20; i++) s.muestrear(t += INTERVALO_MS)
  s.leer(0, 0)
  for (let i = 0; i < 40; i++) s.muestrear(t += INTERVALO_MS)
  assert.deepEqual(enviados.at(-1), { tipo: INPUT.MOVER, x: 0, y: 0 })
  assert.equal(enviados.filter(({ x, y }) => x === 0 && y === 0).length, 1)
})

test('girar envía GIRAR con valor e ignora el eje vertical', () => {
  const { s, enviados } = seguidor('girar')
  s.leer(50, 0)
  s.muestrear(0)
  s.leer(90, -15)
  let t = 0
  for (let i = 0; i < 12; i++) s.muestrear(t += INTERVALO_MS)
  assert.equal(enviados.at(-1).tipo, INPUT.GIRAR)
  assert.ok(enviados.at(-1).valor < -0.9)
  assert.ok(enviados.every(dato => !('y' in dato)))
})

test('rechaza lecturas sin datos (Chrome de escritorio manda nulos)', () => {
  const { s } = seguidor()
  assert.equal(s.leer(null, null), false)
  assert.equal(s.leer(NaN, 3), false)
})

// Ventana falsa con lo mínimo que usa activarSensores.
function ventanaFalsa({ seguro = true } = {}) {
  const oyentes = new Set()
  return {
    isSecureContext: seguro,
    DeviceOrientationEvent: function () {},
    addEventListener: (tipo, funcion) => oyentes.add(funcion),
    removeEventListener: (tipo, funcion) => oyentes.delete(funcion),
    oyentes,
    emitir: evento => oyentes.forEach(funcion => funcion(evento)),
  }
}

test('sin contexto seguro cae a las flechas al instante', async () => {
  let fallos = 0
  activarSensores({ eje: 'mover', enviar() {}, alFallar: () => fallos++, ventana: ventanaFalsa({ seguro: false }) })
  await new Promise(resolver => setTimeout(resolver, 5))
  assert.equal(fallos, 1)
})

test('sin eventos con datos en 1,5 s cae a las flechas; parar apaga el oyente', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const ventana = ventanaFalsa()
  let fallos = 0
  activarSensores({ eje: 'mover', enviar() {}, alFallar: () => fallos++, ventana })
  assert.equal(ventana.oyentes.size, 1)
  t.mock.timers.tick(1600)
  assert.equal(fallos, 1)
  assert.equal(ventana.oyentes.size, 0)

  const otra = ventanaFalsa()
  const sensores = activarSensores({ eje: 'mover', enviar() {}, alFallar: () => fallos++, ventana: otra })
  otra.emitir({ beta: 10, gamma: 10 })
  t.mock.timers.tick(3000)
  assert.equal(fallos, 1, 'con datos no falla')
  sensores.parar()
  assert.equal(otra.oyentes.size, 0)
})

test('el servidor ofrece los sensores a todos menos al mando sencillo y valida el rango', () => {
  const mando = { modo: MANDO.INCLINAR, eje: 'girar', boton: '¡Abrir!' }
  assert.equal(adaptarMando(mando, 'movimiento').sensores, 'girar')
  assert.equal(adaptarMando(mando, 'normal').sensores, 'girar')
  assert.equal(adaptarMando(mando, 'sencillo').sensores, undefined)
  assert.deepEqual(normalizarAccion({ tipo: INPUT.MOVER, x: 9, y: -9 }), { tipo: INPUT.MOVER, x: 1, y: -1 })
  assert.deepEqual(normalizarAccion({ tipo: INPUT.GIRAR, valor: -3 }), { tipo: INPUT.GIRAR, valor: -1 })
  assert.equal(normalizarAccion({ tipo: INPUT.GIRAR, valor: 'x' }), null)
  assert.equal(normalizarAccion({ tipo: INPUT.MOVER, x: 0 }), null)
})
