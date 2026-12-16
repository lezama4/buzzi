import test from 'node:test'
import assert from 'node:assert/strict'
import Bingo from '../apps/bingo/server.js'
import { ACCION, FASE, INPUT, NIVEL } from '../core/compartido/eventos.js'
import { Sesion } from '../core/servidor/sesion.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'
import { cargarApps } from '../core/servidor/registro.js'

test('hay un cante breve diferente para cada una de las 90 bolas', async () => {
  const { cantes } = (await cargarApps('apps')).get('bingo')
  assert.equal(cantes.length, 90)
  assert.equal(new Set(cantes).size, 90)
  assert.ok(cantes.every(texto => texto.trim().length > 0 && texto.length < 60))
})

function partida(bolas = 30, jugadores = [{ id: 'a', nombre: 'Ana', conectado: true }], memoria = new Map(), opciones = {}) {
  let tiempo = 0
  let semilla = 19
  const { ctx, registro } = crearCtxFalso({ jugadores, opciones: { bolas, ...opciones }, ahora: () => tiempo,
    aleatorio: () => ((semilla = (semilla * 48271) % 2147483647) / 2147483647) })
  ctx.memoria = memoria
  const juego = new Bingo(ctx)
  juego.init()
  return { juego, ctx, registro, avanzar(ms) { tiempo += ms; juego.tick(tiempo) }, tiempo: () => tiempo }
}

test('cartones válidos y únicos para los tres formatos, incluso en partidas consecutivas', () => {
  for (const bolas of [30, 60, 90]) {
    const memoria = new Map()
    const jugadores = Array.from({ length: 5 }, (_, i) => ({ id: String(i), conectado: true }))
    const primera = partida(bolas, jugadores, memoria).juego
    const segunda = partida(bolas, jugadores, memoria).juego
    const cartones = [...primera.jugadores.values(), ...segunda.jugadores.values()].map(d => d.carton)
    assert.equal(new Set(cartones.map(JSON.stringify)).size, 10)
    for (const carton of cartones) {
      assert.equal(carton.length, 3)
      assert.ok(carton.every(fila => fila.length === bolas / 10))
      assert.ok(carton.every(fila => fila.filter(Number.isInteger).length === ({ 30: 3, 60: 4, 90: 5 })[bolas]))
      assert.equal(new Set(carton.flat().filter(Number.isInteger)).size, ({ 30: 9, 60: 12, 90: 15 })[bolas])
      for (let c = 0; c < bolas / 10; c++) {
        const numeros = carton.map(f => f[c]).filter(Number.isInteger)
        assert.ok(numeros.length > 0)
        if (bolas === 60) assert.equal(numeros.length, 2)
        assert.deepEqual(numeros, [...numeros].sort((a, b) => a - b))
        for (const numero of numeros) {
          const minimo = bolas === 90 ? (c === 0 ? 1 : c * 10) : c * 10 + 1
          const maximo = bolas === 90 ? (c === 8 ? 90 : c * 10 + 9) : c * 10 + 10
          assert.ok(numero >= minimo && numero <= maximo)
        }
      }
    }
  }
})

test('bolas sin repetición, marcado manual y automático y canto falso bloqueado', () => {
  const { juego, avanzar } = partida(30, [{ id: 'a', conectado: true }, { id: 'n', nivel: NIVEL.NINO, conectado: true }])
  juego.onPlayerInput('a', { tipo: INPUT.ELEGIR, valor: 'bingo' })
  assert.equal(juego.getPlayerState('a').mando.bloqueo, true)
  avanzar(4500)
  assert.equal(juego.getPlayerState('a').mando.bloqueo, false)
  const numero = juego.getPlayerState('a').mando.carton.flat().find(Number.isInteger)
  juego.onPlayerInput('a', { tipo: INPUT.ELEGIR, valor: numero })
  assert.equal(juego.getPlayerState('a').mando.marcados.includes(numero), juego.salidos.includes(numero))
  for (let i = 1; i < 30; i++) avanzar(4500)
  assert.equal(new Set(juego.salidos).size, 30)
  assert.equal(juego.getPlayerState('n').mando.marcados.length, 9)
})

test('línea y bingo se validan y suman puntos; fin no depende del canto', () => {
  const { juego, registro, avanzar } = partida()
  const datos = juego.jugadores.get('a')
  const fila = datos.carton[0]
  juego.salidos.push(...fila)
  datos.marcados = new Set(fila)
  juego.onPlayerInput('a', { tipo: INPUT.ELEGIR, valor: 'linea' })
  assert.equal(datos.aviso, '¡Línea conseguida!')
  assert.equal(registro.puntos[0].puntos, 50)
  juego.salidos = datos.carton.flat()
  datos.marcados = new Set(juego.salidos)
  juego.onPlayerInput('a', { tipo: INPUT.ELEGIR, valor: 'bingo' })
  assert.equal(registro.puntos[1].puntos, 100)
  assert.equal(juego.getHostState().juego.estado.jugadores[0].premio, '¡Cartón de oro!')
  assert.equal(registro.presentador.at(-1).tipo, 'bingo')
  avanzar(4000)
  assert.equal(registro.terminado, true)
  const otra = partida()
  for (let i = 0; i < 30; i++) otra.avanzar(4500)
  otra.avanzar(15000)
  assert.equal(otra.registro.terminado, true)
})

test('pausa congela bolas, entradas y CPU; velocidad y terminar son acciones del anfitrión', () => {
  const { juego, registro, avanzar } = partida(30, [{ id: 'cpu', cpu: true, conectado: true }])
  juego.accion(ACCION.OPCIONES_APP, { pausa: true, velocidad: 'rapida' })
  avanzar(10000)
  juego.onPlayerInput('cpu', { tipo: INPUT.ELEGIR, valor: 'bingo' })
  assert.equal(juego.salidos.length, 0)
  assert.equal(juego.turnoCpu('cpu'), null)
  assert.equal(juego.getPlayerState('cpu').mando.bloqueo, false)
  juego.accion(ACCION.OPCIONES_APP, { pausa: false })
  avanzar(2500)
  assert.equal(juego.salidos.length, 1)
  juego.accion(ACCION.TERMINAR)
  assert.equal(registro.terminado, true)
})

test('la CPU espera antes de cantar, termina la partida y avisa al faltar una bola', () => {
  const { juego, registro, avanzar } = partida(30, [{ id: 'cpu', cpu: true, conectado: true }])
  for (let i = 0; i < 30 && juego.terminarEn === null; i++) {
    avanzar(4500)
    assert.equal(juego.turnoCpu('cpu'), null)
    avanzar(1000)
    const accion = juego.turnoCpu('cpu')
    if (accion) juego.onPlayerInput('cpu', accion)
  }
  assert.ok(registro.eventosJugador.some(evento => evento.tipo === 'susurro' && evento.datos.texto === '¡Te falta una!'))
  assert.equal(juego.ganador, 'cpu')
  avanzar(4000)
  assert.equal(registro.terminado, true)
})

test('la pausa conserva el plazo tras la última bola', () => {
  const { juego, registro, avanzar } = partida()
  for (let i = 0; i < 30; i++) avanzar(4500)
  juego.accion(ACCION.OPCIONES_APP, { pausa: true })
  avanzar(30000)
  assert.equal(registro.terminado, false)
  juego.accion(ACCION.OPCIONES_APP, { pausa: false })
  avanzar(15000)
  assert.equal(registro.terminado, true)
})


test('una serie de tres partidas mantiene puntos, renueva cartones y cambia la ronda de sesión', () => {
  const { juego, ctx, registro, avanzar } = partida(30, undefined, new Map(), { partidas: 3 })
  const sesion = { fase: FASE.JUGANDO, juego, identidadRonda: null, subronda: null, numeroRonda: 0 }
  const leerRonda = () => Object.getOwnPropertyDescriptor(Sesion.prototype, 'ronda').get.call(sesion)
  const rondas = []
  const cartones = []
  for (let partidaActual = 1; partidaActual <= 3; partidaActual++) {
    rondas.push(leerRonda())
    assert.equal(juego.getHostState().juego.estado.partida, partidaActual)
    assert.equal(juego.getPlayerState('a').mando.totalPartidas, 3)
    const datos = juego.jugadores.get('a')
    cartones.push(JSON.stringify(datos.carton))
    juego.salidos = datos.carton.flat()
    datos.marcados = new Set(juego.salidos)
    juego.onPlayerInput('a', { tipo: INPUT.ELEGIR, valor: 'linea' })
    juego.onPlayerInput('a', { tipo: INPUT.ELEGIR, valor: 'bingo' })
    assert.equal(juego.getHostState().juego.estado.ganador, 'a')
    avanzar(3999)
    assert.equal(juego.ronda, partidaActual)
    avanzar(1)
    assert.equal(registro.terminado, partidaActual === 3)
  }
  assert.equal(new Set(cartones).size, 3)
  assert.deepEqual(rondas, [1, 2, 3])
  assert.equal(ctx.jugadores()[0].puntos, 450)
  assert.equal(registro.eventosHost.filter(e => e.tipo === 'confeti').length, 6)
  assert.equal(registro.eventosHost.filter(e => e.tipo === 'sonido' && e.datos.nombre === 'fanfarria').length, 6)
})

test('una partida sin canto inicia la siguiente con sorteo y estado nuevos', () => {
  const { juego, avanzar, registro } = partida(30, undefined, new Map(), { partidas: 3 })
  const primerCarton = JSON.stringify(juego.jugadores.get('a').carton)
  for (let i = 0; i < 30; i++) avanzar(4500)
  avanzar(15000)
  assert.equal(juego.ronda, 2)
  assert.equal(juego.salidos.length, 0)
  assert.notEqual(JSON.stringify(juego.jugadores.get('a').carton), primerCarton)
  assert.equal(registro.terminado, false)
})

test('cambiar velocidad durante la pausa conserva el plazo desde la reanudación', () => {
  const { juego, avanzar } = partida()
  avanzar(1000)
  juego.accion(ACCION.OPCIONES_APP, { pausa: true })
  avanzar(10000)
  juego.accion(ACCION.OPCIONES_APP, { velocidad: 'rapida' })
  avanzar(10000)
  juego.accion(ACCION.OPCIONES_APP, { pausa: false })
  avanzar(2499)
  assert.equal(juego.salidos.length, 0)
  avanzar(1)
  assert.equal(juego.salidos.length, 1)
})

test('terminar durante la celebración de una serie va directamente al podio', () => {
  const { juego, avanzar, registro } = partida(30, undefined, new Map(), { partidas: 3 })
  const datos = juego.jugadores.get('a')
  juego.salidos = datos.carton.flat()
  datos.marcados = new Set(juego.salidos)
  juego.onPlayerInput('a', { tipo: INPUT.ELEGIR, valor: 'bingo' })
  juego.accion(ACCION.TERMINAR)
  avanzar(10000)
  assert.equal(registro.terminado, true)
  assert.equal(juego.ronda, 1)
})


test('la pausa conserva los cuatro segundos de celebración de bingo', () => {
  const { juego, avanzar } = partida(30, undefined, new Map(), { partidas: 3 })
  const datos = juego.jugadores.get('a')
  juego.salidos = datos.carton.flat()
  datos.marcados = new Set(juego.salidos)
  juego.onPlayerInput('a', { tipo: INPUT.ELEGIR, valor: 'auto' })
  juego.onPlayerInput('a', { tipo: INPUT.ELEGIR, valor: 'bingo' })
  avanzar(1000)
  juego.accion(ACCION.OPCIONES_APP, { pausa: true })
  avanzar(10000)
  assert.equal(juego.ronda, 1)
  juego.accion(ACCION.OPCIONES_APP, { pausa: false })
  avanzar(2999)
  assert.equal(juego.ronda, 1)
  avanzar(1)
  assert.equal(juego.ronda, 2)
  assert.equal(juego.jugadores.get('a').automatico, true)
})
