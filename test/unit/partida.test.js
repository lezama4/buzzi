import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { ACCION, FASE, MANDO } from '../../core/compartido/eventos.js'
import Partida from '../../apps/buzzi/server.js'
import { Salas } from '../../core/servidor/salas.js'
import { cargarJuegos } from '../../core/servidor/registro.js'
import { crearContenidoDeSesion } from '../../core/servidor/sesion.js'

const juegosEco = fileURLToPath(new URL('../fixtures/minijuegos', import.meta.url))
const crear = async (cantidad = 2, presentador, contenido) => {
  const registro = await cargarJuegos(juegosEco)
  const salas = new Salas()
  const sala = salas.crear()
  sala.fase = FASE.SALA
  const perfiles = [...salas.perfiles.keys()].slice(0, cantidad)
  const jugadores = perfiles.map(perfilId =>
    salas.unirse({ sala: sala.codigo, perfilId }).jugadorId)
  let hora = 100
  const eventos = []
  const partida = new Partida({
    sala, registro, partidaRapida: ['ausente', 'eco'], ahora: () => hora,
    eventoHost: (tipo, datos) => eventos.push({ tipo, datos }), presentador, contenido,
    aleatorio: () => 0.5,
  })
  const avanzar = (ms) => { hora += ms; partida.tick() }
  const pulsar = (id, t = hora) => partida.onPlayerInput(id, { tipo: 'pulsar' }, t)
  return { partida, jugadores, avanzar, pulsar, eventos }
}

test('partida rápida: filtra juegos inexistentes y los incompatibles por aforo', async () => {
  const { partida } = await crear(1)
  partida.accion(ACCION.EMPEZAR, { modo: 'rapida' })
  assert.equal(partida.getHostState().fase, FASE.SALA)
  const { partida: compatible } = await crear()
  compatible.accion(ACCION.EMPEZAR, { modo: 'rapida' })
  assert.equal(compatible.getHostState().juego.id, 'eco')
  assert.equal(compatible.getHostState().juego.total, 1)
})

test('partida: selecciona contenido sembrado sin repetir hasta agotar y aísla la prueba', async (t) => {
  const dirSaves = mkdtempSync(join(tmpdir(), 'buzzi-contenido-'))
  t.after(() => rmSync(dirSaves, { recursive: true, force: true }))
  let semilla = 753
  function aleatorio() {
    semilla = (Math.imul(1664525, semilla) + 1013904223) >>> 0
    return semilla / 2 ** 32
  }
  const contenido = crearContenidoDeSesion({ aleatorio, dirSaves })
  const { partida } = await crear(2, undefined, contenido)
  const { meta, Clase } = partida.registro.get('eco')
  partida.registro.set('que-es-esto', {
    meta: { ...meta, id: 'que-es-esto' },
    Clase,
  })

  const clave = 'que-es-esto/elementos'
  const cantidad = contenido.restante(clave)
  assert.ok(cantidad > 1)
  const claveFrases = 'quien-es-mas-probable/frases'
  const claveTelefono = 'telefono-escacharrado/frases'
  const disponiblesTelefono = contenido.restante(claveTelefono)
  const [frase] = contenido.elegir(claveFrases)
  assert.ok(frase && disponiblesTelefono > 0)
  contenido.mostrado(claveFrases, frase.id)
  assert.equal(contenido.restante(claveTelefono), disponiblesTelefono)
  partida.accion(ACCION.EMPEZAR, { modo: 'manual', juegos: ['que-es-esto'] })
  partida.accion(ACCION.SIGUIENTE)
  partida.accion(ACCION.RONDA_PRUEBA)
  const prueba = partida.ronda.juego.ctx.contenido
  const [demo] = prueba.elegir('elementos', { n: 1 })
  assert.equal(demo.respuesta, 'Estrella mágica')
  prueba.mostrado('elementos', demo.id)
  assert.equal(contenido.restante(clave), cantidad)
  partida.terminarRonda()
  partida.accion(ACCION.SALTAR)

  const banco = partida.ronda.juego.ctx.contenido
  const ids = new Set()
  for (let i = 0; i < cantidad; i++) {
    const [elemento] = banco.elegir('elementos', { n: 1 })
    assert.ok(elemento)
    assert.equal(banco.restante('elementos'), cantidad - i)
    assert.ok(!ids.has(elemento.id))
    ids.add(elemento.id)
    banco.mostrado('elementos', elemento.id)
  }
  assert.equal(contenido.restante(clave), 0)
  assert.deepEqual(banco.elegir('elementos', 1), [])
  assert.deepEqual(banco.elegir('demo', { n: 1 }), [])
  assert.ok(contenido.elegir('el-mentiroso/preguntas', { n: 100 }).every(pregunta =>
    pregunta.verificado === true && pregunta.fuente))
})

test('partida: reenvía al presentador solo las llamadas de la ronda vigente', async () => {
  const llamadas = []
  const { partida, jugadores: [uno] } = await crear(2, (tipo, opciones) => llamadas.push({ tipo, opciones }))
  partida.accion(ACCION.EMPEZAR, { modo: 'rapida' })
  partida.accion(ACCION.SIGUIENTE)
  partida.accion(ACCION.SALTAR)
  const { presentador } = partida.ronda.juego.ctx
  const opciones = { jugadorId: uno, datos: { duracion: 1000 }, prioridad: 'silencio' }
  presentador('tension', opciones)
  partida.accion(ACCION.SALTAR)
  presentador('tension', opciones)
  // El anuncio de puntos dobles de la cortinilla final no es de ningún minijuego.
  const [llamada, ...resto] = llamadas.filter(({ tipo }) => tipo !== 'puntos-dobles')
  assert.equal(resto.length, 0)
  assert.equal(llamada.tipo, 'tension')
  // La partida añade a los datos del minijuego su nombre y la ronda, para las frases con contexto.
  const { juego, ronda, rondas, ...datos } = llamada.opciones.datos
  assert.deepEqual({ ...llamada.opciones, datos }, opciones)
  assert.ok(typeof juego === 'string' && ronda >= 1 && rondas >= ronda)
})

test('partida: fases, entendidos, prueba sin puntos, explicación corta y ronda final x2', async () => {
  const { partida, jugadores: [uno, dos], avanzar, pulsar } = await crear()
  const host = () => partida.getHostState()
  const yo = () => partida.getPlayerState(uno)
  assert.equal(host().fase, FASE.SALA)
  partida.accion(ACCION.EMPEZAR, { modo: 'manual', juegos: ['eco', 'eco'] })
  assert.equal(host().fase, FASE.CORTINILLA)
  avanzar(2499)
  assert.equal(host().fase, FASE.CORTINILLA)
  avanzar(1)
  assert.equal(host().fase, FASE.EXPLICACION)
  assert.equal(yo().mando.modo, MANDO.ENTENDIDO)
  partida.accion(ACCION.SIGUIENTE)
  assert.equal(host().fase, FASE.EXPLICACION)
  partida.entendido(uno)
  partida.entendido(uno)
  assert.deepEqual(host().juego.entendidos, [uno])
  partida.accion(ACCION.RONDA_PRUEBA)
  assert.equal(host().fase, FASE.JUGANDO)
  assert.equal(host().juego.prueba, true)
  for (let i = 0; i < 3; i++) pulsar(uno, 3000 + i)
  assert.equal(host().fase, FASE.EXPLICACION)
  assert.equal(yo().yo.puntos, 0)
  assert.deepEqual(host().juego.entendidos, [])

  partida.entendido(uno)
  partida.entendido(dos)
  assert.equal(host().fase, FASE.JUGANDO)
  pulsar(uno, 4000)
  assert.equal(host().juego.estado.ultima, 4000)
  assert.equal(yo().estado.restantes, 2)
  assert.equal('mando' in yo().estado, false)
  pulsar(uno)
  pulsar(dos)
  assert.equal(host().fase, FASE.MARCADOR)
  assert.deepEqual(host().marcador.find(({ jugadorId }) => jugadorId === uno), {
    jugadorId: uno, puntos: 20, puntosAntes: 0,
  })

  partida.accion(ACCION.SIGUIENTE)
  assert.equal(host().fase, FASE.CORTINILLA)
  partida.accion(ACCION.SIGUIENTE)
  assert.equal(host().fase, FASE.EXPLICACION)
  assert.equal(host().juego.yaJugado, true)
  assert.equal(host().juego.rondaFinal, true)
  partida.accion(ACCION.REPETIR_EXPLICACION)
  assert.equal(host().juego.yaJugado, false)
  partida.accion(ACCION.SALTAR)
  for (let i = 0; i < 3; i++) pulsar(uno)
  assert.equal(host().fase, FASE.MARCADOR)
  assert.equal(yo().yo.puntos, 80)
  assert.deepEqual(host().marcador.find(({ jugadorId }) => jugadorId === uno), {
    jugadorId: uno, puntos: 80, puntosAntes: 20, doble: true,
  })
  partida.accion(ACCION.SIGUIENTE)
  assert.equal(host().fase, FASE.PODIO)
  assert.equal(host().marcador[0].jugadorId, uno)
})

for (const [metodo, prueba, faseFinal] of [
  ['tick', false, FASE.MARCADOR],
  ['getPlayerState', true, FASE.EXPLICACION],
]) {
  test('partida: aísla un fallo de ' + metodo, async (t) => {
    const { partida, jugadores: [uno], avanzar, pulsar } = await crear()
    const entrada = partida.registro.get('eco')
    const error = new Error('Fallo del minijuego')
    const registroError = t.mock.method(console, 'error', () => {})
    let cierres = 0
    entrada.Clase = class extends entrada.Clase {
      [metodo]() { throw error }
      end() {
        cierres++
        this.ctx.terminar()
      }
    }

    partida.accion(ACCION.EMPEZAR, { modo: 'rapida' })
    partida.accion(ACCION.SIGUIENTE)
    partida.accion(prueba ? ACCION.RONDA_PRUEBA : ACCION.SALTAR)
    assert.equal(partida.fase, FASE.JUGANDO)
    if (prueba) {
      assert.equal(partida.getPlayerState(uno).mando.modo, MANDO.ENTENDIDO)
    } else {
      avanzar(100)
      assert.equal(partida.getPlayerState(uno).mando.modo, MANDO.ESPERA)
    }

    avanzar(100)
    pulsar(uno)
    assert.equal(partida.getHostState().fase, faseFinal)
    assert.equal(partida.getPlayerState(uno).fase, faseFinal)
    assert.equal(cierres, 1)
    assert.equal(registroError.mock.callCount(), 1)
    const [mensaje, causa] = registroError.mock.calls[0].arguments
    assert.match(mensaje, /eco/)
    assert.equal(causa, error)
  })
}

test('la partida espera a que el presentador acabe de explicar, y Saltar no espera', async () => {
  const { partida, jugadores: [uno, dos], avanzar } = await crear()
  const fase = () => partida.getHostState().fase
  partida.accion(ACCION.EMPEZAR, { modo: 'manual', juegos: ['eco', 'eco'] })
  avanzar(2500)
  partida.accion(ACCION.NARRANDO, { activo: true })
  partida.entendido(uno)
  partida.entendido(dos)
  assert.equal(fase(), FASE.EXPLICACION)
  partida.accion(ACCION.NARRANDO, { activo: false })
  assert.equal(fase(), FASE.JUGANDO)
  partida.accion(ACCION.SALTAR)
  partida.accion(ACCION.SIGUIENTE)
  partida.accion(ACCION.SIGUIENTE)
  assert.equal(fase(), FASE.EXPLICACION)
  partida.accion(ACCION.NARRANDO, { activo: true })
  partida.accion(ACCION.SALTAR)
  assert.equal(fase(), FASE.JUGANDO)
})
