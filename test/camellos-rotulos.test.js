import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { montar } from '../apps/barracas/host.js'

function elemento(tipo) {
  const pieza = {
    tipo, hijos: [], dataset: {}, atributos: {}, style: { setProperty() {} },
    setAttribute(clave, valor) { this.atributos[clave] = String(valor) },
    append(...hijos) { this.hijos.push(...hijos) },
    replaceChildren(...hijos) { this.hijos = hijos },
    addEventListener() {},
  }
  pieza.classList = { add() {}, remove() {} }
  return pieza
}

test('la carrera rotula pasos y segundos del estado sin alterar su mecánica', t => {
  const anterior = globalThis.document
  globalThis.document = { createElement: elemento, createElementNS: (_ns, tipo) => elemento(tipo) }
  t.after(() => { globalThis.document = anterior })
  const raiz = elemento('div')
  const vista = montar(raiz, {})
  const jugadores = Array.from({ length: 5 }, (_, i) => ({
    id: 's' + i, nombre: 'Jugador ' + (i + 1), pasos: i ? 0 : 3,
    ultimo: i ? null : { valor: 3 }, rodando: false,
  }))
  const estado = { etapa: 'camellos', nombreAtraccion: 'Carrera de camellos', segundos: 45,
    disposicion: { tipo: 'camellos', meta: 15, agujeros: [] }, jugadores, ganadores: [] }
  const copia = structuredClone(estado)
  vista.actualizar(estado)
  assert.deepEqual(estado, copia)
  const plato = raiz.hijos[0]
  const rotulo = plato.hijos[0].hijos[1]
  const panel = plato.hijos[1].hijos[0]
  const caseta = panel.hijos.find(n => n.className === 'barracas-caseta-camellos')
  const circuito = caseta.hijos.find(n => n.className === 'barracas-calles')
  assert.equal(circuito.dataset.plazas, '5')
  const calles = circuito.hijos
  assert.equal(rotulo.textContent, 'Carrera de camellos · 45 s restantes')
  assert.equal(rotulo.className, 'barracas-rotulo barracas-rotulo-camellos')
  assert.equal(calles.length, 5)
  assert.equal(calles[0].hijos[2].textContent, '3/15 pasos · +3')
  assert.equal(calles[1].hijos[2].textContent, '0/15 pasos')
  const siguiente = structuredClone(estado)
  siguiente.segundos = 12
  siguiente.jugadores[0].pasos = 15
  siguiente.jugadores[0].ultimo.valor = 3
  vista.actualizar(siguiente)
  assert.equal(rotulo.textContent, 'Carrera de camellos · 12 s restantes')
  assert.equal(calles[0].hijos[2].textContent, '15/15 pasos · +3')
  assert.equal(calles[0].hijos[1].hijos[0].style.left, '100%')
  vista.actualizar({ etapa: 'tickets', jugadores, tickets: [] })
  assert.equal(rotulo.textContent, 'Tu visita en tickets')
  assert.equal(rotulo.className, 'barracas-rotulo')
  vista.desmontar()
})

test('la escala y margen se limitan a carrera activa, sin cambiar la demo', () => {
  const css = readFileSync(new URL('../apps/barracas/host.css', import.meta.url), 'utf8')
  assert.match(css, /\.app-barracas:not\(\.barracas-demo\) \.barracas-rotulo-camellos,[\s\S]*?\.barracas-carrera \.barracas-cuenta\s*\{\s*font-size:\s*clamp\(2rem,\s*2\.96vh,\s*2\.2rem\)/)
  assert.match(css, /\.app-barracas:not\(\.barracas-demo\) \.barracas-carrera \.barracas-avance\s*\{\s*margin-right:\s*24px/)
})
