import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as THREE from '../core/cliente/vendor/three/three.module.js'

const url = archivo => new URL(archivo, import.meta.url)
const datos = js => 'data:text/javascript;base64,' + Buffer.from(js).toString('base64')
const comun = (await readFile(url('../core/cliente/comun/carreras3d.js'), 'utf8'))
  .replace('/core/cliente/vendor/three/three.module.js', url('../core/cliente/vendor/three/three.module.js').href)
  .replace('./carreras-vista.js', url('../core/cliente/comun/carreras-vista.js').href)
const fuente = (await readFile(url('../apps/carriles/escena3d.js'), 'utf8'))
  .replace('/core/cliente/comun/carreras3d.js', datos(comun))
const { crearVistaPuerto, animarMensajero } = await import(datos(fuente + '\nexport { crearVistaPuerto, animarMensajero }'))

test('Huida: una cámara por mensajero, salto y retirada del tren sin ocultar al corredor', t => {
  const antes = globalThis.document
  const contexto = { createLinearGradient: () => ({ addColorStop() {} }), fillRect() {}, beginPath() {},
    ellipse() {}, fill() {}, moveTo() {}, lineTo() {} }
  globalThis.document = { createElement: () => ({ getContext: () => contexto }) }
  t.after(() => { globalThis.document = antes })
  const escena = { scene: new THREE.Scene(), material: () => new THREE.MeshLambertMaterial() }
  const puerto = crearVistaPuerto(escena, 'media')
  const rojo = puerto.corredor('#ff4057', 0)
  const verde = puerto.corredor('#0ed597', 1)
  const figuras = new Map([['a', rojo], ['b', verde]])
  escena.scene.add(rojo, verde)
  const estado = { modo: 'meta', pista: { meta: 600, obstaculos: [{ distancia: 40, tipo: 'tren', carril: 0 }],
    monedas: [{ distancia: 50, carril: 1 }] } }
  const cambiar = (id, distancia) => puerto.preparar(estado, id, { distancia, carril: 0 }, figuras, 0, true, 1.5)
  cambiar('a', 36)
  const tren = escena.scene.getObjectByName('tren')
  assert.ok(rojo.visible && !verde.visible && tren.visible)
  assert.ok(new THREE.Box3().setFromObject(tren).max.z < -39)
  animarMensajero(rojo, 1, 0, 0, 0)
  const [izq, der] = rojo.userData.miembros
  assert.ok(izq.pierna.rotation.x * der.pierna.rotation.x < 0)
  animarMensajero(rojo, 0, 1, 0, 0)
  assert.ok(Math.abs(izq.brazo.rotation.z) > Math.PI / 2)
  cambiar('b', 41)
  assert.ok(!rojo.visible && verde.visible && !tren.visible)
  const moneda = escena.scene.getObjectByName('moneda')
  assert.ok(moneda.visible)
  cambiar('b', 51)
  assert.ok(!moneda.visible)
  let recursos = 0
  let liberados = 0
  escena.scene.traverse(n => {
    if (!n.isInstancedMesh) return
    recursos++
    n.addEventListener('dispose', () => liberados++)
  })
  puerto.liberar()
  assert.ok(recursos > 0)
  assert.equal(liberados, recursos)
})

test('el mando conserva la identidad del mensajero y recorre las cinco zonas sin una meta falsa en Monedas', t => {
  const antes = globalThis.document
  const contexto = { createLinearGradient: () => ({ addColorStop() {} }), fillRect() {}, beginPath() {},
    ellipse() {}, fill() {}, moveTo() {}, lineTo() {} }
  globalThis.document = { createElement: () => ({ getContext: () => contexto }) }
  t.after(() => { globalThis.document = antes })
  const firma = figura => {
    const partes = []
    figura.traverse(n => {
      if (n.isInstancedMesh) partes.push([n.count, ...n.instanceColor.array, ...n.instanceMatrix.array])
    })
    return partes
  }
  const retratos = []
  for (const movil of [false, true]) {
    const escena = { scene: new THREE.Scene(), material: () => new THREE.MeshBasicMaterial() }
    const puerto = crearVistaPuerto(escena, movil ? 'baja' : 'media', movil)
    const actores = new Map()
    for (let i = 0; i < 5; i++) {
      const figura = puerto.corredor('#5695ed', i)
      actores.set(i, figura)
      escena.scene.add(figura)
    }
    retratos.push([...actores.values()].map(firma))
    const estado = { modo: 'meta', pista: { meta: 600, obstaculos: [], monedas: [] } }
    const ver = distancia => puerto.preparar(estado, 2, { distancia, carril: 0 }, actores, 0, true, 1.7)
    const tramos = new Set()
    for (const d of [24,144,264,384,504]) {
      ver(d)
      const tramo = escena.scene.children.find(g => g.visible && g.name === 'muelle' && g.position.z === -d)
      assert.ok(tramo)
      tramos.add(JSON.stringify(firma(tramo)))
    }
    assert.equal(tramos.size, 5)
    ver(592)
    const arco = escena.scene.getObjectByName('arco-meta')
    assert.ok(arco.visible)
    estado.modo = 'monedas'
    ver(592)
    assert.equal(arco.visible, false)
    puerto.liberar()
  }
  assert.deepEqual(retratos[0], retratos[1])
  assert.equal(new Set(retratos[1].map(r => JSON.stringify(r))).size, 5)
})
