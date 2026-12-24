import assert from 'node:assert/strict'
import test from 'node:test'
import { montar } from '../apps/barracas/player.js'
import { crearDiana } from '../apps/barracas/atracciones/dardos/server.js'
import { Camellos, crearCamellos } from '../apps/barracas/atracciones/camellos/server.js'
import { INPUT } from '../core/compartido/eventos.js'

function elemento(tipo) {
  const pieza = {
    tipo, hijos: [], eventos: {}, dataset: {}, atributos: {}, style: { setProperty() {} },
    setAttribute(clave, valor) { this.atributos[clave] = String(valor) },
    append(...hijos) { this.hijos.push(...hijos) },
    replaceChildren(...hijos) { this.hijos = hijos },
    addEventListener(nombre, manejar) { this.eventos[nombre] = manejar },
    setPointerCapture() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 } },
  }
  pieza.classList = { add() {} }
  return pieza
}

function preparar(t, etapa, inicial) {
  const anterior = globalThis.document
  globalThis.document = { createElement: elemento, createElementNS: (_, tipo) => elemento(tipo) }
  t.after(() => { globalThis.document = anterior })
  const entradas = []
  const contenedor = elemento('div')
  const vista = montar(contenedor, { enviar: entrada => entradas.push(entrada) })
  const estado = { etapa, sencillo: false, disposicion: etapa === 'dardos' ? crearDiana(() => .5) : crearCamellos(() => .5),
    puntos: 0, segundos: 8, pasos: 0, ...inicial?.estado }
  const mando = inicial?.mando ?? { puedeTirar: true, apuntado: true, disparos: 0 }
  vista.actualizar({ estado, mando })
  const taller = contenedor.hijos[0].hijos[3]
  const svg = taller.hijos[0]
  const acciones = taller.hijos[3].hijos
  const ajustes = taller.hijos[4]
  const horizontal = ajustes.hijos[2].hijos[0]
  const vertical = ajustes.hijos[3].hijos[1]
  const estadoMira = ajustes.hijos[4]
  return { vista, estado, mando, entradas, svg, acciones, ajustes, horizontal, vertical, estadoMira }
}

for (const etapa of ['dardos', 'camellos']) {
  test(`${etapa}: rangos y puntero coinciden en extremos y centro`, t => {
    const p = preparar(t, etapa)
    assert.equal(p.svg.atributos['aria-hidden'], 'false')
    assert.match(p.svg.atributos['aria-label'], /Ajustar la mira/)
    assert.equal(p.ajustes.hidden, false)
    for (const [x, y] of [[0, 0], [0, 1], [.5, .5], [1, 0], [1, 1]]) {
      p.entradas.length = 0
      p.horizontal.value = String(x * 100)
      p.vertical.value = String((1 - y) * 100)
      p.horizontal.eventos.input()
      assert.deepEqual(p.entradas, [{ tipo: INPUT.APUNTAR, x, y }])
      p.entradas.length = 0
      p.svg.eventos.pointerdown({ pointerId: 1, clientX: x * 100, clientY: y * 100, button: 0 })
      p.svg.eventos.pointerup({ pointerId: 1, clientX: x * 100, clientY: y * 100 })
      // En los dardos el toque ya tira; en los camellos solo apunta.
      assert.deepEqual(p.entradas, [{ tipo: INPUT.APUNTAR, x, y },
        ...(etapa === 'dardos' ? [{ tipo: INPUT.LANZAR, intensidad: 1 }] : [])])
    }
  })
}

test('la posición no cambia en instantáneas y Camellos comunica la potencia enviada al lanzar', t => {
  const p = preparar(t, 'camellos')
  p.horizontal.value = '25'
  p.vertical.value = '75'
  p.vertical.eventos.input()
  assert.deepEqual(p.entradas, [{ tipo: INPUT.APUNTAR, x: .25, y: .25 }])
  assert.equal(p.vertical.atributos['aria-valuetext'], 'Potencia: 75 %')
  assert.equal(p.estadoMira.textContent, 'Horizontal: 25 %. Potencia: 75 %.')
  const horizontal = p.horizontal
  const vertical = p.vertical
  p.vista.actualizar({ estado: { ...p.estado, pasos: 1 }, mando: p.mando })
  assert.equal(p.horizontal, horizontal)
  assert.equal(p.vertical, vertical)
  assert.equal(p.horizontal.value, '25')
  assert.equal(p.vertical.value, '75')
  assert.equal(p.estadoMira.textContent, 'Horizontal: 25 %. Potencia: 75 %.')
  p.acciones[1].eventos.click()
  assert.deepEqual(p.entradas.at(-1), { tipo: INPUT.LANZAR, intensidad: .75 })
})

test('en sencillo los ajustes siguen ocultos y conserva la carga original', t => {
  const p = preparar(t, 'camellos')
  p.vista.actualizar({ estado: { ...p.estado, sencillo: true }, mando: { puedeTirar: true } })
  assert.equal(p.ajustes.hidden, true)
  assert.equal(p.svg.atributos['aria-hidden'], 'true')
  p.acciones[3].eventos.pointerdown({ pointerId: 1, button: 0 })
  p.acciones[3].eventos.pointerup({ pointerId: 1 })
  assert.deepEqual(p.entradas, [{ tipo: INPUT.CARGAR, fase: 'inicio' }, { tipo: INPUT.CARGAR, fase: 'fin' }])
})

test('al reconectar Camellos bloquea el tiro hasta confirmar una potencia local', t => {
  const disposicion = crearCamellos(() => .5)
  const servidor = new Camellos({ jugadores: [{ id: 'p0', control: 'normal' }], disposicion,
    ahora: 0, aleatorio: () => .5 })
  assert.equal(servidor.entrada('p0', { tipo: INPUT.APUNTAR, x: .7, y: .8 }, 0), true)
  const snapshot = servidor.estadoMando('p0', 0)
  const p = preparar(t, 'camellos', snapshot)
  assert.equal(p.horizontal.value, '70')
  assert.equal(p.vertical.value, '50')
  assert.equal(p.acciones[1].disabled, true)
  p.acciones[1].eventos.click()
  assert.deepEqual(p.entradas, [])
  p.vista.actualizar({ estado: { ...snapshot.estado, etapa: 'camellos' }, mando: snapshot.mando })
  assert.equal(p.acciones[1].disabled, true)

  p.horizontal.value = '70'
  p.vertical.value = '75'
  p.vertical.eventos.input()
  assert.deepEqual(p.entradas, [{ tipo: INPUT.APUNTAR, x: .7, y: .25 }])
  assert.equal(servidor.entrada('p0', p.entradas[0], 0), true)
  assert.equal(p.acciones[1].disabled, false)
  p.acciones[1].eventos.click()
  assert.deepEqual(p.entradas.at(-1), { tipo: INPUT.LANZAR, intensidad: .75 })
  assert.equal(servidor.entrada('p0', p.entradas.at(-1), 0), true)
  assert.equal(servidor.calles.get('p0').pendiente.fuerza, .75)
})

test('reapuntar al centro permite lanzar y Dardos no requiere potencia local', t => {
  const p = preparar(t, 'camellos')
  assert.equal(p.acciones[1].disabled, true)
  p.acciones[0].eventos.click()
  assert.equal(p.acciones[1].disabled, false)
  p.acciones[1].eventos.click()
  assert.deepEqual(p.entradas, [{ tipo: INPUT.APUNTAR, x: .5, y: .5 }, { tipo: INPUT.LANZAR, intensidad: .5 }])
  p.entradas.length = 0
  p.vista.actualizar({ estado: { etapa: 'dardos', sencillo: false, disposicion: crearDiana(() => .5), puntos: 0, segundos: 8 },
    mando: { puedeTirar: true, apuntado: true, disparos: 0 } })
  assert.equal(p.acciones[1].disabled, false)
  p.acciones[1].eventos.click()
  assert.deepEqual(p.entradas, [{ tipo: INPUT.LANZAR, intensidad: .97 }])
})
