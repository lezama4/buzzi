import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import Carriles from '../apps/carriles/server.js'
import { ACCION, FASE, INPUT } from '../core/compartido/eventos.js'
import { normalizarAccion } from '../core/entrada/acciones.js'
import { cargarApps } from '../core/servidor/registro.js'
import { Sesion } from '../core/servidor/sesion.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

const humano = { id: 'nube-sintetica', nombre: 'Nube', conectado: true, cpu: false, control: 'normal' }
const cpu = { id: 'cpu-prueba', nombre: 'Coral', conectado: true, cpu: true, control: 'normal' }
const mover = x => ({ tipo: INPUT.MOVER, x, y: 0 })
const saltar = { tipo: INPUT.SALTAR }
const moneda = (distancia, carril = 2) => ({ distancia, carril })
const obstaculo = (distancia, carril, tipo = 'tren') => ({ distancia, carril, tipo })

function desdeSemilla() {
  let semilla = 37
  return () => (semilla = (Math.imul(1664525, semilla) + 1013904223) >>> 0) / 2 ** 32
}

function preparar({ modo = 'monedas', monedas = [], obstaculos = [] } = {}) {
  let ahora = 0
  let sorteos = 0
  const azar = desdeSemilla()
  const { ctx } = crearCtxFalso({ jugadores: [humano, cpu], ahora: () => ahora, opciones: { modoCarrera: modo },
    aleatorio() { sorteos++; return azar() },
  })
  ctx.recorrido = crear => ({ ...crear(), monedas, obstaculos })
  const juego = new Carriles(ctx)
  juego.init()
  const sorteosIniciales = sorteos
  return {
    estado: id => juego.getHostState().juego.estado.corredores.find(corredor => corredor.id === id),
    decidir(dificultad = 'normal') {
      const accion = juego.turnoCpu(cpu.id, dificultad)
      assert.equal(sorteos, sorteosIniciales, 'Decidir no debe consumir azar')
      return accion
    },
    enviar(accion, id = cpu.id) { juego.onPlayerInput(id, normalizarAccion(accion), ahora) },
    avanzar(ms) {
      const hasta = ahora + ms
      while (ahora < hasta) {
        ahora = Math.min(ahora + 100, hasta)
        juego.tick(ahora)
      }
    },
  }
}

test('Monedas elige la adyacente segura más cercana, pero conserva la propia más próxima o empatada', () => {
  const accesible = preparar({ monedas: [moneda(20, 0), moneda(8)] })
  accesible.enviar(mover(1), humano.id)
  assert.deepEqual(accesible.decidir(), mover(1))
  accesible.enviar(accesible.decidir())
  accesible.avanzar(800)
  assert.equal(accesible.estado(cpu.id).monedas, 1)

  for (const propia of [7, 8]) {
    assert.equal(preparar({ monedas: [moneda(8), moneda(propia, 1)] }).decidir(), null)
  }
  assert.equal(preparar().decidir(), null)
})

test('Monedas limita el alcance a 12/22/30 metros y respeta el antirrebote real', () => {
  for (const [dificultad, alcance] of [['facil', 12], ['normal', 22], ['dificil', 30]]) {
    assert.deepEqual(preparar({ monedas: [moneda(alcance)] }).decidir(dificultad), mover(1))
    assert.equal(preparar({ monedas: [moneda(alcance + .1)] }).decidir(dificultad), null)
  }
  const p = preparar({ monedas: [moneda(9, 1)] })
  p.enviar(mover(-1))
  assert.equal(p.estado(cpu.id).carril, 0)
  assert.deepEqual(p.decidir(), mover(1))
  p.enviar(p.decidir())
  assert.equal(p.estado(cpu.id).carril, 0)
  p.avanzar(180)
  p.enviar(p.decidir())
  assert.equal(p.estado(cpu.id).carril, 1)

  const noAdyacente = preparar({ monedas: [moneda(8)] })
  noAdyacente.enviar(mover(-1))
  assert.equal(noAdyacente.decidir(), null)
})

test('no persigue monedas con obstáculo antes, encima o inmediatamente después durante el bloqueo', () => {
  for (const distancia of [6, 8]) {
    assert.equal(preparar({ monedas: [moneda(8)], obstaculos: [obstaculo(distancia, 2)] }).decidir(), null)
  }
  const monedas = [moneda(1.2)]
  assert.equal(preparar({ monedas, obstaculos: [obstaculo(2, 2)] }).decidir(), null)
  assert.deepEqual(preparar({ monedas, obstaculos: [obstaculo(3, 2)] }).decidir(), mover(1))
})

test('con 100 ms restantes rechaza una moneda a 10 m, pero acepta y recoge una alcanzable', () => {
  const medida = preparar()
  medida.avanzar(109_900)
  const { distancia } = medida.estado(cpu.id)
  const lejos = preparar({ monedas: [moneda(distancia + 10)] })
  lejos.avanzar(109_900)
  assert.notDeepEqual(lejos.decidir(), mover(1))

  const cerca = preparar({ monedas: [moneda(distancia + .2)] })
  cerca.avanzar(109_900)
  assert.deepEqual(cerca.decidir(), mover(1))
  cerca.enviar(cerca.decidir())
  cerca.avanzar(100)
  assert.equal(cerca.estado(cpu.id).monedas, 1)
})

test('evita perseguir el tramo ocupado por otro corredor, sin quitarle a nadie la moneda', () => {
  const monedas = [moneda(8, 0)]
  const p = preparar({ monedas, obstaculos: [obstaculo(.4, 1)] })
  assert.equal(preparar({ monedas }).decidir(), null, 'Otro corredor a la misma altura')
  p.avanzar(250)
  assert.ok(p.estado(humano.id).distancia > p.estado(cpu.id).distancia)
  assert.ok(p.estado(humano.id).distancia < monedas[0].distancia)
  assert.equal(p.decidir(), null, 'Otro corredor entre la CPU y la moneda')

  p.avanzar(500)
  assert.equal(p.estado(humano.id).monedas, 1)
  assert.ok(p.estado(cpu.id).distancia < monedas[0].distancia)
  assert.deepEqual(p.decidir(), mover(-1))
  p.enviar(p.decidir())
  p.avanzar(1900)
  assert.equal(p.estado(cpu.id).monedas, 1, 'La moneda sigue disponible para ambos')
  assert.equal(p.estado(cpu.id).choques, 1, 'El único choque fue con el obstáculo inicial')
})

test('la esquiva y el salto mantienen prioridad y Meta no persigue monedas', () => {
  const monedas = [moneda(4)]
  for (const modo of ['monedas', 'meta']) {
    assert.deepEqual(preparar({ modo, monedas, obstaculos: [obstaculo(8, 1, 'valla')] }).decidir(), saltar)
    assert.deepEqual(preparar({ modo, monedas, obstaculos: [obstaculo(10, 1)] }).decidir(), mover(-1))
    const bloqueada = [obstaculo(10, 0), obstaculo(10, 1), obstaculo(10, 2)]
    assert.equal(preparar({ modo, monedas, obstaculos: bloqueada }).decidir(), null)
  }
  assert.equal(preparar({ modo: 'meta', monedas }).decidir(), null)
})

test('una visita Monedas de un humano y una CPU llega a resultados y regresa al menú', async t => {
  const dirDatos = mkdtempSync(join(tmpdir(), 'buzzi-carriles-cpu-'))
  const datosPrevios = process.env.BUZZI_DATOS
  process.env.BUZZI_DATOS = dirDatos
  let sesion
  t.after(() => {
    try { sesion?.cerrar() } finally {
      if (datosPrevios === undefined) delete process.env.BUZZI_DATOS
      else process.env.BUZZI_DATOS = datosPrevios
      rmSync(dirDatos, { recursive: true, force: true })
    }
  })
  const apps = await cargarApps(fileURLToPath(new URL('../apps', import.meta.url)))
  const sala = { jugadores: [{ ...humano }], anfitrionId: humano.id, dispositivos: new Map([[humano.id, {}]]), puntosNoche: {} }
  let ahora = 0
  sesion = new Sesion({ sala, apps, registro: new Map(), dirDatos, ahora: () => ahora, aleatorio: desdeSemilla() })
  const tele = () => sesion.estadoHost()
  sesion.accion(ACCION.EMPEZAR)
  assert.equal(tele().fase, FASE.MENU)
  for (let i = 0; i < apps.size && tele().seleccion !== 'carriles'; i++) sesion.accion(ACCION.MENU_MOVER, { dx: 1 })
  assert.equal(tele().seleccion, 'carriles')
  sesion.accion(ACCION.MENU_OK)
  sesion.accion(ACCION.OPCIONES_APP, { modoCarrera: 'monedas' })
  sesion.accion(ACCION.MENU_OK)
  assert.equal(tele().fase, FASE.EXPLICACION)
  sesion.entendido(humano.id)
  assert.equal(tele().juego.estado.modo, 'monedas')
  assert.deepEqual(tele().cpu, [{ dificultad: 'normal' }])
  const rival = tele().jugadores.find(jugador => jugador.cpu).id
  sesion.input(humano.id, normalizarAccion(mover(1)), ahora)
  while (ahora <= 110_000 && sesion.fase === FASE.JUGANDO) {
    ahora += 100
    sesion.tick()
  }
  assert.equal(ahora, 110_000)
  assert.equal(tele().fase, FASE.RESULTADOS)
  assert.equal(tele().marcador.length, 2)
  assert.ok(tele().marcador.find(({ jugadorId }) => jugadorId === rival).monedas > 0)
  sesion.accion(ACCION.SIGUIENTE)
  assert.equal(tele().fase, FASE.MENU)
})
