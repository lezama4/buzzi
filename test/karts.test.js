import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { MotorCarrera } from '../apps/carreras/motor.js'
import { generarCircuito } from '../apps/karts/circuito.js'
import Karts from '../apps/karts/server.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'
import { normalizarAccion } from '../core/entrada/acciones.js'

const meta = JSON.parse(readFileSync(new URL('../apps/karts/manifest.json', import.meta.url)))
function azar(semilla) {
  return () => (semilla = semilla * 48271 % 2147483647) / 2147483647
}

function preparar({ cantidad = 2, cpu = [], sencillos = [], aleatorio = azar(23), recorrido } = {}) {
  const jugadores = Array.from({ length: cantidad }, (_, i) => ({
    id: 'm' + i, nombre: 'Perfil ' + i, avatar: '⭐', conectado: true,
    control: sencillos.includes(i) ? 'sencillo' : 'normal', cpu: cpu.includes(i), dificultad: i % 2 ? 'normal' : 'dificil',
  }))
  const premios = []
  const finales = []
  let ahora = 0
  let publicados = 0
  const juego = new Karts({
    meta, ahora: () => ahora, jugadores: () => jugadores, aleatorio, recorrido,
    actualizar() { publicados++ },
    sumarPuntos: (id, puntos) => premios.push([id, puntos]),
    terminar: resultados => finales.push(resultados),
  })
  juego.init()
  return {
    juego, jugadores, premios, finales,
    get ahora() { return ahora },
    get publicados() { return publicados },
    host: () => juego.getHostState().juego.estado,
    mando: id => juego.getPlayerState(id).mando,
    avanzar(ms, correrCpu = false) {
      ahora += ms
      juego.tick(ahora)
      if (!correrCpu) return
      for (const { id, dificultad, cpu } of jugadores) {
        const entrada = cpu && juego.turnoCpu(id, dificultad)
        if (entrada) juego.onPlayerInput(id, entrada, ahora)
      }
    },
    enviar(id, valor, t = ahora) {
      const entrada = normalizarAccion({ tipo: INPUT.VOTO, valor })
      assert.ok(entrada)
      juego.onPlayerInput(id, entrada, t)
    },
  }
}

test('el circuito es cerrado, tiene piezas/obstáculos y pasa por el historial con identidad reproducible', () => {
  const a = generarCircuito(azar(17))
  const b = generarCircuito(azar(17))
  assert.deepEqual(a, b)
  assert.notEqual(a.id, generarCircuito(azar(80)).id)
  assert.equal(a.puntos.length, a.tramos.length)
  assert.ok(a.tramos.every(tramo => tramo.largo > 25 && Number.isFinite(tramo.curva)))
  assert.ok(a.tramos.some(tramo => Math.abs(tramo.curva) > .3))
  assert.equal(a.longitud, a.tramos.at(-1).inicio + a.tramos.at(-1).largo)
  assert.deepEqual(new Set(a.elementos.map(({ tipo }) => tipo)), new Set(['caja', 'charco', 'rampa']))
  let llamados = 0
  const p = preparar({ aleatorio: azar(17), recorrido(crear) {
    llamados++
    assert.deepEqual(crear(), a)
    return b
  } })
  assert.equal(p.host().circuito, b)
  assert.equal(llamados, 1)
  assert.ok(p.juego.motor instanceof MotorCarrera)
})

test('uno o dos corren tres vueltas; el formato de dos rechaza tres y cinco sin perder el control de premios', () => {
  assert.equal(meta.jugadores_max, 2)
  for (const cantidad of [3, 5]) assert.throws(() => preparar({ cantidad }), /uno o dos participantes/)
  for (const cantidad of [1, 2]) {
    const cpu = Array.from({ length: cantidad - 1 }, (_, i) => i + 1)
    const p = preparar({ cantidad, cpu, sencillos: [0] })
    p.avanzar(2900)
    assert.ok(p.host().clasificacion.every(kart => kart.distancia === 0))
    assert.equal(p.host().etapa, 'salida')
    p.avanzar(800, true)
    assert.ok(p.host().clasificacion.every(kart => kart.distancia > 0))
    assert.equal(p.host().etapa, 'carrera')
    const vueltas = new Set([1])
    while (!p.finales.length && p.ahora < 115000) {
      p.avanzar(100, true)
      vueltas.add(p.host().clasificacion.find(({ id }) => id === 'm0').vuelta)
    }
    assert.deepEqual(vueltas, new Set([1, 2, 3]))
    assert.equal(p.finales.length, 1)
    assert.equal(p.finales[0].length, cantidad)
    assert.ok(p.host().clasificacion.every(kart => kart.llegada !== null))
    const tiempos = p.host().clasificacion.map(({ llegada }) => llegada)
    assert.deepEqual(tiempos, [...tiempos].sort((a, b) => a - b))
    assert.equal(new Set(p.premios.map(([id]) => id)).size, cantidad)
    p.avanzar(2000)
    assert.equal(p.finales.length, 1)
    assert.equal(p.premios.length, cantidad)
    assert.ok(p.publicados <= p.ahora / 100 + 1)
  }
})

test('sencillo no gira por input, normal sí, y no se publican instantáneas al pulsar', () => {
  const p = preparar({ sencillos: [1] })
  assert.equal(p.mando('m0').modo, MANDO.ESPERA)
  p.avanzar(3100)
  assert.equal(p.mando('m0').modo, MANDO.VOTAR)
  assert.deepEqual(p.mando('m0').opciones.map(({ valor }) => valor), ['izquierda', 'derecha'])
  assert.deepEqual(p.mando('m1').opciones, [])
  const apuntaba = p.juego.porId.get('m1').objetivo
  const publicaciones = p.publicados
  p.enviar('m0', 'izquierda', p.ahora + 50)
  assert.equal(p.juego.porId.get('m0').objetivo, 0)
  p.enviar('m0', 'izquierda')
  p.enviar('m0', 'derecha', p.ahora - 1)
  p.enviar('m1', 'derecha')
  assert.equal(p.juego.porId.get('m0').objetivo, 1)
  assert.equal(p.juego.porId.get('m1').objetivo, apuntaba)
  assert.equal(p.publicados, publicaciones)
  p.avanzar(500)
  assert.ok(p.host().clasificacion.find(({ id }) => id === 'm0').lateral > .9)
})

test('la caja entrega un objeto consumible y plátano, escudo, turbo y nieve afectan en servidor', () => {
  const p = preparar({ aleatorio: () => 0 })
  p.avanzar(3100)
  const a = p.juego.porId.get('m0')
  const b = p.juego.porId.get('m1')
  const caja = p.juego.circuito.elementos.find(({ tipo }) => tipo === 'caja')
  a.distancia = caja.distancia - 1
  a.velocidad = 60
  p.avanzar(100)
  assert.equal(a.objeto, 'turbo')
  assert.ok(p.mando('m0').opciones.some(({ valor }) => valor === 'objeto'))
  p.enviar('m0', 'objeto')
  assert.equal(a.objeto, null)
  assert.ok(a.turboHasta > p.juego.tiempo)
  p.enviar('m0', 'objeto')
  assert.equal(p.juego.peligros.length, 0)

  a.objeto = 'platano'
  b.objeto = 'escudo'
  b.lateral = a.lateral
  b.distancia = a.distancia - 14
  p.enviar('m1', 'objeto')
  p.enviar('m0', 'objeto')
  assert.equal(p.host().peligros[0].tipo, 'platano')
  p.avanzar(100)
  assert.equal(b.escudoHasta, 0)
  assert.equal(b.frenoHasta, 0)
  assert.equal(p.host().peligros.length, 0)

  a.objeto = 'nieve'
  b.lateral = a.lateral
  b.distancia = a.distancia + 14
  p.enviar('m0', 'objeto')
  p.avanzar(100)
  assert.ok(b.frenoHasta > p.juego.tiempo)
  assert.ok(!p.host().peligros.some(peligro => peligro.tipo === 'nieve'))
})
