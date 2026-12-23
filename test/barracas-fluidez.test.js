import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import * as THREE from '../core/cliente/vendor/three/three.module.js'
import { crearGlobos } from '../apps/barracas/atracciones/dardos/server.js'
import { crearCamellos } from '../apps/barracas/atracciones/camellos/server.js'

const data = texto => 'data:text/javascript;base64,' + Buffer.from(texto).toString('base64')
const three = new URL('../core/cliente/vendor/three/three.module.js', import.meta.url).href
const simulador = data(`
  export * from '${three}';
  export class WebGLRenderer {
    constructor() {
      this.domElement = { clientWidth: 1000, clientHeight: 500, eventos:{}, setAttribute(){},
        addEventListener(tipo, fn){this.eventos[tipo]=fn},
        removeEventListener(tipo, fn){if(this.eventos[tipo]===fn)delete this.eventos[tipo]}, remove(){this.retirado=true},
        getBoundingClientRect(){return {left:0,top:0,width:1000,height:500}} };
      this.dibujos = 0; globalThis.__rendererBarracas = this;
    }
    setPixelRatio(){} setClearColor(){} setSize(w,h){this.ancho=w;this.alto=h}
    getSize(v){return v.set(this.ancho,this.alto)} setScissorTest(){} clear(){} setViewport(){} setScissor(){}
    render(){this.dibujos++} dispose(){this.liberado=true} forceContextLoss(){this.perdido=true;this.domElement.eventos.webglcontextlost?.({preventDefault(){}})}
  }
`)
const fuente = (await readFile(new URL('../apps/barracas/escena3d.js', import.meta.url), 'utf8'))
  .replace("'/core/cliente/vendor/three/three.module.js'", `'${simulador}'`) +
  '\nexport { crearDardos, crearCamellos, liberar };'
const { crearMotor, crearDardos, crearCamellos: crearVistaCamellos, liberar } = await import(data(fuente))

function instalar(t) {
  t.mock.method(performance, 'now', () => 1000)
  const previo = { document: globalThis.document, window: globalThis.window, ResizeObserver: globalThis.ResizeObserver,
    requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame }
  const cola = new Map()
  let secuencia = 0
  const contexto = new Proxy({}, { get: (_, clave) => clave === 'measureText' ? () => ({ width: 10 }) : () => {} })
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => contexto }) }
  globalThis.window = { devicePixelRatio: 1, matchMedia: () => ({ matches: true }) }
  globalThis.ResizeObserver = class { observe() {} disconnect() {} }
  globalThis.requestAnimationFrame = fn => { cola.set(++secuencia, fn); return secuencia }
  globalThis.cancelAnimationFrame = id => cola.delete(id)
  t.after(() => { Object.assign(globalThis, previo); delete globalThis.__rendererBarracas })
  return { cola, cuadro(ahora) {
    const [id, fn] = cola.entries().next().value
    cola.delete(id)
    fn(ahora)
  } }
}
function plato() { return { clientWidth: 1000, clientHeight: 500, prepend(lienzo) { this.lienzo = lienzo } } }
function region(izquierda = 0, ancho = 400) {
  return { getBoundingClientRect: () => ({ left: izquierda, top: 0, width: ancho, height: 300 }) }
}

test('una notificación al final de las vistas puede destruir el motor sin reprogramar RAF', t => {
  const reloj = instalar(t)
  const llamadas = []
  let motor
  motor = crearMotor(plato(), 'media', () => {}, (hora, lienzo) => {
    llamadas.push({ hora, lienzo, dibujos: globalThis.__rendererBarracas.dibujos })
    motor.destruir()
  })
  const escena = new THREE.Scene()
  let ticks = 0
  for (const izquierda of [0, 400]) {
    motor.anadir({ escena, el: region(izquierda), camara: new THREE.PerspectiveCamera(), tick() { ticks++ } })
  }
  const renderer = globalThis.__rendererBarracas
  reloj.cuadro(1016)
  assert.deepEqual(llamadas, [{ hora: 1016, lienzo: renderer.domElement, dibujos: 2 }])
  assert.equal(ticks, 1, 'Las vistas compartidas se animan una vez')
  assert.equal(reloj.cola.size, 0, 'No se pide otro cuadro tras destruir')
  assert.equal(renderer.liberado, true)
  assert.equal(renderer.perdido, true)
  assert.equal(renderer.domElement.retirado, true)
  motor.destruir()
})

test('sin vistas reales no se notifica y el bucle sigue disponible', t => {
  const reloj = instalar(t)
  let llamadas = 0
  const motor = crearMotor(plato(), 'media', () => {}, () => { llamadas++ })
  reloj.cuadro(1016)
  assert.equal(llamadas, 0)
  assert.equal(reloj.cola.size, 1)
  motor.anadir({ escena: new THREE.Scene(), el: region(0, 0), camara: new THREE.PerspectiveCamera(), tick() {} })
  reloj.cuadro(1032)
  assert.equal(llamadas, 0)
  assert.equal(reloj.cola.size, 1)
  motor.destruir()
  assert.equal(reloj.cola.size, 0)
})

test('cambio de etapa libera una vez geometrías, materiales, texturas e instancias compartidas', t => {
  instalar(t)
  const motor = crearMotor(plato(), 'media', () => {})
  const escena = new THREE.Scene()
  const geometria = new THREE.BoxGeometry(1, 1, 1)
  const textura = new THREE.Texture()
  const material = new THREE.MeshBasicMaterial({ map: textura })
  const primero = new THREE.InstancedMesh(geometria, material, 2)
  const segundo = new THREE.InstancedMesh(geometria, material, 2)
  escena.add(primero, segundo)
  const liberaciones = { geometria: 0, material: 0, textura: 0, instancias: 0 }
  geometria.addEventListener('dispose', () => liberaciones.geometria++)
  material.addEventListener('dispose', () => liberaciones.material++)
  textura.addEventListener('dispose', () => liberaciones.textura++)
  primero.addEventListener('dispose', () => liberaciones.instancias++)
  segundo.addEventListener('dispose', () => liberaciones.instancias++)
  for (const x of [0, 400]) motor.anadir({ escena, el: region(x), camara: new THREE.PerspectiveCamera(), tick() {} })
  motor.limpiar()
  assert.deepEqual(liberaciones, { geometria: 1, material: 1, textura: 1, instancias: 2 })
  motor.destruir()
  assert.deepEqual(liberaciones, { geometria: 1, material: 1, textura: 1, instancias: 2 })
})

test('Globos agrupa cuerdas por tablero y retira solo la del globo acertado', t => {
  instalar(t)
  const disposicion = crearGlobos(() => .35)
  const jugadores = [{ id: 'a', rotos: [] }, { id: 'b', rotos: [] }]
  const vista = crearDardos({ quieto: true, ajustes: { bombillas: .6, pixeles: 1 } }, new Map(), { disposicion, jugadores })
  const cuerdas = []
  vista.escena.traverse(objeto => { if (objeto.name === 'cuerdas-globos') cuerdas.push(objeto) })
  assert.equal(cuerdas.length, 2)
  const originales = disposicion.globos
  for (const linea of cuerdas) {
    assert.equal(linea.isLineSegments, true)
    assert.equal(linea.geometry.drawRange.count, originales.length * 2)
    const posiciones = linea.geometry.attributes.position
    originales.forEach((g, i) => {
      const y = -g.y - g.radio * 1.15
      for (const [indice, esperado] of [[i * 2, [g.x, y, .08]], [i * 2 + 1, [g.x, y - .24, .08]]]) {
        const real = [posiciones.getX(indice), posiciones.getY(indice), posiciones.getZ(indice)]
        real.forEach((v, k) => assert.ok(Math.abs(v - esperado[k]) < 1e-6))
      }
    })
  }
  vista.actualizar({ jugadores })
  jugadores[0].rotos.push(originales[0].id)
  vista.actualizar({ jugadores })
  vista.tick(.016, 1)
  assert.equal(cuerdas[0].geometry.drawRange.count, (originales.length - 1) * 2)
  assert.equal(cuerdas[1].geometry.drawRange.count, originales.length * 2)
  const primerHilo = cuerdas[0].geometry.attributes.position
  assert.ok(Math.abs(primerHilo.getX(0) - originales[1].x) < 1e-6)
  liberar(vista.escena)
})

test('Camellos comparte un material entre los cinco modelos y conserva sus colores por instancia', t => {
  instalar(t)
  const jugadores = Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, pasos: i, rodando: false }))
  const colores = ['#fa826a', '#8dd8f5', '#ffcf70', '#a8eab9', '#d2adff']
  const calles = new Map(jugadores.map((jugador, i) => [jugador.id, { color: colores[i], avance: region(0, 500) }]))
  const estado = { jugadores, disposicion: crearCamellos(() => .5) }
  const vista = crearVistaCamellos({ quieto: true, ajustes: { bombillas: .6 } }, calles, estado, region())
  const camellos = vista.escena.children.filter(objeto => objeto.name === 'corredor-camello')
  assert.equal(camellos.length, 5)
  const lotes = []
  for (const camello of camellos) camello.traverse(objeto => { if (objeto.isInstancedMesh) lotes.push(objeto) })
  assert.equal(lotes.length, 30)
  assert.equal(new Set(lotes.map(lote => lote.material)).size, 1)
  assert.ok(lotes.every(lote => lote.instanceColor))
  const color = new THREE.Color()
  for (const [indice, camello] of camellos.entries()) {
    const lote = camello.children.find(objeto => objeto.isInstancedMesh)
    const tonos = new Set()
    for (let i = 0; i < lote.count; i++) { lote.getColorAt(i, color); tonos.add(color.getHexString()) }
    assert.ok(tonos.has(new THREE.Color(colores[indice]).getHexString()))
  }
  liberar(vista.escena)
})


test('la pérdida real avisa y al destruir se retira el listener antes de forzar el contexto', t => {
  instalar(t)
  let fallos = 0
  let prevenidos = 0
  const motor = crearMotor(plato(), 'media', () => { fallos++ })
  const renderer = globalThis.__rendererBarracas
  assert.equal(typeof renderer.domElement.eventos.webglcontextlost, 'function')
  renderer.domElement.eventos.webglcontextlost({ preventDefault() { prevenidos++ } })
  assert.equal(fallos, 1)
  assert.equal(prevenidos, 1)
  motor.destruir()
  assert.equal(renderer.domElement.eventos.webglcontextlost, undefined)
  assert.equal(renderer.perdido, true)
  assert.equal(fallos, 1, 'La pérdida forzada no vuelve a avisar')
})
