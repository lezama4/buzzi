import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { resolverTiro } from '../apps/penaltis/server.js'

const three = new URL('../core/cliente/vendor/three/three.module.js', import.meta.url).href
const fuente = (await readFile(new URL('../apps/penaltis/escena3d.js', import.meta.url), 'utf8'))
  .replace("'/core/cliente/vendor/three/three.module.js'", `'${three}'`) +
  '\nexport { crearPorteria, crearGradas, crearMunieco, animarFiguras };'
const vista = await import('data:text/javascript;base64,' + Buffer.from(fuente).toString('base64'))

function remate(x) {
  const parada = { x: .5, y: .5 }
  const tiro = resolverTiro({ objetivo: { x, y: .5 }, parada, cargaMs: 700, tiempoParada: 700, azar: () => .5 })
  return { ...tiro, parada }
}

test('la malla cede cerca del gol, preserva el marco y vuelve al reposo en las tres calidades', () => {
  const impacto = vista.construirCamino(remate(.82)).at(-2).p
  for (const calidad of Object.values(vista.CALIDADES)) {
    const porteria = vista.crearPorteria(calidad)
    const red = porteria.children.find(pieza => pieza.isLineSegments)
    const pos = red.geometry.attributes.position
    const base = pos.array.slice()
    porteria.actualizarRed(900, impacto)
    assert.deepEqual(pos.array, base)
    porteria.actualizarRed(1150, impacto)
    let ladoGol = 0
    let ladoOpuesto = 0
    for (let i = 0; i < pos.count; i++) {
      const [x, y, z] = base.subarray(i * 3, i * 3 + 3)
      if (Math.abs(x) > 3.65 || y === 0 || y > 1.89) assert.equal(pos.getZ(i), z)
      if (x > 0) ladoGol = Math.max(ladoGol, z - pos.getZ(i))
      else ladoOpuesto = Math.max(ladoOpuesto, z - pos.getZ(i))
    }
    assert.ok(ladoGol > .5 && ladoOpuesto < .01)
    porteria.actualizarRed(1150, null)
    assert.deepEqual(pos.array, base)
    porteria.actualizarRed(1150, impacto)
    porteria.actualizarRed(1800, impacto)
    assert.deepEqual(pos.array, base)
  }
})

test('reacciones excluyentes tras el contacto, pose quieta y vuelta al inicio sin arrastre', () => {
  const tirador = vista.crearMunieco('#ed2945', false)
  const portero = vista.crearMunieco('#47dd99', true)
  const pose = (ms, tiro) => {
    vista.animarFiguras(tirador, portero, ms, 0, tiro)
    return [tirador, portero].map(({ raiz, cuerpo, cabeza, brazoDer, sonrisa }) =>
      [raiz.position.x, raiz.position.y, cuerpo.rotation.y, cabeza.rotation.x, brazoDer.rotation.z, sonrisa.scale.y])
  }
  const inicial = pose(0, null)
  for (const x of [.82, .5]) {
    const tiro = remate(x)
    const gol = tiro.resultado === 'gol'
    const copia = structuredClone(tiro)
    pose(900, tiro)
    assert.equal(Math.abs(tirador.cuerpo.rotation.y), 0)
    const final = pose(3700, tiro)
    assert.ok(gol ? tirador.cuerpo.rotation.y < -2 : portero.brazoIzq.rotation.z < -2)
    assert.ok((tirador.sonrisa.scale.y > portero.sonrisa.scale.y) === gol)
    assert.deepEqual(pose(5000, tiro), final)
    assert.deepEqual(pose(0, null), inicial)
    assert.deepEqual(tiro, copia)
  }
})

test('la grada reacciona por sectores y conserva la pose quieta', () => {
  const { grupo, animar } = vista.crearGradas(vista.CALIDADES.media)
  const sectores = grupo.children.filter(hijo => hijo.isGroup)
  const altura = () => sectores.map(s => s.position.y)
  animar(0, 0, false)
  const base = altura()
  animar(0, 1090, true)
  assert.ok(new Set(altura()).size > 1)
  assert.ok(sectores.every(s => s.getObjectByName('bufandas').isInstancedMesh))
  animar(0, 3700, true)
  assert.deepEqual(altura(), base)
})
