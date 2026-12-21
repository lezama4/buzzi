import test from 'node:test'
import assert from 'node:assert/strict'
import Bingo from '../apps/bingo/server.js'
import { ACCION, FASE, INPUT, NIVEL } from '../core/compartido/eventos.js'
import { Sesion } from '../core/servidor/sesion.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'
import { cargarApps } from '../core/servidor/registro.js'
import { validarCantes } from '../scripts/validar.js'
import { nombreDelNumero, rimaCon } from './ayudas/rima.js'

test('cada bola tiene al menos tres cantes breves, sin repetir, y dos o más riman con el número', async () => {
  const { cantes } = (await cargarApps('apps')).get('bingo')
  assert.equal(cantes.length, 90)
  assert.deepEqual(validarCantes(cantes), [])
  cantes.forEach((textos, indice) => {
    const numero = indice + 1
    const riman = textos.filter(texto => rimaCon(numero, texto))
    // El resto son cantes de toda la vida o de la forma del número («la niña bonita», «los dos patitos»).
    assert.ok(riman.length >= 2, `${numero} (${nombreDelNumero(numero)}): ${textos.join(' | ')}`)
  })
  assert.ok(cantes[14].includes('¡La niña bonita!') && cantes[21].includes('¡Los dos patitos!'))
})

test('el validador de cantes rechaza bolas con pocos cantes, repetidos o demasiado largos', () => {
  const buenos = Array.from({ length: 90 }, (_, i) => [`a${i}`, `b${i}`, `c${i}`])
  assert.deepEqual(validarCantes(buenos), [])
  assert.equal(validarCantes(buenos.slice(1)).length, 1)
  assert.equal(validarCantes(buenos.with(3, ['solo', 'dos'])).length, 1)
  assert.equal(validarCantes(buenos.with(3, ['a0', 'x', 'y'])).length, 1)
  assert.equal(validarCantes(buenos.with(3, ['x'.repeat(60), 'x', 'y'])).length, 1)
})

function partida(bolas = 30, jugadores = [{ id: 'a', nombre: 'Ana', conectado: true }], memoria = new Map(), opciones = {}) {
  let tiempo = 0
  let semilla = 19
  const { ctx, registro } = crearCtxFalso({ jugadores, opciones: { bolas, ...opciones }, ahora: () => tiempo,
    aleatorio: () => ((semilla = (semilla * 48271) % 2147483647) / 2147483647) })
  ctx.memoria = memoria
  // Por defecto el presentador descarta los comentarios (devuelve false): así el bombo no se retiene
  // y cada bola sale a su intervalo. `opciones.comenta` prueba el respiro de los comentarios.
  const apuntar = ctx.presentador
  ctx.presentador = (tipo, datos) => {
    apuntar(tipo, datos)
    return tipo === 'numero' ? undefined : Boolean(opciones.comenta)
  }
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
  avanzar(6500)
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
  avanzar(6500)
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
    avanzar(6499)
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


test('la pausa conserva el tiempo de celebración del bingo', () => {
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
  avanzar(5499)
  assert.equal(juego.ronda, 1)
  avanzar(1)
  assert.equal(juego.ronda, 2)
  assert.equal(juego.jugadores.get('a').automatico, true)
})

test('el presentador recibe los comentarios del bingo: falta una, nadie la lleva, calmas, mejor y peor, y cante falso', () => {
  const jugadores = ['a', 'b', 'c'].map(id => ({ id, nombre: id.toUpperCase(), conectado: true, nivel: NIVEL.NINO }))
  const { juego, registro, avanzar } = partida(30, jugadores)
  for (let i = 0; i < 30; i++) avanzar(4500)
  const tipos = registro.presentador.map(({ tipo }) => tipo)
  const bolas = registro.presentador.filter(({ tipo }) => tipo === 'numero')
  assert.equal(bolas.length, 30)
  // Cada bola avisa de cuánto falta para la siguiente; la última, del plazo para cantar.
  assert.ok(bolas.slice(0, 29).every(({ opciones }) => opciones.datos.siguiente === 4500))
  assert.equal(bolas[29].opciones.datos.siguiente, 15000)
  for (const tipo of ['bingo-falta-una', 'bingo-calma', 'bingo-va-perdiendo']) {
    assert.ok(tipos.includes(tipo), `falta ${tipo}: ${[...new Set(tipos)]}`)
  }
  const falta = registro.presentador.find(({ tipo }) => tipo === 'bingo-falta-una').opciones
  assert.equal(falta.datos.faltan, 1)
  assert.equal(falta.datos.llevados, 8)
  // Bola 8 con «a» por delante: toca hablar de quien va mejor, con los datos de su cartón.
  const otra = partida(30, jugadores)
  const cartonA = otra.juego.jugadores.get('a').carton.flat()
  otra.juego.salidos = cartonA.slice(0, 8)
  for (const datos of otra.juego.jugadores.values()) datos.racha = 0
  otra.juego.comentar(cartonA[7], 1, undefined)
  const mejor = otra.registro.presentador.at(-1)
  assert.equal(mejor.tipo, 'bingo-va-ganando')
  assert.deepEqual(mejor.opciones, { jugadorId: 'a', prioridad: 'baja', datos: { bolas: 8, llevados: 8, faltan: 1, ronda: 8, rondas: 30, unidad: 'bola' } })
  // Nadie la lleva: se comenta con el número de la bola.
  const libre = registro.presentador.find(({ tipo }) => tipo === 'sin-marca')
  if (libre) assert.ok(Number.isInteger(libre.opciones.datos.numero))
  juego.onPlayerInput('a', { tipo: INPUT.ELEGIR, valor: 'linea' })
  juego.jugadores.get('b').marcados.clear()
  juego.jugadores.get('b').bloqueoHasta = 0
  juego.onPlayerInput('b', { tipo: INPUT.ELEGIR, valor: 'bingo' })
  assert.deepEqual(registro.presentador.slice(-2).map(({ tipo, opciones }) => [tipo, opciones.jugadorId]),
    [['linea', 'a'], ['bingo-falso', 'b']])
  // El cante falso lleva la cuenta de la noche para que el presentador pueda decir «segunda vez…».
  assert.equal(registro.presentador.at(-1).opciones.datos.numero, 1)
  juego.jugadores.get('b').bloqueoHasta = 0
  juego.onPlayerInput('b', { tipo: INPUT.ELEGIR, valor: 'linea' })
  assert.deepEqual(registro.presentador.at(-1).opciones, { jugadorId: 'b', datos: { numero: 2 } })
})

test('un comentario retiene el bombo para que se lea y se oiga entero; en rápida y si se descarta, no', () => {
  const jugadores = ['a', 'b'].map(id => ({ id, nombre: id.toUpperCase(), conectado: true, nivel: NIVEL.NINO }))
  const { juego, registro, avanzar, tiempo } = partida(30, jugadores, new Map(), { comenta: true })
  const bolas = () => juego.salidos.length
  // Se fuerza una línea para «a»: su comentario llega 1 s después de una bola.
  avanzar(4500)
  assert.equal(juego.getHostState().juego.estado.respiro, false)
  const datos = juego.jugadores.get('a')
  juego.salidos.push(...datos.carton[0])
  for (const numero of datos.carton[0]) datos.marcados.add(numero)
  avanzar(1000)
  juego.onPlayerInput('a', { tipo: INPUT.ELEGIR, valor: 'linea' })
  assert.equal(registro.presentador.at(-1).tipo, 'linea')
  assert.equal(juego.getHostState().juego.estado.respiro, true)
  // La bola tocaba a los 9000 ms; ahora espera al cante (hasta los 7000) y al comentario (4,5 s más).
  const antes = bolas()
  avanzar(11499 - tiempo())
  assert.equal(bolas(), antes)
  avanzar(1)
  assert.equal(bolas(), antes + 1)
  // Dos comentarios seguidos se ponen en fila: cada uno tiene su turno.
  const base = tiempo()
  juego.ultimaBola = base
  juego.comentadoHasta = 0
  juego.proxima = base + 4500
  juego.decir('bingo-calma', {})
  assert.equal(juego.proxima, base + 7000)
  juego.decir('bingo-calma', {})
  assert.equal(juego.proxima, base + 11500)
  // Con el cante ya terminado, el comentario empieza en el acto: solo se espera su turno.
  juego.ultimaBola = base - 4000
  juego.comentadoHasta = 0
  juego.proxima = base + 500
  juego.decir('linea', { jugadorId: 'a' })
  assert.equal(juego.proxima, base + 4500)
  // Solo el primer cante falso de cada jugador retiene el bombo.
  juego.proxima = base + 100
  juego.comentadoHasta = 0
  juego.onPlayerInput('b', { tipo: INPUT.ELEGIR, valor: 'bingo' })
  assert.equal(juego.proxima, base + 4500)
  juego.jugadores.get('b').bloqueoHasta = 0
  juego.proxima = base + 100
  juego.onPlayerInput('b', { tipo: INPUT.ELEGIR, valor: 'bingo' })
  assert.equal(juego.proxima, base + 100)
  assert.equal(juego.jugadores.get('b').cantosFalsos, 2)
  // En rápida no se espera a nadie.
  const rapida = partida(30, jugadores, new Map(), { comenta: true })
  rapida.juego.accion(ACCION.OPCIONES_APP, { velocidad: 'rapida' })
  const prevista = rapida.juego.proxima
  rapida.juego.decir('linea', { jugadorId: 'a' })
  assert.equal(rapida.juego.proxima, prevista)
  assert.equal(rapida.juego.respiro, false)
  // Un comentario descartado por el presentador tampoco retiene el bombo.
  const callado = partida(30, jugadores)
  const sinCambio = callado.juego.proxima
  callado.juego.decir('bingo-calma', {})
  assert.equal(callado.juego.proxima, sinCambio)
})

test('al cantar bingo en la última partida se dan los premios de broma y la celebración se alarga para oírlos', () => {
  const jugadores = ['a', 'b', 'c', 'd'].map(id => ({ id, nombre: id.toUpperCase(), conectado: true }))
  const { juego, registro, avanzar } = partida(30, jugadores)
  const de = id => juego.jugadores.get(id)
  // «a» gana; «b» ha cantado en falso; «c» lleva 2 números y «d» ninguno.
  juego.salidos = [...de('a').carton.flat(), ...de('c').carton.flat().filter(n => !de('d').carton.flat().includes(n)).slice(0, 2)]
  juego.salidos = juego.salidos.filter(n => !de('d').carton.flat().includes(n) || de('a').carton.flat().includes(n))
  de('a').marcados = new Set(de('a').carton.flat())
  de('b').cantosFalsos = 2
  const llevaC = juego.llevados(de('c'))
  const llevaD = juego.llevados(de('d'))
  juego.onPlayerInput('a', { tipo: INPUT.ELEGIR, valor: 'bingo' })
  const dichos = registro.presentador.map(({ tipo, opciones }) => [tipo, opciones.jugadorId ?? opciones.datos?.nombre])
  const esperados = [['bingo', 'a'], ['bingo-premio-falso', 'B']]
  if (llevaC > llevaD) esperados.push(['bingo-premio-gafe', 'D'], ['bingo-premio-numeros', 'C'])
  else if (llevaD > llevaC) esperados.push(['bingo-premio-gafe', 'C'], ['bingo-premio-numeros', 'D'])
  assert.deepEqual(dichos, esperados)
  assert.equal(esperados.length, 4, 'el montaje debe dejar a «c» y «d» con distinto número de aciertos')
  const premios = Object.fromEntries(juego.getHostState().juego.estado.jugadores.map(j => [j.id, j.premio]))
  assert.equal(premios.a, '¡Cartón de oro!')
  assert.equal(premios.b, '¡Voz de ensayo!')
  assert.deepEqual([premios.c, premios.d].sort(), ['¡Imán de bolas!', '¡Paciencia de campeón!'])
  avanzar(6500 + 3 * 5000 - 1)
  assert.equal(registro.terminado, false)
  avanzar(1)
  assert.equal(registro.terminado, true)
})

test('entre partidas de una serie no hay ceremonia de premios: la siguiente empieza tras la celebración', () => {
  const jugadores = ['a', 'b'].map(id => ({ id, nombre: id, conectado: true }))
  const { juego, registro, avanzar } = partida(30, jugadores, new Map(), { partidas: 3 })
  juego.salidos = juego.jugadores.get('a').carton.flat()
  juego.jugadores.get('a').marcados = new Set(juego.salidos)
  juego.onPlayerInput('a', { tipo: INPUT.ELEGIR, valor: 'bingo' })
  assert.deepEqual(registro.presentador.map(({ tipo }) => tipo), ['bingo'])
  avanzar(6499)
  assert.equal(juego.ronda, 1)
  avanzar(1)
  assert.equal(juego.ronda, 2)
})
