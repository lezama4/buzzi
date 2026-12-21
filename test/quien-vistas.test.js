import assert from 'node:assert/strict'
import test from 'node:test'
import { montar as montarTele } from '../apps/quien-es-quien/host.js'
import { crearPersonajes } from '../apps/quien-es-quien/personajes.js'
import { montar as montarMando, retrato } from '../apps/quien-es-quien/player.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'

function elemento(tipo) {
  const pieza = {
    tipo, hijos: [], dataset: {}, atributos: {}, eventos: {},
    setAttribute(clave, valor) { this.atributos[clave] = String(valor) },
    append(...hijos) { this.hijos.push(...hijos) },
    replaceChildren(...hijos) { this.hijos = hijos },
    addEventListener(tipo, reaccion) { this.eventos[tipo] = reaccion },
    showModal() { this.open = true },
    close() { this.open = false },
    click() { this.eventos.click?.() },
  }
  pieza.classList = { add: clase => { pieza.className += ' ' + clase } }
  return pieza
}

function instalarDom(t) {
  const anterior = globalThis.document
  globalThis.document = { createElement: elemento, createElementNS: (_, tipo) => elemento(tipo) }
  t.after(() => { globalThis.document = anterior })
}

test('24 SVG distintos, sintéticos y autocontenidos, sin imágenes ni referencias externas', t => {
  instalarDom(t)
  const retratos = crearPersonajes().map(retrato)
  assert.ok(retratos.every(raiz => raiz.tipo === 'svg' && raiz.atributos.viewBox === '0 0 116 122'))
  const dibujos = retratos.map(svg => JSON.stringify(svg))
  assert.equal(new Set(dibujos).size, 24)
  assert.ok(dibujos.every(svg => !/https?:|href|image|script/.test(svg)))
})

test('el mando sencillo monta 24 retratos y conserva el descarte o el intento explícito', t => {
  instalarDom(t)
  const entradas = []
  const contenedor = elemento('div')
  const vista = montarMando(contenedor, { enviar: entrada => entradas.push(entrada) })
  const personajes = crearPersonajes()
  const estado = {
    etapa: 'preguntar', equipo: 'Lupa', puedeAdivinar: true, segundos: 15,
    tablero: personajes.map(personaje => ({ ...personaje, descartado: false })),
    secreto: personajes[0].id,
  }
  const snapshot = {
    estado, mando: {
      modo: MANDO.VOTAR, titulo: 'Tu turno', texto: 'Pregunta o adivina.',
      opciones: [{ valor: 'oral', etiqueta: 'Ya hice la pregunta' }],
    }, yo: { control: 'sencillo' },
  }
  vista.actualizar(snapshot)
  const [raiz] = contenedor.hijos
  assert.equal(raiz.dataset.control, 'sencillo')
  const [secreto, panel, , tablero, dialogo] = raiz.hijos
  const [, nota] = secreto.hijos
  assert.match(nota.hijos[0].textContent, new RegExp(personajes[0].nombre))
  assert.equal(tablero.hijos.length, 24)
  const ficha = tablero.hijos[1]
  ficha.click()
  assert.deepEqual(entradas.at(-1), { tipo: INPUT.VOTO, valor: 'descartar:' + personajes[1].id })
  estado.tablero[1].descartado = true
  vista.actualizar(snapshot)
  assert.equal(ficha.atributos['aria-pressed'], 'true')
  ficha.click()
  assert.deepEqual(entradas.at(-1), { tipo: INPUT.VOTO, valor: 'restaurar:' + personajes[1].id })

  const botonGuess = panel.hijos.at(-1)
  botonGuess.click()
  ficha.click()
  assert.ok(dialogo.open)
  assert.equal(entradas.length, 2)
  dialogo.hijos.at(-1).click()
  assert.equal(dialogo.open, false)
  assert.deepEqual(entradas.at(-1), { tipo: INPUT.VOTO, valor: 'adivinar:' + personajes[1].id })
  vista.desmontar()
  assert.deepEqual(contenedor.hijos, [])
})

test('la tele muestra 24 siluetas genéricas por lado, respuesta y número de fichas sin retratos', t => {
  instalarDom(t)
  const contenedor = elemento('div')
  const vista = montarTele(contenedor)
  vista.actualizar({
    etapa: 'preguntar', turno: 2, segundos: 10, jugador: 'Luna', equipoActivo: 'faro',
    ultima: { pregunta: '¿Lleva gafas?', respuesta: true },
    equipos: [
      { id: 'lupa', nombre: 'Sol', jugadores: ['Sol'], levantadas: 12 },
      { id: 'faro', nombre: 'Luna', jugadores: ['Luna'], levantadas: 24 },
    ],
  })
  const [raiz] = contenedor.hijos
  // El plato lleva la cabecera y el panel del duelo (marcha, anuncio, detalle, última, mesas).
  const [, anuncio, , ultima, mesas] = raiz.hijos[1].hijos
  assert.equal(anuncio.textContent, 'Luna pregunta')
  assert.match(ultima.textContent, /gafas.*SÍ/)
  const siluetas = mesas.hijos.map(zona => zona.hijos.at(-1).hijos)
  assert.deepEqual(siluetas.map(lado => lado.length), [24, 24])
  assert.deepEqual(siluetas.map(lado => lado.filter(ficha => ficha.dataset.levantada).length), [12, 24])
  assert.ok(siluetas.flat().every(({ tipo, hijos }) => tipo === 'span' && !hijos.length))
})

test('la tele del torneo pinta el cuadro, el pase directo, las apuestas y un panel por duelo', t => {
  instalarDom(t)
  const contenedor = elemento('div')
  const vista = montarTele(contenedor)
  const duelo = (a, b) => ({
    etapa: 'preguntar', turno: 3, turnos: 10, segundos: 9, jugador: a, equipoActivo: 'lupa', total: 16,
    equipos: [{ id: 'lupa', nombre: a, jugadores: [a], levantadas: 8 }, { id: 'faro', nombre: b, jugadores: [b], levantadas: 16 }],
  })
  vista.actualizar({
    torneo: true, etapa: 'duelos', ronda: 'Primera ronda', final: false, segundos: 0, pase: 'Sol',
    cuadro: [{ nombre: 'Primera ronda', pase: 'Sol', duelos: [
      { jugadores: ['Luna', 'Mar'], ganador: 'Mar' }, { jugadores: ['Río', 'Paz'], ganador: null },
    ] }],
    duelos: [duelo('Luna', 'Mar'), duelo('Río', 'Paz')],
    apuestas: [{ jugador: 'Sol', por: 'Mar' }], apuestasAbiertas: true,
  })
  const [cabeza, , , cuadro, apuestas, zona] = contenedor.hijos[0].hijos
  assert.equal(cabeza.hijos[0].textContent, 'Torneo · Primera ronda')
  const [ronda] = cuadro.hijos
  assert.equal(ronda.hijos.at(-1).textContent, 'Sol pasa directo')
  const nombres = ronda.hijos[1].hijos.filter(pieza => pieza.dataset)
  assert.deepEqual(nombres.map(({ textContent, dataset }) => [textContent, dataset.ganador]), [['Luna', false], ['Mar', true]])
  assert.equal(apuestas.textContent, 'Sol apuesta por Mar')
  assert.equal(zona.dataset.cantidad, 2)
  assert.deepEqual(zona.hijos.map(caja => caja.hijos[0].textContent), ['Turno 3 de 10 · 9 s', 'Turno 3 de 10 · 9 s'])
  assert.deepEqual(zona.hijos.map(caja => caja.hijos[1].textContent), ['Luna pregunta', 'Río pregunta'])
})
