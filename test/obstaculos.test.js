import test from 'node:test'
import assert from 'node:assert/strict'
import Obstaculos, { generarCircuito } from '../apps/obstaculos/server.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'

function crear({ cantidad = 4, opciones = {}, asistidos = [], controles = [], pista } = {}) {
  let hora = 0
  let semilla = 17
  const jugadores = Array.from({ length: cantidad }, (_, i) => ({ id: `j${i}`, nombre: `Jugador ${i}`,
    conectado: true, cpu: i > 0, dificultad: 'normal', control: controles[i] || 'normal', asistido: asistidos.includes(i) }))
  const { ctx, registro } = crearCtxFalso({ jugadores, opciones, ahora: () => hora,
    aleatorio: () => (semilla = semilla * 48271 % 2147483647) / 2147483647 })
  let resultados
  ctx.terminar = datos => { resultados = datos; registro.terminado = true }
  let usos = 0
  if (pista) ctx.recorrido = crearPista => { usos++; assert.equal(typeof crearPista, 'function'); return pista }
  const juego = new Obstaculos(ctx)
  juego.init()
  return { ctx, juego, jugadores, registro, ahora: () => hora, usos: () => usos, resultados: () => resultados,
    avanzar(ms) { hora += ms; juego.tick(hora) } }
}

function pistaVacia() {
  return { rondas: ['carrera', 'supervivencia', 'equipos', 'final'].map(tipo => ({ tipo, meta: 180, obstaculos: [] })) }
}

test('circuito usa azar inyectado sin fechas y recorrido de sesión', () => {
  const primero = generarCircuito(() => 0.3)
  assert.deepEqual(primero, generarCircuito(() => 0.3))
  assert.deepEqual(primero.rondas.map(r => r.tipo), ['carrera', 'supervivencia', 'equipos', 'final'])
  assert.doesNotMatch(JSON.stringify(primero), /fecha|timestamp|uuid/i)
  const p = crear({ pista: pistaVacia() })
  assert.equal(p.usos(), 1)
})

test('sencillo va a la misma velocidad base y salta con pulsador', () => {
  const p = crear({ cantidad: 2, controles: ['sencillo', 'normal'], pista: pistaVacia() })
  assert.equal(p.juego.getPlayerState('j0').mando.modo, MANDO.PULSADOR)
  p.juego.onPlayerInput('j0', { tipo: INPUT.PULSAR }, p.ahora())
  assert.ok(p.juego.jugadores[0].saltoHasta > 0)
  p.avanzar(1000)
  assert.ok(Math.abs(p.juego.jugadores[0].distancia - p.juego.jugadores[1].distancia) < 1e-8)
})

test('asistido tiene caída corta, checkpoint frecuente y esquiva puertas', () => {
  const pista = pistaVacia()
  pista.rondas[0].obstaculos = [{ distancia: 10, carril: 0, tipo: 'martillo' }, { distancia: 10, carril: 1, tipo: 'martillo' }]
  const p = crear({ cantidad: 2, asistidos: [1], pista })
  p.avanzar(1100)
  assert.equal(p.juego.jugadores[0].choques, 1)
  assert.equal(p.juego.jugadores[1].choques, 1)
  assert.ok(p.juego.jugadores[1].distancia > p.juego.jugadores[0].distancia)
  assert.ok(p.juego.jugadores[1].penalizacion < p.juego.jugadores[0].penalizacion)
  const otra = pistaVacia()
  otra.rondas[0].obstaculos = [{ distancia: 10, carril: 0, tipo: 'puerta' }]
  const protegido = crear({ cantidad: 1, asistidos: [0], pista: otra })
  protegido.avanzar(1100)
  assert.equal(protegido.juego.jugadores[0].choques, 0)
})

test('primera ronda protege al asistido si hay otra candidatura', () => {
  const p = crear({ asistidos: [0], pista: pistaVacia() })
  p.juego.jugadores.forEach((j, i) => { j.distancia = 180; j.llegada = [4000, 3000, 2000, 1000][i] })
  p.juego.cerrarRonda(4000)
  assert.equal(p.juego.jugadores[0].eliminado, false)
  assert.equal(p.juego.eliminadoId, 'j1')
  assert.equal(p.juego.fase, 'resumen')
})

test('fantasma puede activar solo una trampa por ventana y su objetivo no se repite por mensaje duplicado', () => {
  const p = crear({ pista: pistaVacia() })
  p.juego.jugadores.forEach((j, i) => { j.distancia = 180; j.llegada = (i + 1) * 1000 })
  p.juego.cerrarRonda(4000)
  p.avanzar(7100)
  assert.equal(p.juego.ronda, 2)
  const fantasma = p.juego.jugadores.find(j => j.eliminado)
  assert.equal(p.juego.getPlayerState(fantasma.jugador.id).mando.modo, MANDO.FANTASMA)
  p.juego.jugadores[0].distancia = 70
  p.juego.jugadores[1].distancia = 30
  const accion = { tipo: INPUT.SABOTAJE, valor: 'trampa' }
  p.juego.onPlayerInput(fantasma.jugador.id, accion, p.ahora())
  assert.equal(fantasma.trampas, 1)
  assert.equal(p.juego.jugadores[0].penalizacion, 0.8)
  p.juego.onPlayerInput(fantasma.jugador.id, accion, p.ahora())
  p.juego.onPlayerInput(fantasma.jugador.id, accion, p.ahora() + 5999)
  assert.equal(fantasma.trampas, 1)
  assert.equal(p.juego.getPlayerState(fantasma.jugador.id).mando.hecho, true)
})

test('equipos comparan medias, eliminan del perdedor y empates no eligen víctima', () => {
  const p = crear({ cantidad: 3, pista: pistaVacia() })
  p.juego.ronda = 3
  p.juego.pista = p.juego.circuito.rondas[2]
  p.juego.jugadores.forEach((j, i) => { j.distancia = 180; j.llegada = [1000, 4000, 3000][i] })
  p.juego.cerrarRonda(4000)
  assert.equal(p.juego.eliminadoId, 'j1')
  const q = crear({ cantidad: 3, pista: pistaVacia() })
  q.juego.jugadores.forEach(j => { j.distancia = 180; j.llegada = 3000 })
  q.juego.cerrarRonda(3000)
  assert.equal(q.juego.eliminadoId, null)
  assert.ok(q.juego.jugadores.every(j => !j.eliminado))
})

test('1 a 5 participantes con CPU completan las cuatro rondas sin bloqueo', () => {
  for (let cantidad = 1; cantidad <= 5; cantidad++) {
    const p = crear({ cantidad, pista: pistaVacia() })
    for (let ticks = 0; ticks < 1500 && !p.registro.terminado; ticks++) {
      p.avanzar(100)
      for (const jugador of p.jugadores) {
        if (p.juego.finalizada) break
        const accion = p.juego.turnoCpu(jugador.id, jugador.dificultad)
        if (accion) p.juego.onPlayerInput(jugador.id, accion, p.ahora())
      }
    }
    assert.equal(p.registro.terminado, true, `${cantidad} participantes`)
    assert.equal(p.resultados().length, cantidad)
    assert.equal(p.juego.ronda, 4)
  }
})

test('la dificultad CPU decide una sola vez por obstáculo usando el azar del contexto', () => {
  const pista = pistaVacia()
  pista.rondas[0].obstaculos = [{ distancia: 5, carril: 0, tipo: 'martillo' }]
  const p = crear({ cantidad: 1, pista })
  p.juego.jugadores[0].jugador.cpu = true
  let llamadas = 0
  p.ctx.aleatorio = () => { llamadas++; return 0.99 }
  assert.equal(p.juego.turnoCpu('j0', 'facil'), null)
  assert.equal(p.juego.turnoCpu('j0', 'facil'), null)
  assert.equal(llamadas, 1)
  const q = crear({ cantidad: 1, pista })
  q.juego.jugadores[0].jugador.cpu = true
  q.ctx.aleatorio = () => 0
  assert.deepEqual(q.juego.turnoCpu('j0', 'dificil'), { tipo: INPUT.SALTAR })
})

test('supervivencia anuncia plataformas temporizadas y saltar evita la caída', () => {
  const pista = pistaVacia()
  pista.rondas[1].plataformas = [{ distancia: 15, carril: 0, desfase: 0 }]
  const caer = crear({ cantidad: 1, pista })
  caer.juego.ronda = 1
  caer.juego.iniciarRonda()
  assert.equal(caer.juego.getHostState().juego.estado.plataformas[0].estado, 'aviso')
  caer.avanzar(800)
  assert.equal(caer.juego.getPlayerState('j0').mando.alerta, true)
  caer.avanzar(800)
  assert.equal(caer.juego.getHostState().juego.estado.plataformas[0].estado, 'caida')
  assert.equal(caer.juego.jugadores[0].choques, 1)
  caer.avanzar(1500)
  assert.equal(caer.juego.getHostState().juego.estado.plataformas[0].estado, 'firme')

  const saltar = crear({ cantidad: 1, controles: ['sencillo'], pista })
  saltar.juego.ronda = 1
  saltar.juego.iniciarRonda()
  saltar.avanzar(800)
  assert.equal(saltar.juego.getPlayerState('j0').mando.modo, MANDO.PULSADOR)
  saltar.juego.onPlayerInput('j0', { tipo: INPUT.PULSAR }, saltar.ahora())
  saltar.avanzar(800)
  assert.equal(saltar.juego.jugadores[0].choques, 0)
})

test('redistribuye activos en equipos equilibrados aunque antes pertenecieran al mismo', () => {
  const p = crear({ cantidad: 5, pista: pistaVacia() })
  p.juego.jugadores[1].eliminado = true
  p.juego.jugadores[3].eliminado = true
  assert.deepEqual(p.juego.jugadores.filter(j => !j.eliminado).map(j => j.equipo), [0, 0, 0])
  p.juego.ronda = 2
  p.juego.iniciarRonda()
  const equipos = p.juego.jugadores.filter(j => !j.eliminado).map(j => j.equipo)
  assert.deepEqual(equipos, [0, 1, 0])
  assert.ok(Math.abs(equipos.filter(e => e === 0).length - equipos.filter(e => e === 1).length) <= 1)
})

test('fantasmas independientes no apilan frenadas ni pierden confirmaciones al coincidir', () => {
  const p = crear({ cantidad: 5, pista: pistaVacia() })
  p.juego.jugadores[3].eliminado = true
  p.juego.jugadores[4].eliminado = true
  p.juego.jugadores[0].distancia = 70
  p.juego.jugadores[1].distancia = 50
  const accion = { tipo: INPUT.SABOTAJE, valor: 'trampa' }
  p.juego.onPlayerInput('j3', accion, p.ahora())
  assert.equal(p.juego.getPlayerState('j4').mando.hecho, false)
  p.juego.onPlayerInput('j4', accion, p.ahora())
  p.juego.onPlayerInput('j3', accion, p.ahora())
  const trampas = p.juego.getHostState().juego.estado.trampas
  assert.deepEqual(trampas, [{ autorId: 'j3', victimaId: 'j0' }, { autorId: 'j4', victimaId: 'j1' }])
  assert.equal(p.juego.jugadores[3].trampas, 1)
  assert.equal(p.juego.jugadores[4].trampas, 1)
  assert.equal(p.juego.jugadores[0].penalizacion, 0.8)
  assert.equal(p.juego.jugadores[1].penalizacion, 0.8)
  assert.match(p.juego.getPlayerState('j3').mando.confirmacion, /Jugador 0/)
  assert.equal(p.juego.getPlayerState('j0').mando.frenadoPor, 'Jugador 3')
})

test('si todos están frenados no se gasta la ventana de un fantasma ni se afirma un golpe', () => {
  const p = crear({ cantidad: 3, pista: pistaVacia() })
  p.juego.jugadores[2].eliminado = true
  p.juego.jugadores[0].penalizacion = p.juego.jugadores[1].penalizacion = 0.8
  p.juego.onPlayerInput('j2', { tipo: INPUT.SABOTAJE, valor: 'trampa' }, p.ahora())
  const mando = p.juego.getPlayerState('j2').mando
  assert.equal(mando.hecho, false)
  assert.match(mando.confirmacion, /ya están frenados/)
  assert.equal(p.juego.jugadores[2].trampas, 0)
  assert.deepEqual(p.juego.getHostState().juego.estado.trampas, [])
})

test('la clasificación de TV conserva las cinco plazas y los empates de la carrera', () => {
  const { juego, registro } = crear({ cantidad: 5 })
  const ver = () => juego.getHostState().juego.estado.corredores
  const salida = ver()
  assert.deepEqual(salida.map(c => c.puesto), [1, 1, 1, 1, 1])
  juego.jugadores[4].distancia = 30
  juego.jugadores[3].distancia = 30
  juego.jugadores[1].distancia = 20
  juego.jugadores[2].eliminado = true
  const actual = ver()
  assert.deepEqual(actual.map(c => c.id), salida.map(c => c.id))
  assert.deepEqual(actual.map(c => c.puesto), [4, 3, 5, 1, 1])
  assert.equal(actual[2].fantasma, true)
  assert.deepEqual(registro.puntos, [])
})
