import assert from 'node:assert/strict'
import test from 'node:test'
import Parchis from '../apps/parchis/server.js'
import { crearBancoPersonajes } from '../apps/quien-es-quien/personajes.js'
import QuienEsQuien from '../apps/quien-es-quien/server.js'
import { INPUT } from '../core/compartido/eventos.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

const voto = valor => ({ tipo: INPUT.VOTO, valor })

function perfiles(cantidad) {
  return Array.from({ length: cantidad }, (_, i) => ({ id: 'm' + i, nombre: 'Perfil ' + i, conectado: true, cpu: false }))
}

// --- Quién es quién ---

function quien(cantidad) {
  const jugadores = perfiles(cantidad)
  const banco = crearBancoPersonajes()
  const usados = new Set()
  const dichos = []
  const finales = []
  let ahora = 0
  const juego = new QuienEsQuien({
    meta: {}, ahora: () => ahora, aleatorio: () => 0, jugadores: () => jugadores, actualizar() {},
    contenido: { elegir: (_, n) => banco.filter(({ id }) => !usados.has(id)).slice(0, n), mostrado: (_, id) => usados.add(id) },
    sumarPuntos() {}, terminar: tabla => finales.push(tabla),
    presentador: (tipo, opciones) => dichos.push({ tipo, ...opciones }),
  })
  juego.init()
  return { juego, jugadores, dichos, finales, host: () => juego.getHostState().juego.estado,
    avanzar(ms) { ahora += ms; juego.tick(ahora) },
    enviar(id, valor) { juego.onPlayerInput(id, voto(valor), ahora) } }
}

test('quién es quién: el turno de un equipo sin móviles se salta tras un margen corto, y aún más corto si repite', () => {
  const p = quien(2)
  const ausente = p.juego.atacante.miembros[0]
  const presente = p.juego.defensor.miembros[0]
  p.jugadores.find(({ id }) => id === ausente.id).conectado = false
  p.avanzar(14900)
  assert.equal(p.host().turno, 1, 'antes del margen se le espera por si vuelve')
  p.avanzar(200)
  assert.equal(p.host().turno, 2, 'pasado el margen juega el otro equipo')
  assert.equal(p.host().equipoActivo, p.juego.equipoDe(presente.id).id)
  // El presente pregunta: la respuesta del ausente la da el servidor.
  p.enviar(presente.id, 'pregunta:' + p.juego.getPlayerState(presente.id).mando.opciones[0].valor.split(':')[1])
  assert.equal(p.host().etapa, 'responder')
  p.avanzar(1100)
  assert.equal(p.host().turno, 3)
  assert.equal(typeof p.host().ultima.respuesta, 'boolean')
  p.avanzar(1100)
  assert.equal(p.host().turno, 4, 'la segunda ausencia seguida ya no espera 15 s')
  // Al volver recupera su turno normal.
  p.jugadores.find(({ id }) => id === ausente.id).conectado = true
  p.enviar(presente.id, p.juego.getPlayerState(presente.id).mando.opciones.find(({ valor }) => valor.startsWith('pregunta:')).valor)
  for (const valor of ['respuesta:si', 'respuesta:no']) p.enviar(ausente.id, valor)
  assert.equal(p.host().equipoActivo, p.juego.equipoDe(ausente.id).id)
  p.avanzar(10 * 60_000)
  assert.equal(p.host().equipoActivo, p.juego.equipoDe(ausente.id).id, 'conectado, piensa sin tiempo')
})

test('quién es quién: el presentador celebra el acierto y comenta el fallo al adivinar', () => {
  for (const acierta of [true, false]) {
    const p = quien(2)
    const jugador = p.juego.atacante.miembros[0]
    const secreto = p.juego.defensor.secreto.id
    const otro = p.juego.tablero.find(({ id }) => id !== secreto).id
    p.enviar(jugador.id, 'adivinar:' + (acierta ? secreto : otro))
    assert.deepEqual(p.dichos.map(({ tipo, jugadorId }) => [tipo, jugadorId]),
      [[acierta ? 'acierto-espectacular' : 'quien-fallo', jugador.id]])
  }
})

// --- Parchís ---

test('parchís: si a quien le toca se le cae el móvil, se juega por él a los 5 s y no a los 20', () => {
  let ahora = 0
  const jugadores = perfiles(2)
  const { ctx } = crearCtxFalso({ jugadores, ahora: () => ahora, aleatorio: () => .1 })
  const lista = ctx.jugadores()
  ctx.jugadores = () => lista
  const juego = new Parchis(ctx)
  juego.init()
  ahora = 6000
  juego.tick(ahora)
  assert.equal(juego.turno, 0, 'conectado conserva sus 20 s')
  lista[0].conectado = false
  ahora = 6100
  juego.tick(ahora)
  assert.equal(juego.turno, 1, 'ausente: se tira por él y pasa el turno')
})
