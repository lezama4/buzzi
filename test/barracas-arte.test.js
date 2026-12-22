import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { crearDiana, crearGlobos, puntuarDiana } from '../apps/barracas/atracciones/dardos/server.js'
import { crearTablero } from '../apps/barracas/host.js'

const url = ruta => new URL(ruta, import.meta.url)
const fuente = (await readFile(url('../apps/barracas/escena3d.js'), 'utf8'))
  .replace('/core/cliente/vendor/three/three.module.js', url('../core/cliente/vendor/three/three.module.js').href)
const { crearDardos, escaparate, liberar } = await import('data:text/javascript;base64,' +
  Buffer.from(fuente + '\nexport { crearDardos, escaparate, liberar }').toString('base64'))

function instalar(t) {
  const antes = globalThis.document
  const cifras = []
  const ctx = {
    beginPath() {}, moveTo() {}, arc() {}, fill() {}, save() {}, restore() {}, translate() {}, scale() {},
    fillText(valor, x, y) { cifras.push({ valor, x: x/1000, y: y/1000 }) },
  }
  globalThis.document = {
    createElement: () => ({ getContext: () => ctx }),
    createElementNS: () => ({
      setAttribute(k,v) { this[k] = v },
      append(...hijos) { this.hijos = hijos },
      replaceChildren(...hijos) { this.hijos = hijos },
    }),
  }
  t.after(() => { globalThis.document = antes })
  return cifras
}

const motor = { quieto: true, ajustes: { bombillas: .6, pixeles: 1 } }
test('Dardos: cada número queda centrado en el sector que puntúa y la textura se comparte', t => {
  const cifras = instalar(t)
  const disposicion = crearDiana(() => .37)
  const jugadores = [{ id: 'a' }, { id: 'b' }]
  const vista = crearDardos(motor, new Map(), { disposicion, jugadores })
  assert.equal(cifras.length, disposicion.sectores.length)
  for (const { valor, x, y } of cifras) assert.equal(puntuarDiana(disposicion, x, y), valor)
  const discos = []
  vista.escena.traverse(o => { if (o.material?.map) discos.push(o.material.map) })
  assert.equal(discos.length, 2)
  assert.equal(discos[0], discos[1])
  liberar(vista.escena)
})

test('Globos: un acierto reducido retira el globo sin animación', t => {
  instalar(t)
  const disposicion = crearGlobos(() => .35)
  const jugador = { id: 'a', rotos: [] }
  const estado = { disposicion, jugadores: [jugador] }
  const vista = crearDardos(motor, new Map(), estado)
  vista.actualizar(estado)
  const globos = []
  vista.escena.traverse(n => { if (n.geometry?.type === 'SphereGeometry' && !n.isInstancedMesh) globos.push(n) })
  assert.equal(globos.length, disposicion.globos.length)
  jugador.rotos.push(disposicion.globos[0].id)
  vista.actualizar(estado)
  vista.tick(.02, 1)
  assert.equal(globos[0].visible, false)
  assert.ok(globos.slice(1).every(g => g.visible))
  liberar(vista.escena)
})

test('Camellos: ampliar los agujeros de TV no cambia centros, radios ni el SVG del mando', t => {
  instalar(t)
  const disposicion = { tipo: 'camellos', agujeros: [{ x: .6, fuerza: .3, radio: .16, valor: 2 }] }
  for (const tv of [false, true]) {
    const tablero = crearTablero(tv)
    tablero.actualizar(disposicion)
    const piezas = tablero.svg.hijos[0].hijos
    const agujero = piezas[tv ? 2 : 1]
    assert.deepEqual([agujero.cx, agujero.cy, agujero.rx, agujero.ry], [80, 70, 8, 16])
    assert.equal(piezas.at(-1)['font-size'], tv ? 8.2 : 7)
  }
})

test('Tómbola: seis regalos estables en quieto y liberación de instancias', () => {
  const vista = escaparate(motor, { premios: Array.from({ length: 6 }, () => ({})) }, {})
  const regalos = vista.escena.children.filter(n => n.isGroup)
  const angulos = () => regalos.map(n => n.rotation.y)
  assert.equal(regalos.length, 6)
  vista.tick(.01, 1)
  const antes = angulos()
  vista.tick(.09, 3)
  assert.deepEqual(angulos(), antes)
  let liberados = 0
  vista.escena.traverse(n => { if (n.isInstancedMesh) n.addEventListener('dispose', () => liberados++) })
  liberar(vista.escena)
  assert.equal(liberados, 9)
})
