import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { ACCION, FASE, MANDO } from '../../core/compartido/eventos.js'
import { cargarApps, cargarJuegos } from '../../core/servidor/registro.js'
import { Salas } from '../../core/servidor/salas.js'
import { Sesion } from '../../core/servidor/sesion.js'

async function crear({ juegos = '../fixtures/minijuegos', minijuego = 'eco', perfiles = ['atxitxe', 'leire', 'amets'] } = {}) {
  const salas = new Salas()
  const sala = salas.crear()
  for (const id of perfiles) {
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

test('preparación: rechaza selecciones inválidas sin cambiar a los participantes', async () => {
  const { sesion } = await crear({ juegos: '../../apps/buzzi/minijuegos', minijuego: 'semaforo' })
  sesion.accion(ACCION.EMPEZAR)
  sesion.accion(ACCION.MENU_OK)
  assert.equal(sesion.estadoHost().admiteCpu, true)
  const cpu = [{ dificultad: 'facil' }, { dificultad: 'dificil' }]
  sesion.accion(ACCION.ELEGIR_JUGADORES, { perfiles: ['atxitxe'], cpu })
  const seleccion = sesion.estadoJugador('atxitxe').preparacion
  assert.deepEqual(seleccion.participantes, ['atxitxe'])
  assert.deepEqual(seleccion.cpu, cpu)
  assert.equal(sesion.estadoJugador('leire').preparacion, undefined)

  for (const datos of [
    { perfiles: ['belen'], cpu },
    { perfiles: ['atxitxe', 'leire', 'amets'], cpu: [...cpu, { dificultad: 'normal' }] },
    { perfiles: ['atxitxe'], cpu: [{ dificultad: 'imposible' }] },
    { perfiles: ['atxitxe', 'atxitxe'], cpu },
    { perfiles: [], cpu },
  ]) {
    sesion.accion(ACCION.ELEGIR_JUGADORES, datos)
    const estado = sesion.estadoHost()
    assert.ok(estado.errorPreparacion)
    assert.deepEqual(estado.participantes, seleccion.participantes)
    assert.deepEqual(estado.cpu, seleccion.cpu)
  }
})

test('preparación: una meta que no admite CPU no permite añadirlas', async () => {
  const { sesion } = await crear()
  sesion.accion(ACCION.EMPEZAR)
  sesion.accion(ACCION.MENU_OK)
  assert.equal(sesion.estadoHost().admiteCpu, false)
  sesion.accion(ACCION.ELEGIR_JUGADORES, { perfiles: ['atxitxe', 'leire'], cpu: [{ dificultad: 'normal' }] })
  assert.deepEqual(sesion.estadoHost().cpu, [])
  assert.match(sesion.estadoHost().errorPreparacion, /no admite CPU/)
})

test('cinco atriles como máximo sin expulsar a los mandos espectadores', async () => {
  const { sesion } = await crear({ juegos: '../../apps/buzzi/minijuegos', minijuego: 'semaforo',
    perfiles: ['atxitxe', 'leire', 'amets', 'belen', 'koldobika'] })
  sesion.accion(ACCION.EMPEZAR)
  sesion.accion(ACCION.MENU_OK)
  sesion.accion(ACCION.ELEGIR_JUGADORES, {
    perfiles: ['atxitxe'], cpu: Array.from({ length: 4 }, () => ({ dificultad: 'normal' })),
  })
  assert.equal(sesion.estadoHost().jugadores.length, 5)
  assert.equal(sesion.estadoJugador('atxitxe').preparacion.perfiles.length, 5)
  sesion.accion(ACCION.MENU_OK)
  assert.deepEqual(sesion.estadoHost().jugadores.map(({ id }) => id), ['atxitxe', 'cpu-1', 'cpu-2', 'cpu-3', 'cpu-4'])
  assert.equal(sesion.estadoJugador('leire').espectador, true)
  assert.equal(sesion.sala.jugadores.length, 5)
})

test('Semáforo: un humano y dos CPU completan la partida y solo el humano tiene mando', async () => {
  const { sesion, avanzar } = await crear({ juegos: '../../apps/buzzi/minijuegos', minijuego: 'semaforo' })
  sesion.aleatorio = () => 0.5
  sesion.accion(ACCION.EMPEZAR)
  sesion.accion(ACCION.MENU_OK)
  sesion.accion(ACCION.ELEGIR_JUGADORES, {
    perfiles: ['atxitxe'], cpu: [{ dificultad: 'normal' }, { dificultad: 'dificil' }],
  })
  sesion.accion(ACCION.MENU_OK)
  assert.equal(sesion.fase, FASE.EXPLICACION)
  sesion.entendido('cpu-1')
  assert.deepEqual(sesion.estadoHost().entendidos, [])
  sesion.entendido('atxitxe')
  avanzar(2500)
  sesion.entendido('atxitxe')
  assert.equal(sesion.estadoHost().faseJuego, FASE.JUGANDO)
  assert.equal(sesion.estadoJugador('cpu-1'), null)
  assert.equal(sesion.sala.jugadores.some(({ cpu }) => cpu), false)
  assert.equal(sesion.juego.ronda.juego.ctx.opciones.numJugadores, 3)

  for (let i = 0; i < 650 && sesion.juego.fase === FASE.JUGANDO; i++) avanzar(100)
  assert.equal(sesion.estadoHost().faseJuego, FASE.MARCADOR)
  sesion.accion(ACCION.SIGUIENTE)
  assert.equal(sesion.fase, FASE.RESULTADOS)
  const { marcador, jugadores, puntosNoche } = sesion.estadoHost()
  assert.equal(marcador.length, 3)
  assert.equal(jugadores.filter(({ cpu }) => cpu).length, 2)
  const puntuaciones = marcador.filter(({ jugadorId }) => jugadorId.startsWith('cpu-'))
  assert.equal(puntuaciones.length, 2)
  assert.ok(puntuaciones.every(({ puntos }) => puntos > 0))
  assert.deepEqual(Object.keys(puntosNoche), ['atxitxe'])
  sesion.accion(ACCION.SIGUIENTE)
  assert.equal(sesion.fase, FASE.MENU)
  assert.deepEqual(sesion.estadoHost().cpu, [])
})

test('el comentarista del núcleo calla durante la explicación y comenta el marcador entre minijuegos', async () => {
  const { sesion, avanzar } = await crear()
  const pedidos = []
  const decir = sesion.presentador.decir
  sesion.presentador.decir = (tipo, opciones) => {
    pedidos.push({ tipo, ...opciones })
    return decir(tipo, opciones)
  }
  preparar(sesion)
  sesion.entendido('atxitxe')
  sesion.entendido('leire')
  avanzar(2500)
  assert.equal(sesion.estadoHost().faseJuego, FASE.EXPLICACION)
  for (let i = 0; i < 90; i++) avanzar(1000)
  assert.deepEqual(pedidos.map(({ tipo }) => tipo), ['inicio', 'puntos-dobles'], 'ni un chiste encima de la explicación')

  sesion.accion(ACCION.SALTAR)
  for (let i = 0; i < 3; i++) sesion.input('leire', { tipo: 'pulsar' }, 92_500 + i)
  assert.equal(sesion.estadoHost().faseJuego, FASE.MARCADOR)
  for (let i = 0; i < 10; i++) avanzar(1000)
  const marcador = pedidos.filter(({ tipo }) => tipo === 'va-ganando' || tipo === 'aburrimiento')
  assert.equal(marcador[0].tipo, 'va-ganando')
  assert.equal(marcador[0].jugadorId, sesion.jugadoresElegidos.toSorted((a, b) => b.puntos - a.puntos)[0].id)
})

test('preparación: si sobran jugadores, el aviso dice el máximo y basta con desmarcar', async () => {
  const { sesion } = await crear()
  // Copia de la app con un máximo de dos: el manifest real no se toca.
  const buzzi = sesion.apps.get('buzzi')
  sesion.apps.set('buzzi', { ...buzzi, manifest: { ...buzzi.manifest, jugadores_max: 2 } })
  sesion.accion(ACCION.EMPEZAR)
  sesion.accion(ACCION.MENU_OK)
  sesion.accion(ACCION.MENU_OK)
  assert.equal(sesion.fase, FASE.PREPARAR)
  assert.match(sesion.estadoHost().errorPreparacion, /es para 2 como máximo/)
  sesion.accion(ACCION.ELEGIR_JUGADORES, { perfiles: ['atxitxe', 'leire'] })
  sesion.accion(ACCION.MENU_OK)
  assert.equal(sesion.fase, FASE.EXPLICACION)
})
