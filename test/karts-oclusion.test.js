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
  export const crearEscena = () => globalThis.escenaKartsOclusion;
  export const quitarGrupo = (e, g) => e.scene.remove(g);
  export const caja3d = (e, w, h, d, c, o) => new T.Mesh(new T.BoxGeometry(w, h, d), e.material(c, o));
  export function colocar(o, x, y, z, padre) { o.position.set(x, y, z); padre?.add(o); return o; }
  export const suavizar = (a, b, dt, k = 4) => globalThis.suavidadKartsOclusion ? a + (b - a) * (1 - Math.exp(-k * dt)) : b;
  export class Interpolador {
    entradas = new Map();
    fijar(id, valor) { this.entradas.set(id, valor); }
    leer(id) { return this.entradas.get(id); }
  }
`)
const fuente = readFileSync(new URL('../apps/karts/escena3d.js', import.meta.url), 'utf8')
const { default: montar } = await import(modulo(fuente.replace("'/core/cliente/comun/carreras3d.js'", `'${comun}'`)))

const elemento = () => ({
  children: [], dataset: {},
  append(...hijos) { this.children.push(...hijos) },
  replaceChildren(...hijos) { this.children = hijos },
  remove() {},
  getBoundingClientRect() {
    const pista = this.className === 'karts-multipista'
    return { left: pista ? Number(this.dataset.plaza) * 700 : 0, top: 0, width: pista ? 693 : 1400, height: 492 }
  },
})

const piezaEsSolida = pieza => !['marca-kart-propio', 'insignia-kart-propio', 'escudo-kart', 'llamas-turbo'].includes(pieza.name)

// El oráculo usa las cajas de cada malla real, incluidos el cuello, los apéndices del casco y las ruedas giradas.
function proyecciones(kart, camara) {
  const partes = []
  const punto = new THREE.Vector3()
  const matriz = new THREE.Matrix4()
  kart.updateWorldMatrix(true, true)
  function visitar(pieza) {
    if (!piezaEsSolida(pieza)) return
    if (pieza.isMesh) {
      const geometria = pieza.geometry
      if (!geometria.boundingBox) geometria.computeBoundingBox()
      const { min, max } = geometria.boundingBox
      matriz.multiplyMatrices(camara.matrixWorldInverse, pieza.matrixWorld)
      let cerca = Infinity, lejos = -Infinity, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
      for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
        punto.set(x, y, z).applyMatrix4(matriz)
        cerca = Math.min(cerca, -punto.z)
        lejos = Math.max(lejos, -punto.z)
        if (-punto.z <= camara.near) continue
        punto.applyMatrix4(camara.projectionMatrix)
        x0 = Math.min(x0, punto.x)
        x1 = Math.max(x1, punto.x)
        y0 = Math.min(y0, punto.y)
        y1 = Math.max(y1, punto.y)
      }
      partes.push({ cerca, lejos, x0, x1, y0, y1 })
    }
    for (const hijo of pieza.children) visitar(hijo)
  }
  visitar(kart)
  return partes
}

function cruzanEnPantalla(a, b) {
  return Math.max(a.x0, b.x0, -1) < Math.min(a.x1, b.x1, 1)
    && Math.max(a.y0, b.y0, -1) < Math.min(a.y1, b.y1, 1)
}

test('la cámara de cada kart excluye el rival cercano u oclusor y conserva al rival claramente por delante', t => {
  let hora = 0
  let plaza = 0
  let muestra
  let reducida
  const casos = { cerca: 0, cruce: 0, delante: 0, tapa: 0, deriva: 0, salto: 0, salida: 0, meta: 0, turbo: 0 }
  t.mock.method(performance, 'now', () => hora)
  const documento = globalThis.document
  const movimiento = globalThis.matchMedia
  globalThis.document = { createElement: elemento }
  globalThis.matchMedia = () => ({ get matches() { return reducida } })
  t.after(() => {
    globalThis.document = documento
    globalThis.matchMedia = movimiento
    delete globalThis.escenaKartsOclusion
    delete globalThis.suavidadKartsOclusion
  })
  const escena = {
    scene: new THREE.Scene(), canvas: elemento(), basico: false,
    material: color => new THREE.MeshLambertMaterial({ color }),
    alCuadro(fn) { this.cuadro = fn },
    liberar() {},
    renderer: {
      info: { reset() {}, render: { calls: 0, triangles: 0 } },
      setPixelRatio() {}, getSize(v) { return v.set(1400, 492) },
      setViewport(x, y, ancho) { if (ancho < 1400) plaza = x > 0 ? 1 : 0 },
      setScissor() {}, setScissorTest() {}, clear() {},
      render(mundo, camara) {
        const propio = mundo.children.find(objeto => objeto.userData.jugadorId === 'k' + plaza)
        const rival = mundo.children.find(objeto => objeto.userData.jugadorId === 'k' + (1 - plaza))
        assert.ok(propio.visible)
        const propias = proyecciones(propio, camara)
        const ajenas = proyecciones(rival, camara)
        const contexto = JSON.stringify({ ...muestra, plaza })
        assert.ok(propias.every(p => p.cerca > camara.near), 'El propio no corta el plano cercano: ' + contexto)
        assert.ok(propias.some(p => cruzanEnPantalla(p, p)), 'El propio permanece en plano: ' + contexto)
        // Un rival del tamaño del kart a menos de 25 unidades invade el encuadre aunque quede al lado.
        const cerca = ajenas.some(p => p.lejos > camara.near && p.cerca < 25)
        const tapa = ajenas.some(a => a.cerca > camara.near && propias.some(p => a.cerca < p.lejos && cruzanEnPantalla(a, p)))
        const delante = ajenas.some(a => cruzanEnPantalla(a, a))
          && Math.min(...ajenas.map(a => a.cerca)) > Math.max(...propias.map(p => p.lejos))
        if (cerca || tapa) assert.equal(rival.visible, false, 'Rival inseguro en el viewport: ' + contexto)
        if (delante) {
          assert.equal(rival.visible, true, 'No se oculta quien está entero por delante: ' + contexto)
          casos.delante++
        }
        if (cerca) casos.cerca++
        if (ajenas.some(p => p.cerca <= camara.near && p.lejos > camara.near)) casos.cruce++
        if (tapa) casos.tapa++
        if (Math.abs(propio.userData.cuerpoTv.giro) > .23) casos.deriva++
        if (propio.position.y > 0) casos.salto++
        if (muestra.etapa === 'salida') casos.salida++
        if (muestra.etapa === 'meta') casos.meta++
        if (propio.userData.turbo.visible) casos.turbo++
      },
    },
  }
  globalThis.escenaKartsOclusion = escena
  let semilla = 17
  const circuito = generarCircuito(() => (semilla = semilla * 48271 % 2147483647) / 2147483647)
  const vista = montar(elemento(), {}, 'media', () => {}, posicionEnPista)
  t.after(() => vista.desmontar())

  function recorrer(base, delta, carriles, turbo, aire, etapa) {
    muestra = { base, delta, carriles, turbo, aire, etapa }
    const clasificacion = carriles.map((lateral, plaza) => ({
      id: 'k' + plaza, plaza, lateral, turbo: turbo === plaza, aire: aire === plaza,
      color: plaza ? '#4198ff' : '#f64f61', distancia: base + (plaza ? delta : 0), vuelta: 3,
      llegada: etapa === 'meta' && plaza === 0 ? 100 : null,
    }))
    hora += 50
    vista.actualizar({ circuito, clasificacion, etapa, cronometro: hora, salida: 3, vueltas: 3, peligros: [], resultados: [] })
    escena.cuadro(.05, hora)
    escena.renderer.render(escena.scene)
    assert.ok(escena.scene.children.filter(n => n.userData.jugadorId).every(n => n.visible), 'Cada viewport restaura la escena compartida')
  }

  recorrer(circuito.longitud * 2, -96, [0, 0], -1, -1, 'salida')
  for (const [i, tramo] of circuito.tramos.entries()) {
    const base = circuito.longitud * 2 + tramo.inicio + tramo.largo * .55
    const etapa = i === 0 ? 'salida' : i === circuito.tramos.length - 1 ? 'meta' : 'carrera'
    for (let delta = -120; delta <= 120; delta += 12) {
      for (const carriles of [[0, 0], [-1, 1], [1, -1]]) {
        recorrer(base, delta, carriles, -1, i % 2, etapa)
        recorrer(base, delta, carriles, i % 2, (i + 1) % 2, etapa)
      }
    }
  }
  reducida = true
  recorrer(circuito.longitud * 3 - 52 * 3.4, -96, [1, 0], 0, 1, 'meta')
  // La segunda pasada sí deja inercia en la cámara: cruza la meta y cambia carril sin teletransportes.
  globalThis.suavidadKartsOclusion = true
  reducida = false
  for (let paso = 1; paso <= 90; paso++) {
    recorrer(circuito.longitud * 3 + (paso - 52) * 3.4, -96 - Math.sin(paso / 9) * 12,
      [Math.cos(paso / 11), Math.sin(paso / 9)], paso < 38 ? 0 : -1, paso > 24 && paso < 46 ? 1 : -1,
      paso < 68 ? 'carrera' : 'meta')
  }
  for (const [tipo, veces] of Object.entries(casos)) assert.ok(veces > 0, 'Hay evidencia de ' + tipo)
})
