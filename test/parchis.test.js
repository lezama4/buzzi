import test from 'node:test'
import assert from 'node:assert/strict'
import Parchis from '../apps/parchis/server.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

function crear({ cantidad = 2, opciones = {}, dados = [5] } = {}) {
  let hora = 0
  let indice = 0
  const jugadores = Array.from({ length: cantidad }, (_, i) => ({
    id: 'perfil-' + i, nombre: 'Nombre privado ' + i, avatar: '⭐', conectado: true,
    cpu: i > 0, dificultad: 'normal', puntos: 0,
  }))
  const { ctx, registro } = crearCtxFalso({ jugadores, opciones, ahora: () => hora,
    aleatorio: () => ((dados[Math.min(indice++, dados.length - 1)] - 0.5) / 6) })
  const juego = new Parchis(ctx)
  juego.init()
  return { juego, ctx, registro, ahora: () => hora, avanzar(ms) { hora += ms; juego.tick(hora) } }
}

test('salida con cinco, movimiento único automático y turno siguiente', () => {
  const { juego } = crear()
  juego.fichas[0] = [-1, juego.meta, juego.meta, juego.meta]
  assert.equal(juego.getPlayerState('perfil-0').mando.modo, MANDO.VOTAR)
  juego.tirar()
  assert.equal(juego.fichas[0][0], 0)
  assert.equal(juego.turno, 1)
})

test('seis repite; tres seises devuelven a casa la última ficha y cambian ronda', () => {
  const { juego } = crear({ dados: [6, 6, 6] })
  juego.fichas[0] = [1, juego.meta, juego.meta, juego.meta]
  const anterior = juego.ronda
  juego.tirar()
  assert.equal(juego.fichas[0][0], 7)
  assert.equal(juego.turno, 0)
  assert.ok(juego.ronda > anterior)
  const trasPrimero = juego.ronda
  juego.tirar()
  assert.equal(juego.fichas[0][0], 13)
  assert.ok(juego.ronda > trasPrimero)
  juego.tirar()
  assert.equal(juego.fichas[0][0], -1)
  assert.equal(juego.turno, 1)
})

test('seis puede contar siete solo cuando todas están fuera de casa', () => {
  const { juego } = crear({ opciones: { seisComoSiete: true }, dados: [6] })
  juego.fichas[0] = [2, juego.meta, juego.meta, juego.meta]
  juego.tirar()
  assert.equal(juego.fichas[0][0], 9)
  const otra = crear({ opciones: { seisComoSiete: true }, dados: [6] }).juego
  otra.fichas[0] = [2, -1, otra.meta, otra.meta]
  otra.tirar()
  assert.equal(otra.fichas[0][0], 8)
})

test('captura da veinte; segura protege y barrera impide pasar', () => {
  const p = crear()
  const { juego } = p
  juego.fichas[0] = [18, 30, -1, -1]
  juego.fichas[1] = [3, -1, -1, -1]
  juego.fase = 'elegir'
  juego.dado = 2
  juego.onPlayerInput('perfil-0', { tipo: INPUT.VOTO, valor: 'ficha-0' }, p.ahora())
  assert.equal(juego.fichas[1][0], -1)
  assert.equal(juego.bono, 20)
  assert.equal(juego.fase, 'elegir')
  const segura = crear().juego
  segura.fichas[0] = [6, -1, -1, -1]
  segura.fichas[1] = [58, -1, -1, -1]
  segura.fase = 'elegir'
  segura.dado = 1
  segura.mover(0, 1)
  assert.equal(segura.fichas[1][0], 58)
  const barrera = crear().juego
  barrera.fichas[0] = [18, -1, -1, -1]
  barrera.fichas[1] = [3, 3, -1, -1]
  assert.equal(barrera.destino(0, 0, 4), null)
  barrera.reglas.barreras = false
  assert.equal(barrera.destino(0, 0, 4), 22)
})

test('meta exacta concede diez y la victoria ordena al ganador primero', () => {
  const p = crear()
  const { juego } = p
  juego.fichas[0] = [juego.meta - 2, 20, -1, -1]
  juego.fase = 'elegir'
  juego.dado = 2
  juego.onPlayerInput('perfil-0', { tipo: INPUT.VOTO, valor: 'ficha-0' }, p.ahora())
  assert.equal(juego.fichas[0][0], juego.meta)
  assert.equal(juego.fichas[0][1], 30)
  assert.equal(juego.turno, 1)
  juego.fichas[1] = [juego.meta - 1, juego.meta, juego.meta, juego.meta]
  juego.fase = 'elegir'
  juego.dado = 1
  juego.onPlayerInput('perfil-1', { tipo: INPUT.VOTO, valor: 'ficha-0' }, p.ahora())
  assert.equal(juego.finalizada, true)
  assert.equal(juego.resultados()[0].jugadorId, 'perfil-1')
  // La tele enseña la última ficha y al ganador antes de pasar a los resultados.
  assert.equal(p.registro.terminado, false)
  assert.equal(juego.getPlayerState('perfil-1').mando.modo, 'espera')
  p.avanzar(3900)
  assert.equal(p.registro.terminado, false)
  p.avanzar(100)
  assert.equal(p.registro.terminado, true)
})

test('serialización no expone perfiles y restaura reglas, turno, reloj y fichas', () => {
  const p = crear({ opciones: { rapido: true, seisComoSiete: true, barreras: false } })
  p.juego.fichas[0][0] = 4
  p.juego.fase = 'elegir'
  p.juego.dado = 3
  p.juego.ronda = 7
  p.avanzar(2500)
  const guardado = p.juego.serializar()
  const cadena = JSON.stringify(guardado)
  assert.doesNotMatch(cadena, /perfil-|Nombre privado|avatar/)
  const nueva = new Parchis(p.ctx)
  assert.equal(nueva.restaurar(JSON.parse(cadena)), true)
  assert.deepEqual(nueva.serializar(), guardado)
  const mala = { ...guardado, fichas: [[999, -1], [-1, -1]] }
  assert.equal(nueva.restaurar(mala), false)
  assert.deepEqual(nueva.serializar(), guardado)
  const otrasReglas = crear({ opciones: { rapido: false } })
  assert.equal(new Parchis(otrasReglas.ctx).restaurar(guardado), false)
})

test('tableros de cuatro y seis colores y modo rápido para uno a cinco', () => {
  for (let cantidad = 1; cantidad <= 5; cantidad++) {
    const { juego } = crear({ cantidad, opciones: { rapido: true } })
    assert.equal(juego.fichas.length, cantidad)
    assert.ok(juego.fichas.every(fichas => fichas.length === 2))
    assert.equal(juego.colores, cantidad === 5 ? 6 : 4)
    assert.equal(juego.anillo, cantidad === 5 ? 102 : 68)
    assert.equal(juego.getHostState().juego.estado.jugadores.length, cantidad)
  }
})

test('turno caduca y CPU usa acciones válidas sin intervención', () => {
  const p = crear({ dados: [5, 5] })
  p.juego.fichas[0] = [-1, p.juego.meta, p.juego.meta, p.juego.meta]
  p.avanzar(20000)
  assert.equal(p.juego.turno, 1)
  p.avanzar(700)
  assert.equal(p.juego.turnoCpu('perfil-1', 'normal'), null, 'la CPU deja ver de quién es el turno')
  p.avanzar(500)
  const accion = p.juego.turnoCpu('perfil-1', 'normal')
  assert.deepEqual(accion, { tipo: INPUT.VOTO, valor: 'tirar' })
  p.juego.onPlayerInput('perfil-1', accion, p.ahora())
  assert.equal(p.juego.fase, 'elegir')
})

test('rechaza restauraciones imposibles o ganadoras sin modificar el juego activo', () => {
  const p = crear()
  const snapshot = p.juego.serializar()
  const ganada = { ...snapshot, fichas: [[p.juego.meta, p.juego.meta, p.juego.meta, p.juego.meta], [-1, -1, -1, -1]] }
  assert.equal(p.juego.restaurar(ganada), false)
  assert.equal(p.juego.restaurar({ ...snapshot, ganador: 0 }), false)
  const sinMovimientos = { ...snapshot, fase: 'elegir', dado: 1 }
  assert.equal(p.juego.restaurar(sinMovimientos), false)
  const triple = { ...snapshot, fichas: [[3, 3, 3, -1], [-1, -1, -1, -1]] }
  assert.equal(p.juego.restaurar(triple), false)
  const seisImposible = { ...snapshot, fase: 'elegir', dado: 6, repite: true, seises: 0 }
  assert.equal(p.juego.restaurar(seisImposible), false)
  assert.deepEqual(p.juego.serializar(), snapshot)
})

test('al restaurar bono con una sola ficha válida se ejecuta inmediatamente', () => {
  const p = crear()
  const snapshot = { ...p.juego.serializar(), fase: 'elegir', dado: 2, bono: 20,
    fichas: [[10, -1, -1, -1], [-1, -1, -1, -1]] }
  const nueva = new Parchis(p.ctx)
  assert.equal(nueva.restaurar(snapshot), true)
  assert.equal(nueva.fichas[0][0], 30)
  assert.equal(nueva.turno, 1)
})

// --- Ritmo a velocidad normal (lo que los bots rápidos no ven) ---

test('la CPU espera a que acabe la animación y el comentario antes de seguir jugando', () => {
  const p = crear({ dados: [2] })
  const { juego } = p
  // La CPU (salida en la casilla 17) llega con un 2 a la casilla 37, donde está la ficha del rival.
  juego.fichas[0] = [37, -1, -1, -1]
  juego.fichas[1] = [18, 40, -1, -1]
  juego.turno = 1
  juego.fase = 'elegir'
  juego.dado = 2
  p.avanzar(1200)
  juego.onPlayerInput('perfil-1', { tipo: INPUT.VOTO, valor: 'ficha-0' }, p.ahora())
  assert.equal(juego.fichas[0][0], -1, 'come la ficha')
  const [comida] = p.registro.presentador
  assert.equal(comida.tipo, 'comida')
  assert.equal(comida.opciones.datos.rivalId, 'perfil-0')
  assert.equal(comida.opciones.datos.rival, 'Nombre privado 0')
  // Le queda elegir con qué ficha cuenta veinte: no lo hace mientras el comentario está en la tele.
  assert.equal(juego.fase, 'elegir')
  p.avanzar(3900)
  assert.equal(juego.turnoCpu('perfil-1', 'normal'), null)
  p.avanzar(100)
  assert.equal(juego.turnoCpu('perfil-1', 'normal')?.tipo, INPUT.VOTO)
})

test('un comentario descartado por el presentador no retiene a la CPU y la barrera no hace cola', () => {
  const p = crear({ dados: [2] })
  const { juego, ctx, registro } = p
  const presentador = ctx.presentador
  let acepta = false
  ctx.presentador = (tipo, opciones) => {
    presentador(tipo, opciones)
    return acepta
  }
  juego.turno = 1
  juego.fichas[1] = [4, 6, 30, -1]
  juego.fase = 'elegir'
  juego.dado = 2
  p.avanzar(1200)
  juego.onPlayerInput('perfil-1', { tipo: INPUT.VOTO, valor: 'ficha-0' }, p.ahora())
  assert.deepEqual(registro.presentador.map(({ tipo }) => tipo), ['barrera'])
  assert.equal(juego.comentadoHasta, 0, 'descartado: nadie espera por él')

  // Con un comentario aceptado en la tele, una barrera nueva no se anuncia: llegaría tarde.
  acepta = true
  juego.comentar('meta')
  juego.comentar('barrera', {}, true)
  assert.deepEqual(registro.presentador.map(({ tipo }) => tipo), ['barrera', 'meta'])
})

test('comer y contar veinte se anima entero antes de que juegue la CPU siguiente', () => {
  const p = crear({ dados: [2] })
  const { juego } = p
  juego.fichas[0] = [18, -1, -1, -1]
  juego.fichas[1] = [3, -1, -1, -1]
  juego.fase = 'elegir'
  juego.dado = 2
  juego.onPlayerInput('perfil-0', { tipo: INPUT.VOTO, valor: 'ficha-0' }, p.ahora())
  // Un solo movimiento posible: los veinte de premio salen solos, detrás de los dos pasos.
  assert.equal(juego.fichas[0][0], 40)
  assert.equal(juego.turno, 1)
  assert.equal(juego.animadoHasta, (2 + 20) * 80)
  assert.ok(juego.cpuDesde >= juego.animadoHasta + 600)
})
