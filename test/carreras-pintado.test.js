import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as THREE from '../core/cliente/vendor/three/three.module.js'
import { generarCircuito } from '../apps/karts/circuito.js'
import { posicionEnPista } from '../apps/karts/host.js'

const modulo = codigo => 'data:text/javascript;base64,' + Buffer.from(codigo).toString('base64')
const three = new URL('../core/cliente/vendor/three/three.module.js', import.meta.url).href
const comun = modulo(`
  export * as THREE from '${three}';
  import * as T from '${three}';
  export const crearEscena = () => globalThis.escenaPintadoPrueba;
  export const quitarGrupo = (escena, grupo) => escena.scene.remove(grupo);
  export const caja3d = (e, w, h, d, c, o) => new T.Mesh(new T.BoxGeometry(w,h,d), e.material(c,o));
  export function colocar(objeto, x, y, z, padre) { objeto.position.set(x,y,z); padre?.add(objeto); return objeto; }
  export const suavizar = (a,b) => b;
  export const carrilX = carril => (carril - 1) * 2.6;
  export class Interpolador {
    entradas = new Map();
    fijar(id, valor) { this.entradas.set(id, valor); }
    leer(id) { return this.entradas.get(id); }
    conservar(ids) { for (const id of this.entradas.keys()) if (!ids.has(id)) this.entradas.delete(id); }
  }
`)
const salas = []
for (const id of ['karts', 'carriles']) {
  const fuente = readFileSync(new URL('../apps/' + id + '/escena3d.js', import.meta.url), 'utf8')
  salas.push([id, await import(modulo(fuente.replace("'/core/cliente/comun/carreras3d.js'", `'${comun}'`)))])
}

function preparar(t) {
  let hora = 0
  let ocultas = false
  let texturas = 0
  let scissor = false
  const documento = globalThis.document
  const anterior = globalThis.matchMedia
  const operaciones = []
  const contextos = new Set()
  const liberacion = new Map()
  t.mock.method(performance, 'now', () => hora)
  const contexto = { createLinearGradient() { texturas++; return { addColorStop() {} } }, fillRect() {},
    beginPath() {}, ellipse() {}, fill() {}, moveTo() {}, lineTo() {} }
  const elemento = () => ({ children: [], dataset: {}, style: { setProperty() {} }, getContext() { return contexto },
    append(...hijos) { this.children.push(...hijos) }, replaceChildren(...hijos) { this.children = hijos }, remove() {},
    getBoundingClientRect() {
      const celda = this.className === 'karts-multipista' || this.className === 'carriles-multicelda'
      if (!celda) return { left: 0, top: 0, width: 1000, height: 500 }
      const izquierda = Number(this.dataset.plaza || 0) === 0
      return { left: izquierda ? 0 : 600, top: 0, width: ocultas ? 0 : izquierda ? 600 : 400, height: 350 }
    },
  })
  globalThis.document = { createElement: elemento }
  globalThis.matchMedia = () => ({ matches: true })
  const escena = {
    scene: new THREE.Scene(), canvas: elemento(), basico: false,
    material(color, { opacidad = 1, emisivo } = {}) {
      return new THREE.MeshLambertMaterial({ color, opacity: opacidad, emissive: emisivo ?? '#000000' })
    },
    renderer: {
      info: { render: { calls: 0, triangles: 0 }, reset() {} }, setPixelRatio() {}, getSize(v) { return v.set(1000, 500) },
      setViewport() {}, setScissor() {}, clear() {}, setScissorTest(on) { scissor = on },
      render(mundo) {
        operaciones.push('dibujar')
        const fondo = mundo.background
        if (!fondo?.isTexture || contextos.has(fondo)) return
        contextos.add(fondo)
        liberacion.set(fondo, 0)
        fondo.addEventListener('dispose', () => liberacion.set(fondo, liberacion.get(fondo) + 1))
      },
    },
    alCuadro(f) { this.cuadro = f }, liberar() {},
  }
  globalThis.escenaPintadoPrueba = escena
  t.after(() => {
    globalThis.document = documento
    globalThis.matchMedia = anterior
    delete globalThis.escenaPintadoPrueba
  })
  return { escena, elemento, operaciones, liberacion,
    get texturas() { return texturas }, get scissor() { return scissor },
    ocultar(on) { ocultas = on },
    cuadro(ahora) { hora = ahora; escena.cuadro(.033, ahora); escena.renderer.render(escena.scene) },
  }
}

function estado(id) {
  const corredores = ['a', 'b'].map((id, i) => ({ id, nombre: id, plaza: i, cpu: false, carril: i,
    distancia: 30 + 6 * i, color: i ? '#459fed' : '#f64c68', lateral: i ? .7 : -.5, vuelta: 1,
    llegada: null, aire: false, escudo: false, monedas: 0 }))
  if (id === 'karts') {
    let semilla = 17
    const circuito = generarCircuito(() => (semilla = semilla * 48271 % 2147483647) / 2147483647)
    return { circuito, clasificacion: corredores, cronometro: 500, salida: 0, etapa: 'carrera', peligros: [], vueltas: 3, resultados: [] }
  }
  return { pista: { meta: 600, obstaculos: [{ distancia: 120, carril: 0, tipo: 'valla' }], monedas: [] }, corredores, fase: 'corriendo', modo: 'meta', transcurrido: 500 }
}

for (const [id, modulo] of salas) test(`${id}: alPintar se llama una sola vez al terminar las vistas TV`, t => {
  const p = preparar(t)
  const informes = []
  const vista = modulo.default(p.elemento(), { alPintar(tiempo, canvas) {
    assert.equal(p.scissor, false)
    assert.equal(canvas, p.escena.canvas)
    informes.push([tiempo, Number(canvas.dataset.vistas)])
    p.operaciones.push('aviso')
  } }, 'media', () => {}, posicionEnPista)
  p.cuadro(50)
  assert.deepEqual(informes, [], 'Sin estado no hay notificación')
  vista.actualizar(estado(id))
  p.cuadro(100)
  assert.deepEqual(p.operaciones, ['dibujar', 'dibujar', 'aviso'])
  p.cuadro(120)
  assert.deepEqual(informes, [[100, 2]], 'El RAF saltado no se notifica')
  p.ocultar(true)
  p.cuadro(150)
  assert.deepEqual(informes, [[100, 2]], 'Un cuadro sin regiones visibles no se notifica')
  p.ocultar(false)
  p.cuadro(200)
  assert.deepEqual(informes, [[100, 2], [200, 2]])

  if (id === 'carriles') {
    assert.equal(p.texturas, 2, 'Se reutilizan los dos formatos de cielo al alternar cámaras')
    assert.deepEqual([...p.liberacion.values()], [0, 0])
  } else {
    const parrilla = p.escena.scene.getObjectByName('parrilla-tv')
    assert.ok(parrilla.isInstancedMesh)
    assert.equal(parrilla.count, 16)
    const baranda = p.escena.scene.getObjectByName('baranda-tv')
    assert.ok(baranda.isInstancedMesh)
    assert.equal(baranda.count, 3)
  }
  vista.desmontar()
  if (id === 'carriles') assert.deepEqual([...p.liberacion.values()], [1, 1])
})

for (const [id, modulo] of salas) test(`${id}: el mando conserva una vista Baja y no usa alPintar`, t => {
  const p = preparar(t)
  const mando = id === 'karts' ? modulo.montarMando3d(p.elemento(), 'a', posicionEnPista, () => {})
    : modulo.montarMando3d(p.elemento(), 'a', () => {})
  mando.actualizar(estado(id))
  p.cuadro(65)
  assert.deepEqual(p.operaciones, [])
  p.cuadro(66)
  assert.deepEqual(p.operaciones, ['dibujar'])
  assert.equal(p.escena.canvas.dataset.vistas, '1')
  assert.ok(!p.escena.scene.getObjectByName('parrilla-tv'))
  mando.desmontar()
})
