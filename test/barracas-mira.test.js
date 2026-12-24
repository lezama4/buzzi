import assert from 'node:assert/strict'
import test from 'node:test'
import { montar } from '../apps/barracas/player.js'
import { crearDiana } from '../apps/barracas/atracciones/dardos/server.js'
import { crearCamellos } from '../apps/barracas/atracciones/camellos/server.js'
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

test('dardos: rangos y puntero coinciden en extremos y centro, y el toque ya tira', t => {
  const p = preparar(t, 'dardos')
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
    assert.deepEqual(p.entradas, [{ tipo: INPUT.APUNTAR, x, y }, { tipo: INPUT.LANZAR, intensidad: 1 }])
  }
})

test('camellos: la bola sale con la velocidad y la dirección del dedo; tocar un agujero no lanza', t => {
  const p = preparar(t, 'camellos')
  let ahora = 0
  t.mock.method(performance, 'now', () => ahora)
  const deslizar = (x, y, ms) => {
    p.entradas.length = 0
    p.svg.eventos.pointerdown({ pointerId: 1, clientX: 50, clientY: 90, button: 0 })
    ahora += ms
    p.svg.eventos.pointerup({ pointerId: 1, clientX: x, clientY: y })
    return p.entradas
  }
  assert.ok(p.ajustes.hidden && p.acciones.every(boton => boton.hidden), 'sin botones para acertar siempre')
  assert.deepEqual(deslizar(50, 90, 80), [])
  const [recto, suave] = deslizar(50, 40, 400)
  assert.deepEqual(recto, { tipo: INPUT.APUNTAR, x: .5, y: .5 })
  const [torcido, fuerte] = deslizar(70, 40, 100)
  assert.ok(torcido.x > .7)
  assert.ok(fuerte.intensidad > suave.intensidad * 2)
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

test('Dardos: el centro y el botón de «Ajustar la mira» siguen sirviendo', t => {
  const p = preparar(t, 'dardos')
  p.ajustes.open = true
  p.acciones[0].eventos.click()
  p.acciones[1].eventos.click()
  assert.deepEqual(p.entradas, [{ tipo: INPUT.APUNTAR, x: .5, y: .5 }, { tipo: INPUT.LANZAR, intensidad: .97 }])
})
