import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { crearCombinaciones } from '../apps/buzzi/comparaciones.js'
import CualEsMas from '../apps/buzzi/minijuegos/cual-es-mas/server.js'
import Ordenalos from '../apps/buzzi/minijuegos/ordenalos/server.js'
import { crearContenidoDeSesion } from '../core/servidor/sesion.js'
import { adaptarMando } from '../core/entrada/mandos.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

function preparar(t, id, jugadores = [{ id: 'a', conectado: true }], prueba = false) {
  const dirSaves = mkdtempSync(join(tmpdir(), 'comparar-'))
  t.after(() => rmSync(dirSaves, { recursive: true, force: true }))
  let hora = 0
  let semilla = 17
  const azar = () => (semilla = semilla * 48271 % 2147483647) / 2147483647
  const servicio = crearContenidoDeSesion({ dirSaves, aleatorio: azar })
  const { ctx, registro } = crearCtxFalso({ jugadores, opciones: { prueba }, ahora: () => hora, aleatorio: azar })
  ctx.contenido = servicio.paraMinijuego(id, prueba)
  return { ctx, registro, servicio, avanzar(juego, ms) { hora += ms; juego.tick(hora) }, ahora: () => hora }
}

test('generador determinista: cantidades exactas, variables y combinaciones diferentes entre juegos', () => {
  const bancos = ['cual-es-mas', 'ordenalos'].map(crearCombinaciones)
  assert.deepEqual(bancos[0], crearCombinaciones('cual-es-mas'))
  assert.deepEqual(bancos.map(banco => banco.length), [40, 40])
  const ids = bancos.flat().map(combinacion => combinacion.id)
  assert.equal(new Set(ids).size, 80)
  for (const combinacion of bancos.flat()) {
    assert.equal(combinacion.verificado, true)
    assert.ok(combinacion.fuente.includes('aritmético'))
    assert.equal(combinacion.objetos.length, 4)
    assert.equal(new Set(combinacion.objetos.map(objeto => objeto.valor)).size, 4)
    assert.ok(new Set(combinacion.objetos.map(objeto => objeto.porGrupo)).size > 1)
    for (const objeto of combinacion.objetos) {
      assert.equal(objeto.valor, objeto.grupos * objeto.porGrupo)
      assert.ok(objeto.etiqueta.includes(String(objeto.grupos)))
      if (objeto.id.startsWith('figuras-')) {
        const lados = { triángulo: 3, cuadrado: 4, pentágono: 5, hexágono: 6 }
        const nombre = Object.keys(lados).find(figura => objeto.etiqueta.includes(figura))
        assert.equal(objeto.porGrupo, lados[nombre])
      } else assert.ok(objeto.etiqueta.includes(`de ${objeto.porGrupo} ${objeto.unidad}`))
    }
  }
  for (const banco of bancos) {
    const lapices = banco.filter(c => c.id.startsWith('lapices-'))
    assert.ok(lapices.some(c => !c.objetos.some(o => o.grupos === 1)))
    assert.ok(lapices.some(c => !c.objetos.some(o => o.grupos === 2)))
  }
})

test('diez partidas por juego usan treinta combinaciones distintas y respetan demo', t => {
  for (const [id, Clase] of [['cual-es-mas', CualEsMas], ['ordenalos', Ordenalos]]) {
    const p = preparar(t, id)
    const vistos = new Set()
    for (let partida = 0; partida < 10; partida++) {
      const juego = new Clase(p.ctx)
      juego.init()
      for (let ronda = 0; ronda < 3; ronda++) {
        assert.equal(vistos.has(juego.elemento.id), false)
        vistos.add(juego.elemento.id)
        const orden = juego.objetos.map((objeto, indice) => ({ indice, valor: objeto.valor }))
          .sort((a, b) => a.valor - b.valor).map(objeto => objeto.indice)
        for (const valor of juego.ordenar ? orden : [orden.at(-1)]) {
          juego.onPlayerInput('a', { tipo: INPUT.COLOR, valor }, p.ahora())
        }
        p.avanzar(juego, 3000)
      }
      assert.equal(juego.terminado, true)
    }
    assert.equal(vistos.size, 30)
    assert.equal(p.ctx.contenido.restante('combinaciones'), 10)
    const demo = p.servicio.paraMinijuego(id, true)
    const demostracion = demo.elegir('combinaciones', 1)[0]
    assert.equal(demostracion.id, `demo-${id}`)
    demo.mostrado('combinaciones', demostracion.id)
    assert.equal(p.ctx.contenido.restante('combinaciones'), 10)
  }
})

test('Ordénalos muestra elecciones, deshabilita colores y puntúa una única vez', t => {
  const p = preparar(t, 'ordenalos', [{ id: 'a', conectado: true }, { id: 'b', conectado: true }])
  const juego = new Ordenalos(p.ctx)
  juego.init()
  const orden = juego.objetos.map((objeto, indice) => ({ indice, valor: objeto.valor }))
    .sort((a, b) => a.valor - b.valor).map(objeto => objeto.indice)
  assert.equal(juego.getPlayerState('a').mando.modo, MANDO.COLORES)
  juego.onPlayerInput('a', { tipo: INPUT.COLOR, valor: orden[0] }, p.ahora())
  let mando = juego.getPlayerState('a').mando
  assert.deepEqual(mando.deshabilitados, [orden[0]])
  assert.ok(mando.texto.includes('De menor a mayor'))
  assert.ok(mando.texto.includes(juego.objetos[orden[0]].etiqueta))
  juego.onPlayerInput('a', { tipo: INPUT.COLOR, valor: orden[0] }, p.ahora())
  assert.equal(juego.respuestas.get('a').length, 1)
  for (const valor of orden.slice(1)) juego.onPlayerInput('a', { tipo: INPUT.COLOR, valor }, p.ahora())
  mando = juego.getPlayerState('a').mando
  assert.equal(mando.hecho, true)
  assert.equal(p.registro.puntos[0].puntos, 100)
  assert.equal(p.registro.puntos.length, 1)
  assert.ok(juego.getHostState().objetos.every(o => o.valor === undefined))
  p.avanzar(juego, 24000)
  assert.ok(juego.getHostState().objetos.every(o => Number.isInteger(o.valor)))
})

test('CPU completa cuatro elecciones y rechaza entradas fuera de plazo', t => {
  const p = preparar(t, 'ordenalos', [{ id: 'cpu', conectado: true, cpu: true }])
  const juego = new Ordenalos(p.ctx)
  juego.init()
  assert.equal(juego.turnoCpu('cpu', 'dificil'), null)
  for (let i = 0; i < 4; i++) {
    p.avanzar(juego, i ? 1000 : 1500)
    const accion = juego.turnoCpu('cpu', 'dificil')
    assert.equal(accion.tipo, INPUT.COLOR)
    juego.onPlayerInput('cpu', accion, p.ahora())
  }
  assert.equal(juego.fase, 'resultados')
  const antes = p.registro.puntos.length
  juego.onPlayerInput('cpu', { tipo: INPUT.COLOR, valor: 0 }, p.ahora())
  assert.equal(p.registro.puntos.length, antes)
})

class ElementoFalso {
  constructor(tag) {
    this.tagName = tag
    this.children = []
    this.dataset = {}
    this.listeners = {}
    this.classList = { toggle() {}, add() {}, remove() {} }
    this.textContent = ''
  }
  append(...elementos) { this.children.push(...elementos) }
  replaceChildren(...elementos) { this.children = elementos }
  setAttribute(nombre, valor) { this[nombre] = valor }
  addEventListener(tipo, funcion) { this.listeners[tipo] = funcion }
  querySelectorAll(selector) {
    const propios = selector === 'button' && this.tagName === 'button' ? [this] : []
    return propios.concat(this.children.flatMap(hijo => hijo.querySelectorAll(selector)))
  }
}

test('mando sencillo conserva la opción mostrada al recibir una instantánea igual', async t => {
  const anterior = globalThis.document
  globalThis.document = { createElement: tag => new ElementoFalso(tag) }
  t.after(() => { globalThis.document = anterior })
  const ruta = new URL('../core/cliente/play/mando.js', import.meta.url)
  const eventos = new URL('../core/compartido/eventos.js', import.meta.url).href
  const dibujo = new URL('../core/cliente/comun/dibujo.js', import.meta.url).href
  const codigo = readFileSync(ruta, 'utf8').replace("'/core/compartido/eventos.js'", `'${eventos}'`)
    .replace("'../comun/dibujo.js'", `'${dibujo}'`)
    .replace("'./sensores.js'", `'${new URL('../core/cliente/play/sensores.js', import.meta.url).href}'`)
  const { crearPintorMando } = await import('data:text/javascript;base64,' + Buffer.from(codigo).toString('base64'))
  const contenedor = new ElementoFalso('div')
  const pintar = crearPintorMando(contenedor, { enviar() {}, entendido() {} })
  const mando = adaptarMando({ modo: MANDO.COLORES, etiquetas: ['Uno', 'Dos', 'Tres', 'Cuatro'],
    deshabilitados: [0], texto: 'De menor a mayor: Uno' }, 'sencillo')
  pintar(mando)
  const acciones = contenedor.children[0].children[3]
  const elegir = acciones.children[1]
  acciones.children[2].listeners.click({})
  assert.equal(elegir.textContent, 'Tres')
  pintar(structuredClone(mando))
  assert.equal(contenedor.children[0].children[3].children[1], elegir)
  assert.equal(elegir.textContent, 'Tres')
})

test('solución visual ordena puestos y resalta inequívocamente la cantidad mayor', async t => {
  const anterior = globalThis.document
  globalThis.document = { createElement: tag => new ElementoFalso(tag) }
  t.after(() => { globalThis.document = anterior })
  const { montar } = await import('../apps/buzzi/minijuegos/cual-es-mas/host.js')
  const contenedor = new ElementoFalso('div')
  const vista = montar(contenedor)
  const estado = { ronda: 1, total: 3, fase: 'resultados', ordenar: true, pregunta: 'Ordena', icono: '⭐',
    objetos: [{ etiqueta: 'alto', valor: 10, unidad: 'lados' }, { etiqueta: 'bajo', valor: 2, unidad: 'lados' },
      { etiqueta: 'medio', valor: 5, unidad: 'lados' }, { etiqueta: 'otro', valor: 8, unidad: 'lados' }] }
  vista.actualizar(estado)
  const escena = contenedor.children[0]
  const tarjetas = escena.children[2].children
  assert.deepEqual(tarjetas.map(tarjeta => tarjeta.children[1].textContent), ['bajo', 'medio', 'otro', 'alto'])
  assert.deepEqual(tarjetas.map(tarjeta => tarjeta.children[0].textContent), ['1', '2', '3', '4'])
  assert.ok(tarjetas[0].className.includes('color-1'))
  vista.actualizar({ ...estado, ordenar: false })
  const ganadora = escena.children[2].children.find(tarjeta => tarjeta.className.includes('correcta'))
  assert.equal(ganadora.children[1].textContent, 'alto')
  assert.match(ganadora.children[2].textContent, /MAYOR/)
})
