import assert from 'node:assert/strict'
import test from 'node:test'
import { generarCircuito } from '../apps/karts/circuito.js'
import { posicionEnPista } from '../apps/karts/host.js'
import { montar } from '../apps/karts/player.js'
import { INPUT } from '../core/compartido/eventos.js'

test('la vista transforma vueltas y conserva la continuidad de todos los carriles al unir piezas', () => {
  let semilla = 17
  const circuito = generarCircuito(() => (semilla = semilla * 48271 % 2147483647) / 2147483647)
  for (const lateral of [-1, 0, 1]) {
    assert.deepEqual(posicionEnPista(circuito, circuito.longitud, lateral), posicionEnPista(circuito, 0, lateral))
    for (const { inicio } of circuito.tramos) {
      const a = posicionEnPista(circuito, inicio - .01, lateral)
      const b = posicionEnPista(circuito, inicio + .01, lateral)
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < .1)
      assert.ok(Math.abs(Math.cos(a.angulo) - Math.cos(b.angulo)) < .01)
    }
  }
})

function elemento() {
  const pieza = {
    hijos: [], dataset: {}, eventos: {},
    append(...hijos) { this.hijos.push(...hijos) },
    replaceChildren(...hijos) { this.hijos = hijos },
    addEventListener(tipo, reaccion) { this.eventos[tipo] = reaccion },
    click() { if (!this.disabled) this.eventos.click?.() },
  }
  pieza.classList = { add: clase => { pieza.className += ' ' + clase } }
  return pieza
}

test('el mando táctil envía giros; sencillo esconde los giros y solo ofrece el objeto disponible', t => {
  const anterior = globalThis.document
  globalThis.document = { createElement: elemento }
  t.after(() => { globalThis.document = anterior })
  const contenedor = elemento()
  const pulsados = []
  const vista = montar(contenedor, { enviar: entrada => pulsados.push(entrada) })
  const [raiz] = contenedor.hijos
  const [, , giro, objeto] = raiz.hijos
  const estado = { sencillo: false, vuelta: 1, vueltas: 3, objetivo: 0 }
  vista.actualizar({ estado, mando: { texto: 'Gira', opciones: [{ valor: 'izquierda' }, { valor: 'derecha' }] } })
  giro.hijos[1].click()
  objeto.click()
  assert.deepEqual(pulsados, [{ tipo: INPUT.VOTO, valor: 'derecha' }])

  vista.actualizar({
    estado: { ...estado, sencillo: true, objeto: 'escudo' },
    mando: { texto: 'Sigue la trazada', opciones: [{ valor: 'objeto' }] },
  })
  assert.equal(giro.hidden, true)
  assert.match(objeto.textContent, /Escudo/)
  objeto.click()
  assert.deepEqual(pulsados.at(-1), { tipo: INPUT.VOTO, valor: 'objeto' })
  vista.desmontar()
  assert.deepEqual(contenedor.hijos, [])
})
