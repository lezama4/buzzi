import assert from 'node:assert/strict'
import { test } from 'node:test'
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

test('reserva cada perfil para su dispositivo incluso desconectado y permite recuperarlo', () => {
  const salas = new Salas()
  const sala = salas.crear()
  const unirse = (perfilId, tokenDispositivo) => salas.unirse({ sala: sala.codigo, perfilId, tokenDispositivo })
  const primero = unirse('atxitxe')
  assert.equal(primero.jugadorId, 'atxitxe')
  assert.match(primero.tokenDispositivo, /^[a-f0-9]{32}$/)
  assert.equal(sala.anfitrionId, 'atxitxe')
  assert.equal(sala.jugadores[0].control, 'sencillo')
  assert.equal(unirse('atxitxe').error, 'perfil-ocupado')
  assert.equal(unirse('leire', primero.tokenDispositivo).error, 'perfil-ocupado')
  assert.equal(unirse('leire').ok, true)

  const [jugador] = sala.jugadores
  jugador.puntos = 23
  salas.desconectar(sala, 'atxitxe')
  assert.equal(sala.anfitrionId, 'leire')
  assert.equal(unirse('atxitxe').error, 'perfil-ocupado')
  assert.deepEqual(salas.tarjetas(sala.codigo).perfiles[0], {
    id: 'atxitxe', nombre: 'Atxitxe', apodo: null, avatar: '🦉', color: '#8e24aa', ocupado: true,
  })
  const recuperado = unirse('atxitxe', primero.tokenDispositivo)
  assert.equal(recuperado.jugadorId, 'atxitxe')
  assert.equal(recuperado.tokenDispositivo, primero.tokenDispositivo)
  assert.equal(sala.anfitrionId, 'leire')
  assert.equal(jugador.puntos, 23)
  assert.equal(jugador.conectado, true)
})

test('permite liberar y ocupar un perfil, sin inventar perfiles ni revelar el dispositivo', () => {
  const salas = new Salas()
  const { codigo } = salas.crear()
  const sala = salas.buscar(codigo)
  assert.deepEqual(salas.tarjetas('????'), { ok: false, error: 'sala-no-existe' })
  assert.equal(salas.tarjetas(codigo).perfiles.length, 5)
  assert.equal(salas.unirse({ sala: codigo, perfilId: 'visitante' }).error, 'perfil-ocupado')
  assert.equal(salas.unirse({ sala: codigo, perfilId: 'amets', tokenDispositivo: '' }).error, 'perfil-ocupado')
  const primero = salas.unirse({ sala: codigo, perfilId: 'amets' })
  assert.equal(primero.ok, true)
  assert.equal(salas.liberar(sala, 'amets'), true)
  assert.equal(sala.anfitrionId, null)
  assert.equal(salas.tarjetas(codigo).perfiles.find(({ id }) => id === 'amets').ocupado, false)
  assert.equal(salas.unirse({
    sala: codigo, perfilId: 'amets', tokenDispositivo: primero.tokenDispositivo,
  }).error, 'perfil-ocupado')
  const segundo = salas.unirse({ sala: codigo, perfilId: 'amets' })
  assert.equal(segundo.ok, true)
  assert.notEqual(segundo.tokenDispositivo, primero.tokenDispositivo)
  assert.equal(sala.jugadores[0].nivel, 'nino')
  assert.equal('tokenDispositivo' in sala.jugadores[0], false)
})
