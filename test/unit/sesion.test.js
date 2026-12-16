import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { ACCION, FASE, MANDO } from '../../core/compartido/eventos.js'
import { cargarApps, cargarJuegos } from '../../core/servidor/registro.js'
import { Salas } from '../../core/servidor/salas.js'
import { Sesion } from '../../core/servidor/sesion.js'

async function crear({ juegos = '../fixtures/minijuegos', minijuego = 'eco' } = {}) {
  const salas = new Salas()
  const sala = salas.crear()
  for (const id of ['atxitxe', 'leire', 'amets']) {
    salas.unirse({ sala: sala.codigo, perfilId: id })
  }
  const registro = await cargarJuegos(fileURLToPath(new URL(juegos, import.meta.url)))
  const apps = await cargarApps(fileURLToPath(new URL('../../apps', import.meta.url)))
  apps.set('bingo', { manifest: { id: 'bingo', estado: 'proximamente' } })
  let hora = 0
  const sesion = new Sesion({
    sala, apps, registro, partidaRapida: [minijuego],
    ahora: () => hora,
    liberar: id => salas.liberar(sala, id),
  })
  return { sesion, avanzar: ms => { hora += ms; sesion.tick() } }
}

function preparar(sesion) {
  sesion.accion(ACCION.EMPEZAR)
  sesion.accion(ACCION.MENU_OK)
  sesion.accion(ACCION.ELEGIR_JUGADORES, { perfiles: ['atxitxe', 'leire'] })
  sesion.accion(ACCION.MENU_OK)
}

test('avanza el identificador de ronda entre dos subrondas de Semáforo', async () => {
  const { sesion, avanzar } = await crear({ juegos: '../../apps/buzzi/minijuegos', minijuego: 'semaforo' })
  preparar(sesion)
  sesion.entendido('atxitxe')
  sesion.entendido('leire')
  avanzar(2500)
  sesion.entendido('atxitxe')
  sesion.entendido('leire')
  const primera = sesion.estadoJugador('leire').ronda
  assert.equal(sesion.estadoHost().juego.estado.ronda, 1)

  avanzar(6000)
  avanzar(3000)
  avanzar(3000)
  assert.equal(sesion.estadoHost().juego.estado.ronda, 2)
  assert.ok(sesion.estadoJugador('leire').ronda > primera)
})

test('BUZZI juega dentro de la sesión, excluye a espectadores y vuelve al menú desde resultados', async () => {
  const { sesion, avanzar } = await crear()
  preparar(sesion)
  assert.equal(sesion.fase, FASE.EXPLICACION)
  assert.equal(sesion.estadoHost().yaJugado, false)
  assert.equal(sesion.estadoJugador('amets').espectador, true)
  assert.equal(sesion.estadoJugador('amets').mando.modo, MANDO.ESPERA)
  sesion.entendido('amets')
  assert.deepEqual(sesion.estadoHost().entendidos, [])

  sesion.entendido('atxitxe')
  sesion.entendido('leire')
  assert.equal(sesion.fase, FASE.JUGANDO)
  assert.equal(sesion.juego.ctx.contenido, sesion.contenido)
  assert.equal(sesion.estadoHost().faseJuego, FASE.CORTINILLA)
  avanzar(2500)
  assert.equal(sesion.estadoHost().faseJuego, FASE.EXPLICACION)
  sesion.accion(ACCION.SALTAR)
  sesion.input('amets', { tipo: 'pulsar' }, 2500)
  assert.equal(sesion.estadoHost().juego.estado.pulsaciones, 0)
  for (let i = 0; i < 3; i++) sesion.input('leire', { tipo: 'pulsar' }, 2500 + i)
  assert.equal(sesion.estadoHost().faseJuego, FASE.MARCADOR)
  sesion.accion(ACCION.SIGUIENTE)
  assert.equal(sesion.fase, FASE.RESULTADOS)
  assert.equal(sesion.estadoHost().marcador[0].puntos, 60)
  sesion.accion(ACCION.SIGUIENTE)
  assert.equal(sesion.fase, FASE.MENU)
  assert.equal(sesion.juego, null)
  preparar(sesion)
  assert.equal(sesion.estadoHost().yaJugado, true)
})

test('no elige una app próxima y volver-menu cierra la partida activa', async () => {
  const { sesion } = await crear()
  sesion.accion(ACCION.EMPEZAR)
  sesion.accion(ACCION.MENU_MOVER, { dx: 1 })
  assert.equal(sesion.seleccion, 'bingo')
  sesion.accion(ACCION.MENU_OK)
  assert.equal(sesion.fase, FASE.MENU)
  sesion.accion(ACCION.MENU_MOVER, { dx: -1 })
  preparar(sesion)
  sesion.accion(ACCION.SALTAR)
  sesion.accion(ACCION.SIGUIENTE)
  sesion.accion(ACCION.SALTAR)
  const partida = sesion.juego
  assert.ok(partida.ronda)
  sesion.accion(ACCION.VOLVER_MENU)
  assert.equal(partida.ronda, null)
  assert.equal(sesion.fase, FASE.MENU)
  assert.equal(sesion.estadoHost().juego, null)
})

test('la latencia de la sala llega a Semáforo a través de BUZZI', async () => {
  const { sesion, avanzar } = await crear({ juegos: '../../apps/buzzi/minijuegos', minijuego: 'semaforo' })
  sesion.sala.latencia = () => ({ jitter: 8 })
  sesion.aleatorio = () => 0
  preparar(sesion)
  sesion.entendido('atxitxe')
  sesion.entendido('leire')
  avanzar(2500)
  sesion.entendido('atxitxe')
  sesion.entendido('leire')
  avanzar(2000)
  sesion.input('atxitxe', { tipo: 'pulsar' }, 4600)
  sesion.input('leire', { tipo: 'pulsar' }, 4610)
  const resultados = sesion.estadoHost().juego.estado.resultados
  assert.equal(resultados.length, 2)
  assert.equal(resultados[0].puntos, resultados[1].puntos)
  assert.ok(resultados.every(resultado => resultado.empate))
})
