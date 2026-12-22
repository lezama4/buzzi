import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { crearDiana, crearGlobos, puntuarDiana } from '../apps/barracas/atracciones/dardos/server.js'
import { crearTablero } from '../apps/barracas/host.js'

const url = ruta => new URL(ruta, import.meta.url)
const fuente = (await readFile(url('../apps/barracas/escena3d.js'), 'utf8'))
  .replace('/core/cliente/vendor/three/three.module.js', url('../core/cliente/vendor/three/three.module.js').href)
const { crearDardos, escaparate, crearRecinto, liberar } = await import('data:text/javascript;base64,' +
  Buffer.from(fuente + '\nexport { crearDardos, escaparate, crearRecinto, liberar }').toString('base64'))

function instalar(t) {
  const antes = globalThis.document
  const cifras = []
  const ctx = {
    beginPath() {}, moveTo() {}, arc() {}, fill() {}, save() {}, restore() {}, translate() {}, scale() {},
    fillText(valor, x, y, ancho) { cifras.push({ valor, x: x/1000, y: y/1000, ancho }) },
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

test('Globos: cifras completas, con margen y centradas en perspectiva en las cinco vistas', t => {
  const cifras = instalar(t)
  const jugadores = Array.from({ length: 5 }, (_, i) => ({ id: 's' + i }))
  for (const extremo of [0, .5, .999]) {
    const disposicion = crearGlobos(() => extremo)
    const vista = crearDardos(motor, new Map(), { disposicion, jugadores })
    const globos = []
    vista.escena.traverse(o => { if (o.material?.map) globos.push(o.parent) })
    assert.equal(globos.length, 60)
    vista.escena.updateMatrixWorld(true)
    globos.forEach((g, i) => {
      const camara = vista.vistas[Math.floor(i / 12)].camara
      camara.updateMatrixWorld(true)
      const centro = g.getWorldPosition(g.position.clone()).project(camara)
      const numero = g.children[0]
      const impreso = numero.getWorldPosition(g.position.clone()).project(camara)
      assert.ok(Math.hypot(centro.x - impreso.x, centro.y - impreso.y) < 1e-8)
      const ancho = numero.geometry.parameters.width * cifras.at(-1).ancho / numero.material.map.image.width
      assert.ok(ancho < 1.4, 'los dígitos usan menos del 70 % del diámetro')
      assert.ok(Math.abs(impreso.x) < .8 && Math.abs(impreso.y) < .8)
    })
    liberar(vista.escena)
  }
})

test('Feria en reposo: casetas centradas sobre su tarjeta, con y sin tómbola', () => {
  for (const cantidad of [3, 4]) {
    const atracciones = ['globos','diana','camellos','tombola'].slice(0,cantidad).map(id => ({ id }))
    const paseo = crearRecinto(motor, { etapa: 'feria', atracciones, seleccion: 'globos' }, {})
    const rect = { width: 1416, height: 259 }
    paseo.tick(.02, 1, rect)
    const grupo = paseo.escena.children.find(n => n.isGroup && n.children.length === cantidad)
    assert.ok(grupo)
    const posiciones = grupo.children.map(n => n.position.x)
    paseo.actualizar({ seleccion: 'camellos' })
    paseo.tick(.03, 2, rect)
    assert.deepEqual(grupo.children.map(n => n.position.x), posiciones)
    const ancho = paseo.camara.right - paseo.camara.left
    grupo.children.forEach((g, i) => {
      assert.ok(Math.abs((g.position.x - paseo.camara.left) / ancho - (i+.5)/cantidad) < .001)
      assert.ok(g.scale.x * 4.5 < ancho / cantidad)
    })
    liberar(paseo.escena)
  }
})
