import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import * as THREE from '../core/cliente/vendor/three/three.module.js'
import Obstaculos from '../apps/obstaculos/server.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

const data = texto => 'data:text/javascript;base64,' + Buffer.from(texto).toString('base64')
const three = new URL('../core/cliente/vendor/three/three.module.js', import.meta.url).href
const comun = data(`
  import * as THREE from '${three}'; export { THREE };
  export function crearEscena(raiz) {
    const canvas={dataset:{},getBoundingClientRect(){return {left:0,top:0,width:1200,height:600}}};raiz.prepend(canvas);
    const renderer={setScissorTest(){},setViewport(...v){this.viewport=v},setScissor(...v){this.scissor=v},clear(){},getSize(v){return v.set(1200,600)},render(scene,camera){
      globalThis.__renders.push({camera:camera.clone(),viewport:this.viewport,scissor:this.scissor,visibles:scene.children.filter(o=>o.name==='piloto-obstaculos').map(o=>o.visible)})}};
    const materiales=new Map();const escena={scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),renderer,canvas,
      material(c,{opacidad=1}={}){if(!materiales.has(c+opacidad))materiales.set(c+opacidad,new THREE.MeshBasicMaterial({color:c,transparent:opacidad<1,opacity:opacidad}));return materiales.get(c+opacidad)},
      alCuadro(fn){this.cuadro=fn},liberar(){this.liberada=true}};globalThis.__escenaArte=escena;return escena;
  }
  export function caja3d(e,x,y,z,c){return new THREE.Mesh(new THREE.BoxGeometry(x,y,z),e.material(c))}
  export function colocar(o,x=0,y=0,z=0,p){o.position.set(x,y,z);p?.add(o);return o}
  export function crearPistaCarriles(e){const g=new THREE.Group();g.add(caja3d(e,10,.1,10,'#777777'));return g}
  export function quitarGrupo(e,g){e.scene.remove(g);g.traverse(o=>o.geometry?.dispose())}
  export function liberarArbol(g){g.traverse(o=>o.geometry?.dispose())}
  export const carrilX=c=>(c-1)*2.6;export function seguirGrupo(){}
  export class Interpolador{constructor(){this.entradas=new Map()} fijar(id,v){this.entradas.set(id,v)} leer(id){return this.entradas.get(id)} conservar(ids){for(const id of this.entradas.keys())if(!ids.has(id))this.entradas.delete(id)}}
`)
const cargar = async ruta => {
  const fuente = (await readFile(new URL(ruta, import.meta.url), 'utf8'))
    .replace("'/core/cliente/comun/carreras3d.js'", `'${comun}'`)
  return (await import(data(fuente))).default
}
const montar = await cargar('../apps/obstaculos/escena3d.js')

class Elemento {
  constructor() { this.children = []; this.dataset = {}; this.style = { setProperty(k, v) { this[k] = v } }; this.hidden = false }
  append(...elementos) { for (const e of elementos) { e.parentNode = this; this.children.push(e) } }
  prepend(e) { e.parentNode = this; this.children.unshift(e) }
  replaceChildren(...elementos) { this.children = []; this.append(...elementos) }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(e => e !== this) }
  setAttribute() {}
  getBoundingClientRect() {
    if (this.className === 'obstaculos-multicelda' || this.className === 'obstaculos-ventana') {
      const i = Number(this.dataset.plaza || 0)
      return { left: i % 3 * 400, top: Math.floor(i / 3) * 300, width: 400, height: 300, right: i % 3 * 400 + 400, bottom: Math.floor(i / 3) * 300 + 300 }
    }
    return { left: 0, top: 0, width: 1200, height: 600, right: 1200, bottom: 600 }
  }
}
function estadoReal(cantidad) {
  const jugadores = Array.from({ length: cantidad }, (_, i) => ({ id: `s${i}`, nombre: `Perfil ${i}`,
    conectado: true, cpu: false, control: i === 1 ? 'sencillo' : 'normal', color: ['#ff485a', '#329fff', '#35dc85', '#ffc742', '#b25de6'][i] }))
  let hora = 0, semilla = 17
  const { ctx } = crearCtxFalso({ jugadores, ahora: () => hora, aleatorio: () => (semilla = semilla * 48271 % 2147483647) / 2147483647 })
  const juego = new Obstaculos(ctx)
  juego.init()
  hora = 2100; juego.tick(hora)
  return juego.getHostState().juego.estado
}
function instalar(t, reducido = false) {
  const previo = { document: globalThis.document, matchMedia: globalThis.matchMedia }
  globalThis.document = { createElement: () => new Elemento(), hidden: false }
  globalThis.matchMedia = () => ({ matches: reducido })
  globalThis.__renders = []
  t.after(() => { Object.assign(globalThis, previo); delete globalThis.__renders; delete globalThis.__escenaArte })
}

test('dos, tres y cinco cámaras dibujan figuras y conservan los avisos', t => {
  instalar(t)
  for (const cantidad of [2, 3, 5]) {
    const raiz = new Elemento(), vista = montar(raiz, {}, 'media', () => {})
    const estado = estadoReal(cantidad)
    estado.corredores[0].alerta = true
    vista.actualizar(estado)
    const escena = globalThis.__escenaArte
    escena.cuadro(.016, performance.now() + 50)
    globalThis.__renders = []
    escena.renderer.render(escena.scene, escena.camera)
    assert.equal(Number(escena.canvas.dataset.vistas), cantidad)
    assert.equal(globalThis.__renders.length, cantidad)
    const cuadricula = raiz.children[0].children[0].children.find(e => e.className === 'obstaculos-multivista')
    const primera = cuadricula.children.find(e => e.dataset.jugadorId === 's0')
    assert.match(primera.children[1].textContent, /SALTA|Carril/)
    if (cantidad === 5) assert.ok(primera.children.some(e => e.className === 'obstaculos-senal-propia' || e.className === 'obstaculos-salto-cercano'))
    const figuras = escena.scene.children.filter(o => o.name === 'piloto-obstaculos')
    assert.equal(figuras.length, cantidad)
    for (const figura of figuras) {
      assert.equal(figura.userData.pies.length, 2)
      assert.equal(figura.userData.brazos.length, 2)
      assert.equal(figura.userData.cuerpo.geometry.type, 'SphereGeometry')
    }
    for (let i = 0; i < cantidad; i++) {
      assert.equal(globalThis.__renders[i].visibles[i], true)
      const region = [(i % 3) * 400, 600 - (Math.floor(i / 3) + 1) * 300, 400, 300]
      assert.deepEqual(globalThis.__renders[i].viewport, region)
      assert.deepEqual(globalThis.__renders[i].scissor, region)
    }
    vista.desmontar()
    assert.equal(escena.liberada, true)
  }
})

test('un rival delante no tapa al propio y se restaura en la otra cámara', t => {
  instalar(t)
  const vista = montar(new Elemento(), {}, 'media', () => {})
  const estado = estadoReal(2)
  vista.actualizar(estado)
  const escena = globalThis.__escenaArte
  escena.cuadro(.016, performance.now() + 50)
  const figuras = escena.scene.children.filter(o => o.name === 'piloto-obstaculos')
  figuras[0].position.set(-2.6, 0, -20)
  figuras[1].position.set(-2.6, 0, -19)
  // El estado de cámara coincide con el corredor de la primera vista.
  const entrada = estado.corredores.find(c => c.id === 's0')
  entrada.carril = 0; entrada.distancia = 20
  const rezagado = estado.corredores.find(c => c.id === 's1')
  rezagado.carril = 0; rezagado.distancia = 19
  vista.actualizar(estado)
  figuras[0].position.set(-2.6, 0, -20)
  figuras[1].position.set(-2.6, 0, -19)
  globalThis.__renders = []
  escena.renderer.render(escena.scene, escena.camera)
  assert.equal(globalThis.__renders.length, 2)
  assert.equal(globalThis.__renders[0].visibles[0], true)
  assert.equal(globalThis.__renders[0].visibles[1], false)
  assert.ok(figuras.every(figura => figura.visible), 'La ocultación es temporal, no cambia otras vistas')
  vista.desmontar()
})

test('movimiento reducido conserva el salto sin oscilar y libera la pista instanciada', t => {
  instalar(t, true)
  const vista = montar(new Elemento(), {}, 'media', () => {})
  const estado = estadoReal(2)
  estado.corredores[0].saltando = true
  vista.actualizar(estado)
  const escena = globalThis.__escenaArte
  const pista = escena.scene.children.find(o => o.getObjectByName?.('plataforma-piloto'))
  const soporte = pista.getObjectByName('soporte-arena')
  assert.equal(soporte.isInstancedMesh, true)
  let liberado = 0
  soporte.addEventListener('dispose', () => liberado++)
  escena.cuadro(.016, performance.now() + 100)
  const figura = escena.scene.children.find(o => o.name === 'piloto-obstaculos')
  assert.equal(figura.position.y, .9)
  escena.cuadro(.016, performance.now() + 200)
  assert.equal(figura.position.y, .9)
  vista.desmontar()
  assert.equal(liberado, 1)
})

test('la cámara conserva el cuerpo y el casco completos en dos y cinco vistas', t => {
  instalar(t)
  for (const cantidad of [2, 5]) {
    const vista = montar(new Elemento(), {}, 'media', () => {})
    const estado = estadoReal(cantidad)
    vista.actualizar(estado)
    const escena = globalThis.__escenaArte
    escena.cuadro(.016, performance.now() + 50)
    globalThis.__renders = []
    escena.renderer.render(escena.scene, escena.camera)
    const figuras = escena.scene.children.filter(o => o.name === 'piloto-obstaculos')
    for (let i = 0; i < cantidad; i++) {
      figuras[i].updateWorldMatrix(true, true)
      const caja = new THREE.Box3().setFromObject(figuras[i].userData.blando)
      const camara = globalThis.__renders[i].camera
      for (const x of [caja.min.x, caja.max.x]) for (const y of [caja.min.y, caja.max.y]) for (const z of [caja.min.z, caja.max.z]) {
        const punto = new THREE.Vector3(x, y, z).project(camara)
        assert.ok(Math.abs(punto.x) < 1 && Math.abs(punto.y) < 1, `Vista ${i + 1} de ${cantidad}: figura recortada`)
      }
    }
    vista.desmontar()
  }
})

test('la ventana de cinco ocupa toda la celda y mantiene la señal accesible', async t => {
  instalar(t)
  const css = await readFile(new URL('../apps/obstaculos/host.css', import.meta.url), 'utf8')
  assert.match(css, /\.obstaculos-ventana\s*\{[^}]*inset:\s*0\s*;/)
  assert.doesNotMatch(css, /inset:\s*0\s+0\s+0\s+var\(--franja-salto\)/)
  const raiz = new Elemento(), vista = montar(raiz, {}, 'media', () => {})
  const estado = estadoReal(5)
  estado.corredores[0].alerta = true
  vista.actualizar(estado)
  const cuadricula = raiz.children[0].children[0].children.find(e => e.className === 'obstaculos-multivista')
  const celda = cuadricula.children.find(e => e.dataset.jugadorId === 's0')
  const senal = celda.children.find(e => e.className === 'obstaculos-senal-propia')
  assert.equal(senal.hidden, false)
  assert.match(celda.children[1].textContent, /¡SALTA!.*Carril/)
  estado.corredores[0].alerta = false
  vista.actualizar(estado)
  assert.equal(senal.hidden, true)
  vista.desmontar()
})

test('la llegada celebra una sola vez, termina, respeta movimiento reducido y libera el efecto', t => {
  instalar(t, true)
  const vista = montar(new Elemento(), {}, 'media', () => {})
  const estado = estadoReal(2)
  vista.actualizar(estado)
  const escena = globalThis.__escenaArte
  const figura = escena.scene.children.find(o => o.name === 'piloto-obstaculos')
  const efecto = figura.userData.celebracion
  assert.equal(efecto.visible, false)
  const llegada = structuredClone(estado)
  llegada.corredores[0].llegada = 17000
  llegada.corredores[0].distancia = llegada.pista.meta
  vista.actualizar(llegada)
  const inicio = performance.now()
  escena.cuadro(.016, inicio + 100)
  assert.equal(efecto.visible, true)
  assert.equal(efecto.rotation.y, 0)
  assert.ok(Math.abs(figura.userData.brazos[0].rotation.z) > 1)
  vista.actualizar(structuredClone(llegada))
  escena.cuadro(.016, inicio + 1600)
  assert.equal(efecto.visible, false)
  vista.actualizar(structuredClone(llegada))
  escena.cuadro(.016, inicio + 1700)
  assert.equal(efecto.visible, false, 'Una instantánea repetida no reinicia la celebración')
  let liberado = 0
  efecto.addEventListener('dispose', () => liberado++)
  const restante = structuredClone(llegada)
  restante.corredores.shift()
  vista.actualizar(restante)
  assert.equal(liberado, 1, 'Retirar un corredor libera su instancia')
  vista.desmontar()
  const reconectada = montar(new Elemento(), {}, 'media', () => {})
  reconectada.actualizar(llegada)
  const nuevaEscena = globalThis.__escenaArte
  nuevaEscena.cuadro(.016, performance.now() + 50)
  assert.equal(nuevaEscena.scene.children.find(o => o.name === 'piloto-obstaculos').userData.celebracion.visible, false,
    'Montar con una llegada ya conocida no repite el efecto')
  reconectada.desmontar()
})

test('cada obstáculo tiene una marca geométrica propia sin cambiar su tipo', async () => {
  const fuente = (await readFile(new URL('../apps/obstaculos/escena3d.js', import.meta.url), 'utf8'))
    .replace("'/core/cliente/comun/carreras3d.js'", `'${comun}'`) + '\nexport { crearPieza };'
  const { crearPieza } = await import(data(fuente))
  const materiales = new Map()
  const escena = { material(color) {
    if (!materiales.has(color)) materiales.set(color, new THREE.MeshBasicMaterial({ color }))
    return materiales.get(color)
  } }
  for (const [tipo, marca] of [
    ['rodillo', 'tope-rodillo'], ['martillo', 'marca-martillo'], ['puerta', 'aspa-puerta'],
    ['rampa', 'franja-rampa'], ['cinta', 'guia-cinta'], ['giratoria', 'balizas-giratoria'],
    ['tobogan', 'franja-tobogan'],
  ]) {
    const { grupo, animar } = crearPieza(escena, tipo, 0, true)
    assert.equal(grupo.name, 'pieza-' + tipo)
    assert.ok(grupo.getObjectByName(marca), `Falta la marca de ${tipo}`)
    if (['rodillo', 'martillo', 'puerta', 'cinta', 'giratoria'].includes(tipo)) {
      assert.equal(typeof animar, 'function')
      animar(0)
      grupo.updateMatrixWorld(true)
      const antes = JSON.stringify(grupo.toJSON().object)
      animar(1)
      grupo.updateMatrixWorld(true)
      assert.notEqual(JSON.stringify(grupo.toJSON().object), antes, `${tipo} debe mostrar movimiento`)
    }
    grupo.traverse(objeto => { if (objeto.isInstancedMesh) objeto.dispose(); objeto.geometry?.dispose() })
  }
  for (const material of materiales.values()) material.dispose()
})


test('la infraestructura mantiene setSize sin estilos y canvas al cien por cien', async () => {
  const renderer = await readFile(new URL('../core/cliente/comun/carreras3d.js', import.meta.url), 'utf8')
  const css = await readFile(new URL('../core/cliente/comun/carreras-vista.js', import.meta.url), 'utf8')
  assert.match(renderer, /renderer\.setSize\(ancho,\s*alto,\s*false\)/)
  assert.match(css, /\.v3d-canvas\s*\{[^}]*width:\s*100%;[^}]*height:\s*100%/)
})

test('en cinco, el rezagado cercano que tapa se oculta solo en la cámara propia', t => {
  instalar(t)
  // Reloj fijo: con el equipo cargado, el tiempo real cambia la postura y el solape.
  t.mock.method(performance, 'now', () => 1000)
  const vista = montar(new Elemento(), {}, 'media', () => {})
  const estado = estadoReal(5)
  for (const [i, corredor] of estado.corredores.entries()) {
    corredor.carril = i < 3 ? 0 : i - 2
    corredor.distancia = [30, 26, 34, 26, 24][i]
    corredor.fantasma = false
    corredor.alerta = false
    corredor.saltando = false
  }
  vista.actualizar(estado)
  const escena = globalThis.__escenaArte
  escena.cuadro(.016, performance.now() + 50)
  globalThis.__renders = []
  escena.renderer.render(escena.scene, escena.camera)
  assert.equal(globalThis.__renders.length, 5)
  const figuras = escena.scene.children.filter(o => o.name === 'piloto-obstaculos')
  const proyectar = figura => {
    const caja = new THREE.Box3().setFromObject(figura.userData.blando)
    const puntos = []
    for (const x of [caja.min.x, caja.max.x]) for (const y of [caja.min.y, caja.max.y]) for (const z of [caja.min.z, caja.max.z]) {
      puntos.push(new THREE.Vector3(x, y, z).project(globalThis.__renders[0].camera))
    }
    return { izquierda: Math.min(...puntos.map(p => p.x)), derecha: Math.max(...puntos.map(p => p.x)),
      abajo: Math.min(...puntos.map(p => p.y)), arriba: Math.max(...puntos.map(p => p.y)) }
  }
  const propio = proyectar(figuras[0]), rival = proyectar(figuras[1]), delantero = proyectar(figuras[2])
  const solapan = (a, b) => a.izquierda < b.derecha && b.izquierda < a.derecha &&
    a.abajo < b.arriba && b.abajo < a.arriba
  assert.ok(solapan(propio, rival), 'La reproducción debe tener solape proyectado con el rezagado')
  assert.ok(solapan(propio, delantero), 'El corredor de delante también se proyecta sobre el propio')
  assert.equal(globalThis.__renders[0].visibles[0], true, 'La propia figura nunca se oculta')
  assert.equal(globalThis.__renders[0].visibles[1], false, 'El rezagado que invade la vista debe ocultarse')
  assert.equal(globalThis.__renders[0].visibles[2], true, 'El corredor de delante se conserva')
  assert.equal(globalThis.__renders[0].visibles[3], true, 'El lateral que no tapa se conserva')
  assert.equal(globalThis.__renders[1].visibles[1], true, 'La figura se restaura en su propia cámara')
  assert.ok(escena.scene.children.filter(o => o.name === 'piloto-obstaculos').every(o => o.visible))
  vista.desmontar()
})
