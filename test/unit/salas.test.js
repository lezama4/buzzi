import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FASE, NIVEL } from '../../core/compartido/eventos.js'
import { Salas } from '../../core/servidor/salas.js'

test('crea códigos no ambiguos y usa solo IP de LAN anunciadas', () => {
  const salas = new Salas({ puerto: 4567, ips: ['192.168.1.20', '10.0.0.1'] })
  const codigos = new Set()
  for (let i = 0; i < 80; i++) {
    const sala = salas.crear()
    assert.match(sala.codigo, /^[A-HJ-NP-Z]{4}$/)
    assert.equal(salas.buscar(sala.codigo.toLowerCase()), sala)
    codigos.add(sala.codigo)
  }
  assert.equal(codigos.size, 80)
  const sala = salas.crear()
  assert.equal(salas.elegirIp(sala, 'example.org'), false)
  assert.equal(salas.elegirIp(sala, '10.0.0.1'), true)
  assert.deepEqual(sala.urls, {
    host: 'http://10.0.0.1:4567/host',
    play: `http://10.0.0.1:4567/play?sala=${sala.codigo}`,
  })
})

test('acepta participantes, conserva la identidad y transfiere anfitrión al desconectar', () => {
  const salas = new Salas({ maxJugadores: 2 })
  const sala = salas.crear()
  const unirse = (nombre, datos) => salas.unirse({ sala: sala.codigo, nombre, ...datos })
  const { jugadorId: ane } = unirse(' Ane ', { avatar: '🦊', nivel: NIVEL.NINO })
  assert.match(ane, /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/)
  assert.equal(sala.anfitrionId, ane)
  assert.deepEqual(unirse('ANE'), { ok: false, error: 'nombre-repetido' })
  const { jugadorId: jon } = unirse('Jon')
  assert.deepEqual(unirse('June'), { ok: false, error: 'sala-llena' })
  assert.deepEqual(salas.unirse({}), { ok: false, error: 'sala-no-existe' })

  const [jugador, segundo] = sala.jugadores
  assert.notEqual(jugador.color, segundo.color)
  jugador.puntos = 23
  sala.fase = FASE.JUGANDO
  salas.desconectar(sala, ane)
  assert.equal(jugador.conectado, false)
  assert.equal(sala.anfitrionId, jon)
  assert.deepEqual(unirse('June'), { ok: false, error: 'partida-empezada' })
  const vuelta = unirse('Otro nombre', { jugadorId: ane, avatar: '🐟', nivel: NIVEL.ADULTO })
  assert.equal(vuelta.jugadorId, ane)
  assert.equal(sala.anfitrionId, jon)
  assert.deepEqual(jugador, {
    id: ane, nombre: 'Ane', avatar: '🦊', nivel: NIVEL.NINO, color: jugador.color,
    puntos: 23, conectado: true, equipo: null, fantasma: false,
  })
  salas.desconectar(sala, jon)
  assert.equal(sala.anfitrionId, ane)
  salas.desconectar(sala, ane)
  assert.equal(sala.anfitrionId, null)
})
