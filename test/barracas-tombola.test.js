import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import Barracas from '../apps/barracas/server.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'

const premios = JSON.parse(readFileSync(new URL('../apps/buzzi/data/barracas/premios.json', import.meta.url), 'utf8'))
const voto = valor => ({ tipo: INPUT.VOTO, valor })

// Una feria con dos humanos y una CPU que ya ha visitado una atracción.
function feria(tickets = { a: 30, b: 8, cpu: 12 }) {
  const jugadores = [{ id: 'a', conectado: true }, { id: 'b', conectado: true }, { id: 'cpu', conectado: true, cpu: true }]
  const vistos = []
  let ahora = 0
  const cierres = []
  const frases = []
  const contenido = {
    elegir: (_, n, { filtro } = {}) => premios.filter(p => !vistos.includes(p.id) && (!filtro || filtro(p))).slice(0, n),
    mostrado: (_, id) => vistos.push(id),
    restante: () => premios.length - vistos.length,
  }
  const juego = new Barracas({
    jugadores: () => jugadores, anfitrionId: () => 'a', ahora: () => ahora, aleatorio: () => .1, contenido,
    actualizar() {}, terminar: tabla => cierres.push(tabla), presentador: tipo => frases.push(tipo),
  })
  juego.init()
  juego.visitas = 1
  for (const [id, n] of Object.entries(tickets)) juego.total.set(id, n)
  return { juego, cierres, frases, vistos, avanzar: ms => { ahora += ms; juego.tick(ahora) } }
}

test('el banco de premios tiene al menos 30 premios de coste razonable', () => {
  assert.ok(premios.length >= 30)
  assert.ok(premios.every(({ coste }) => Number.isInteger(coste) && coste > 0 && coste <= 40))
})

test('la tómbola solo se ofrece tras una visita y el presentador hace de feriante', () => {
  const { juego, frases } = feria()
  assert.deepEqual(frases, ['feria'])
  assert.ok(juego.getPlayerState('a').mando.opciones.some(({ valor }) => valor === 'tombola'))
  const nueva = new Barracas({ jugadores: () => [{ id: 'a', conectado: true }], ahora: () => 0, actualizar() {} })
  nueva.init()
  assert.ok(!nueva.getPlayerState('a').mando.opciones.some(({ valor }) => valor === 'tombola'))
})

test('cada jugador elige según sus tickets, la CPU elige sola y gana la noche quien más tickets tiene', () => {
  const { juego, cierres, frases, vistos, avanzar } = feria()
  juego.onPlayerInput('a', voto('tombola'), 0)
  const { estado } = juego.getHostState().juego
  assert.equal(estado.etapa, 'tombola')
  assert.equal(estado.premios.length, 6)
  assert.ok(estado.premios.some(({ coste }) => coste <= 10), 'siempre hay un premio barato')
  assert.equal(vistos.length, 6, 'los premios ofrecidos se marcan como mostrados')
  const pobre = juego.getPlayerState('b').mando
  assert.equal(pobre.modo, MANDO.VOTAR)
  assert.ok(pobre.opciones.every(({ valor }) => valor === 'quedar' || estado.premios.find(({ id }) => id === valor).coste <= 8))
  // Un premio que no puede pagar no se acepta.
  const caro = estado.premios.find(({ coste }) => coste > 8)
  juego.onPlayerInput('b', voto(caro.id), 0)
  assert.equal(juego.getPlayerState('b').mando.modo, MANDO.VOTAR)
  juego.onPlayerInput('a', voto(juego.asequibles('a')[0].id), 0)
  juego.onPlayerInput('b', voto('quedar'), 0)
  assert.equal(juego.getHostState().juego.estado.etapa, 'tombola')
  juego.onPlayerInput('cpu', juego.turnoCpu('cpu'), 0)
  const entrega = juego.getHostState().juego.estado
  assert.equal(entrega.etapa, 'celebracion')
  assert.deepEqual(entrega.entregas.map(({ jugadorId, puesto }) => [jugadorId, puesto]), [['a', 1], ['cpu', 2], ['b', 3]])
  assert.ok(entrega.entregas[0].premio)
  assert.ok(!entrega.entregas[2].premio)
  assert.ok(frases.includes('feria-tombola') && frases.includes('feria-premio'))
  avanzar(9000)
  assert.equal(cierres.length, 1)
  assert.deepEqual(cierres[0].map(({ jugadorId, puntos }) => [jugadorId, puntos]), [['a', 30], ['cpu', 12], ['b', 8]])
})

test('si alguien no elige, la tómbola termina sola y todos conservan sus tickets', () => {
  const { juego, cierres, avanzar } = feria()
  juego.onPlayerInput('a', voto('tombola'), 0)
  avanzar(26000)
  assert.equal(juego.getHostState().juego.estado.etapa, 'celebracion')
  avanzar(10000)
  assert.equal(cierres.length, 1)
  assert.equal(cierres[0][0].premio, undefined)
})
