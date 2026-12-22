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
const { default: montar } = await import(modulo(codigo.replace("'/core/cliente/comun/carreras3d.js'", `'${comun}'`)))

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

test('Karts conserva el color de cada piloto y libera las instancias al sustituir arena, retirar kart y cerrar', t => {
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
  const vista = montar(elemento(), {}, 'media', () => {}, posicionEnPista)
  vista.actualizar(estado)

  const karts = jugadores.map(jugador => escena.scene.children.find(k => k.userData.jugadorId === jugador.id))
  for (const [indice, kart] of karts.entries()) {
    assert.equal('#' + kart.getObjectByName('carroceria').material.color.getHexString(), jugadores[indice].color)
    assert.ok(kart.getObjectByName('anillo-marfil-casco'))
    assert.deepEqual(instancias(kart).map(({ name }) => name).sort(), ['escudo-kart', 'llamas-turbo'])
  }
  const instanciasKart = karts.map(instancias)
  const inicial = instancias(escena.scene).filter(objeto => !instanciasKart.flat().includes(objeto))
  assert.ok(inicial.some(objeto => objeto.name === 'nubes-costa'))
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
  comprobar(inicial, 1)
  comprobar(instanciasKart.flat(), 0)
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
