import assert from 'node:assert/strict'
import test from 'node:test'
import { crearAudioFeria } from '../apps/barracas/host.js'

function salidaFalsa() {
  const tonos = []
  const conexiones = []
  const contexto = {
    currentTime: 0,
    createOscillator() {
      const tono = {
        frequency: {}, paradas: [],
        connect() { return this },
        start(t) { this.inicio = t },
        stop(t) { this.paradas.push(t) },
        disconnect() { this.desconectado = true },
      }
      tonos.push(tono)
      return tono
    },
    createGain() {
      return {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect(destino) { conexiones.push(destino) },
        disconnect() {},
      }
    },
  }
  return { salida: { context: contexto }, tonos, conexiones, contexto }
}

test('la música espera desbloqueo, respeta silencio y no duplica el motivo al actualizar', () => {
  const { salida, tonos, conexiones, contexto } = salidaFalsa()
  let disponible = false
  const audio = crearAudioFeria(() => disponible ? salida : null)
  audio.actualizar({ etapa: 'feria' })
  assert.equal(tonos.length, 0)
  disponible = true
  audio.sincronizar()
  const frase = tonos.length
  assert.ok(frase > 10)
  assert.ok(conexiones.every(destino => destino === salida))
  assert.ok(new Set(tonos.map(({ frequency }) => frequency.value)).size > 5)
  audio.actualizar({ etapa: 'feria' })
  audio.sincronizar()
  assert.equal(tonos.length, frase)
  contexto.currentTime = 6
  audio.sincronizar()
  assert.equal(tonos.length, 2 * frase)

  disponible = false
  audio.sincronizar()
  assert.ok(tonos.every(tono => tono.desconectado && tono.paradas.length === 2))
  contexto.currentTime = 12
  audio.sincronizar()
  assert.equal(tonos.length, 2 * frase)
  disponible = true
  audio.sincronizar()
  assert.equal(tonos.length, 3 * frase)
  audio.actualizar({ etapa: 'dardos' })
  assert.ok(tonos.every(tono => tono.desconectado))
  contexto.currentTime = 23
  audio.sincronizar()
  assert.equal(tonos.length, 3 * frase)
  audio.desmontar()
})

test('acierto, bola y tickets suenan una vez; reconectar no reproduce la última jugada', () => {
  const { salida, tonos } = salidaFalsa()
  let disponible = true
  const audio = crearAudioFeria(() => disponible ? salida : null)
  const dardos = disparo => ({
    etapa: 'dardos', atraccion: 'globos',
    jugadores: [{ id: 'm1', disparos: disparo, ultimo: { x: 0, puntos: 20, disparo } }],
  })
  audio.actualizar(dardos(1))
  assert.equal(tonos.length, 0)
  audio.actualizar(dardos(2))
  assert.equal(tonos.length, 2)
  audio.actualizar(dardos(2))
  assert.equal(tonos.length, 2)
  disponible = false
  audio.actualizar(dardos(3))
  assert.equal(tonos.length, 2)
  disponible = true
  audio.actualizar(dardos(3))
  assert.equal(tonos.length, 2)
  const tickets = { ...dardos(3), etapa: 'tickets' }
  audio.actualizar(tickets)
  audio.actualizar(tickets)
  assert.equal(tonos.length, 6)
  audio.desmontar()
  assert.ok(tonos.every(tono => tono.desconectado))
  const nuevaVista = crearAudioFeria(() => salida)
  nuevaVista.actualizar(tickets)
  assert.equal(tonos.length, 6)
  nuevaVista.desmontar()

  const camellos = crearAudioFeria(() => salida)
  camellos.actualizar({ etapa: 'camellos', jugadores: [{ id: 'm1', rodando: false, disparos: 0 }] })
  const bola = { etapa: 'camellos', jugadores: [{ id: 'm1', rodando: true, disparos: 1 }] }
  camellos.actualizar(bola)
  camellos.actualizar(bola)
  assert.equal(tonos.length, 8)
  camellos.actualizar({ etapa: 'camellos', jugadores: [{ id: 'm1', rodando: false, disparos: 1,
    ultimo: { x: 0, valor: 2, disparo: 1 } }] })
  assert.equal(tonos.length, 10)
  camellos.desmontar()
})
