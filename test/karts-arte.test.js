import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as THREE from '../core/cliente/vendor/three/three.module.js'
import { generarCircuito } from '../apps/karts/circuito.js'
import { posicionEnPista } from '../apps/karts/host.js'
import Karts from '../apps/karts/server.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

const modulo = codigo => 'data:text/javascript;base64,' + Buffer.from(codigo).toString('base64')
const three = new URL('../core/cliente/vendor/three/three.module.js', import.meta.url).href
const comun = modulo(`
  export * as THREE from '${three}';
  import * as T from '${three}';
  export const crearEscena = () => globalThis.escenaKartsPrueba;
  export function quitarGrupo(escena, grupo) {
    escena.scene.remove(grupo);
    grupo.traverse(objeto => objeto.geometry?.dispose());
  }
  export function caja3d(e, w, h, d, color, opciones) {
    return new T.Mesh(new T.BoxGeometry(w, h, d), e.material(color, opciones));
  }
  export function colocar(objeto, x, y, z, padre) {
    objeto.position.set(x, y, z); padre?.add(objeto); return objeto;
  }
  export const suavizar = (a, b) => b;
  export class Interpolador {
    entradas = new Map();
    fijar(id, valor) { this.entradas.set(id, valor); }
  }
`)
const codigo = readFileSync(new URL('../apps/karts/escena3d.js', import.meta.url), 'utf8')
const { default: montar, montarMando3d, distanciaAlTrazado, efectosCosta, mostrarBarrios, animarConductor } = await import(modulo(
  codigo.replace("'/core/cliente/comun/carreras3d.js'", `'${comun}'`) + '\nexport { distanciaAlTrazado, efectosCosta, mostrarBarrios, animarConductor }',
))

const elemento = () => ({
  children: [], dataset: {},
  append(...hijos) { this.children.push(...hijos) },
  replaceChildren(...hijos) { this.children = hijos },
  remove() {},
})
const azar = semilla => () => (semilla = semilla * 48271 % 2147483647) / 2147483647

function instancias(raiz) {
  const objetos = []
  raiz.traverse(objeto => { if (objeto.isInstancedMesh) objetos.push(objeto) })
  return objetos
}

function comprobarCosta(escena, circuito) {
  const centro = circuito.puntos.reduce((v, p) => v.add(new THREE.Vector2(p.x, p.y)), new THREE.Vector2())
  centro.divideScalar(circuito.puntos.length)
  const matriz = new THREE.Matrix4()
  for (const nombre of ['islas-costa', 'nubes-costa']) {
    const malla = escena.scene.getObjectByName(nombre)
    assert.ok(malla?.isInstancedMesh)
    const sectores = new Set()
    for (let i = 0; i < malla.count; i++) {
      malla.getMatrixAt(i, matriz)
      const punto = new THREE.Vector3().setFromMatrixPosition(matriz)
      const angulo = Math.atan2(punto.z - centro.y, punto.x - centro.x)
      sectores.add(Math.floor(((angulo + 2 * Math.PI) % (2 * Math.PI)) * 10 / (2 * Math.PI)))
    }
    assert.equal(sectores.size, 10, nombre + ' debe repartirse alrededor del circuito')
  }
  for (const nombre of ['terrazas-costa', 'tejados-costa']) {
    const malla = escena.scene.getObjectByName(nombre)
    assert.ok(malla?.isInstancedMesh && malla.count >= 8)
    malla.geometry.computeBoundingBox()
    const { min, max } = malla.geometry.boundingBox
    for (let i = 0; i < malla.count; i++) {
      malla.getMatrixAt(i, matriz)
      for (let x = 0; x <= 8; x++) for (let z = 0; z <= 8; z++) {
        const punto = new THREE.Vector3(min.x + (max.x - min.x) * x / 8, 0, min.z + (max.z - min.z) * z / 8)
          .applyMatrix4(matriz)
        assert.ok(distanciaAlTrazado({ x: punto.x, y: punto.z }, circuito.puntos) >= 48, nombre + ' invade el margen')
      }
    }
  }
}

test('Karts conserva el color de cada piloto y libera las instancias al sustituir arena, retirar kart y cerrar', t => {
  t.mock.method(performance, 'now', () => 400)
  const documento = globalThis.document
  globalThis.document = { createElement: elemento }
  const escena = {
    scene: new THREE.Scene(), canvas: elemento(), basico: false,
    renderer: { info: {}, render() {}, setPixelRatio() {} }, alCuadro() {},
    material(color, { opacidad = 1, emisivo } = {}) {
      return new THREE.MeshLambertMaterial({ color, opacity: opacidad, emissive: emisivo ?? '#000000' })
    },
    liberar() {
      // Igual que el núcleo, este doble libera geometría y materiales, no las instancias.
      this.scene.traverse(objeto => { objeto.geometry?.dispose(); objeto.material?.dispose() })
      this.cerrada = true
    },
  }
  globalThis.escenaKartsPrueba = escena
  t.after(() => { globalThis.document = documento; delete globalThis.escenaKartsPrueba })
  const jugadores = [
    { id: 'coral-sintetico', nombre: 'Coral', conectado: true, color: '#f54d57' },
    { id: 'nube-sintetico', nombre: 'Nube', conectado: true, color: '#418fff' },
  ]
  const { ctx } = crearCtxFalso({ jugadores, aleatorio: azar(17) })
  const juego = new Karts(ctx)
  juego.init()
  const estado = juego.getHostState().juego.estado
  const contenedor = elemento()
  const vista = montar(contenedor, {}, 'media', () => {}, posicionEnPista)
  vista.actualizar(estado)
  comprobarCosta(escena, estado.circuito)

  const karts = jugadores.map(jugador => escena.scene.children.find(k => k.userData.jugadorId === jugador.id))
  for (const [indice, kart] of karts.entries()) {
    assert.equal('#' + kart.getObjectByName('carroceria').material.color.getHexString(), jugadores[indice].color)
    assert.ok(kart.getObjectByName('anillo-marfil-casco'))
    assert.ok(kart.getObjectByName(indice ? 'cresta-casco' : 'oreja-casco'))
    assert.ok(kart.getObjectByName('dorsal-kart').material.isMeshBasicMaterial)
    assert.ok(kart.getObjectByName('insignia-kart-propio').material.vertexColors)
    assert.equal(kart.userData.cuerpoTv.ruedas.length, 4)
    assert.deepEqual(instancias(kart).map(({ name }) => name).sort(), ['escudo-kart', 'llamas-turbo'])
  }
  const instanciasKart = karts.map(instancias)
  const efectos = escena.scene.getObjectByName('fx-karts-tv')
  assert.ok(efectos.isInstancedMesh)
  const cajaEnergia = escena.scene.getObjectByName('caja-festival')
  assert.ok(cajaEnergia.geometry.isBufferGeometry && cajaEnergia.material.map.isDataTexture)
  assert.equal(cajaEnergia.geometry.type, 'BoxGeometry')
  const senal = contenedor.children[0].children[1].children.find(nodo => nodo.className === 'karts-senal-tv')
  const [recinto, cuenta] = senal.children
  for (const salida of [3, 2, 1]) {
    vista.actualizar({ ...estado, etapa: 'salida', salida })
    assert.equal(senal.dataset.etapa, 'salida')
    assert.equal(cuenta.textContent, String(salida))
    assert.equal(recinto.children.filter(lente => lente.dataset.activa === 'true').length, 4 - salida)
  }
  vista.actualizar({ ...estado, etapa: 'carrera', cronometro: 50 })
  assert.equal(senal.dataset.etapa, 'marcha')
  assert.equal(cuenta.textContent, '¡YA!')
  assert.ok(recinto.children.every(lente => lente.dataset.activa === 'true'))
  vista.actualizar({ ...estado, etapa: 'carrera', cronometro: 810 })
  assert.ok(senal.hidden)
  const inicial = instancias(escena.scene).filter(objeto => objeto !== efectos && !instanciasKart.flat().includes(objeto))
  const barrios = escena.scene.getObjectByName('horizonte-mediterraneo').userData.barrios
  assert.ok(barrios.length > 4)
  mostrarBarrios(barrios, 0, estado.circuito.longitud, 'media')
  assert.ok(barrios.some(({ barrio }) => barrio.visible))
  assert.ok(barrios.filter(({ barrio }) => barrio.visible).length <= 3, 'En Media se acota el detalle a los barrios próximos')
  assert.ok(inicial.some(objeto => objeto.name === 'nubes-costa'))
  for (const nombre of ['gradas-calas', 'publico-calas', 'palmas-paseo', 'carteles-meta', 'azulejos-meta']) {
    assert.ok(inicial.some(objeto => objeto.name === nombre && objeto.count > 0), nombre)
  }
  const bajas = new Map()
  function observar(objetos) {
    for (const objeto of objetos) {
      bajas.set(objeto, 0)
      objeto.addEventListener('dispose', () => bajas.set(objeto, bajas.get(objeto) + 1))
    }
  }
  const comprobar = (objetos, esperado) => {
    for (const objeto of objetos) assert.equal(bajas.get(objeto), esperado, objeto.name)
  }
  observar(instancias(escena.scene))
  vista.actualizar(estado)
  comprobar([...bajas.keys()], 0)

  const siguiente = { ...estado, circuito: generarCircuito(azar(83)) }
  vista.actualizar(siguiente)
  comprobarCosta(escena, siguiente.circuito)
  comprobar(inicial, 1)
  comprobar(instanciasKart.flat(), 0)
  comprobar([efectos], 0)
  const nuevas = instancias(escena.scene).filter(objeto => !bajas.has(objeto))
  assert.ok(nuevas.length)
  observar(nuevas)

  vista.actualizar({ ...siguiente, clasificacion: siguiente.clasificacion.filter(k => k.id === jugadores[1].id) })
  comprobar(instanciasKart[0], 1)
  comprobar(instanciasKart[1], 0)
  comprobar(nuevas, 0)

  vista.desmontar()
  assert.equal(escena.cerrada, true)
  comprobar([...bajas.keys()], 1)
})

test('Karts Baja funde el horizonte costero en el terreno sin añadir dibujos ni superar su presupuesto', t => {
  t.mock.method(performance, 'now', () => 400)
  const documento = globalThis.document
  globalThis.document = { createElement: elemento }
  const escena = {
    scene: new THREE.Scene(), canvas: elemento(), basico: true,
    renderer: { info: {}, render() {}, setPixelRatio() {} }, alCuadro() {},
    material(color, { opacidad = 1 } = {}) { return new THREE.MeshBasicMaterial({ color, opacity: opacidad }) },
    liberar() { this.scene.traverse(objeto => { objeto.geometry?.dispose(); objeto.material?.dispose() }) },
  }
  globalThis.escenaKartsPrueba = escena
  t.after(() => { globalThis.document = documento; delete globalThis.escenaKartsPrueba })
  const jugadores = ['coral', 'nube'].map(id => ({ id, nombre: id, conectado: true, control: 'sencillo' }))
  const { ctx } = crearCtxFalso({ jugadores, aleatorio: azar(17) })
  const juego = new Karts(ctx)
  juego.init()
  const estado = juego.getPlayerState('coral').estado.carrera
  const vista = montarMando3d(elemento(), 'coral', posicionEnPista, () => {})
  vista.actualizar(estado)
  const { geometry: terreno, material } = escena.scene.getObjectByName('terreno-festival')
  assert.equal(terreno.groups.length, 0, 'Un solo dibujo del terreno y del fondo')
  assert.ok(material.isMeshBasicMaterial && material.vertexColors)
  assert.ok(terreno.index.count / 3 < 72 * 56 * 2, 'Menos triángulos que el plano anterior')
  assert.ok(terreno.attributes.position.count > 61 * 47, 'El mismo dibujo contiene el horizonte')
  assert.ok(!escena.scene.getObjectByName('horizonte-mediterraneo'), 'Los lotes adicionales siguen siendo solo TV')
  assert.ok(!escena.scene.getObjectByName('fx-karts-tv') && !escena.scene.getObjectByName('cielo-costa-karts'))
  const colores = terreno.attributes.color
  const blanco = new THREE.Color('#fffdf4')
  assert.ok(Array.from({ length: colores.count }, (_, i) => i).some(i =>
    Math.abs(colores.getX(i) - blanco.r) < 1e-6 && Math.abs(colores.getY(i) - blanco.g) < 1e-6 &&
    Math.abs(colores.getZ(i) - blanco.b) < 1e-6), 'La paleta de las nubes viaja en los vértices')
  vista.desmontar()
})

test('Karts anima rueda, giro y piloto y acota la celebración sin activar efectos con movimiento reducido', t => {
  let ahora = 0
  t.mock.method(performance, 'now', () => ahora)
  const vista = { scene: new THREE.Scene() }
  const canvas = { dataset: {} }
  const efectos = efectosCosta(vista, 'media')
  const lote = vista.scene.getObjectByName('fx-karts-tv')
  const humo = vista.scene.getObjectByName('humo-difuso-karts-tv').geometry
  const piloto = new THREE.Group()
  const volante = new THREE.Group()
  const giro = new THREE.Group()
  const eje = new THREE.Group()
  const cuerpoTv = { piloto, volante, ruedas: [{ giro, eje, delantera: true }], giro: 0 }
  const malla = { userData: { cuerpoTv } }
  const kart = { plaza: 0, turbo: true }
  const punto = { x: 4, y: 8, angulo: .12 }
  animarConductor(malla, kart, { distancia: 10, lateral: 0 }, 0, .04, false)
  animarConductor(malla, kart, { distancia: 18, lateral: .1 }, .12, .04, false)
  assert.ok(eje.rotation.z < 0 && giro.rotation.y !== 0 && volante.rotation.x !== 0)
  assert.ok(piloto.rotation.x !== 0 && piloto.rotation.z < 0)
  efectos.iniciar('carrera', performance.now(), false)
  efectos.kart(punto, kart, cuerpoTv, 'carrera', performance.now())
  efectos.terminar(performance.now(), canvas)
  assert.ok(lote.count > 0)
  assert.equal(canvas.dataset.derrape, '1')
  assert.ok(humo.drawRange.count > 0)
  efectos.iniciar('salida', performance.now(), false)
  efectos.kart(punto, kart, cuerpoTv, 'salida', performance.now())
  efectos.terminar(performance.now(), canvas)
  assert.equal(humo.drawRange.count, 0)
  assert.equal(lote.count, 0)
  efectos.iniciar('carrera', performance.now(), false)
  efectos.kart(punto, kart, { ...cuerpoTv, avance: 0 }, 'carrera', performance.now())
  efectos.terminar(performance.now(), canvas)
  assert.equal(humo.drawRange.count, 0)
  assert.equal(lote.count, 0)
  ahora = 500
  efectos.iniciar('meta', performance.now(), false)
  efectos.kart(punto, kart, cuerpoTv, 'meta', performance.now())
  efectos.terminar(performance.now(), canvas)
  assert.equal(lote.count, 20)
  ahora = 3100
  efectos.iniciar('meta', performance.now(), false)
  efectos.kart(punto, kart, cuerpoTv, 'meta', performance.now())
  efectos.terminar(performance.now(), canvas)
  assert.equal(lote.count, 0)
  animarConductor(malla, kart, { distancia: 21, lateral: .36 }, .4, .04, true)
  assert.equal(eje.rotation.z, 0)
  assert.equal(volante.rotation.x, 0)
  efectos.iniciar('carrera', performance.now(), true)
  efectos.terminar(performance.now(), canvas)
  assert.equal(lote.count, 0)
  assert.equal(canvas.dataset.derrape, '')
})
