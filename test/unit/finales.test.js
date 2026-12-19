import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { ACCION, FASE } from '../../core/compartido/eventos.js'
import Partida from '../../apps/buzzi/server.js'
import { Salas } from '../../core/servidor/salas.js'
import { cargarJuegos } from '../../core/servidor/registro.js'

const juegosEco = fileURLToPath(new URL('../fixtures/minijuegos', import.meta.url))

// Partida de un solo minijuego (eco), que por tanto es la ronda final.
async function crear({ cantidad = 2, aleatorio = () => 0, opciones = {} } = {}) {
  const registro = await cargarJuegos(juegosEco)
  const salas = new Salas()
  const sala = salas.crear()
  sala.fase = FASE.SALA
  const jugadores = [...salas.perfiles.keys()].slice(0, cantidad)
    .map(perfilId => salas.unirse({ sala: sala.codigo, perfilId }).jugadorId)
  const dichos = []
  const partida = new Partida({
    sala, registro, partidaRapida: ['eco'], ahora: () => 100, aleatorio,
    presentador: (tipo, datos) => dichos.push({ tipo, ...datos }),
  })
  partida.accion(ACCION.EMPEZAR, { modo: 'rapida', ...opciones })
  const jugarFinal = () => {
    partida.accion(ACCION.SIGUIENTE)
    partida.accion(ACCION.SALTAR)
    for (let i = 0; i < 3; i++) partida.onPlayerInput(jugadores[0], { tipo: 'pulsar' }, 100)
  }
  return { partida, jugadores, dichos, jugarFinal }
}

test('puntos dobles: la última ronda vale el doble, se anuncia y se ve en el marcador', async () => {
  const { partida, jugadores, dichos, jugarFinal } = await crear()
  assert.equal(partida.getHostState().juego.rondaFinal, true)
  const mando = partida.getPlayerState(jugadores[1]).mando
  assert.match(mando.titulo, /dobles/)
  partida.accion(ACCION.SIGUIENTE)
  assert.deepEqual(dichos.map(d => d.tipo), ['puntos-dobles'])
  // Repetir la explicación no repite el anuncio.
  partida.accion(ACCION.REPETIR_EXPLICACION)
  assert.equal(dichos.length, 1)
  partida.accion(ACCION.SALTAR)
  for (let i = 0; i < 3; i++) partida.onPlayerInput(jugadores[0], { tipo: 'pulsar' }, 100)
  const marcador = partida.getHostState().marcador
  assert.equal(marcador.find(f => f.jugadorId === jugadores[0]).puntos, 60)
  assert.ok(marcador.every(f => f.doble === true))
})

test('puntos dobles: se puede desactivar y entonces todo vale normal', async () => {
  const { partida, jugadores, dichos, jugarFinal } = await crear({ opciones: { puntosDobles: false } })
  assert.equal(partida.getHostState().juego.rondaFinal, false)
  jugarFinal()
  assert.equal(dichos.length, 0)
  const marcador = partida.getHostState().marcador
  assert.equal(marcador.find(f => f.jugadorId === jugadores[0]).puntos, 30)
  assert.ok(marcador.every(f => !f.doble))
})

for (const cantidad of [2, 3, 5]) {
  test(`la bomba (${cantidad} jugadores): el servidor sortea y reparte puntos a uno`, async () => {
    // aleatorio() = 0.99 elige siempre al último.
    const { partida, jugadores, dichos, jugarFinal } = await crear({ cantidad, aleatorio: () => 0.99, opciones: { bomba: true } })
    jugarFinal()
    const elegido = jugadores.at(-1)
    const estado = partida.getHostState()
    assert.equal(estado.fase, FASE.MARCADOR)
    assert.equal(estado.juego.bomba.jugadorId, elegido)
    const fila = estado.marcador.find(f => f.jugadorId === elegido)
    assert.equal(fila.bomba, 15)
    assert.equal(estado.marcador.filter(f => f.bomba).length, 1)
    assert.equal(dichos.at(-1).tipo, 'bomba')
    assert.equal(dichos.at(-1).jugadorId, elegido)
    // Nadie pierde puntos: la bomba solo suma.
    assert.ok(estado.marcador.every(f => f.puntos >= f.puntosAntes))
    assert.match(partida.getPlayerState(elegido).mando.texto, /sobre ti/)
    partida.accion(ACCION.SIGUIENTE)
    assert.equal(partida.getHostState().fase, FASE.PODIO)
    assert.equal(partida.getHostState().marcador.find(f => f.jugadorId === elegido).bomba, 15)
  })
}

test('la bomba está desactivada por defecto', async () => {
  const { partida, jugarFinal } = await crear()
  jugarFinal()
  assert.equal(partida.getHostState().juego.bomba, null)
  assert.ok(partida.getHostState().marcador.every(f => f.bomba === undefined))
})

test('el presentador real tiene frases para los puntos dobles y para la bomba, sin burlas', async t => {
  const { mkdtempSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { crearPresentador } = await import('../../core/presentador/index.js')
  const { crearContenido } = await import('../../core/servidor/contenido/index.js')
  const dirSaves = mkdtempSync(join(tmpdir(), 'finales-'))
  t.after(() => rmSync(dirSaves, { recursive: true, force: true }))
  const mensajes = []
  const jugadores = [{ id: 'leire', nombre: 'Leire' }, { id: 'amets', nombre: 'Amets' }]
  const motor = crearPresentador({
    ahora: () => 0, aleatorio: () => 0, jugadores: () => jugadores,
    contenido: crearContenido({ dirSaves, aleatorio: () => 0 }),
    eventoHost: (evento, datos) => mensajes.push(datos),
  })
  motor.decir('puntos-dobles', { prioridad: 'alta' })
  assert.match(mensajes[0].texto, /dobles|doble|duplicado|dos/i)
  motor.decir('bomba', { jugadorId: 'leire', prioridad: 'alta' })
  motor.tick()
  const bancoBomba = (await import('../../core/presentador/frases/bomba.json', { with: { type: 'json' } })).default
  assert.ok(bancoBomba.every(({ tono }) => tono !== 'burla'))
})
