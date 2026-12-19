import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { ACCION, FASE, INPUT, MANDO } from '../core/compartido/eventos.js'
import { normalizarAccion } from '../core/entrada/acciones.js'
import { cargarApps, cargarJuegos } from '../core/servidor/registro.js'
import { Salas } from '../core/servidor/salas.js'
import { Sesion } from '../core/servidor/sesion.js'

async function comprobarMandoRecuperado(t, mando) {
  const ruta = nombre => new URL('../core/' + nombre, import.meta.url)
  const fuente = readFileSync(ruta('cliente/play/mando.js'), 'utf8')
    .replace('/core/compartido/eventos.js', ruta('compartido/eventos.js').href)
    .replace('../comun/dibujo.js', ruta('cliente/comun/dibujo.js').href)
    .replace('./sensores.js', ruta('cliente/play/sensores.js').href)
  const { crearPintorMando } = await import('data:text/javascript;base64,' + Buffer.from(fuente).toString('base64'))
  const previo = globalThis.document
  function nodo(tipo) {
    return {
      tipo, dataset: {}, children: [], classList: { toggle() {} },
      setAttribute(k, v) { this[k] = v },
      append(...hijos) { this.children.push(...hijos) },
      replaceChildren(...hijos) { this.children = hijos },
      addEventListener() {},
      querySelectorAll(tag) { return this.children.filter(n => n.tipo === tag) },
    }
  }
  globalThis.document = { createElement: nodo }
  t.after(() => { globalThis.document = previo })
  const raiz = nodo('div')
  const pintar = crearPintorMando(raiz, { enviar: () => assert.fail('No debe enviar al remontar') })
  pintar(mando, true)
  const [, mensaje, hecho, acciones] = raiz.children[0].children
  assert.ok(mensaje.hidden && acciones.hidden && !hecho.hidden)
  assert.equal(hecho.textContent, '¡Hecho!')
  const botones = acciones.querySelectorAll('button')
  assert.equal(botones.length, 2)
  assert.ok(botones.every(b => b.disabled))
  pintar.desmontar()
}

test('la mentira entregada sobrevive a la reconexión antes de votar', async t => {
  const dirDatos = mkdtempSync(join(tmpdir(), 'mentiroso-envio-'))
  const errores = t.mock.method(console, 'error', () => {})
  let sesion
  t.after(() => {
    try { sesion?.cerrar() } finally { rmSync(dirDatos, { recursive: true, force: true }) }
    assert.deepEqual(errores.mock.calls.map(llamada => llamada.arguments), [])
  })
  const perfiles = new Map(['Sol', 'Mar', 'Río'].map((nombre, i) => {
    const id = 'sintetico-' + i
    return [id, { id, nombre, control: i ? 'normal' : 'sencillo', nivel: 'adulto' }]
  }))
  const ids = [...perfiles.keys()]
  let hora = 0
  const salas = new Salas({ perfiles, fecha: () => hora })
  const sala = salas.crear({ codigo: 'ABCD' })
  const reservas = ids.map(perfilId => salas.unirse({ sala: sala.codigo, perfilId }))
  assert.ok(reservas.every(reserva => reserva.ok))
  sesion = new Sesion({ sala, apps: await cargarApps('apps'), registro: await cargarJuegos('apps/buzzi/minijuegos'),
    partidaRapida: [], dirDatos, ahora: () => hora, aleatorio: () => .42 })
  sesion.presentador = { decir() {}, limpiar() {}, tick() {} }
  const avanzar = ms => { hora += ms; sesion.tick() }
  const estado = () => sesion.estadoHost().juego.estado
  const mandar = (id, dato) => {
    const entrada = normalizarAccion(dato)
    assert.ok(entrada)
    sesion.input(id, entrada, hora)
  }
  sesion.accion(ACCION.EMPEZAR)
  assert.equal(sesion.fase, FASE.MENU)
  sesion.accion(ACCION.MENU_OK)
  assert.equal(sesion.fase, FASE.PREPARAR)
  sesion.accion(ACCION.ELEGIR_JUGADORES, { perfiles: ids, cpu: [] })
  sesion.accion(ACCION.OPCIONES_APP, { modo: 'manual', juegos: ['el-mentiroso'] })
  sesion.accion(ACCION.MENU_OK)
  assert.equal(sesion.fase, FASE.EXPLICACION)
  ids.forEach(id => sesion.entendido(id))
  assert.equal(sesion.estadoHost().faseJuego, FASE.CORTINILLA)
  avanzar(2500)
  assert.equal(sesion.estadoHost().faseJuego, FASE.EXPLICACION)
  ids.forEach(id => sesion.entendido(id))
  assert.equal(sesion.estadoHost().faseJuego, FASE.JUGANDO)
  assert.equal(sesion.estadoHost().juego.id, 'el-mentiroso')
  for (let ronda = 1; ronda <= 3; ronda++) {
    assert.equal(estado().ronda, ronda)
    assert.equal(estado().fase, 'inventar')
    const sencillo = sesion.estadoJugador(ids[0]).mando
    assert.equal(sencillo.modo, MANDO.ESCRIBIR)
    const eleccion = sencillo.sencillo.opciones[1].input
    assert.equal(eleccion.tipo, INPUT.TEXTO)
    const original = eleccion.valor
    mandar(ids[0], eleccion)
    assert.equal(sesion.estadoJugador(ids[0]).mando.hecho, true)
    if (ronda === 1) {
      salas.desconectar(sala, ids[0])
      sesion.cambioJugadores()
      avanzar(250)
      const union = salas.unirse({ sala: sala.codigo, perfilId: ids[0], tokenDispositivo: reservas[0].tokenDispositivo })
      assert.ok(union.ok && union.jugadorId === ids[0])
      sesion.cambioJugadores()
      const recuperado = sesion.estadoJugador(ids[0]).mando
      assert.equal(recuperado.hecho, true)
      assert.equal(recuperado.modo, MANDO.ESCRIBIR)
      assert.equal(recuperado.texto, estado().pregunta)
      await comprobarMandoRecuperado(t, recuperado)
      const soloHecho = JSON.stringify(recuperado) === JSON.stringify({ ...sencillo, hecho: true })
      t.diagnostic('Sencillo remontado: ¡Hecho!; ambos botones ocultos y deshabilitados. Solo cambió hecho: ' + soloHecho)
      assert.deepEqual(estado().opciones, [])
      assert.equal(estado().fase, 'inventar')
      assert.equal(estado().participantes.filter(participante => participante.listo).length, 1)
      mandar(ids[0], { tipo: INPUT.TEXTO, valor: 'Sustitución ficticia' })
      assert.equal(sesion.estadoJugador(ids[0]).mando.hecho, true)
    }
    mandar(ids[1], { tipo: INPUT.TEXTO, valor: 'Papel de colores' })
    mandar(ids[2], { tipo: INPUT.TEXTO, valor: 'Caja de cartón' })
    const votacion = estado()
    assert.equal(votacion.fase, 'votar')
    assert.ok(votacion.opciones.every(opcion => Object.keys(opcion).sort().join(',') === 'etiqueta,valor'))
    assert.ok(votacion.participantes.every(participante => !Object.hasOwn(participante, 'puntos')))
    const propia = votacion.opciones.find(opcion => opcion.etiqueta === original)
    assert.ok(propia, 'Debe conservar la sugerencia elegida antes del corte')
    if (ronda === 1) assert.ok(!votacion.opciones.some(opcion => opcion.etiqueta === 'Sustitución ficticia'))
    const mandoVoto = sesion.estadoJugador(ids[0]).mando
    assert.equal(mandoVoto.modo, MANDO.VOTAR)
    assert.ok(!mandoVoto.opciones.some(opcion => opcion.valor === propia.valor))
    mandar(ids[0], { tipo: INPUT.VOTO, valor: propia.valor })
    assert.equal(sesion.estadoJugador(ids[0]).mando.hecho, false)
    for (const id of ids) {
      const mando = sesion.estadoJugador(id).mando
      assert.ok(mando.opciones.every(opcion => Object.keys(opcion).sort().join(',') === 'etiqueta,valor'))
      const entrada = mando.sencillo?.opciones?.[0]?.input ?? { tipo: INPUT.VOTO, valor: mando.opciones[0].valor }
      mandar(id, entrada)
    }
    const revelado = estado()
    assert.equal(revelado.fase, 'revelar')
    assert.ok(revelado.opciones.find(opcion => opcion.valor === propia.valor)?.autores.includes('Sol'))
    assert.ok(revelado.opciones.every(opcion => Array.isArray(opcion.autores) && Number.isInteger(opcion.votos)))
    avanzar(5000)
  }
  assert.equal(sesion.estadoHost().faseJuego, FASE.MARCADOR)
  sesion.accion(ACCION.SIGUIENTE)
  assert.equal(sesion.fase, FASE.RESULTADOS)
  sesion.accion(ACCION.SIGUIENTE)
  assert.equal(sesion.fase, FASE.MENU)
  t.diagnostic('Tres preguntas, envío original conservado, intento propio rechazado, autoría al revelar, resultados y menú.')
})
