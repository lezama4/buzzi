import assert from 'node:assert/strict'
import test from 'node:test'
import CamelloApp from '../apps/barracas/server.js'
import { Camellos, crearCamellos } from '../apps/barracas/atracciones/camellos/server.js'
import { FASE_CARGA, INPUT, MANDO } from '../core/compartido/eventos.js'
import { normalizarAccion } from '../core/entrada/acciones.js'

const jugadores = n => Array.from({ length: n }, (_, i) => ({
  id: 'm' + i, nombre: 'Perfil ' + i, avatar: '⭐', cpu: i > 0, conectado: true, control: 'normal',
}))
const cargar = fase => ({ tipo: INPUT.CARGAR, fase })

function tiro(ronda, id, t, valor) {
  const hoyo = ronda.disposicion.agujeros.find(hoyo => hoyo.valor === valor)
  const mira = normalizarAccion({ tipo: INPUT.APUNTAR, x: (hoyo.x + 1) / 2, y: .5 })
  assert.equal(ronda.entrada(id, mira, t), true)
  assert.equal(ronda.entrada(id, { tipo: INPUT.LANZAR, intensidad: hoyo.fuerza }, t), true)
}

test('camellos habilita calles simultáneas, bolas ilimitadas y el primero en llegar se decide por tiempo', () => {
  const disposicion = crearCamellos(() => .5)
  assert.deepEqual(new Set(disposicion.agujeros.map(({ valor }) => valor)), new Set([1, 2, 3]))
  assert.notDeepEqual(disposicion, crearCamellos(() => .2))
  const ronda = new Camellos({ jugadores: jugadores(3), disposicion, ahora: 0, aleatorio: () => .5 })
  for (let i = 0; i < 10; i++) {
    const ahora = i * 850
    // Los dos primeros reciben puntería y lanzamiento en calle propia sin esperar al otro.
    tiro(ronda, 'm1', ahora, 3)
    tiro(ronda, 'm0', ahora + 1, 3)
    tiro(ronda, 'm2', ahora + 2, 1)
    assert.ok(ronda.estadoHost(ahora + 2).jugadores.every(jugador => jugador.rodando))
    assert.equal(ronda.entrada('m1', { tipo: INPUT.LANZAR, intensidad: .8 }, ahora + 3), false)
    ronda.tick(ahora + 641)
  }
  const estado = ronda.estadoHost(8360)
  assert.equal(ronda.finalizada, true)
  assert.deepEqual(estado.ganadores, ['m1'])
  assert.deepEqual(estado.jugadores.map(({ pasos }) => pasos), [27, 30, 9])
  assert.deepEqual(estado.jugadores.map(({ disparos }) => disparos), [10, 10, 10])
  assert.deepEqual(ronda.tickets(), [{ id: 'm0', tickets: 14 }, { id: 'm1', tickets: 20 }, { id: 'm2', tickets: 5 }])
})

test('sencillo carga y suelta con tiempo del servidor, no puede forzar coordenadas ni doble bola', () => {
  const [persona] = jugadores(1)
  persona.control = 'sencillo'
  const ronda = new Camellos({ jugadores: [persona], disposicion: crearCamellos(() => .5), ahora: 0, aleatorio: () => .5 })
  assert.equal(ronda.estadoMando('m0', 0).mando.modo, MANDO.POTENCIA)
  assert.equal(ronda.entrada('m0', { tipo: INPUT.APUNTAR, x: .5, y: .5 }, 0), false)
  assert.equal(ronda.entrada('m0', { tipo: INPUT.LANZAR, intensidad: .83 }, 0), false)
  assert.equal(ronda.entrada('m0', cargar(FASE_CARGA.INICIO), 0), true)
  assert.equal(ronda.entrada('m0', cargar(FASE_CARGA.INICIO), 100), false)
  assert.equal(ronda.estadoMando('m0', 940).mando.cargando, true)
  assert.ok(ronda.estadoMando('m0', 940).estado.potencia > .8)
  assert.equal(ronda.entrada('m0', cargar(FASE_CARGA.FIN), 940), true)
  assert.equal(ronda.entrada('m0', cargar(FASE_CARGA.FIN), 941), false)
  ronda.tick(1580)
  assert.equal(ronda.estadoHost(1580).jugadores[0].pasos, 3)
  ronda.entrada('m0', cargar(FASE_CARGA.INICIO), 2000)
  ronda.entrada('m0', cargar(FASE_CARGA.FIN), 6500)
  assert.equal(ronda.estadoHost(6500).jugadores[0].disparos, 1)
})

test('cancelar por gesto o desconexión libera la carga sin programar un lanzamiento', () => {
  const [persona] = jugadores(1)
  persona.control = 'sencillo'
  const ronda = new Camellos({ jugadores: [persona], disposicion: crearCamellos(() => .5), ahora: 0, aleatorio: () => .5 })
  ronda.entrada('m0', cargar(FASE_CARGA.INICIO), 0)
  const cancelar = normalizarAccion({ tipo: INPUT.VOTO, valor: 'cancelar-carga' })
  assert.ok(cancelar)
  assert.equal(ronda.entrada('intruso', cancelar, 700), false)
  assert.equal(ronda.estadoMando('m0', 700).mando.cargando, true)
  assert.equal(ronda.entrada('m0', cancelar, 700), true)
  assert.equal(ronda.entrada('m0', cargar(FASE_CARGA.FIN), 800), false)
  assert.equal(ronda.estadoMando('m0', 800).mando.cargando, false)
  assert.equal(ronda.estadoHost(800).jugadores[0].disparos, 0)
  assert.equal(ronda.entrada('m0', cargar(FASE_CARGA.INICIO), 801), true)
  ronda.cambioJugadores(new Set())
  assert.equal(ronda.estadoMando('m0', 900).mando.cargando, false)
  assert.equal(ronda.entrada('m0', cargar(FASE_CARGA.INICIO), 901), true)
  assert.equal(ronda.entrada('m0', cargar(FASE_CARGA.FIN), 1841), true)
  assert.equal(ronda.estadoHost(1841).jugadores[0].disparos, 1)
})

test('una visita a Camellos con CPU registra disposición, ganador, tickets y cierre exactamente una vez', () => {
  const participantes = jugadores(5)
  let ahora = 0
  const premios = []
  const cierres = []
  const disposiciones = []
  const juego = new CamelloApp({
    meta: { id: 'barracas' }, anfitrionId: () => 'm0', ahora: () => ahora, jugadores: () => participantes,
    aleatorio: () => .5, actualizar() {}, recorrido(crear) {
      const dato = crear()
      disposiciones.push(dato)
      return dato
    },
    sumarPuntos: (id, puntos) => premios.push([id, puntos]), terminar: resultado => cierres.push(resultado),
  })
  juego.init()
  juego.onPlayerInput('m0', { tipo: INPUT.VOTO, valor: 'camellos' }, 0)
  const estado = () => juego.getHostState().juego.estado
  assert.equal(estado().etapa, 'camellos')
  assert.deepEqual(disposiciones, [crearCamellos(() => .5)])
  assert.equal(juego.getPlayerState('m0').mando.modo, MANDO.APUNTAR)
  while (estado().etapa === 'camellos' && ahora <= 90000) {
    ahora += 100
    juego.tick(ahora)
    for (const { id, cpu } of participantes) {
      if (!cpu || estado().etapa !== 'camellos') continue
      const input = juego.turnoCpu(id, 'dificil')
      if (input) juego.onPlayerInput(id, input, ahora)
    }
  }
  assert.equal(estado().etapa, 'tickets')
  assert.deepEqual(estado().ganadores, ['m1', 'm2', 'm3', 'm4'])
  assert.deepEqual(estado().tickets.map(({ puntos }) => puntos), [20, 20, 20, 20, 0])
  assert.equal(premios.length, 4)
  juego.onPlayerInput('m2', { tipo: INPUT.VOTO, valor: 'terminar' }, ahora)
  assert.equal(cierres.length, 0)
  ahora += 7000
  juego.tick(ahora)
  assert.equal(estado().etapa, 'feria')
  juego.onPlayerInput('m0', { tipo: INPUT.VOTO, valor: 'terminar' }, ahora)
  assert.equal(cierres.length, 1)
  assert.equal(cierres[0].length, 5)
})
