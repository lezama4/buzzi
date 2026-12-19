import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ACCION, FASE, INPUT } from '../core/compartido/eventos.js'
import { cargarApps, cargarJuegos } from '../core/servidor/registro.js'
import { Sesion, crearContenidoDeSesion } from '../core/servidor/sesion.js'
import { crearAzar } from '../scripts/bots.js'
import { montar } from '../apps/buzzi/minijuegos/se-acerca-mas/host.js'

function elemento() {
  const pieza = {
    children: [], dataset: {},
    append(...hijos) { this.children.push(...hijos) },
    prepend(hijo) { this.children.unshift(hijo) },
    replaceChildren(...hijos) { this.children = hijos },
    setAttribute() {},
  }
  pieza.classList = { add: clase => { pieza.className += ' ' + clase } }
  return pieza
}

test('el plató centra al concursante y dibuja el empate sin adelantar la cifra ni la operación', t => {
  const anterior = globalThis.document
  globalThis.document = { createElement: elemento }
  t.after(() => { globalThis.document = anterior })
  const contenedor = elemento()
  const vista = montar(contenedor)
  const [plato] = contenedor.children
  const [, , escenario] = plato.children
  const [, atrezo, concursante, panel] = escenario.children
  const [titular, valor, pista, resultados] = panel.children
  const antes = {
    fase: 'estimar', ronda: 1, total: 3, segundos: 18, protagonistaId: 'p0',
    pregunta: '¿Cuánto pesará?', unidad: 'kg', minimo: 45, maximo: 245, escena: 'maletas',
    participantes: [
      { id: 'p0', nombre: 'Sol', avatar: '🦊', listo: true },
      { id: 'p1', nombre: 'Luna', avatar: '🐼', listo: false },
    ],
  }
  vista.actualizar(antes)
  assert.equal(atrezo.children[1].textContent, 'Equipaje en la báscula')
  assert.equal(concursante.children[0].textContent, '🦊')
  assert.equal(concursante.children[1].textContent, 'Sol')
  assert.equal(titular.textContent, 'PISTA PARA ESTIMAR')
  assert.equal(valor.textContent, '45–245 kg')
  assert.doesNotMatch(pista.textContent, /×/)
  assert.deepEqual(resultados.children.map(fila => fila.children[1].textContent), ['✓ Enviada', 'Pendiente'])
  const lista = resultados.children
  vista.actualizar({ ...antes, segundos: 17 })
  assert.equal(resultados.children, lista)

  vista.actualizar({
    ...antes, fase: 'revelar', respuesta: 120, nota: 'Son 120 cosas',
    resultados: [
      { id: 'p0', estimacion: 119.9, distancia: .1, puesto: 1 },
      { id: 'p1', estimacion: 120.1, distancia: .1, puesto: 1 },
    ],
  })
  assert.equal(valor.textContent, '120 kg')
  assert.match(pista.textContent, /Son 120 cosas.*Empate/)
  assert.deepEqual(resultados.children.map(fila => fila.children[0].textContent), ['1º', '1º'])
  assert.deepEqual(resultados.children.map(fila => fila.children[3].textContent), ['a 0,1', 'a 0,1'])
  assert.ok(resultados.children.every(fila => fila.className.includes('acerca-ganador')))
  vista.desmontar()
  assert.deepEqual(contenedor.children, [])
})

test('dos mandos: la tele distingue exacta, empate y ausencia hasta volver al menú', async t => {
  const dirSaves = mkdtempSync(join(tmpdir(), 'acerca-tv-'))
  const anterior = globalThis.document
  t.after(() => {
    globalThis.document = anterior
    rmSync(dirSaves, { recursive: true, force: true })
  })
  const banco = JSON.parse(readFileSync(new URL('../apps/buzzi/data/se-acerca-mas/preguntas.json', import.meta.url)))
  const jugadores = ['normal', 'sencillo'].map((control, i) => ({
    id: control, control, nombre: i ? 'Brisa' : 'Río', nivel: 'adulto', conectado: true, cpu: false,
  }))
  const sala = { jugadores, dispositivos: new Map(jugadores.map(j => [j.id, {}])), anfitrionId: 'normal', puntosNoche: {} }
  let hora = 0
  const aleatorio = crearAzar(42)
  const sesion = new Sesion({
    sala, apps: await cargarApps('apps'), registro: await cargarJuegos('apps/buzzi/minijuegos'),
    partidaRapida: [], aleatorio, ahora: () => hora, contenido: crearContenidoDeSesion({ aleatorio, dirSaves }),
  })
  sesion.presentador = { decir() {}, limpiar() {}, tick() {} }
  t.after(() => sesion.cerrar())
  const avanzar = ms => { hora += ms; sesion.tick() }
  const aceptar = () => jugadores.forEach(j => sesion.entendido(j.id))
  sesion.accion(ACCION.EMPEZAR)
  assert.equal(sesion.fase, FASE.MENU)
  sesion.accion(ACCION.MENU_OK)
  sesion.accion(ACCION.OPCIONES_APP, { modo: 'manual', juegos: ['se-acerca-mas'] })
  sesion.accion(ACCION.MENU_OK)
  aceptar()
  for (let i = 0; i < 10 && sesion.estadoHost().faseJuego === FASE.CORTINILLA; i++) avanzar(1000)
  aceptar()
  assert.equal(sesion.estadoHost().faseJuego, FASE.JUGANDO)

  globalThis.document = { createElement: elemento }
  const raiz = elemento()
  const vista = montar(raiz)
  const [, pregunta, escenario] = raiz.children[0].children
  const [, objetivo, pista, tabla] = escenario.children[3].children
  const pintar = () => {
    const estado = sesion.estadoHost().juego.estado
    vista.actualizar(estado)
    return estado
  }
  for (const ronda of [1, 2, 3]) {
    const inicio = pintar()
    assert.equal(inicio.ronda, ronda)
    assert.equal(inicio.fase, 'estimar')
    assert.ok(pista.textContent && objetivo.textContent.includes(inicio.unidad))
    // El oráculo de prueba conoce la ficha; los mandos solo reciben la pregunta y las opciones.
    const { respuesta } = banco.find(dato => dato.pregunta === inicio.pregunta)
    const sencillo = sesion.estadoJugador('sencillo').mando
    const opcion = sencillo.sencillo.opciones.map(o => o.input).find(o => {
      const reflejo = 2 * respuesta - Number(o.valor)
      return reflejo !== respuesta && reflejo >= inicio.minimo && reflejo <= inicio.maximo
    })
    const cifra = ronda === 1 ? respuesta : ronda === 2 ? 2 * respuesta - Number(opcion.valor) : respuesta + 1
    sesion.input('normal', { tipo: INPUT.TEXTO, valor: String(cifra) }, hora)
    const parcial = pintar()
    assert.equal(parcial.fase, 'estimar')
    assert.equal(parcial.resultados, undefined)
    assert.equal(parcial.respuesta, undefined)
    assert.deepEqual(sesion.estadoJugador('sencillo').mando, sencillo)
    assert.deepEqual(tabla.children.map(fila => fila.children[1].textContent), ['✓ Enviada', 'Pendiente'])
    if (ronda === 3) avanzar(18000)
    else sesion.input('sencillo', opcion, hora)
    const cierre = pintar()
    assert.equal(cierre.fase, 'revelar')
    assert.equal(pregunta.textContent, inicio.pregunta)
    assert.equal(objetivo.textContent, respuesta + ' ' + inicio.unidad)
    const filas = tabla.children.map(fila => fila.children.map(celda => celda.textContent))
    assert.equal(filas.length, 2)
    if (ronda === 1) assert.equal(filas[0].at(-1), 'Exacta')
    if (ronda === 2) {
      assert.match(pista.textContent, /Empate/)
      assert.deepEqual(filas.map(fila => fila[0]), ['1º', '1º'])
      assert.ok(filas.every(fila => fila.at(-1) === 'a ' + Math.abs(cifra - respuesta)))
    }
    if (ronda === 3) {
      assert.equal(filas[0].at(-1), 'a 1')
      assert.deepEqual(filas[1], ['● Brisa', 'Sin respuesta'])
    }
    t.diagnostic(JSON.stringify({ ronda, objetivo: objetivo.textContent, filas }))
    avanzar(6000)
  }
  vista.desmontar()
  assert.equal(sesion.estadoHost().faseJuego, FASE.MARCADOR)
  sesion.accion(ACCION.SIGUIENTE)
  assert.equal(sesion.fase, FASE.RESULTADOS)
  sesion.accion(ACCION.SIGUIENTE)
  assert.equal(sesion.fase, FASE.MENU)
})
