import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { montar } from '../apps/parchis/player.js'
import { ACCION, EV, FASE, INPUT } from '../core/compartido/eventos.js'
import { normalizarAccion } from '../core/entrada/acciones.js'
import { cargarApps } from '../core/servidor/registro.js'
import { Sesion } from '../core/servidor/sesion.js'
import { crearAzar } from '../scripts/bots.js'

function elemento(tipo) {
  return {
    tipo, children: [], atributos: {}, dataset: {}, eventos: {}, parentElement: null,
    classList: { add() {}, toggle() {} }, style: { setProperty() {} },
    setAttribute(nombre, valor) { this.atributos[nombre] = String(valor) },
    append(...hijos) {
      for (const hijo of hijos) hijo.parentElement = this
      this.children.push(...hijos)
    },
    replaceChildren(...hijos) {
      for (const hijo of this.children) hijo.parentElement = null
      this.children = []
      this.append(...hijos)
    },
    addEventListener(tipo, manejar) { this.eventos[tipo] = manejar },
    click() { if (!this.disabled && !this.hidden) this.eventos.click?.() },
  }
}

test('mando sencillo de Parchís juega contra una CPU difícil desde el menú hasta una victoria natural', async t => {
  const dirDatos = mkdtempSync(join(tmpdir(), 'buzzi-parchis-conjunto-'))
  const anteriores = { document: globalThis.document, window: globalThis.window }
  const datosPrevios = process.env.BUZZI_DATOS
  process.env.BUZZI_DATOS = dirDatos
  globalThis.document = { createElement: elemento, activeElement: null }
  globalThis.window = { matchMedia: () => ({ matches: true }) }
  let sesion
  let vista
  t.after(() => {
    try { vista?.desmontar(); sesion?.cerrar() } finally {
      Object.assign(globalThis, anteriores)
      if (datosPrevios === undefined) delete process.env.BUZZI_DATOS
      else process.env.BUZZI_DATOS = datosPrevios
      rmSync(dirDatos, { recursive: true, force: true })
    }
  })

  const apps = await cargarApps(fileURLToPath(new URL('../apps', import.meta.url)))
  const persona = { id: 'mando-sintetico', nombre: 'Nube', conectado: true, control: 'sencillo' }
  const sala = { jugadores: [persona], anfitrionId: persona.id, dispositivos: new Map([[persona.id, {}]]), puntosNoche: {} }
  const semilla = 34
  let ahora = 0
  let victoria
  let dados = 0
  const movimientos = []
  const acciones = []
  sesion = new Sesion({ apps, sala, dirDatos, registro: new Map(), ahora: () => ahora, aleatorio: crearAzar(semilla),
    publicar() {
      if (sesion?.fase !== FASE.JUGANDO) return
      const estado = sesion.estadoHost().juego?.estado
      if (Number.isInteger(estado?.ganador)) victoria = estado
    },
    eventoHost(tipo, datos) {
      if (tipo === EV.PARCHIS_DADO) dados++
      if (tipo === EV.PARCHIS_MOVIMIENTO) movimientos.push(datos)
    },
  })
  const tele = () => sesion.estadoHost()
  sesion.accion(ACCION.EMPEZAR)
  assert.equal(tele().fase, FASE.MENU)
  for (let i = 0; i < apps.size && tele().seleccion !== 'parchis'; i++) sesion.accion(ACCION.MENU_MOVER, { dx: 1 })
  assert.equal(tele().seleccion, 'parchis')
  sesion.accion(ACCION.MENU_OK)
  assert.equal(tele().fase, FASE.PREPARAR)
  const cpuElegida = [{ dificultad: 'dificil' }]
  sesion.accion(ACCION.ELEGIR_JUGADORES, { perfiles: [persona.id], cpu: cpuElegida })
  sesion.accion(ACCION.OPCIONES_APP, { rapido: true })
  assert.deepEqual(tele().cpu, cpuElegida)
  const { preparacion } = sesion.estadoJugador(persona.id)
  assert.deepEqual(preparacion.cpu, cpuElegida)
  assert.equal(preparacion.rapido, true)
  sesion.accion(ACCION.MENU_OK)
  assert.equal(tele().fase, FASE.EXPLICACION)
  sesion.entendido(persona.id)
  assert.equal(tele().fase, FASE.JUGANDO)
  assert.deepEqual(tele().cpu, cpuElegida)
  const inicial = tele().juego.estado
  assert.equal(inicial.reglas.rapido, true)
  assert.deepEqual(inicial.jugadores.map(({ fichas }) => fichas), [[-1, -1], [-1, -1]])
  const rival = inicial.jugadores.find(({ cpu }) => cpu).id

  const contenedor = elemento('div')
  vista = montar(contenedor, { enviar(entrada) {
    assert.equal(entrada.tipo, INPUT.VOTO)
    acciones.push(entrada.valor)
    const accion = normalizarAccion(entrada)
    assert.ok(accion)
    sesion.input(persona.id, accion, ahora)
  } })
  const [raiz] = contenedor.children
  const [, , , fichas, tirar] = raiz.children
  for (; sesion.fase === FASE.JUGANDO && ahora < 600_000; ahora += 250) {
    const jugador = sesion.estadoJugador(persona.id)
    vista.actualizar(jugador)
    assert.equal(raiz.dataset.control, 'sencillo')
    const { legales } = jugador.estado
    const opciones = jugador.mando.opciones?.map(({ valor }) => valor) ?? []
    assert.deepEqual(opciones.filter(valor => valor.startsWith('ficha-')), legales.map(indice => `ficha-${indice}`))
    const antes = acciones.length
    for (const [indice, boton] of fichas.children.entries()) {
      const numero = indice + 1
      const legal = legales.includes(indice)
      assert.equal(boton.children[0].textContent, String(numero))
      assert.equal(boton.disabled, !legal)
      assert.match(boton.atributos['aria-label'], new RegExp(`^Ficha ${numero},`))
      assert.equal(boton.children[1].textContent.includes('Puedes mover'), legal)
      assert.match(boton.atributos['aria-label'], legal ? /puedes mover$/ : /no disponible$/)
      if (!legal) boton.click()
    }
    assert.equal(fichas.children.length, 2)
    assert.equal(acciones.length, antes, 'Las fichas no legales no emiten VOTO en el mando')

    if (!tirar.hidden) {
      assert.deepEqual(opciones, ['tirar'])
      const anteriores = dados
      tirar.click()
      assert.equal(acciones.length, antes + 1)
      assert.equal(acciones.at(-1), 'tirar')
      assert.equal(dados, anteriores + 1)
    } else if (legales.length) {
      // Sale de casa cuando se ofrece; el resto son elecciones de botones reales.
      const ficha = legales.find(indice => jugador.estado.fichas[indice] === -1) ?? legales[0]
      const anteriores = movimientos.length
      fichas.children[ficha].click()
      assert.equal(acciones.length, antes + 1)
      assert.equal(acciones.at(-1), `ficha-${ficha}`)
      assert.equal(movimientos[anteriores]?.jugadorId, persona.id)
      assert.equal(movimientos[anteriores]?.ficha, ficha)
    }
    sesion.tick()
  }

  assert.equal(tele().fase, FASE.RESULTADOS)
  assert.ok(victoria, 'La app debe publicar un cruce real de meta antes de resultados')
  const ganador = victoria.jugadores[victoria.ganador]
  assert.deepEqual(ganador.fichas, [victoria.meta, victoria.meta])
  assert.deepEqual(tele().marcador.map(({ puntos }) => puntos), [100, 0])
  assert.equal(tele().marcador[0].jugadorId, ganador.id)
  const movimientosCpu = movimientos.filter(({ jugadorId }) => jugadorId === rival).length
  const elecciones = acciones.filter(valor => valor.startsWith('ficha-')).length
  assert.ok(movimientosCpu > 0)
  assert.ok(elecciones > 0)
  sesion.accion(ACCION.SIGUIENTE)
  assert.equal(tele().fase, FASE.MENU)
  t.diagnostic(`Semilla ${semilla}: ganó ${ganador.cpu ? 'CPU difícil' : 'mando'}, 100–0; ` +
    `${dados} tiradas, ${elecciones} elecciones del mando, ${movimientosCpu} movimientos CPU y vuelta al menú.`)
})
