import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import Barracas from '../apps/barracas/server.js'
import { montar as montarTele } from '../apps/barracas/host.js'
import { ACCION, FASE, INPUT, MANDO } from '../core/compartido/eventos.js'
import { normalizarAccion } from '../core/entrada/acciones.js'
import { cargarApps } from '../core/servidor/registro.js'
import { Sesion } from '../core/servidor/sesion.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

const jugadores = ['Nube', 'Coral', 'Luna'].map(nombre => ({
  id: `sintetico-${nombre.toLowerCase()}`, nombre, conectado: true, cpu: false, control: 'normal',
}))
const [nube, coral, luna] = jugadores.map(({ id }) => id)
const aviso = 'Sin victoria: nadie llegó a la meta'
const voto = valor => ({ tipo: INPUT.VOTO, valor })

function tirar(enviar, hoyo, id) {
  enviar(id, { tipo: INPUT.APUNTAR, x: (hoyo.x + 1) / 2, y: .5 })
  enviar(id, { tipo: INPUT.LANZAR, intensidad: hoyo.fuerza })
}

function visita() {
  let ahora = 0
  const { ctx } = crearCtxFalso({ jugadores, ahora: () => ahora, aleatorio: () => .5 })
  const app = new Barracas(ctx)
  app.init()
  app.onPlayerInput(nube, voto('camellos'), ahora)
  const tele = () => app.getHostState().juego.estado
  const hoyo = tele().disposicion.agujeros.find(({ valor }) => valor === 3)
  return {
    tele, mando: id => app.getPlayerState(id).mando,
    lanzar(id, t) {
      ahora = t
      tirar((jugador, accion) => app.onPlayerInput(jugador, accion, ahora), hoyo, id)
    },
    tick(t) { ahora = t; app.tick(t) },
  }
}

function fila(jugadorId, tickets, puesto, victoriaCarrera = false) {
  return { jugadorId, tickets, puntos: tickets, puesto, victoriaCarrera }
}

test('sin llegada: cero, un líder 3–0 y un empate por avance dejan los tickets sin vencedores', () => {
  for (const [lanzan, esperado] of [
    [[], [fila(nube, 0, 1), fila(coral, 0, 1), fila(luna, 0, 1)]],
    [[nube], [fila(nube, 2, 1), fila(coral, 0, 2), fila(luna, 0, 2)]],
    [[nube, coral], [fila(nube, 2, 1), fila(coral, 2, 1), fila(luna, 0, 3)]],
  ]) {
    const p = visita()
    lanzan.forEach(id => p.lanzar(id, 0))
    p.tick(89_999)
    assert.equal(p.tele().etapa, 'camellos')
    p.tick(90_000)
    assert.equal(p.tele().etapa, 'tickets')
    assert.deepEqual(p.tele().ganadores, [])
    assert.deepEqual(p.tele().tickets, esperado)
    assert.equal(p.mando(nube).texto, aviso)
    assert.equal(p.mando(coral).texto, aviso)
    assert.equal(p.mando(nube).modo, MANDO.VOTAR)
    assert.deepEqual(p.mando(nube).opciones.map(({ valor }) => valor), ['terminar'])
    assert.equal(p.mando(coral).modo, MANDO.ESPERA)
  }
})

test('la bola que cruza a 90 000 ms gana; a 90 001 ms queda fuera aunque se lea más tarde', () => {
  for (const [lanzamiento, esperado] of [
    [89_360, fila(nube, 20, 1, true)],
    [89_361, fila(nube, 14, 1)],
  ]) {
    const p = visita()
    for (let i = 0; i < 9; i++) p.lanzar(nube, i * 850)
    p.lanzar(nube, lanzamiento)
    p.tick(89_999)
    assert.equal(p.tele().jugadores[0].pasos, 27)
    assert.equal(p.tele().jugadores[0].rodando, true)
    p.tick(lanzamiento + 640)
    assert.equal(p.tele().etapa, 'tickets')
    assert.deepEqual(p.tele().ganadores, esperado.victoriaCarrera ? [nube] : [])
    assert.deepEqual(p.tele().tickets, [esperado, fila(coral, 0, 2), fila(luna, 0, 2)])
  }
})

test('dos llegadas simultáneas ganan; un cruce posterior no suma ni desplaza a los primeros', () => {
  const p = visita()
  for (let i = 0; i < 9; i++) for (const id of [nube, coral, luna]) p.lanzar(id, i * 850)
  p.lanzar(nube, 8_000)
  p.lanzar(coral, 8_000)
  p.lanzar(luna, 8_001)
  p.tick(8_641)
  assert.deepEqual(p.tele().ganadores, [nube, coral])
  assert.deepEqual(p.tele().tickets, [fila(nube, 20, 1, true), fila(coral, 20, 1, true), fila(luna, 14, 3)])
})

function elemento() {
  return {
    hijos: [], append(...hijos) { this.hijos.push(...hijos) },
    replaceChildren(...hijos) { this.hijos = hijos }, addEventListener() {},
  }
}

function textoVisible(pieza) {
  return [pieza.textContent ?? '', ...pieza.hijos.map(textoVisible)].join(' ')
}

for (const llega of [false, true]) {
  test(`Sesion completa Camellos ${llega ? 'con llegada' : '3–0 sin llegada'}, anuncia lo debido y vuelve al menú`, async t => {
    const dirDatos = mkdtempSync(join(tmpdir(), 'buzzi-camellos-meta-'))
    const datosPrevios = process.env.BUZZI_DATOS
    process.env.BUZZI_DATOS = dirDatos
    let sesion
    const documento = globalThis.document
    t.after(() => {
      try { sesion?.cerrar() } finally {
        globalThis.document = documento
        if (datosPrevios === undefined) delete process.env.BUZZI_DATOS
        else process.env.BUZZI_DATOS = datosPrevios
        rmSync(dirDatos, { recursive: true, force: true })
      }
    })
    const apps = await cargarApps('apps')
    const sala = { jugadores: structuredClone(jugadores.slice(0, 2)), anfitrionId: nube,
      dispositivos: new Map([[nube, {}], [coral, {}]]), puntosNoche: {} }
    let ahora = 0
    sesion = new Sesion({ sala, apps, registro: new Map(), dirDatos, ahora: () => ahora, aleatorio: () => .5 })
    const anuncios = t.mock.method(sesion.presentador, 'decir')
    const host = () => sesion.estadoHost()
    const enviar = (id, dato) => {
      const entrada = normalizarAccion(dato)
      assert.ok(entrada)
      sesion.input(id, entrada, ahora)
    }
    sesion.accion(ACCION.EMPEZAR)
    assert.equal(host().fase, FASE.MENU)
    for (let i = 0; i < apps.size && host().seleccion !== 'barracas'; i++) sesion.accion(ACCION.MENU_MOVER, { dx: 1 })
    assert.equal(host().seleccion, 'barracas')
    sesion.accion(ACCION.MENU_OK)
    sesion.accion(ACCION.MENU_OK)
    assert.equal(host().fase, FASE.EXPLICACION)
    sesion.entendido(nube)
    sesion.entendido(coral)
    assert.equal(host().fase, FASE.JUGANDO)
    enviar(nube, voto('camellos'))
    const carrera = host().juego.estado
    assert.equal(carrera.etapa, 'camellos')
    assert.notEqual(host().carreraSinVictoria, true)
    const hoyo = carrera.disposicion.agujeros.find(({ valor }) => valor === 3)
    for (let i = 0; i < (llega ? 10 : 1); i++) {
      ahora = i * 850
      tirar(enviar, hoyo, nube)
    }
    ahora = llega ? 9 * 850 + 640 : 90_000
    sesion.tick()
    const clasificacion = [fila(nube, llega ? 20 : 2, 1, llega), fila(coral, 0, 2)]
    const cierre = host()
    assert.equal(cierre.juego.estado.etapa, 'tickets')
    assert.deepEqual(cierre.juego.estado.tickets, clasificacion)
    assert.equal(cierre.carreraSinVictoria === true, !llega)

    globalThis.document = { createElement: elemento }
    const raiz = elemento()
    const tele = montarTele(raiz, {})
    tele.actualizar(cierre.juego.estado)
    assert.match(textoVisible(raiz), /Clasificación por tickets/)
    assert.equal(textoVisible(raiz).includes(aviso), !llega)
    assert.equal(textoVisible(raiz).includes('Victoria en carrera'), llega)
    tele.desmontar()

    anuncios.mock.resetCalls()
    ahora += 7_000
    sesion.tick()
    assert.equal(host().juego.estado.etapa, 'feria')
    sesion.input(nube, voto('terminar'), ahora)
    assert.equal(host().fase, FASE.RESULTADOS)
    assert.deepEqual(host().marcador, clasificacion)
    assert.equal(host().carreraSinVictoria === true, !llega)
    assert.deepEqual(anuncios.mock.calls.map(({ arguments: [tipo] }) => tipo).filter(tipo => tipo !== 'feria'), llega ? ['podio', 'final'] : ['final'])
    if (llega) assert.equal(anuncios.mock.calls.find(({ arguments: [tipo] }) => tipo === 'podio').arguments[1].jugadorId, nube)
    sesion.accion(ACCION.SIGUIENTE)
    assert.equal(host().fase, FASE.MENU)
    assert.notEqual(host().carreraSinVictoria, true)
  })
}
