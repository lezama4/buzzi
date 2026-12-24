import assert from 'node:assert/strict'
import test from 'node:test'
import { activarLanzamiento, crearDetectorLanzamiento } from '../core/cliente/play/sensores.js'

const quieto = (inclinado = 0) => ({ acceleration: { x: 0, y: 0, z: 0 }, accelerationIncludingGravity: { x: -9.81 * inclinado, y: 5, z: 8 } })
const tiron = fuerza => ({ acceleration: { x: 0, y: fuerza, z: 0 }, accelerationIncludingGravity: { x: 0, y: fuerza, z: 9.8 } })

function gesto(pico, inclinado = 0) {
  const lanzadas = []
  const detector = crearDetectorLanzamiento(bola => lanzadas.push(bola))
  let ahora = 0
  const leer = lectura => detector.leer(lectura, ahora += 16)
  for (let i = 0; i < 60; i++) leer(quieto(inclinado))
  // Cogiendo impulso, tirón y rebote de la mano.
  for (const parte of [.4, .7, 1, .8, .5, .3, .2, .5, .6, .4, .1, 0, 0, 0, 0, 0, 0, 0, 0, 0]) leer(tiron(pico * parte))
  for (let i = 0; i < 60; i++) leer(quieto(inclinado))
  return lanzadas
}

test('un gesto lanza una sola bola, y con más fuerza cuanto más fuerte es el tirón', () => {
  const [flojo, fuerte] = [gesto(14), gesto(26)]
  assert.equal(flojo.length, 1)
  assert.equal(fuerte.length, 1)
  assert.ok(fuerte[0].intensidad > flojo[0].intensidad + .3)
  assert.ok(gesto(80)[0].intensidad <= 1)
})

test('mover la mano no lanza, e inclinar el móvil desvía la bola hacia ese lado', () => {
  assert.deepEqual(gesto(5), [])
  assert.ok(gesto(20, .35)[0].x > .5)
  assert.ok(gesto(20, -.35)[0].x < -.5)
  assert.ok(Math.abs(gesto(20)[0].x) < .05)
})

test('sin giroscopio se usa la aceleración con gravedad, y sin HTTPS no se escucha nada', () => {
  const lanzadas = []
  const detector = crearDetectorLanzamiento(bola => lanzadas.push(bola))
  for (let i = 0; i < 40; i++) {
    detector.leer({ acceleration: null, accelerationIncludingGravity: { x: 0, y: 0, z: i === 10 ? 30 : 9.81 } }, i * 16)
  }
  assert.equal(lanzadas.length, 1)
  assert.equal(detector.leer({ acceleration: null, accelerationIncludingGravity: null }, 9999), false)
  const oyentes = []
  const ventana = { isSecureContext: false, addEventListener: nombre => oyentes.push(nombre), removeEventListener() {} }
  activarLanzamiento({ ventana, alLanzar() {}, alEmpezar() {}, alMover() {} }).parar()
  assert.deepEqual(oyentes, [])
})
