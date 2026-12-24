import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { ACCION, FASE, INPUT } from '../core/compartido/eventos.js'
import { normalizarAccion } from '../core/entrada/acciones.js'
import { Sesion } from '../core/servidor/sesion.js'
import QuienEsQuien from '../apps/quien-es-quien/server.js'
import { montar } from '../apps/quien-es-quien/player.js'
import { montar as montarTele } from '../apps/quien-es-quien/host.js'

const manifest = JSON.parse(readFileSync(new URL('../apps/quien-es-quien/manifest.json', import.meta.url), 'utf8'))

function elemento(tipo) {
  const pieza = { tipo, hijos: [], dataset: {}, atributos: {}, eventos: {},
    setAttribute(clave, valor) { this.atributos[clave] = String(valor) },
    set ariaPressed(valor) {
      if (valor === null) delete this.atributos['aria-pressed']
      else this.atributos['aria-pressed'] = String(valor)
    },
    append(...hijos) { this.hijos.push(...hijos) }, replaceChildren(...hijos) { this.hijos = hijos },
    addEventListener(nombre, reaccion) { this.eventos[nombre] = reaccion },
    showModal() { this.open = true }, close() { this.open = false },
    click() { if (!this.disabled) this.eventos.click?.() } }
  pieza.classList = { add: clase => { pieza.className += ' ' + clase } }
  return pieza
}

test('duelo: pregunta No, descarte propio y confirmación de adivinanza hasta menú', t => {
  const dirDatos = mkdtempSync(join(tmpdir(), 'quien-q7-'))
  const anterior = globalThis.document
  let sesion
  t.after(() => {
    globalThis.document = anterior
    try { sesion?.cerrar() } finally { rmSync(dirDatos, { recursive: true, force: true }) }
  })
  const jugadores = [
    { id: 's0', nombre: 'Sol', avatar: '⭐', cpu: false, conectado: true, control: 'normal', nivel: 'adulto' },
    { id: 's1', nombre: 'Mar', avatar: '🌙', cpu: false, conectado: true, control: 'sencillo', nivel: 'adulto' },
  ]
  const ids = jugadores.map(jugador => jugador.id)
  const sala = { jugadores, dispositivos: new Map(ids.map(id => [id, {}])), anfitrionId: ids[0], puntosNoche: {} }
  let hora = 0
  sesion = new Sesion({ sala, apps: new Map([[manifest.id, { manifest, Clase: QuienEsQuien }]]), registro: new Map(),
    dirDatos, ahora: () => hora, aleatorio: () => .9999 })
  sesion.presentador = { decir() {}, limpiar() {}, tick() {} }
  sesion.accion(ACCION.EMPEZAR)
  assert.equal(sesion.fase, FASE.MENU)
  sesion.accion(ACCION.MENU_OK)
  assert.equal(sesion.fase, FASE.PREPARAR)
  sesion.accion(ACCION.MENU_OK)
  assert.equal(sesion.fase, FASE.EXPLICACION)
  ids.forEach(id => sesion.entendido(id))
  assert.equal(sesion.fase, FASE.JUGANDO)
  globalThis.document = { createElement: elemento, createElementNS: (_, tipo) => elemento(tipo) }
  const emitidas = []
  const accionVisible = ficha => ficha.hijos.find(n => n.className === 'quien-operacion')?.textContent
  const raices = ids.map(() => elemento('div'))
  const vistas = ids.map((id, i) => montar(raices[i], { enviar: entrada => {
    const valida = normalizarAccion(entrada)
    assert.ok(valida && valida.tipo === INPUT.VOTO)
    emitidas.push({ id, tipo: valida.valor.split(':')[0] })
    sesion.input(id, valida, hora)
  } }))
  const pantalla = elemento('div')
  const tele = montarTele(pantalla)
  const refrescar = () => {
    ids.forEach((id, i) => vistas[i].actualizar(sesion.estadoJugador(id)))
    tele.actualizar(sesion.estadoHost().juego.estado)
  }
  const ultimaTV = () => pantalla.hijos[0].hijos[1].hijos.find(n => n.className === 'quien-publica-ultima').textContent
  refrescar()
  const activo = ids.findIndex(id => sesion.estadoJugador(id).estado.puedeAdivinar)
  assert.ok(activo >= 0)
  const defensor = 1 - activo
  const [, panel] = raices[activo].hijos[0].hijos
  const botones = panel.hijos[4]
  const selector = botones.hijos.find(nodo => nodo.tipo === 'select')
  assert.ok(selector)
  assert.equal(selector.atributos['aria-label'], 'Elige un rasgo para preguntar')
  const opcion = selector.hijos.find(nodo => nodo.value === 'pregunta:gafas')
  assert.ok(opcion)
  selector.value = opcion.value
  botones.hijos.find(nodo => nodo.textContent === 'Preguntar').click()
  assert.equal(sesion.estadoHost().juego.estado.etapa, 'responder')
  refrescar()
  const panelDefensor = raices[defensor].hijos[0].hijos[1]
  const botonNo = panelDefensor.hijos[4].hijos.find(nodo => nodo.textContent === 'No')
  assert.ok(botonNo)
  botonNo.click()
  assert.equal(sesion.estadoHost().juego.estado.ultima?.respuesta, false, 'La respuesta No debe aceptarse')
  refrescar()
  assert.match(ultimaTV(), /gafas.*NO/)
  for (const [i, raiz] of raices.entries()) {
    assert.equal(raiz.hijos[0].dataset.control, jugadores[i].control)
    const [, panelActual, , tablero] = raiz.hijos[0].hijos
    assert.match(panelActual.hijos[3].textContent, /gafas.*No/i)
    assert.equal(tablero.hijos.length, 24)
    const { descartado } = sesion.estadoJugador(ids[i]).estado.tablero[23]
    assert.equal(accionVisible(tablero.hijos[23]), descartado ? 'Levantar' : 'Tumbar')
    assert.ok(tablero.hijos.every(ficha => ficha.hijos[0].tipo === 'svg'))
  }
  const tableroEstado = sesion.estadoJugador(ids[activo]).estado.tablero
  assert.ok(tableroEstado.every(({ rasgos, descartado }) => descartado === rasgos.gafas), 'Con No caen solas las que llevan gafas')
  const indice = tableroEstado.findIndex(({ id, descartado }) => !descartado && id !== sesion.estadoJugador(ids[defensor]).estado.secreto)
  assert.ok(indice >= 0, 'Debe quedar alguna en pie para tumbarla a mano')
  const tableroPropio = raices[activo].hijos[0].hijos[3]
  const ficha = tableroPropio.hijos[indice]
  assert.match(ficha.atributos['aria-label'], /^Tumbar /)
  assert.equal(ficha.atributos['aria-pressed'], 'false')
  const retrato = ficha.hijos[0]
  ficha.click()
  assert.equal(emitidas.at(-1).tipo, 'descartar')
  refrescar()
  assert.equal(tableroPropio.hijos[indice].hijos[0], retrato)
  assert.equal(String(ficha.dataset.descartado), 'true')
  assert.match(ultimaTV(), /gafas.*NO/)
  assert.equal(retrato.tipo, 'svg')
  assert.ok(retrato.hijos.length > 0)
  assert.equal(accionVisible(ficha), 'Levantar')
  assert.match(panel.hijos[3].textContent, /gafas.*No/i)
  assert.equal(ficha.atributos['aria-pressed'], 'true')
  assert.match(ficha.atributos['aria-label'], /^Levantar /)
  assert.equal(raices[defensor].hijos[0].hijos[3].hijos[indice].atributos['aria-pressed'], 'false')
  const siguiente = ids.findIndex(id => sesion.estadoJugador(id).estado.puedeAdivinar)
  assert.equal(siguiente, defensor)
  const raizSiguiente = raices[siguiente].hijos[0]
  const panelSiguiente = raizSiguiente.hijos[1]
  const leyenda = raizSiguiente.hijos[2]
  const tableroSiguiente = raizSiguiente.hijos[3]
  const dialogo = raizSiguiente.hijos[4]
  assert.match(leyenda.textContent, /tumbarla o levantarla/i)
  panelSiguiente.hijos.at(-1).click()
  assert.match(leyenda.textContent, /adivinar/i)
  assert.ok(tableroSiguiente.hijos.every(f => accionVisible(f) === 'Adivinar'))
  assert.ok(tableroSiguiente.hijos.every(f => !('aria-pressed' in f.atributos)))
  assert.equal(accionVisible(ficha), 'Levantar')
  assert.match(panelSiguiente.hijos[3].textContent, /gafas.*No/i)
  assert.equal(panelSiguiente.hijos.at(-1).textContent, 'Cancelar intento')
  assert.match(tableroSiguiente.hijos[0].atributos['aria-label'], /^Adivinar /)
  const numeroAntes = emitidas.length
  tableroSiguiente.hijos[0].click()
  assert.equal(dialogo.open, true)
  assert.equal(dialogo.atributos['aria-label'], 'Confirmar personaje')
  assert.equal(emitidas.length, numeroAntes)
  dialogo.hijos.at(-1).click()
  assert.equal(emitidas.at(-1).tipo, 'adivinar')
  assert.equal(dialogo.open, false)
  const resultado = sesion.estadoHost().juego.estado
  assert.equal(resultado.etapa, 'resolver')
  assert.ok(['acierto', 'fallo'].includes(resultado.motivo))
  refrescar()
  assert.match(ultimaTV(), /gafas.*NO/)
  for (const raiz of raices) {
    const [, acciones, leyendaFinal, tablero] = raiz.hijos[0].hijos
    assert.match(acciones.hijos[3].textContent, /gafas.*No/i)
    assert.equal(leyendaFinal.textContent, 'Tablero final')
    assert.ok(tablero.hijos.every(f => f.disabled && !('aria-pressed' in f.atributos)))
  }
  assert.equal(accionVisible(ficha), 'Tumbada')
  hora += 4000
  sesion.tick()
  assert.equal(sesion.fase, FASE.RESULTADOS)
  const puntos = sesion.estadoHost().marcador.map(fila => fila.puntos)
  assert.deepEqual(puntos, [100, 0])
  sesion.accion(ACCION.SIGUIENTE)
  assert.equal(sesion.fase, FASE.MENU)
  tele.desmontar()
  vistas.forEach(vista => vista.desmontar())
  assert.ok(raices.every(raiz => raiz.hijos.length === 0))
  t.diagnostic(JSON.stringify({ pregunta: opcion.textContent, respuesta: 'No', descarte: jugadores[activo].control,
    intento: jugadores[siguiente].control, resultado: resultado.motivo, puntos, vuelta: sesion.fase }))
})
