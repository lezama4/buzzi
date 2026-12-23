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

test('la grada conserva cada instancia visible y se recupera al ensanchar el campo', async () => {
  const T = await import('../core/cliente/vendor/three/three.module.js')
  const gradas = vista.crearGradas(vista.CALIDADES.media)
  const originales = []
  gradas.grupo.traverse(o => {
    if (!o.isInstancedMesh) return
    const matriz = new T.Matrix4()
    const tono = new T.Color()
    const piezas = []
    o.geometry.computeBoundingSphere()
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, matriz)
      o.getColorAt(i, tono)
      piezas.push({ limite: o.geometry.boundingSphere.clone().applyMatrix4(matriz), matriz: matriz.clone(), tono: tono.clone() })
    }
    originales.push({ o, piezas })
  })
  const camara = new T.PerspectiveCamera(27.5, 1, .5, 220)
  camara.position.set(1.65, 1.44, 20.85)
  camara.lookAt(-1.05, 1.93, 0)
  camara.updateMatrixWorld()
  const cantidades = []
  for (const aspecto of [3.4, 1.6, 3.4]) {
    camara.aspect = aspecto
    camara.updateProjectionMatrix()
    gradas.encuadrar(camara)
    const frustum = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camara.projectionMatrix, camara.matrixWorldInverse))
    const matriz = new T.Matrix4()
    const color = new T.Color()
    let total = 0
    for (const { o, piezas } of originales) {
      total += o.count
      let i = 0
      for (const pieza of piezas) {
        if (i < o.count) {
          o.getMatrixAt(i, matriz)
          if (matriz.equals(pieza.matriz)) {
            o.getColorAt(i++, color)
            assert.ok(color.equals(pieza.tono))
            continue
          }
        }
        assert.equal(frustum.intersectsSphere(pieza.limite), false)
      }
      assert.equal(i, o.count)
    }
    cantidades.push(total)
  }
  assert.ok(cantidades[0] > cantidades[1])
  assert.equal(cantidades[0], cantidades[2])
})
