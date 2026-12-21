import assert from 'node:assert/strict'
import test from 'node:test'
import Parchis from '../apps/parchis/server.js'
import { INPUT } from '../core/compartido/eventos.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

const voto = valor => ({ tipo: INPUT.VOTO, valor })

function preparar({ cantidad = 2, opciones = {}, azar = () => .25 } = {}) {
  const jugadores = Array.from({ length: cantidad }, (_, i) => ({
    id: 'm' + i, nombre: 'Alias ' + i, conectado: true, cpu: i === 0,
  }))
  let ahora = 0
  let sorteos = 0
  const { ctx, registro } = crearCtxFalso({
    jugadores, opciones, ahora: () => ahora, aleatorio: () => { sorteos++; return azar() },
  })
  let resultado
  const terminar = ctx.terminar
  ctx.terminar = tabla => { resultado = tabla; terminar() }
  const juego = new Parchis(ctx)
  juego.init()
  return {
    juego, jugadores, registro,
    get resultado() { return resultado },
    get sorteos() { return sorteos },
    enviar(id, entrada) { juego.onPlayerInput(id, entrada, ahora) },
    avanzar(ms = 1200) { ahora += ms; juego.tick(ahora) },
  }
}

function decidir(p) {
  const anterior = p.juego.serializar()
  const eventos = structuredClone(p.registro)
  const sorteos = p.sorteos
  const accion = p.juego.turnoCpu('m0', 'dificil')
  assert.deepEqual(p.juego.serializar(), anterior)
  assert.deepEqual(p.registro, eventos)
  assert.equal(p.sorteos, sorteos)
  return accion
}

test('difícil descarta una amenaza bloqueada, sin variar fácil ni normal', () => {
  for (const barreras of [true, false]) {
    const p = preparar({ opciones: { barreras } })
    p.juego.fichas[0] = [20, 12, 19, 19]
    p.juego.fichas[1] = [0, -1, -1, -1]
    p.enviar('m0', voto('tirar'))
    p.avanzar()
    assert.deepEqual(decidir(p), voto(barreras ? 'ficha-0' : 'ficha-1'))
    assert.deepEqual(p.juego.turnoCpu('m0', 'normal'), voto('ficha-0'))
    const sorteos = p.sorteos
    assert.deepEqual(p.juego.turnoCpu('m0', 'facil'), voto('ficha-1'))
    assert.equal(p.sorteos, sorteos + 1)
  }
})

test('en cuatro y seis colores la amenaza requiere un 6→7 válido y una casilla no segura', () => {
  for (const cantidad of [2, 5]) {
    for (const [seguras, seisComoSiete, unaEnCasa] of [
      [true, true, false], [false, true, false], [false, false, false], [false, true, true],
    ]) {
      const p = preparar({ cantidad, opciones: { seguras, seisComoSiete } })
      assert.equal(p.juego.colores, cantidad === 2 ? 4 : 6)
      p.juego.fichas[0] = [22, 14, -1, -1]
      p.juego.fichas[1] = [0, 20, 30, unaEnCasa ? -1 : 40]
      p.enviar('m0', voto('tirar'))
      p.avanzar()
      const amenaza = !seguras && seisComoSiete && !unaEnCasa
      assert.equal(p.juego.amenazasTrasMover(0, 24), Number(amenaza))
      assert.deepEqual(decidir(p), voto(amenaza ? 'ficha-1' : 'ficha-0'))
    }
  }
})

test('una captura proyectada deja libre el destino y cambia el 6→7 del rival', () => {
  const p = preparar({ opciones: { seguras: false, seisComoSiete: true } })
  p.juego.fichas[0] = [22, 14, -1, -1]
  // En casillas absolutas: 17 amenazaría con 7; 19 captura con 5 incluso tras la baja en 24.
  p.juego.fichas[1] = [0, 2, 7, 33]
  p.enviar('m0', voto('tirar'))
  p.avanzar()
  const eventos = structuredClone(p.registro)
  const sorteos = p.sorteos
  const anterior = p.juego.serializar()
  assert.equal(p.juego.amenazasTrasMover(0, 24, { jugador: 1, ficha: 2 }), 1)
  assert.deepEqual(p.juego.serializar(), anterior)
  assert.deepEqual(p.registro, eventos)
  assert.equal(p.sorteos, sorteos)
})

test('una partida sintética con CPU difícil termina de forma natural', t => {
  let semilla = 19
  const p = preparar({ opciones: { rapido: true, seisComoSiete: true },
    azar: () => (semilla = semilla * 48271 % 2147483647) / 2147483647 })
  let decisiones = 0
  let acciones = 0
  while (!p.registro.terminado && acciones < 3000) {
    // Margen para la animación más larga y para el comentario del presentador.
    p.avanzar(5000)
    if (p.juego.finalizada) continue
    const id = p.jugadores[p.juego.turno].id
    const mando = p.juego.getPlayerState(id).mando
    const entrada = id === 'm0' ? p.juego.turnoCpu(id, 'dificil') : voto(mando.opciones[0].valor)
    if (id === 'm0' && entrada?.valor.startsWith('ficha-')) decisiones++
    assert.ok(entrada)
    p.enviar(id, entrada)
    acciones++
  }
  assert.ok(p.registro.terminado)
  assert.ok(decisiones > 0)
  assert.ok(p.juego.fichas[p.juego.ganador].every(posicion => posicion === p.juego.meta))
  assert.equal(p.resultado[0].jugadorId, p.jugadores[p.juego.ganador].id)
  assert.deepEqual(p.resultado.map(({ puntos }) => puntos), [100, 0])
  assert.deepEqual(p.registro.puntos.map(x => x.puntos), [100])
  t.diagnostic('Fin natural en ' + acciones + ' acciones; ' + decisiones + ' decisiones de ficha de CPU.')
})
