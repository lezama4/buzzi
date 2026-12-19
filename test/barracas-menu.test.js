import assert from 'node:assert/strict'
import test from 'node:test'
import { INPUT } from '../core/compartido/eventos.js'
import { adaptarMando } from '../core/entrada/mandos.js'
import { montar } from '../apps/barracas/player.js'
import { montar as montarTele } from '../apps/barracas/host.js'
import Barracas from '../apps/barracas/server.js'

function elemento(tipo) {
  const pieza = {
    tipo, hijos: [], eventos: {}, dataset: {}, atributos: {}, style: { setProperty() {} },
    setAttribute(clave, valor) { this.atributos[clave] = String(valor) },
    append(...hijos) { this.hijos.push(...hijos) },
    replaceChildren(...hijos) { this.hijos = hijos },
    addEventListener(nombre, manejar) { this.eventos[nombre] = manejar },
    click() { this.eventos.click() },
    focus() { globalThis.document.activeElement = this },
  }
  pieza.classList = { add() {}, remove() {} }
  return pieza
}

function dom(t) {
  const anterior = globalThis.document
  globalThis.document = { createElement: elemento, createElementNS: (_, tipo) => elemento(tipo) }
  t.after(() => { globalThis.document = anterior })
}

function visita(control, id = 'a') {
  const jugadores = ['a', 'b'].map(id => ({ id, nombre: id, conectado: true, control }))
  const enviados = []
  const cierres = []
  const feria = new Barracas({
    jugadores: () => jugadores, anfitrionId: () => 'a', ahora: () => 0,
    aleatorio: () => .5, actualizar() {}, terminar: tabla => cierres.push(tabla),
  })
  feria.init()
  const contenedor = elemento('div')
  const vista = montar(contenedor, { enviar(input) {
    enviados.push(input)
    feria.onPlayerInput(id, input, 0)
  } })
  function estado() {
    const datos = feria.getPlayerState(id)
    return { ...datos, yo: { control }, mando: adaptarMando(datos.mando, control) }
  }
  vista.actualizar(estado())
  return { feria, vista, estado, menu: contenedor.hijos[0].hijos[2], enviados, cierres }
}

test('el director sencillo recorre y confirma las tres atracciones o la salida con dos botones', t => {
  dom(t)
  const esperados = ['globos', 'diana', 'camellos', 'terminar']
  for (const [indice, valor] of esperados.entries()) {
    const { menu, estado, enviados, cierres } = visita('sencillo')
    const [posicion, elegir, siguiente] = menu.hijos[0].hijos
    assert.deepEqual(menu.hijos[0].hijos.map(nodo => nodo.tipo), ['p', 'button', 'button'])
    assert.equal(posicion.atributos['aria-live'], 'polite')
    const { etiqueta } = estado().mando.opciones[indice]
    for (let i = 0; i < esperados.length + indice; i++) siguiente.click()
    assert.equal(posicion.textContent, 'Opción ' + (indice + 1) + ' de 4')
    assert.equal(elegir.textContent, etiqueta)
    assert.equal(elegir.atributos['aria-label'], 'Elegir ' + etiqueta)
    assert.deepEqual(enviados, [])
    elegir.click()
    assert.deepEqual(enviados, [{ tipo: INPUT.VOTO, valor }])
    assert.equal(estado().estado.atraccion, valor === 'terminar' ? undefined : valor)
    assert.equal(cierres.length, valor === 'terminar' ? 1 : 0)
  }
})

test('al refrescar o reordenar se conservan elección por valor y nodos de foco', t => {
  dom(t)
  const { menu, vista, estado, enviados } = visita('sencillo')
  const [posicion, elegir, siguiente] = menu.hijos[0].hijos
  siguiente.click()
  const etiqueta = elegir.textContent

  vista.actualizar(estado())
  assert.equal(posicion.textContent, 'Opción 2 de 4')
  const refresco = estado()
  refresco.mando.opciones.reverse()
  vista.actualizar(refresco)
  assert.equal(posicion.textContent, 'Opción 3 de 4')
  assert.equal(elegir.textContent, etiqueta)
  assert.equal(menu.hijos[0].hijos[1], elegir)
  assert.equal(menu.hijos[0].hijos[2], siguiente)
  elegir.click()
  assert.deepEqual(enviados, [{ tipo: INPUT.VOTO, valor: 'diana' }])
})

test('normal y movimiento conservan los botones directos; espera y tickets no usan el carrusel', t => {
  dom(t)
  for (const control of ['normal', 'movimiento']) {
    const { menu, enviados } = visita(control)
    assert.deepEqual(menu.hijos.map(({ tipo }) => tipo), Array(4).fill('button'))
    menu.hijos[2].click()
    assert.deepEqual(enviados, [{ tipo: INPUT.VOTO, valor: 'camellos' }])
  }
  assert.deepEqual(visita('sencillo', 'b').menu.hijos, [])
  const { menu, vista, estado } = visita('sencillo')
  const tickets = estado()
  tickets.estado.etapa = 'tickets'
  tickets.mando.opciones = tickets.mando.opciones.filter(opcion => opcion.valor === 'terminar')
  vista.actualizar(tickets)
  assert.deepEqual(menu.hijos.map(({ tipo, textContent }) => [tipo, textContent]), [['button', 'Salir de la feria']])
})

test('TV y mando sencillo mantienen selecciones independientes hasta confirmar una sola vez', t => {
  dom(t)
  const { feria, vista, estado, menu, enviados } = visita('sencillo')
  const raizTele = elemento('div')
  const tele = montarTele(raizTele, { enviarAccion: (accion, datos) => feria.accion(accion, datos) })
  t.after(() => {
    tele.desmontar()
    vista.desmontar()
  })
  const refrescar = () => {
    tele.actualizar(feria.getHostState().juego.estado)
    vista.actualizar(estado())
  }
  refrescar()
  const [cabecera, zona] = raizTele.hijos[0].hijos
  const panelTele = zona.hijos[0]
  const [, elegir, siguiente] = menu.hijos[0].hijos
  siguiente.click()
  assert.equal(elegir.textContent, 'Dardos · Diana')
  assert.equal(elegir.atributos['aria-label'], 'Elegir Dardos · Diana')
  for (const boton of [siguiente, elegir]) {
    boton.focus()
    panelTele.eventos.keydown({ key: 'ArrowRight', repeat: false, preventDefault() {} })
    refrescar()
    assert.equal(globalThis.document.activeElement, boton)
    assert.ok(!menu.hidden && !boton.hidden && !boton.disabled)
    assert.equal(menu.hijos[0].hijos[1], elegir)
    assert.equal(menu.hijos[0].hijos[2], siguiente)
    assert.equal(elegir.textContent, 'Dardos · Diana')
  }
  assert.equal(feria.getHostState().juego.estado.seleccion, 'camellos')
  assert.equal(panelTele.hijos[0].hijos[2].dataset.elegida, true)
  assert.match(panelTele.hijos[1].hijos[1].textContent, /Carrera de camellos/)
  assert.match(cabecera.hijos[1].textContent, /tele no cambia la del móvil/)
  t.diagnostic('TV: ' + panelTele.hijos[1].hijos[1].textContent + ' · Mando: ' + elegir.atributos['aria-label'])
  assert.deepEqual(enviados, [])
  elegir.click()
  refrescar()
  assert.deepEqual(enviados, [{ tipo: INPUT.VOTO, valor: 'diana' }])
  assert.equal(feria.getHostState().juego.estado.atraccion, 'diana')
  assert.equal(estado().estado.atraccion, 'diana')
  assert.equal(cabecera.hijos[1].textContent, 'Dardos · Diana')

  const otra = visita('sencillo')
  const [, salir, avanzar] = otra.menu.hijos[0].hijos
  for (let i = 0; i < 3; i++) avanzar.click()
  assert.equal(salir.textContent, 'Salir de la feria')
  assert.ok(!otra.menu.hidden && !salir.hidden && !salir.disabled)
  assert.equal(salir.atributos['aria-label'], 'Elegir Salir de la feria')
  salir.click()
  assert.deepEqual(otra.enviados, [{ tipo: INPUT.VOTO, valor: 'terminar' }])
  assert.equal(otra.cierres.length, 1)
  t.diagnostic('Atracción abierta: ' + cabecera.hijos[1].textContent + ' · Envíos: ' + enviados.length +
    ' · Otra visita: ' + salir.textContent + ' (' + otra.cierres.length + ' cierre)')
  otra.vista.desmontar()
})
