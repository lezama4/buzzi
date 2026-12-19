import assert from 'node:assert/strict'
import test from 'node:test'
import { ACCION, INPUT } from '../core/compartido/eventos.js'
import { crearTablero, montar as montarTele } from '../apps/barracas/host.js'
import { montar as montarMando } from '../apps/barracas/player.js'
import { crearGlobos } from '../apps/barracas/atracciones/dardos/server.js'
import { crearCamellos } from '../apps/barracas/atracciones/camellos/server.js'

function elemento(tipo) {
  const pieza = {
    tipo, hijos: [], eventos: {}, dataset: {}, atributos: {},
    style: { setProperty() {} },
    setAttribute(clave, valor) { this.atributos[clave] = String(valor) },
    append(...hijos) { this.hijos.push(...hijos) },
    replaceChildren(...hijos) { this.hijos = hijos },
    addEventListener(nombre, manejar) { this.eventos[nombre] = manejar },
    click() { if (!this.disabled) this.eventos.click?.() },
    setPointerCapture() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 } },
  }
  pieza.classList = { add: clase => { pieza.className += ' ' + clase } }
  return pieza
}

function dom(t) {
  const anterior = globalThis.document
  globalThis.document = { createElement: elemento, createElementNS: (_, tipo) => elemento(tipo) }
  t.after(() => { globalThis.document = anterior })
}

test('la feria de la tele tiene controles propios y desde tickets se puede cerrar la visita', t => {
  dom(t)
  const acciones = []
  const contenedor = elemento('div')
  const vista = montarTele(contenedor, { enviarAccion: (...accion) => acciones.push(accion) })
  const atracciones = ['globos', 'diana', 'camellos'].map(id => ({ id, nombre: id, icono: '●' }))
  vista.actualizar({ etapa: 'feria', atracciones, seleccion: 'globos' })
  const zona = contenedor.hijos[0].hijos[1]
  const botones = zona.hijos[0].hijos[1].hijos
  botones[2].click()
  vista.actualizar({ etapa: 'feria', atracciones, seleccion: 'diana' })
  assert.match(botones[1].textContent, /diana/)
  botones[1].click()
  vista.actualizar({ etapa: 'tickets', jugadores: [{ id: 'm1', nombre: 'Sol' }],
    tickets: [{ jugadorId: 'm1', puesto: 1, tickets: 15 }] })
  const [lista, cerrar] = zona.hijos[0].hijos
  assert.equal(lista.hijos[0].hijos[2].textContent, '15 tickets')
  cerrar.click()
  assert.deepEqual(acciones, [[ACCION.MENU_MOVER, { dx: 1 }], [ACCION.MENU_OK], [ACCION.SIGUIENTE]])
  vista.desmontar()
  assert.deepEqual(contenedor.hijos, [])
})

test('el tablero conserva el SVG de fondo entre instantáneas y marca un globo reventado', t => {
  dom(t)
  const tablero = crearTablero()
  const disposicion = crearGlobos(() => .5)
  tablero.actualizar(disposicion)
  const [base] = tablero.svg.hijos
  const geometria = base.hijos
  tablero.actualizar(structuredClone(disposicion), { rotos: ['g0'], ultimo: { x: 0, y: 0 } })
  assert.equal(base.hijos, geometria)
  assert.equal(base.hijos[1].atributos.opacity, '.19')
  assert.equal(base.hijos[2].atributos.opacity, '1')
})

test('el mando normal envía coordenadas 0–1 y el sencillo de Camellos carga y suelta', t => {
  dom(t)
  const entradas = []
  const contenedor = elemento('div')
  const vista = montarMando(contenedor, { enviar: entrada => entradas.push(entrada) })
  const estado = { etapa: 'dardos', sencillo: false, disposicion: crearGlobos(() => .5), puntos: 0, segundos: 8 }
  vista.actualizar({ estado, mando: { puedeTirar: true, apuntado: false, disparos: 0 } })
  const taller = contenedor.hijos[0].hijos[3]
  const svg = taller.hijos[0]
  svg.eventos.pointerdown({ pointerId: 1, clientX: 25, clientY: 70, button: 0 })
  svg.eventos.pointerup({ pointerId: 1, clientX: 30, clientY: 20 })
  assert.deepEqual(entradas[0], { tipo: INPUT.APUNTAR, x: .25, y: .70 })
  assert.equal(entradas[1].tipo, INPUT.LANZAR)
  assert.ok(entradas[1].intensidad > .9 && entradas[1].intensidad <= 1)

  vista.actualizar({ estado: { etapa: 'camellos', sencillo: true, disposicion: crearCamellos(() => .5), pasos: 0 },
    mando: { puedeTirar: true, cargando: false } })
  const [centro, normal, simple, carga] = taller.hijos[3].hijos
  assert.ok(centro.hidden && normal.hidden && simple.hidden)
  carga.eventos.pointerdown({ pointerId: 2, button: 0 })
  carga.eventos.pointerup({ pointerId: 2 })
  assert.deepEqual(entradas.slice(2), [{ tipo: INPUT.CARGAR, fase: 'inicio' }, { tipo: INPUT.CARGAR, fase: 'fin' }])
})

test('perder o cancelar puntero descarta un gesto normal de cualquiera de los puestos', t => {
  dom(t)
  const entradas = []
  const contenedor = elemento('div')
  const vista = montarMando(contenedor, { enviar: entrada => entradas.push(entrada) })
  const svg = contenedor.hijos[0].hijos[3].hijos[0]
  for (const [etapa, disposicion] of [['dardos', crearGlobos(() => .5)], ['camellos', crearCamellos(() => .5)]]) {
    vista.actualizar({ estado: { etapa, disposicion, sencillo: false }, mando: { puedeTirar: true } })
    for (const evento of ['pointercancel', 'lostpointercapture']) {
      svg.eventos.pointerdown({ pointerId: 1, clientX: 25, clientY: 70, button: 0 })
      svg.eventos[evento]({ pointerId: 1 })
      svg.eventos.pointerup({ pointerId: 1, clientX: 25, clientY: 15 })
    }
    assert.equal(entradas.length, 0)
  }
  svg.eventos.pointerdown({ pointerId: 2, clientX: 25, clientY: 70, button: 0 })
  svg.eventos.pointercancel({ pointerId: 3 })
  svg.eventos.pointerup({ pointerId: 2, clientX: 25, clientY: 15 })
  assert.deepEqual(entradas.map(({ tipo }) => tipo), [INPUT.APUNTAR, INPUT.LANZAR])
  vista.desmontar()
})

test('el desplazamiento o un segundo dedo no sueltan la carga; cancelar deja repetir sin tirar', t => {
  dom(t)
  const entradas = []
  const contenedor = elemento('div')
  const vista = montarMando(contenedor, { enviar: entrada => entradas.push(entrada) })
  vista.actualizar({ estado: { etapa: 'camellos', sencillo: true, disposicion: crearCamellos(() => .5) },
    mando: { puedeTirar: true, cargando: false } })
  const carga = contenedor.hijos[0].hijos[3].hijos[3].hijos[3]
  carga.eventos.pointerdown({ pointerId: 1, button: 0 })
  carga.eventos.pointerdown({ pointerId: 2, button: 0 })
  carga.eventos.pointerup({ pointerId: 2 })
  carga.eventos.pointercancel({ pointerId: 1 })
  carga.eventos.lostpointercapture({ pointerId: 1 })
  carga.eventos.pointerup({ pointerId: 1 })
  carga.eventos.pointerdown({ pointerId: 3, button: 0 })
  carga.eventos.lostpointercapture({ pointerId: 3 })
  carga.eventos.pointerup({ pointerId: 3 })
  carga.eventos.keydown({ code: 'Space', preventDefault() {} })
  carga.eventos.keyup({ code: 'Enter', preventDefault() {} })
  carga.eventos.blur()
  carga.eventos.keyup({ code: 'Space', preventDefault() {} })
  carga.eventos.pointerdown({ pointerId: 4, button: 0 })
  carga.eventos.pointerup({ pointerId: 4 })
  assert.deepEqual(entradas.map(entrada => entrada.fase ?? entrada.valor), [
    'inicio', 'cancelar-carga', 'inicio', 'cancelar-carga', 'inicio', 'cancelar-carga', 'inicio', 'fin',
  ])
  vista.desmontar()
})
