import assert from 'node:assert/strict'
import test from 'node:test'
import Penaltis from '../apps/penaltis/server.js'
import { FASE_CARGA, INPUT } from '../core/compartido/eventos.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

const PLAZO_TIRO = 20000
const PRESENTACION = 2500

function preparar() {
  const jugadores = ['A', 'B'].map(id => ({ id, nombre: id, conectado: true, cpu: false }))
  let ahora = 0
  let fin
  const { ctx, registro } = crearCtxFalso({ jugadores, ahora: () => ahora, aleatorio: () => .5 })
  ctx.terminar = resultados => { fin = resultados }
  const juego = new Penaltis(ctx)
  juego.init()
  for (const jugador of jugadores) juego.onPlayerInput(jugador.id, { tipo: INPUT.CONFIRMAR }, ahora)
  return {
    estado: () => juego.getHostState().juego.estado,
    mando: id => juego.getPlayerState(id).mando,
    get hora() { return ahora },
    get fin() { return fin },
    registro,
    avanzar(ms) { ahora += ms; juego.tick(ahora) },
    enviar(id, entrada) { juego.onPlayerInput(id, entrada, ahora) },
  }
}

test('dos participantes alternan sin esperas largas y conservan la potencia', t => {
  const partida = preparar()
  const acciones = new Map([['A', [0]], ['B', [0]]])
  for (let intento = 0; intento < 10; intento++) {
    const { tiradorId, porteroId } = partida.estado()
    assert.equal(tiradorId, intento % 2 ? 'B' : 'A')
    assert.equal(porteroId, intento % 2 ? 'A' : 'B')
    partida.enviar(tiradorId, { tipo: INPUT.APUNTAR, x: .5, y: .5 })
    acciones.get(tiradorId).push(partida.hora)
    partida.avanzar(100)
    partida.enviar(porteroId, { tipo: INPUT.APUNTAR, x: .5, y: .5 })
    acciones.get(porteroId).push(partida.hora)
    partida.avanzar(100)
    partida.enviar(tiradorId, { tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO })
    acciones.get(tiradorId).push(partida.hora)
    partida.avanzar(100)
    partida.enviar(porteroId, { tipo: INPUT.CONFIRMAR })
    acciones.get(porteroId).push(partida.hora)
    const carga = intento % 2 ? 1000 : 400
    partida.avanzar(carga - 100)
    assert.equal(partida.mando(tiradorId).cargaTranscurridaMs, carga)
    partida.enviar(tiradorId, { tipo: INPUT.CARGAR, fase: FASE_CARGA.FIN })
    acciones.get(tiradorId).push(partida.hora)
    assert.equal(partida.estado().ultimo.resultado, 'parada')
    assert.equal(partida.estado().ultimo.potencia, carga / 1600)
    partida.avanzar(PRESENTACION)
  }
  // Todo paradas: 0–0, así que toca desempate.
  assert.equal(partida.fin, undefined)
  assert.equal(partida.estado().muerteSubita, true)
  for (const [id, tiempos] of acciones) {
    tiempos.push(partida.hora)
    const espera = Math.max(...tiempos.slice(1).map((hora, i) => hora - tiempos[i]))
    assert.ok(espera < 30000)
    t.diagnostic(`${id}: espera máxima ${espera} ms`)
  }
})

test('falta un rol: el plazo resuelve cada tiro y, si no tira nadie, no hay desempate infinito', () => {
  for (const rol of ['portero', 'tirador']) {
    const partida = preparar()
    const tiros = []
    for (let intento = 0; intento < 10; intento++) {
      const { tiradorId, porteroId } = partida.estado()
      if (rol === 'portero') {
        partida.enviar(porteroId, { tipo: INPUT.CONFIRMAR })
        assert.equal(partida.mando(porteroId).hecho, true)
        partida.avanzar(PLAZO_TIRO - 1)
      } else {
        partida.enviar(tiradorId, { tipo: INPUT.APUNTAR, x: .5, y: .5 })
        partida.enviar(tiradorId, { tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO })
        partida.avanzar(800)
        partida.enviar(tiradorId, { tipo: INPUT.CARGAR, fase: FASE_CARGA.FIN })
        assert.equal(partida.mando(tiradorId).hecho, true)
        partida.avanzar(PLAZO_TIRO - 801)
      }
      assert.equal(partida.estado().ultimo, null)
      partida.avanzar(1)
      tiros.push(partida.estado().ultimo.resultado)
      assert.equal(partida.estado().ultimo.potencia, rol === 'portero' ? null : .5)
      partida.avanzar(PRESENTACION)
    }
    assert.deepEqual(tiros, Array(10).fill(rol === 'portero' ? 'tiempo' : 'parada'))
    assert.equal(partida.hora, 225000)
    // Sin tirador se corta; con tiros de verdad se sigue hasta que alguien falle.
    assert.equal(Boolean(partida.fin), rol === 'portero')
    assert.equal(partida.estado().muerteSubita, rol === 'tirador')
  }
})
