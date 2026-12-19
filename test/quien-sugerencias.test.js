import assert from 'node:assert/strict'
import test from 'node:test'
import { montar } from '../apps/quien-es-quien/player.js'
import { coincide, crearBancoPersonajes, PREGUNTAS } from '../apps/quien-es-quien/personajes.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'

function elemento(tipo) {
  const pieza = {
    tipo, hijos: [], dataset: {}, atributos: {}, eventos: {},
    setAttribute(clave, valor) { this.atributos[clave] = String(valor) },
    append(...hijos) { this.hijos.push(...hijos) },
    replaceChildren(...hijos) { this.hijos = hijos },
    addEventListener(tipo, reaccion) { this.eventos[tipo] = reaccion },
    click() { this.eventos.click?.() },
    close() { this.open = false },
  }
  pieza.classList = { add: clase => { pieza.className += ' ' + clase } }
  return pieza
}

function dom(t) {
  const anterior = globalThis.document
  globalThis.document = { createElement: elemento, createElementNS: (_, tipo) => elemento(tipo) }
  t.after(() => { globalThis.document = anterior })
}

const oral = { valor: 'oral', etiqueta: 'Ya hice mi pregunta en voz alta' }
const porRasgo = ({ id, etiqueta }) => ({ valor: 'pregunta:' + id, etiqueta })
const opciones = [oral, ...PREGUNTAS.map(porRasgo)]

function preparar(control, nivel = 'nino') {
  const combinaciones = [[true, true], [true, false], [true, false], [false, true], [false, false], [false, false]]
  const tablero = combinaciones.map(([gafas, sombrero], i) => ({
    id: 'muestra-' + i, nombre: 'Personaje ' + i, piel: 0, paleta: 0, descartado: false,
    rasgos: {
      pelo: 'negro', peinado: 'liso', gafas, sombrero,
      barba: false, pendiente: false, gesto: 'serio', ojos: 'marrones',
    },
  }))
  const datos = {
    yo: { control, nivel },
    estado: { tablero, secreto: tablero[0].id, etapa: 'preguntar', puedeAdivinar: true, segundos: 15 },
    mando: { modo: MANDO.VOTAR, opciones },
  }
  const contenedor = elemento('div')
  const entradas = []
  const vista = montar(contenedor, { enviar: entrada => entradas.push(entrada) })
  const panel = contenedor.hijos[0].hijos[1]
  const acciones = panel.hijos.find(nodo => nodo.className === 'quien-acciones-voto')
  const ayuda = panel.hijos.find(nodo => nodo.className === 'quien-ayuda')
  const [toggle, texto] = ayuda.hijos
  return { datos, vista, ayuda, toggle, texto, acciones, adivinar: panel.hijos.at(-1), entradas }
}

test('en normal y sencillo la ayuda empieza apagada y no modifica ni envía la pregunta', t => {
  dom(t)
  for (const control of ['normal', 'sencillo']) {
    const { datos, vista, ayuda, toggle, texto, acciones, adivinar, entradas } = preparar(control)
    vista.actualizar(datos)
    assert.equal(ayuda.hidden, false)
    assert.equal(toggle.atributos['aria-pressed'], 'false')
    assert.equal(texto.hidden, true)
    const lista = acciones.hijos.find(nodo => nodo.tipo === 'select')
    lista.value = 'pregunta:pendiente'
    toggle.click()
    assert.equal(texto.atributos.role, 'status')
    assert.match(texto.textContent, /¿Lleva gafas\? Quedan 3 con Sí y 3 con No\./u)
    assert.equal(texto.hidden, false)
    assert.equal(toggle.atributos['aria-pressed'], 'true')

    datos.estado.segundos--
    vista.actualizar(datos)
    assert.equal(acciones.hijos.find(nodo => nodo.tipo === 'select'), lista)
    assert.equal(lista.value, 'pregunta:pendiente')
    adivinar.click()
    assert.equal(ayuda.hidden, true)
    adivinar.click()
    assert.equal(ayuda.hidden, false)
    assert.equal(texto.hidden, false)
    toggle.click()
    assert.equal(texto.hidden, true)
    assert.deepEqual(entradas, [])
    acciones.hijos.find(nodo => nodo.textContent === 'Preguntar').click()
    assert.deepEqual(entradas, [{ tipo: INPUT.VOTO, valor: 'pregunta:pendiente' }])
    assert.equal(preparar(control).toggle.atributos['aria-pressed'], 'false')
  }
})

test('descartes compartidos y opciones vigentes cambian la división; el secreto no cambia la sugerencia', t => {
  dom(t)
  const { datos, vista, toggle, texto, entradas } = preparar('sencillo')
  vista.actualizar(datos)
  toggle.click()
  assert.match(texto.textContent, /gafas/u)
  datos.estado.tablero[4].descartado = true
  datos.estado.tablero[5].descartado = true
  vista.actualizar(datos)
  assert.match(texto.textContent, /¿Lleva sombrero\? Quedan 2 con Sí y 2 con No\./u)
  const sugerencia = texto.textContent
  datos.estado.secreto = datos.estado.tablero[3].id
  vista.actualizar(datos)
  assert.equal(texto.textContent, sugerencia)

  datos.mando.opciones = opciones.filter(opcion => opcion.valor !== 'pregunta:sombrero')
  vista.actualizar(datos)
  assert.match(texto.textContent, /¿Lleva gafas\? Quedan 3 con Sí y 1 con No\./u)
  datos.estado.tablero[1].descartado = true
  datos.estado.tablero[2].descartado = true
  datos.estado.tablero[3].descartado = true
  vista.actualizar(datos)
  assert.match(texto.textContent, /No hay una pregunta que separe/u)
  assert.deepEqual(entradas, [])
})

test('no ofrece ayuda a adultos, CPU, espera, respuesta ni cuando solo se admite oral', t => {
  dom(t)
  const { datos, vista, ayuda, toggle, texto } = preparar('normal', 'adulto')
  vista.actualizar(datos)
  assert.equal(ayuda.hidden, true)
  datos.yo = { nivel: 'nino', control: 'normal', cpu: true }
  vista.actualizar(datos)
  assert.equal(ayuda.hidden, true)
  datos.yo.cpu = false
  vista.actualizar(datos)
  toggle.click()
  assert.equal(ayuda.hidden, false)
  datos.estado.puedeAdivinar = false
  vista.actualizar(datos)
  assert.equal(ayuda.hidden, true)
  datos.estado.etapa = 'responder'
  datos.mando = { modo: MANDO.VOTAR, opciones: [{ valor: 'respuesta:no', etiqueta: 'No' }] }
  vista.actualizar(datos)
  assert.equal(ayuda.hidden, true)
  datos.estado.etapa = 'preguntar'
  datos.estado.puedeAdivinar = true
  datos.mando.opciones = [oral]
  vista.actualizar(datos)
  assert.equal(ayuda.hidden, true)
  assert.equal(texto.hidden, true)
})

test('las 13 preguntas del servidor se interpretan con sus rasgos visibles', t => {
  dom(t)
  const banco = crearBancoPersonajes()
  const { datos, vista, toggle, texto, entradas } = preparar('normal')
  vista.actualizar(datos)
  toggle.click()
  for (const pregunta of PREGUNTAS) {
    const si = banco.filter(personaje => coincide(personaje, pregunta)).slice(0, 2)
    const no = banco.find(personaje => !coincide(personaje, pregunta))
    datos.estado.tablero = [...si, no]
    datos.mando.opciones = [porRasgo(pregunta)]
    vista.actualizar(datos)
    assert.equal(texto.textContent, 'Sugerencia: ' + pregunta.etiqueta + ' Quedan 2 con Sí y 1 con No.')
  }
  assert.deepEqual(entradas, [])
})
