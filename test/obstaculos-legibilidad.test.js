import test from 'node:test'
import assert from 'node:assert/strict'
import { montar } from '../apps/obstaculos/host.js'

class Elemento {
  constructor() {
    this.children = []
    this.clientWidth = 1000
    this.parentElement = null
    this.dataset = {}
    this.atributos = {}
    this.style = { setProperty(nombre, valor) { this[nombre] = valor } }
    this.clases = new Set()
    this.classList = {
      add: clase => this.clases.add(clase),
      toggle: (clase, activo) => activo ? this.clases.add(clase) : this.clases.delete(clase),
    }
  }
  append(...elementos) {
    for (const elemento of elementos) {
      elemento.remove()
      elemento.parentElement = this
      this.children.push(elemento)
    }
  }
  replaceChildren(...elementos) {
    for (const hijo of this.children) hijo.parentElement = null
    this.children = []
    this.append(...elementos)
  }
  remove() {
    if (!this.parentElement) return
    this.parentElement.children = this.parentElement.children.filter(hijo => hijo !== this)
    this.parentElement = null
  }
  setAttribute(nombre, valor) { this.atributos[nombre] = valor }
}

function preparar(t) {
  const anterior = globalThis.document
  globalThis.document = { createElement: () => new Elemento() }
  t.after(() => { globalThis.document = anterior })
  const contenedor = new Elemento()
  const vista = montar(contenedor)
  const corredores = Array.from({ length: 5 }, (_, indice) => ({
    id: `p${indice}`, nombre: `Jugador ${indice + 1}`, avatar: '★', color: '#ffffff',
    carril: 1, distancia: 40, fantasma: false, alerta: false, saltando: false,
  }))
  const estado = { ronda: 1, totalRondas: 4, fase: 'corriendo', corredores,
    pista: { tipo: 'carrera', meta: 180, obstaculos: [] }, trampas: [] }
  return { vista, contenedor, estado }
}

test('cinco coincidentes usan posiciones verticales distintas y números asociados a la lista', t => {
  const { vista, contenedor, estado } = preparar(t)
  estado.corredores[1].saltando = true
  estado.corredores[2].alerta = true
  estado.trampas = [{ autorId: 'p4', victimaId: 'p3' }]
  vista.actualizar(estado)
  const escena = contenedor.children[0]
  const fichas = escena.children[1].children[1].children
  assert.equal(escena.children[0].children[1].textContent, 'PROTOTIPO 2D')
  assert.deepEqual(fichas.map(f => f.style.top), ['10%', '30%', '50%', '70%', '90%'])
  assert.deepEqual(fichas.map(f => f.textContent), ['1', '2', '3', '4', '5'])
  assert.ok(fichas.every(f => f.style.left === `${40 / 180 * 100}%` && f.clases.has('obstaculos-agrupado')))
  assert.ok(fichas[1].clases.has('obstaculos-saltando'))
  assert.ok(fichas[2].clases.has('obstaculos-alerta'))
  assert.ok(fichas[3].clases.has('obstaculos-frenado'))
  assert.match(escena.children[3].children[4].children[0].textContent, /^5 ·/)
})

test('solo interpola avances pequeños con la misma etapa, carril y grupo', t => {
  const { vista, contenedor, estado } = preparar(t)
  estado.corredores.forEach((c, i) => { c.fantasma = i > 1 })
  vista.actualizar(estado)
  const pista = contenedor.children[0].children[1]
  const [a, b] = pista.children[1].children
  assert.ok(!a.clases.has('obstaculos-interpolado'))
  estado.corredores[0].distancia += 0.8
  estado.corredores[1].distancia += 0.8
  vista.actualizar(estado)
  assert.ok(a.clases.has('obstaculos-interpolado'))
  assert.ok(b.clases.has('obstaculos-interpolado'))
  vista.actualizar(estado)
  assert.ok(a.clases.has('obstaculos-interpolado'))
  estado.corredores[0].distancia += 10
  vista.actualizar(estado)
  assert.ok(!a.clases.has('obstaculos-interpolado'))
  assert.ok(b.clases.has('obstaculos-interpolado'))
  estado.corredores[0].carril = 2
  vista.actualizar(estado)
  assert.ok(!a.clases.has('obstaculos-interpolado'))
  assert.ok(!b.clases.has('obstaculos-interpolado'))
  estado.corredores[0].distancia += 0.8
  vista.actualizar(estado)
  assert.ok(a.clases.has('obstaculos-interpolado'))
  estado.ronda++
  vista.actualizar(estado)
  assert.ok(!a.clases.has('obstaculos-interpolado'))
  assert.ok(!b.clases.has('obstaculos-interpolado'))
  estado.fase = 'resumen'
  vista.actualizar(estado)
  assert.ok(!a.clases.has('obstaculos-interpolado'))
})

test('fusionar o dividir grupos cancela interpolación para todos los afectados', t => {
  const { vista, contenedor, estado } = preparar(t)
  estado.corredores.forEach((c, i) => { c.fantasma = i > 1 })
  estado.corredores[1].distancia = 80
  vista.actualizar(estado)
  const [a, b] = contenedor.children[0].children[1].children[1].children
  let canceladas = 0
  a.getAnimations = () => [
    { transitionProperty: 'left', cancel() { canceladas++ } },
    { transitionProperty: 'opacity', cancel() { throw new Error('No debe cancelar otros efectos') } },
  ]
  estado.corredores[0].distancia += 0.8
  estado.corredores[1].distancia += 0.8
  vista.actualizar(estado)
  assert.ok(a.clases.has('obstaculos-interpolado'))
  assert.ok(b.clases.has('obstaculos-interpolado'))
  assert.equal(canceladas, 0)
  estado.corredores[1].distancia = estado.corredores[0].distancia
  vista.actualizar(estado)
  assert.ok(!a.clases.has('obstaculos-interpolado'))
  assert.ok(!b.clases.has('obstaculos-interpolado'))
  assert.equal(canceladas, 1)
  estado.corredores[1].distancia = 80
  vista.actualizar(estado)
  assert.ok(!a.clases.has('obstaculos-interpolado'))
  assert.ok(!b.clases.has('obstaculos-interpolado'))
})

test('grupos de dos a cinco aprovechan el carril y conservan la identidad', t => {
  const { vista, contenedor, estado } = preparar(t)
  for (let cantidad = 2; cantidad <= 5; cantidad++) {
    estado.corredores.forEach((corredor, indice) => { corredor.fantasma = indice >= cantidad })
    vista.actualizar(estado)
    const fichas = contenedor.children[0].children[1].children[1].children
    assert.equal(fichas.length, cantidad)
    fichas.forEach((ficha, indice) => {
      assert.equal(ficha.textContent, String(indice + 1))
      assert.equal(ficha.style['--cantidad-corredores'], cantidad)
      assert.equal(ficha.style.top, `${(indice + 0.5) * 100 / cantidad}%`)
      assert.equal(ficha.style.left, `${40 / 180 * 100}%`)
    })
  }
})

test('una cadena de proximidad forma un grupo y se recalcula al unirse o separarse', t => {
  const { vista, contenedor, estado } = preparar(t)
  const distancias = [30, 40, 50, 90, 130]
  estado.corredores.forEach((corredor, indice) => { corredor.distancia = distancias[indice] })
  vista.actualizar(estado)
  const fichas = contenedor.children[0].children[1].children[1].children
  assert.deepEqual(fichas.map(f => f.style['--cantidad-corredores']), [3, 3, 3, 1, 1])
  assert.deepEqual(fichas.map(f => f.textContent), ['1', '2', '3', '★', '★'])
  estado.corredores[1].distancia = 90
  vista.actualizar(estado)
  assert.deepEqual(fichas.map(f => f.style['--cantidad-corredores']), [1, 2, 1, 2, 1])
  assert.deepEqual(fichas.map(f => f.textContent), ['★', '2', '★', '4', '★'])
  assert.equal(fichas[1].style.top, '25%')
  assert.equal(fichas[3].style.top, '75%')
  estado.corredores[1].distancia = 40
  vista.actualizar(estado)
  assert.deepEqual(fichas.map(f => f.style['--cantidad-corredores']), [3, 3, 3, 1, 1])
})

test('al separarse recuperan tamaño y avatar; los giros y fantasmas mantienen sus posiciones reales', t => {
  const { vista, contenedor, estado } = preparar(t)
  vista.actualizar(estado)
  estado.corredores.forEach((corredor, indice) => { corredor.distancia = indice * 30 })
  estado.corredores[3].carril = 2
  estado.corredores[4].fantasma = true
  vista.actualizar(estado)
  const vias = contenedor.children[0].children[1].children
  const fichas = [...vias[1].children, ...vias[2].children]
  assert.equal(fichas.length, 4)
  assert.ok(fichas.every(f => !f.clases.has('obstaculos-agrupado') && f.textContent === '★' && f.style.top === '50%'))
  assert.equal(vias[2].children[0].atributos['aria-label'], '4: Jugador 4')
  assert.equal(vias[2].children[0].style.left, '50%')
})
