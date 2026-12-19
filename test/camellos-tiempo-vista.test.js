import assert from 'node:assert/strict'
import test from 'node:test'
import { INPUT } from '../core/compartido/eventos.js'
import { montar } from '../apps/barracas/player.js'
import { crearCamellos } from '../apps/barracas/atracciones/camellos/server.js'
import { crearGlobos } from '../apps/barracas/atracciones/dardos/server.js'

function elemento(tipo) {
  const pieza = {
    tipo, hijos: [], eventos: {}, dataset: {}, atributos: {}, style: { setProperty() {} },
    setAttribute(clave, valor) { this.atributos[clave] = String(valor) },
    append(...hijos) { this.hijos.push(...hijos) },
    replaceChildren(...hijos) { this.hijos = hijos },
    addEventListener(nombre, manejar) { this.eventos[nombre] = manejar },
    setPointerCapture() {},
  }
  let texto = ''
  Object.defineProperty(pieza, 'textContent', { get() { return texto }, set(valor) { texto = valor; pieza.hijos = [] } })
  pieza.classList = { add() {}, remove() {} }
  return pieza
}

for (const sencillo of [false, true]) {
  test(`Camellos ${sencillo ? 'sencillo' : 'normal'} conserva pasos y carga al actualizar el tiempo`, t => {
    const anterior = globalThis.document
    globalThis.document = { createElement: elemento, createElementNS: (_ns, tipo) => elemento(tipo) }
    t.after(() => { globalThis.document = anterior })
    const entradas = []
    const raiz = elemento('div')
    const vista = montar(raiz, { enviar: entrada => entradas.push(entrada) })
    const estado = { etapa: 'camellos', sencillo, disposicion: crearCamellos(() => .5), pasos: 3,
      ultimo: { valor: 3 }, segundos: 45 }
    const mando = { puedeTirar: true, apuntado: false, cargando: false }
    vista.actualizar({ estado, mando })
    const taller = raiz.hijos[0].hijos[3]
    const pista = taller.hijos[1]
    const carga = taller.hijos[3].hijos[3]
    const tiempo = pista.hijos[0]
    assert.equal(pista.textContent, '3/15 pasos · +3')
    assert.equal(tiempo.textContent, '45 s restantes')
    if (sencillo) carga.eventos.pointerdown({ pointerId: 7, button: 0 })
    vista.actualizar({ estado: { ...estado, segundos: 9 }, mando: { ...mando, cargando: sencillo } })
    assert.equal(pista.textContent, '3/15 pasos · +3')
    assert.equal(pista.hijos[0], tiempo)
    assert.equal(tiempo.textContent, '9 s restantes')
    assert.equal(taller.hijos[3].hijos[3], carga)
    if (sencillo) {
      carga.eventos.pointerup({ pointerId: 7 })
      assert.deepEqual(entradas.map(entrada => [entrada.tipo, entrada.fase]), [[INPUT.CARGAR, 'inicio'], [INPUT.CARGAR, 'fin']])
    }
    vista.actualizar({ estado: { ...estado, segundos: 0 }, mando })
    assert.equal(tiempo.textContent, '0 s restantes')
    vista.actualizar({ estado: { ...estado, segundos: undefined }, mando })
    assert.equal(tiempo.textContent, '')
    assert.equal(pista.textContent, '3/15 pasos · +3')
    vista.actualizar({ estado: { etapa: 'dardos', sencillo, disposicion: crearGlobos(() => .5), puntos: 20, segundos: 8 },
      mando: { puedeTirar: true, disparos: 1 } })
    assert.equal(pista.textContent, '1/3 dardos · 20 pts · 8 s')
    assert.equal(pista.hijos.length, 0)
    vista.actualizar({ estado: { etapa: 'tickets' }, mando: { opciones: [] } })
    assert.equal(taller.hidden, true)
    vista.desmontar()
  })
}
