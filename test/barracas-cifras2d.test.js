import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { crearTablero, montar } from '../apps/barracas/host.js'
import { crearDiana, puntuarDiana } from '../apps/barracas/atracciones/dardos/server.js'

class Elemento {
  constructor(tipo) { this.tipo = tipo; this.children = []; this.atributos = {}; this.dataset = {}; this.eventos = {};
    this.style = { setProperty() {}, getPropertyValue() { return '' } }; this.classList = { toggle() {}, add() {}, remove() {} } }
  append(...elementos) { this.children.push(...elementos) }
  replaceChildren(...elementos) { this.children = [...elementos] }
  setAttribute(nombre, valor) { this.atributos[nombre] = String(valor) }
  addEventListener(tipo, fn) { this.eventos[tipo] = fn }
}
function instalar(t) {
  t.mock.method(performance, 'now', () => 1000)
  const anterior = globalThis.document
  globalThis.document = { createElement: tipo => new Elemento(tipo), createElementNS: (_ns, tipo) => new Elemento(tipo) }
  t.after(() => { globalThis.document = anterior })
}
function textos(elemento) {
  return [elemento, ...elemento.children.flatMap(textos)].filter(nodo => nodo.tipo === 'text')
}

test('Globos 2D limita explícitamente las cifras incluso en el globo mínimo', async t => {
  instalar(t)
  const globos = [10, 20, 30].map((puntos, i) => ({ id: `g${i}`, x: -.6 + .6 * i, y: 0, radio: .13, puntos }))
  const tablero = crearTablero(false, true)
  tablero.actualizar({ tipo: 'globos', globos })
  assert.equal(tablero.svg.atributos['data-cifras-tele'], 'true')
  const grupos = tablero.svg.children[0].children.slice(1)
  assert.equal(grupos.length, 3)
  for (const [i, grupo] of grupos.entries()) {
    const circulo = grupo.children.find(n => n.tipo === 'circle')
    const cifra = grupo.children.find(n => n.tipo === 'text')
    assert.equal(Number(circulo.atributos.r), 6.5)
    assert.equal(cifra.textContent, globos[i].puntos)
    assert.equal(cifra.atributos.lengthAdjust, 'spacingAndGlyphs')
    const ancho = Number(cifra.atributos.textLength)
    assert.ok(Math.abs(ancho - 13 * .64) < 1e-10)
    // Presupuesto para una altura de tinta de 0,8 em; la tinta real depende del navegador.
    assert.ok(Math.hypot(ancho / 2, 12.2 * .4) < 6.5)
  }
  const css = await readFile(new URL('../apps/barracas/host.css', import.meta.url), 'utf8')
  assert.match(css, /\.barracas-plato:not\(\.barracas-3d\)[^{]*\.barracas-puestos[^{}]*data-cifras-tele[^{}]*text\s*\{[^}]*font-size:\s*12\.2px/)
  assert.ok(250 * 12.2 / 100 >= 30)
})

test('Diana 2D conserva los doce sectores y controla el ancho de las dos cifras', t => {
  instalar(t)
  const disposicion = crearDiana(() => .37)
  const tablero = crearTablero(false, true)
  tablero.actualizar(disposicion)
  const cifras = textos(tablero.svg)
  assert.equal(cifras.length, 12)
  for (const cifra of cifras) {
    const valor = Number(cifra.textContent)
    assert.equal(puntuarDiana(disposicion, (Number(cifra.atributos.x) - 50) / 50,
      (Number(cifra.atributos.y) - 50) / 50), valor)
    if (valor >= 10) {
      assert.equal(cifra.atributos.textLength, '10')
      assert.equal(cifra.atributos.lengthAdjust, 'spacingAndGlyphs')
    } else assert.equal(cifra.atributos.textLength, undefined)
  }
})

test('el mando y el tablero 3D no reciben la ampliación ni el ajuste de ancho', t => {
  instalar(t)
  for (const tablero of [crearTablero(), crearTablero(false, false), crearTablero(true)]) {
    tablero.actualizar({ tipo: 'globos', globos: [{ id: 'g', x: 0, y: 0, radio: .13, puntos: 30 }] })
    const [cifra] = textos(tablero.svg)
    assert.equal(tablero.svg.atributos['data-cifras-tele'], undefined)
    assert.equal(cifra.atributos['font-size'], '7')
    assert.equal(cifra.atributos.textLength, undefined)
  }
})

test('los cinco tableros de partida 2D activan el formato y conservan sus datos', t => {
  instalar(t)
  const raiz = new Elemento('div')
  const vista = montar(raiz, { enviarAccion() {} })
  const jugadores = Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, nombre: `Perfil ${i}`,
    puntos: 0, disparos: 0, segundos: 8, rotos: [] }))
  const disposicion = { tipo: 'globos', globos: [{ id: 'g', x: 0, y: 0, radio: .13, puntos: 30 }] }
  vista.actualizar({ etapa: 'dardos', atraccion: 'globos', nombreAtraccion: 'Dardos', disposicion, jugadores })
  const puestos = raiz.children[0].children[1].children[0]
  assert.equal(puestos.children.length, 5)
  for (const puesto of puestos.children) {
    const tablero = puesto.children.find(n => n.tipo === 'svg')
    assert.equal(tablero.atributos['data-cifras-tele'], 'true')
    assert.equal(textos(tablero)[0].textContent, 30)
  }
  vista.desmontar()
})
