import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { montar as montarMando } from '../apps/penaltis/player.js'
import { demo, montar as montarTele } from '../apps/penaltis/host.js'
import Penaltis from '../apps/penaltis/server.js'
import { adaptarMando } from '../core/entrada/mandos.js'
import { FASE_CARGA, INPUT, MANDO } from '../core/compartido/eventos.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

class ElementoFalso {
  constructor(tipo) {
    this.tipo = tipo
    this.children = []
    this.dataset = {}
    this.atributos = {}
    this.eventos = {}
    this.style = {}
    this.classList = { add() {} }
    this.clientWidth = 100
    this.clientHeight = 100
    this.hidden = false
    this.disabled = false
  }
  get options() { return this.children }
  append(...elementos) { this.children.push(...elementos) }
  replaceChildren(...elementos) { this.children = [...elementos] }
  setAttribute(nombre, valor) { this.atributos[nombre] = String(valor) }
  addEventListener(nombre, accion) { this.eventos[nombre] = accion }
  setPointerCapture(id) { (this.capturas ??= []).push(id) }
  animate(pasos, opciones) { this.animada = { pasos, opciones } }
}

function instalar(t) {
  const previos = { document: globalThis.document, window: globalThis.window, performance: globalThis.performance,
    requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame }
  let hora = 0
  let numero = 0
  const cuadros = new Map()
  const eventosDocumento = {}
  const eventosVentana = {}
  globalThis.document = { createElement: tipo => new ElementoFalso(tipo), hidden: false,
    addEventListener: (tipo, accion) => { eventosDocumento[tipo] = accion },
    removeEventListener: tipo => { delete eventosDocumento[tipo] } }
  globalThis.window = { matchMedia: () => ({ matches: false }),
    addEventListener: (tipo, accion) => { eventosVentana[tipo] = accion },
    removeEventListener: tipo => { delete eventosVentana[tipo] } }
  globalThis.performance = { now: () => hora }
  globalThis.requestAnimationFrame = accion => { cuadros.set(++numero, accion); return numero }
  globalThis.cancelAnimationFrame = id => cuadros.delete(id)
  t.after(() => Object.assign(globalThis, previos))
  return { cuadros, eventosDocumento, eventosVentana, avanzar(ms) { hora += ms; const trabajo = [...cuadros.values()]; cuadros.clear(); trabajo.forEach(accion => accion(hora)) } }
}

test('una vista nueva de mando sencillo no puede soltar la carga que seguía abierta en el servidor', t => {
  const reloj = instalar(t)
  const jugadores = [
    { id: 'm1', nombre: 'Perfil sintético 1', conectado: true, control: 'sencillo' },
    { id: 'm2', nombre: 'Perfil sintético 2', conectado: true, control: 'normal' },
  ]
  const { ctx } = crearCtxFalso({ jugadores, ahora: () => performance.now(), aleatorio: () => .5 })
  const juego = new Penaltis(ctx)
  juego.init()
  juego.onPlayerInput('m1', { tipo: INPUT.CONFIRMAR }, 0)
  juego.onPlayerInput('m2', { tipo: INPUT.CONFIRMAR }, 0)
  juego.onPlayerInput('m1', { tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO }, 0)
  juego.onPlayerInput('m2', { tipo: INPUT.CONFIRMAR }, 0)
  reloj.avanzar(700)

  const entradas = []
  const contenedor = new ElementoFalso('div')
  const vista = montarMando(contenedor, { enviar(entrada) {
    entradas.push(entrada)
    juego.onPlayerInput('m1', entrada, performance.now())
  } })
  const snapshot = () => ({
    ronda: juego.ronda, yo: { control: 'sencillo' },
    mando: adaptarMando(juego.getPlayerState('m1').mando, 'sencillo'),
  })
  const recuperada = snapshot()
  vista.actualizar(recuperada)
  const [, , , , efectos, accion, indicador, cancelar] = contenedor.children
  const potencia = indicador.children[1].children[0]
  const observacion = {
    potencia: potencia.textContent, cancelarVisible: cancelar.style.visibility === 'visible',
    puedeCargar: !accion.disabled,
  }
  accion.eventos.pointerdown({ button: 0, pointerId: 3 })
  reloj.avanzar(250)
  accion.eventos.pointerup({ pointerId: 3 })
  observacion.entradas = [...entradas]
  observacion.tiro = juego.getHostState().juego.estado.ultimo?.potencia ?? null
  assert.deepEqual(observacion, {
    potencia: 'Potencia 44 %', cancelarVisible: true, puedeCargar: false,
    entradas: [], tiro: null,
  })
  assert.equal(cancelar.textContent, 'Cancelar carga anterior')
  cancelar.eventos.click()
  vista.actualizar(recuperada)
  assert.equal(accion.disabled, true)
  assert.equal(efectos.children.at(-1).disabled, true)
  cancelar.eventos.click()
  accion.eventos.pointerdown({ button: 0, pointerId: 4 })
  accion.eventos.pointerup({ pointerId: 4 })
  assert.deepEqual(entradas, [{ tipo: INPUT.SECUNDARIA }])
  assert.equal(juego.getHostState().juego.estado.ultimo, null)

  vista.actualizar(snapshot())
  assert.equal(accion.disabled, false)
  assert.equal(cancelar.style.visibility, 'hidden')
  assert.equal(potencia.textContent, 'Potencia 0 %')
  accion.eventos.pointerdown({ button: 0, pointerId: 5 })
  reloj.avanzar(320)
  assert.equal(potencia.textContent, 'Potencia 20 %')
  accion.eventos.pointerup({ pointerId: 5 })
  assert.deepEqual(entradas, [
    { tipo: INPUT.SECUNDARIA },
    { tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO },
    { tipo: INPUT.CARGAR, fase: FASE_CARGA.FIN },
  ])
  assert.equal(juego.getHostState().juego.estado.ultimo.potencia, .2)
  vista.desmontar()
})

for (const control of ['normal', 'movimiento']) {
  test('recupera en la misma ronda una carga sin gesto para control ' + control, t => {
    instalar(t)
    const entradas = []
    const contenedor = new ElementoFalso('div')
    const vista = montarMando(contenedor, { enviar: entrada => entradas.push(entrada) })
    const base = { ronda: 1, yo: { control },
      mando: { modo: MANDO.APUNTAR, rol: 'tirador', objetivo: { x: .5, y: .5 }, cargando: false } }
    vista.actualizar(base)
    vista.actualizar({ ...base, mando: { ...base.mando, cargando: true, cargaTranscurridaMs: 480 } })
    const [, , , , efectos, accion, indicador, cancelar] = contenedor.children
    assert.equal(indicador.children[1].children[0].textContent, 'Potencia 30 %')
    assert.equal(cancelar.style.visibility, 'visible')
    assert.equal(accion.disabled, true)
    efectos.children.at(-1).eventos.click()
    accion.eventos.keyup({ key: ' ', preventDefault() {} })
    assert.deepEqual(entradas, [])
    cancelar.eventos.click()
    assert.deepEqual(entradas, [{ tipo: INPUT.SECUNDARIA }])
    assert.equal(accion.disabled, true)
    vista.actualizar(base)
    assert.equal(accion.disabled, false)
    vista.desmontar()
  })
}

for (const hecho of [false, true]) {
  test(hecho ? 'una confirmación remota de FIN impide una segunda suelta local'
    : 'las instantáneas de la ronda no interrumpen un gesto local válido', t => {
    const reloj = instalar(t)
    const entradas = []
    const contenedor = new ElementoFalso('div')
    const vista = montarMando(contenedor, { enviar: entrada => entradas.push(entrada) })
    const base = { ronda: 1, mando: { modo: MANDO.APUNTAR, rol: 'tirador', cargando: false } }
    vista.actualizar(base)
    const [, , , , , accion, indicador, cancelar] = contenedor.children
    accion.eventos.pointerdown({ button: 0, pointerId: 1 })
    reloj.avanzar(400)
    vista.actualizar(base)
    vista.actualizar({ ...base, mando: { ...base.mando, cargando: true, cargaTranscurridaMs: 320 } })
    assert.equal(cancelar.textContent, 'Cancelar carga')
    assert.equal(indicador.children[1].children[0].textContent, 'Potencia 25 %')
    if (hecho) {
      vista.actualizar({ ...base, mando: { ...base.mando, hecho: true, cargaTranscurridaMs: 400 } })
      assert.equal(accion.disabled, true)
    }
    accion.eventos.pointerup({ pointerId: 1 })
    assert.deepEqual(entradas.map(({ fase }) => fase), hecho ? [FASE_CARGA.INICIO] : [FASE_CARGA.INICIO, FASE_CARGA.FIN])
    vista.desmontar()
  })
}

test('portero y espectador no reciben controles ni cancelación de carga', t => {
  instalar(t)
  const entradas = []
  const contenedor = new ElementoFalso('div')
  const vista = montarMando(contenedor, { enviar: entrada => entradas.push(entrada) })
  const [, , , , , accion, indicador, cancelar] = contenedor.children
  for (const [i, rol] of ['portero', 'espectador'].entries()) {
    vista.actualizar({ ronda: i + 1, mando: { modo: MANDO.APUNTAR, rol, hecho: false } })
    assert.equal(indicador.hidden, true)
    assert.equal(cancelar.hidden, true)
    accion.eventos.click()
  }
  assert.deepEqual(entradas, [{ tipo: INPUT.CONFIRMAR }, { tipo: INPUT.CONFIRMAR }])
  vista.desmontar()
})

test('mando sencillo muestra anillo y potencia solo durante la carga y cancela sin FIN', t => {
  const reloj = instalar(t)
  const entradas = []
  const contenedor = new ElementoFalso('div')
  const vista = montarMando(contenedor, { enviar: entrada => entradas.push(entrada) })
  const mando = adaptarMando({ modo: MANDO.APUNTAR, rol: 'tirador', objetivo: { x: 0.5, y: 0.5 }, efecto: 0, hecho: false }, 'sencillo')
  vista.actualizar({ ronda: 1, mando, yo: { control: 'sencillo' } })
  const [, , , , efectos, accion, indicador, cancelar] = contenedor.children
  assert.equal(efectos.hidden, false)
  assert.equal(indicador.hidden, false)
  assert.equal(cancelar.style.visibility, 'hidden')
  assert.equal(accion.style.transform, 'none')
  accion.eventos.pointerdown({ button: 0, pointerId: 1 })
  assert.equal(indicador.hidden, false)
  reloj.avanzar(700)
  assert.match(indicador.children[0].children[0].style.transform, /scale\(1\)/)
  assert.equal(indicador.children[1].children[0].textContent, 'Potencia 44 %')
  accion.eventos.pointercancel({ pointerId: 1 })
  accion.eventos.pointerup({ pointerId: 1 })
  assert.equal(indicador.hidden, false)
  assert.equal(cancelar.style.visibility, 'hidden')
  assert.deepEqual(entradas.map(e => e.tipo), [INPUT.CARGAR, INPUT.SECUNDARIA])
  assert.equal(reloj.cuadros.size, 0)
  assert.equal(accion.disabled, true)
  vista.actualizar({ ronda: 1, mando: { ...mando, cargando: false }, yo: { control: 'sencillo' } })
  accion.eventos.pointerdown({ button: 0, pointerId: 2 })
  reloj.avanzar(300)
  accion.eventos.pointerup({ pointerId: 2 })
  assert.equal(entradas.at(-1).fase, 'fin')
  assert.equal(reloj.cuadros.size, 0)
  vista.desmontar()
})

test('cancelar con Escape no dispara al soltar la tecla', t => {
  instalar(t)
  const entradas = []
  const contenedor = new ElementoFalso('div')
  const vista = montarMando(contenedor, { enviar: entrada => entradas.push(entrada) })
  vista.actualizar({ ronda: 1, mando: { modo: MANDO.APUNTAR, rol: 'tirador', objetivo: { x: 0.5, y: 0.5 }, efecto: 0 } })
  const accion = contenedor.children[5]
  accion.eventos.keydown({ key: ' ', repeat: false, preventDefault() {} })
  accion.eventos.keydown({ key: 'Escape', preventDefault() {} })
  accion.eventos.keyup({ key: ' ', preventDefault() {} })
  assert.deepEqual(entradas.map(e => e.tipo), [INPUT.CARGAR, INPUT.SECUNDARIA])
  vista.desmontar()
})

test('la tele anima la trayectoria calculada y distingue poste, larguero y tiempo', t => {
  instalar(t)
  const contenedor = new ElementoFalso('div')
  const vista = montarTele(contenedor)
  const base = { fase: 'resultado', ronda: 1, encuentro: 1, totalEncuentros: 1, jugadores: [], goles: [], historial: [],
    ultimo: { resultado: 'poste', x: 0, y: 0.5, parada: { x: 0.5 }, trayectoria: [{ x: 0.5, y: 1 }, { x: 0, y: 0.5 }] } }
  t.mock.timers.enable({ apis: ['setTimeout'] })
  vista.actualizar({ ...base, fase: 'preparar', ultimo: null })
  vista.actualizar(base)
  t.mock.timers.tick(850)
  const escena = contenedor.children[0]
  const porteria = escena.children[2].children[1]
  const balon = porteria.children[2]
  assert.equal(escena.children[3].textContent, '¡AL POSTE!')
  assert.equal(balon.animada.pasos.length, 2)
  vista.actualizar({ ...base, fase: 'preparar', ronda: 2, ultimo: null })
  vista.actualizar({ ...base, ronda: 2, ultimo: { ...base.ultimo, resultado: 'larguero' } })
  t.mock.timers.tick(850)
  assert.equal(escena.children[3].textContent, '¡AL LARGUERO!')
  vista.actualizar({ ...base, ronda: 3, ultimo: { ...base.ultimo, resultado: 'tiempo', trayectoria: [] } })
  assert.equal(escena.children[3].textContent, 'TIEMPO AGOTADO')
  assert.equal(balon.hidden, true)
  vista.desmontar()
})


test('una pulsación ajena no termina ni cancela la carga del puntero activo', t => {
  instalar(t)
  const entradas = []
  const contenedor = new ElementoFalso('div')
  const vista = montarMando(contenedor, { enviar: entrada => entradas.push(entrada) })
  vista.actualizar({ ronda: 1, mando: { modo: MANDO.APUNTAR, rol: 'tirador', objetivo: { x: 0.5, y: 0.5 }, efecto: 0 } })
  const accion = contenedor.children[5]
  accion.eventos.pointerdown({ button: 0, pointerId: 1 })
  accion.eventos.pointerdown({ button: 0, pointerId: 2 })
  assert.deepEqual(accion.capturas, [1])
  accion.eventos.pointerup({ pointerId: 2 })
  accion.eventos.pointercancel({ pointerId: 2 })
  accion.eventos.keyup({ key: 'Enter', preventDefault() {} })
  assert.deepEqual(entradas.map(e => e.tipo), [INPUT.CARGAR])
  accion.eventos.pointerup({ pointerId: 1 })
  accion.eventos.lostpointercapture({ pointerId: 1 })
  accion.eventos.pointerup({ pointerId: 1 })
  assert.deepEqual(entradas.map(e => [e.tipo, e.fase]), [[INPUT.CARGAR, 'inicio'], [INPUT.CARGAR, 'fin']])
  vista.desmontar()
})

test('soltar otra tecla no termina una carga iniciada con espacio', t => {
  instalar(t)
  const entradas = []
  const contenedor = new ElementoFalso('div')
  const vista = montarMando(contenedor, { enviar: entrada => entradas.push(entrada) })
  vista.actualizar({ ronda: 1, mando: { modo: MANDO.APUNTAR, rol: 'tirador', objetivo: { x: 0.5, y: 0.5 }, efecto: 0 } })
  const accion = contenedor.children[5]
  accion.eventos.keydown({ key: ' ', repeat: false, preventDefault() {} })
  accion.eventos.keyup({ key: 'Enter', preventDefault() {} })
  assert.deepEqual(entradas.map(e => e.tipo), [INPUT.CARGAR])
  accion.eventos.keyup({ key: ' ', preventDefault() {} })
  assert.deepEqual(entradas.map(e => [e.tipo, e.fase]), [[INPUT.CARGAR, 'inicio'], [INPUT.CARGAR, 'fin']])
  vista.desmontar()
})

test('al perder el foco se cancela la carga sin FIN', t => {
  instalar(t)
  const entradas = []
  const contenedor = new ElementoFalso('div')
  const vista = montarMando(contenedor, { enviar: entrada => entradas.push(entrada) })
  vista.actualizar({ ronda: 1, mando: { modo: MANDO.APUNTAR, rol: 'tirador', objetivo: { x: 0.5, y: 0.5 }, efecto: 0 } })
  const accion = contenedor.children[5]
  accion.eventos.pointerdown({ button: 0, pointerId: 1 })
  accion.eventos.blur?.({})
  assert.deepEqual(entradas.map(e => e.tipo), [INPUT.CARGAR, INPUT.SECUNDARIA])
  accion.eventos.pointerup({ pointerId: 1 })
  assert.equal(entradas.filter(e => e.fase === 'fin').length, 0)
  vista.desmontar()
})


test('la pérdida de ventana o visibilidad cancela una vez y desmontar libera escuchas', t => {
  const entorno = instalar(t)
  const entradas = []
  const contenedor = new ElementoFalso('div')
  const vista = montarMando(contenedor, { enviar: entrada => entradas.push(entrada) })
  vista.actualizar({ ronda: 1, mando: { modo: MANDO.APUNTAR, rol: 'tirador', objetivo: { x: 0.5, y: 0.5 }, efecto: 0 } })
  const accion = contenedor.children[5]
  accion.eventos.pointerdown({ button: 0, pointerId: 7 })
  entorno.eventosVentana.blur()
  accion.eventos.blur({})
  accion.eventos.pointerup({ pointerId: 7 })
  assert.deepEqual(entradas.map(e => e.tipo), [INPUT.CARGAR, INPUT.SECUNDARIA])
  vista.actualizar({ ronda: 1, mando: { modo: MANDO.APUNTAR, rol: 'tirador', cargando: false } })
  accion.eventos.pointerdown({ button: 0, pointerId: 8 })
  globalThis.document.hidden = true
  entorno.eventosDocumento.visibilitychange()
  accion.eventos.pointerup({ pointerId: 8 })
  assert.deepEqual(entradas.map(e => e.tipo), [INPUT.CARGAR, INPUT.SECUNDARIA, INPUT.CARGAR, INPUT.SECUNDARIA])
  vista.desmontar()
  assert.equal(entorno.eventosVentana.blur, undefined)
  assert.equal(entorno.eventosDocumento.visibilitychange, undefined)
})

test('mando sencillo alterna picado con gesto o botón sin doble clic ni disparo accidental', t => {
  instalar(t)
  const entradas = []
  const contenedor = new ElementoFalso('div')
  const vista = montarMando(contenedor, { enviar: entrada => entradas.push(entrada) })
  const mando = adaptarMando({ modo: MANDO.APUNTAR, rol: 'tirador', objetivo: { x: 0.5, y: 0.5 },
    efecto: 0, tipoTiro: 'normal', hecho: false }, 'sencillo')
  vista.actualizar({ ronda: 1, mando, yo: { control: 'sencillo' } })
  const efectos = contenedor.children[4]
  const modo = efectos.children.at(-1)
  const accion = contenedor.children[5]
  assert.equal(modo.atributos['aria-pressed'], 'false')
  modo.eventos.pointerdown({ button: 0, pointerId: 1, clientY: 200 })
  modo.eventos.pointerup({ pointerId: 1, clientY: 175 })
  modo.eventos.click({})
  assert.deepEqual(entradas, [{ tipo: INPUT.ELEGIR, valor: 'picado' }])
  assert.equal(modo.atributos['aria-pressed'], 'true')
  // El estado anterior puede llegar después de la pulsación; no debe revertirla.
  vista.actualizar({ ronda: 1, mando, yo: { control: 'sencillo' } })
  assert.equal(modo.atributos['aria-pressed'], 'true')
  modo.eventos.pointerdown({ button: 0, pointerId: 2, clientY: 175 })
  modo.eventos.pointerup({ pointerId: 2, clientY: 200 })
  modo.eventos.click({})
  assert.deepEqual(entradas.at(-1), { tipo: INPUT.ELEGIR, valor: 'normal' })
  modo.eventos.click({})
  assert.deepEqual(entradas.at(-1), { tipo: INPUT.ELEGIR, valor: 'picado' })
  accion.eventos.pointerdown({ button: 0, pointerId: 3 })
  assert.equal(modo.disabled, true)
  const antes = entradas.length
  modo.eventos.click({})
  assert.equal(entradas.length, antes)
  accion.eventos.pointercancel({ pointerId: 3 })
  accion.eventos.pointerup({ pointerId: 3 })
  assert.equal(entradas.filter(e => e.tipo === INPUT.CARGAR && e.fase === 'fin').length, 0)
  assert.equal(modo.disabled, true)
  vista.actualizar({ ronda: 1, mando: { ...mando, cargando: false }, yo: { control: 'sencillo' } })
  assert.equal(modo.disabled, false)
  vista.desmontar()
})

test('la tele identifica el tiro picado solo en el resultado', t => {
  instalar(t)
  const contenedor = new ElementoFalso('div')
  const vista = montarTele(contenedor)
  const estado = { fase: 'preparar', ronda: 1, jugadores: [], goles: [], historial: [], ultimo: null }
  vista.actualizar(estado)
  assert.doesNotMatch(contenedor.children[0].children[3].textContent, /picado/i)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  vista.actualizar({ ...estado, fase: 'resultado', ultimo: { resultado: 'parada', tipoTiro: 'picado', x: .5, y: .5,
    parada: { x: .5 }, trayectoria: [{ x: .5, y: 1 }, { x: .5, y: .5 }] } })
  assert.doesNotMatch(contenedor.children[0].children[3].textContent, /PARADA|picado/i)
  t.mock.timers.tick(850)
  assert.match(contenedor.children[0].children[3].textContent, /PARADA.*Tiro picado/)
  vista.desmontar()
})

test('el selector accesible confirma una vez y conserva la opción sin obligar a cambiar perfil', t => {
  instalar(t)
  const entradas = []
  const contenedor = new ElementoFalso('div')
  const vista = montarMando(contenedor, { enviar: entrada => entradas.push(entrada) })
  const mando = { modo: MANDO.APUNTAR, rol: 'seleccion', elegido: 'perfil', hecho: false,
    futbolistas: [{ id: 'athletic-0', nombre: 'Unai Simón', dorsal: 1 }] }
  vista.actualizar({ ronda: 1, yo: { control: 'sencillo' }, mando })
  const selector = contenedor.children.find(e => e.id === 'penal-futbolista')
  const confirmar = contenedor.children.find(e => e.className === 'penal-futbolista-listo')
  assert.ok(selector && confirmar && !selector.hidden && !confirmar.hidden)
  assert.equal(selector.children[0].textContent, 'Mi perfil')
  selector.value = 'athletic-0'
  selector.eventos.change()
  confirmar.eventos.click()
  assert.deepEqual(entradas, [{ tipo: INPUT.ELEGIR, valor: 'athletic-0' }, { tipo: INPUT.CONFIRMAR }])
  vista.actualizar({ ronda: 1, yo: { control: 'sencillo' }, mando: { ...mando, elegido: 'athletic-0', hecho: true } })
  assert.equal(selector.disabled, true)
  assert.equal(confirmar.disabled, true)
  confirmar.eventos.click()
  assert.equal(entradas.length, 2)
  vista.desmontar()
})

test('la demo de Penaltis ilustra el campo y los dos papeles sin pedir lienzo, audio ni reloj de dibujo', t => {
  const reloj = instalar(t)
  const tipos = []
  document.createElement = tipo => {
    tipos.push(tipo)
    return new ElementoFalso(tipo)
  }
  const contenedor = new ElementoFalso('div')
  contenedor.classList.remove = () => {}
  const vista = demo(contenedor)
  const escena = contenedor.children[0]
  const [area, porteria] = escena.children[2].children
  assert.match(area.innerHTML, /penal-aficion/)
  assert.match(area.children[0].innerHTML, /penal-brazo-plano/)
  assert.match(porteria.children[1].innerHTML, /penal-brazo-plano/)
  assert.equal(area.children[1].hidden, false)
  assert.equal(escena.children[3].textContent, 'Coral lanza · Nube defiende')
  assert.ok(!tipos.includes('canvas'))
  assert.equal(reloj.cuadros.size, 0)
  vista.desmontar()
  assert.equal(contenedor.children.length, 0)
})

test('Penaltis en 2D conserva el color y el dorsal de cada papel sin revelar la mira', t => {
  instalar(t)
  const numero = new ElementoFalso('text')
  document.createElement = tipo => {
    const nodo = new ElementoFalso(tipo)
    nodo.querySelector = () => numero
    nodo.style.setProperty = (clave, valor) => { nodo.style[clave] = valor }
    return nodo
  }
  const contenedor = new ElementoFalso('div')
  const vista = montarTele(contenedor, { sin3d: true })
  const jugadores = [{ id: 'a', color: '#1244ef', nombre: 'Sol', futbolista: { dorsal: 13, nombre: 'Prueba' } },
    { id: 'b', color: '#f32764', nombre: 'Luna' }]
  const estado = { fase: 'preparar', ronda: 1, jugadores, tiradorId: 'a', porteroId: 'b',
    ultimo: { resultado: 'gol', x: .1, y: .9, parada: { x: .92, y: .2 } } }
  vista.actualizar(estado)
  const campo = contenedor.children[0].children[2]
  const [tirador, punto] = campo.children[0].children
  const [, portero, balon] = campo.children[1].children
  assert.equal(numero.textContent, '13')
  assert.equal(tirador.dataset.equipacion, 'rayas')
  assert.equal(tirador.style.color, jugadores[0].color)
  assert.equal(portero.style['--equipacion'], jugadores[1].color)
  assert.equal(portero.style.left, '50%')
  assert.equal(campo.dataset.desenlace, '')
  assert.ok(balon.hidden && !punto.hidden)
  vista.actualizar({ ...estado, fase: 'resultado' })
  assert.ok(punto.hidden && !balon.hidden)
  assert.equal(campo.dataset.desenlace, 'gol')
  vista.actualizar({ ...estado, ronda: 2, tiradorId: 'b', porteroId: 'a' })
  assert.equal(numero.textContent, '9')
  assert.equal(tirador.dataset.equipacion, 'perfil')
  assert.equal(portero.style['--equipacion'], jugadores[0].color)
  assert.ok(balon.hidden && !punto.hidden)
  vista.desmontar()
})

test('el marcador conserva la tanda anterior hasta el contacto 2D, incluso con instantáneas repetidas', t => {
  instalar(t)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const contenedor = new ElementoFalso('div')
  const vista = montarTele(contenedor)
  const estado = { ronda: 5, fase: 'preparar', tiradorId: 'a', porteroId: 'b',
    jugadores: [{ id: 'a', nombre: 'Sol' }, { id: 'b', nombre: 'Luna' }],
    goles: [1, 2], historial: [[true, false], [true, true]] }
  const resultado = { ...estado, fase: 'resultado', goles: [2, 2], historial: [[true, false, true], [true, true]],
    ultimo: { resultado: 'gol', x: .15, y: .8, parada: { x: .8 }, trayectoria: [{ x: .5, y: 1 }, { x: .15, y: .8 }] } }
  const [, marcador, campo, mensaje] = contenedor.children[0].children
  const tanteo = () => marcador.children.map(j => j.children.slice(1).map(n => n.textContent))
  vista.actualizar(estado)
  const previo = tanteo()
  vista.actualizar(resultado)
  t.mock.timers.tick(500)
  vista.actualizar(structuredClone(resultado))
  t.mock.timers.tick(349)
  assert.equal(mensaje.textContent, 'Sol lanza…')
  assert.deepEqual(tanteo(), previo)
  assert.notEqual(campo.dataset.desenlace, 'gol')
  t.mock.timers.tick(1)
  assert.equal(mensaje.textContent, '¡GOOOL!')
  assert.equal(campo.dataset.desenlace, 'gol')
  assert.deepEqual(tanteo(), [['2', '● ○ ●'], ['2', '● ●']])
  vista.desmontar()

  const recarga = montarTele(contenedor)
  recarga.actualizar(resultado)
  const [, nuevo, area, texto] = contenedor.children[0].children
  assert.equal(texto.textContent, '¡GOOOL!')
  assert.equal(nuevo.children[0].children[1].textContent, '2')
  assert.equal(area.children[1].children[2].animada, undefined)
  recarga.desmontar()
})

test('la tele quieta da el resultado al instante y un turno nuevo cancela el aviso anterior', t => {
  instalar(t)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const contenedor = new ElementoFalso('div')
  const vista = montarTele(contenedor)
  const espera = { ronda: 1, fase: 'preparar', tiradorId: 'a', jugadores: [{ id: 'a', nombre: 'Sol' }] }
  const fin = { ...espera, fase: 'resultado', ultimo: { resultado: 'fuera', x: 1.1, y: .5,
    parada: { x: .5 }, trayectoria: [{ x: .5, y: 1 }, { x: 1.1, y: .5 }] } }
  const [, , campo, mensaje] = contenedor.children[0].children
  vista.actualizar(espera)
  vista.actualizar(fin)
  assert.equal(mensaje.textContent, 'Sol lanza…')
  vista.actualizar({ ...espera, ronda: 2 })
  t.mock.timers.tick(900)
  assert.equal(campo.dataset.desenlace, '')
  window.matchMedia = () => ({ matches: true })
  vista.actualizar({ ...fin, ronda: 2 })
  assert.equal(mensaje.textContent, '¡FUERA!')
  assert.equal(campo.dataset.desenlace, 'fuera')
  vista.desmontar()
})

test('en 3D el tanteo y el rótulo se publican juntos en el cuadro de contacto, no por el temporizador', async t => {
  const reloj = instalar(t)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const contenedor = new ElementoFalso('div')
  document.createElement = tipo => {
    const nodo = new ElementoFalso(tipo)
    if (tipo === 'canvas') nodo.getContext = () => null
    nodo.remove = () => {}
    return nodo
  }
  // Solo se sustituye el renderizador: el montaje, los cambios de ronda y el DOM son los del host.
  const fuente = await readFile(new URL('../apps/penaltis/host.js', import.meta.url), 'utf8')
  const conLienzo = fuente
    .replace("import('/apps/penaltis/escena3d.js')", `({
      crearEscena3d(campo, calidad, { alPintar }) {
        campo.pintar = () => alPintar(performance.now())
        return { contactoMs: 1110, actualizar(e, llegada) { campo.llegada = llegada }, desmontar() {} }
      }
    })`)
    .replace("import('/core/cliente/comun/carreras-vista.js')",
      '({ crearAjusteCalidad: () => ({ actualizar() {}, detener() {}, alPintar() {} }) })')
  const { montar } = await import('data:text/javascript;base64,' + Buffer.from(conLienzo).toString('base64'))
  const vista = montar(contenedor)
  const estado = { ronda: 3, fase: 'preparar', tiradorId: 'a', jugadores: [{ id: 'a', nombre: 'Sol' }],
    goles: [1], historial: [[true]] }
  vista.actualizar(estado)
  await new Promise(resolve => setImmediate(resolve))
  const [, marcador, campo, mensaje] = contenedor.children[0].children
  const rotulo = campo.children.find(n => n.className === 'penal-rotulo')
  const leer = () => [mensaje.textContent, rotulo.textContent, ...marcador.children[0].children.slice(1).map(n => n.textContent)]
  const fin = { ...estado, fase: 'resultado', goles: [2], historial: [[true, true]], ultimo: { resultado: 'gol' } }
  reloj.avanzar(250)
  vista.actualizar(fin)
  assert.equal(campo.llegada, 1360)
  reloj.avanzar(1109)
  campo.pintar()
  vista.actualizar(structuredClone(fin))
  t.mock.timers.tick(1110)
  assert.deepEqual(leer(), ['Sol lanza…', '', '1', '●'])
  reloj.avanzar(1)
  campo.pintar()
  assert.deepEqual(leer(), ['¡GOOOL!', '¡GOOOL!', '2', '● ●'])
  vista.desmontar()
})
