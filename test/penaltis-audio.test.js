import assert from 'node:assert/strict'
import test from 'node:test'
import { crearAudioEstadio, montar } from '../apps/penaltis/host.js'

function salidaFalsa() {
  const fuentes = []
  const buffers = []
  const conexiones = []
  const param = () => ({
    ajustes: [],
    setValueAtTime(...args) { this.ajustes.push(args) },
    exponentialRampToValueAtTime(...args) { this.ajustes.push(args) },
  })
  const nodo = () => ({
    connect(destino) { this.destino = destino; conexiones.push(destino); return destino },
    disconnect() { this.desconectado = true },
  })
  function fuente(tipo) {
    const pieza = {
      ...nodo(), tipo, frequency: param(), paradas: [],
      start(inicio) { this.inicio = inicio },
      stop(tiempo) { this.paradas.push(tiempo) },
    }
    fuentes.push(pieza)
    return pieza
  }
  const contexto = {
    sampleRate: 8000, currentTime: 0,
    createOscillator: () => fuente('tono'),
    createBufferSource: () => fuente('ruido'),
    createBiquadFilter: () => ({ ...nodo(), frequency: {}, Q: {} }),
    createGain: () => ({ ...nodo(), gain: param() }),
    createBuffer(canales, longitud) {
      assert.equal(canales, 1)
      const datos = new Float32Array(longitud)
      const buffer = { getChannelData: () => datos }
      buffers.push(buffer)
      return buffer
    },
  }
  return { salida: { context: contexto }, contexto, fuentes, buffers, conexiones }
}

const preparar = ronda => ({ ronda, fase: 'preparar', ultimo: null })
const resultado = (ronda, nombre) => ({ ronda, fase: 'resultado', ultimo: { resultado: nombre } })

test('el murmullo espera el desbloqueo, no se duplica y se desmonta respetando la salida común', () => {
  const { salida, contexto, fuentes, buffers, conexiones } = salidaFalsa()
  let disponible = false
  const audio = crearAudioEstadio(() => disponible ? salida : null)
  audio.actualizar(preparar(1))
  assert.equal(fuentes.length, 0)
  disponible = true
  audio.sincronizar()
  assert.equal(fuentes.length, 1)
  assert.equal(fuentes[0].loop, true)
  assert.ok(conexiones.includes(salida))
  const muestras = buffers[0].getChannelData(0)
  assert.ok(muestras.some(muestra => muestra > .01))
  assert.equal(muestras[0] === 0 && muestras.at(-1) === 0, true)
  contexto.currentTime = 3
  audio.sincronizar()
  audio.actualizar(preparar(1))
  assert.equal(fuentes.length, 1)

  disponible = false
  audio.sincronizar()
  assert.ok(fuentes[0].desconectado)
  assert.equal(fuentes[0].paradas.length, 1)
  disponible = true
  audio.sincronizar()
  assert.equal(fuentes.length, 2)
  assert.equal(buffers.length, 1)
  audio.desmontar()
  audio.sincronizar()
  audio.actualizar(preparar(2))
  assert.equal(fuentes.length, 2)
  assert.ok(fuentes.every(fuente => fuente.desconectado))
})

test('silbato de tiro nuevo y reacciones distintas solo con un resultado público nuevo', () => {
  const { salida, contexto, fuentes } = salidaFalsa()
  const audio = crearAudioEstadio(() => salida)
  audio.actualizar({ ...preparar(1), ultimo: { resultado: 'gol' } })
  assert.equal(fuentes.length, 1, 'No debe emitir ni golpeo ni reacción en preparación.')
  const firmas = new Set()
  for (const [indice, nombre] of ['gol', 'poste', 'larguero', 'parada'].entries()) {
    const ronda = indice + 1
    contexto.currentTime += 2.5
    if (ronda > 1) {
      const antes = fuentes.length
      audio.actualizar(preparar(ronda))
      audio.actualizar(preparar(ronda))
      const silbato = fuentes.slice(antes)
      assert.equal(silbato.length, 2)
      assert.ok(silbato.every(({ frequency }) => frequency.ajustes[0][0] > 1000))
    }
    const antes = fuentes.length
    audio.actualizar(resultado(ronda, nombre))
    const efectos = fuentes.slice(antes)
    assert.equal(efectos[0].tipo, 'ruido')
    assert.equal(efectos[0].destino.frequency.value, 510)
    assert.ok(efectos.every(({ inicio }) => inicio > contexto.currentTime))
    const reaccion = efectos.filter(({ inicio }) => inicio - contexto.currentTime > .5)
    assert.ok(reaccion.length > 0)
    firmas.add(reaccion.map(pieza => pieza.frequency.ajustes[0]?.[0] ?? pieza.destino.frequency.value).join(','))
    audio.actualizar(resultado(ronda, nombre))
    if (ronda > 1) audio.actualizar(resultado(ronda - 1, 'gol'))
    assert.equal(fuentes.length, antes + efectos.length)
  }
  assert.equal(firmas.size, 3, 'El poste y el larguero comparten metal; gol y parada deben ser distintos.')
  const antes = fuentes.length
  audio.actualizar(resultado(5, 'tiempo'))
  assert.equal(fuentes.length, antes, 'Por tiempo no hubo golpe de balón.')
  audio.desmontar()
})

test('ni reconectar sobre el resultado ni recuperar el audio reproduce un tiro perdido', () => {
  const { salida, fuentes } = salidaFalsa()
  let disponible = true
  const audio = crearAudioEstadio(() => disponible ? salida : null)
  audio.actualizar(resultado(4, 'gol'))
  audio.actualizar(resultado(4, 'gol'))
  assert.equal(fuentes.length, 1, 'Al reconectar solo vuelve el murmullo.')
  audio.actualizar(preparar(5))
  disponible = false
  audio.actualizar(resultado(5, 'parada'))
  const antes = fuentes.length
  disponible = true
  audio.actualizar(resultado(5, 'parada'))
  assert.equal(fuentes.length, antes + 1)
  assert.equal(fuentes.at(-1).loop, true)
  audio.desmontar()

  const remontada = crearAudioEstadio(() => salida)
  remontada.actualizar(preparar(5))
  assert.equal(fuentes.filter(fuente => fuente.loop && !fuente.desconectado).length, 1)
  remontada.desmontar()
})

test('montar la tele sondea la salida; navegar desmonta sus fuentes y su intervalo', t => {
  const anterior = globalThis.document
  globalThis.document = { createElement: () => ({
    classList: { add() {} }, style: {}, append() {}, replaceChildren() {},
  }) }
  t.after(() => { globalThis.document = anterior })
  const intervalos = new Map()
  t.mock.method(globalThis, 'setInterval', accion => { intervalos.set(1, accion); return 1 })
  t.mock.method(globalThis, 'clearInterval', id => intervalos.delete(id))
  const { salida, fuentes } = salidaFalsa()
  const contenedor = { classList: { add() {} }, replaceChildren() {} }
  const vista = montar(contenedor, { salidaAudio: () => salida })
  vista.actualizar(preparar(1))
  assert.equal(intervalos.size, 1)
  const sondeo = intervalos.get(1)
  sondeo()
  assert.equal(fuentes.length, 1)
  vista.desmontar()
  assert.equal(intervalos.size, 0)
  assert.ok(fuentes[0].desconectado)
  sondeo()
  assert.equal(fuentes.length, 1)
})

test('la emisión 3D respira en preparación, calla al cargar el plano y estalla solo al llegar el balón', t => {
  t.mock.method(performance, 'now', () => 0)
  const { salida, contexto, fuentes } = salidaFalsa()
  const audio = crearAudioEstadio(() => salida, () => true)
  audio.actualizar(preparar(1))
  const ajustes = fuentes[0].destino.destino.gain.ajustes
  assert.ok(ajustes.some(([v, t]) => v === .055 && t === .52))
  assert.ok(ajustes.some(([v, t]) => v === .002 && t === 2.15))
  const cantidad = ajustes.length
  contexto.currentTime = .35
  audio.sincronizar()
  assert.equal(ajustes.length, cantidad)
  contexto.currentTime = 3
  audio.actualizar(resultado(1, 'gol'))
  const golpe = fuentes[1]
  assert.ok(Math.abs(golpe.inicio - 3.47) < 1e-8)
  assert.ok(fuentes.slice(3).every(f => f.inicio >= 4.11 - 1e-8))
  const total = fuentes.length
  audio.actualizar(resultado(1, 'gol'))
  assert.equal(fuentes.length, total)
  audio.desmontar()
  assert.ok(fuentes.every(f => f.desconectado))
})

test('la grada suena al contacto de 2D o inmediatamente sin movimiento', () => {
  for (const demora of [850, 0]) {
    const { salida, contexto, fuentes } = salidaFalsa()
    const audio = crearAudioEstadio(() => salida)
    audio.actualizar(preparar(1))
    contexto.currentTime = 3
    audio.actualizar(resultado(1, 'gol'), demora)
    assert.equal(fuentes[3].inicio, 3 + demora / 1000)
    audio.desmontar()
  }
})
