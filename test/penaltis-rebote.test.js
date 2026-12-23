import assert from 'node:assert/strict'
import test from 'node:test'
import { montar } from '../apps/penaltis/host.js'
import Penaltis, { resolverTiro } from '../apps/penaltis/server.js'
import { FASE_CARGA, INPUT } from '../core/compartido/eventos.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

const resolver = (x, y, parada = { x: .5, y: .5 }, azar = () => .5) => resolverTiro({
  objetivo: { x, y }, parada, cargaMs: 700, tiempoParada: 1200, azar,
})

test('postes, larguero y parada comparten el contacto del vuelo con el rebote sin cambiar x/y de resolución', () => {
  for (const [x, y, resultado, contacto] of [
    [.01, .5, 'poste', { x: 0, y: .5 }],
    [.99, .5, 'poste', { x: 1, y: .5 }],
    [.5, .01, 'larguero', { x: .5, y: 0 }],
    [.01, .01, 'larguero', { x: .01, y: 0 }],
    [.625, .375, 'parada', { x: .625, y: .375 }],
  ]) {
    let sorteos = 0
    const tiro = resolver(x, y, { x: .5, y: .5 }, () => { sorteos++; return .5 })
    assert.equal(sorteos, 2)
    assert.equal(tiro.resultado, resultado)
    assert.deepEqual({ x: tiro.x, y: tiro.y }, { x, y })
    assert.equal(tiro.trayectoria.length, 9)
    assert.equal(tiro.rebote.length, 5)
    assert.deepEqual(tiro.trayectoria.at(-1), contacto)
    assert.deepEqual(tiro.rebote[0], contacto)
    assert.ok(tiro.rebote.every(punto => [punto.x, punto.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)))
    const final = tiro.rebote.at(-1)
    if (resultado === 'poste') assert.ok(contacto.x === 0 ? final.x > contacto.x : final.x < contacto.x)
    else assert.ok(final.y > contacto.y)
    const pasos = tiro.rebote.slice(1).map((punto, i) =>
      Math.hypot(punto.x - tiro.rebote[i].x, punto.y - tiro.rebote[i].y))
    for (let i = 1; i < pasos.length; i++) assert.ok(pasos[i] < pasos[i - 1])
  }
})

test('el rebote de una parada en el borde permanece dentro; gol y fuera no tienen segundo tramo', () => {
  const parada = resolver(.5, 1, { x: .5, y: 1 })
  assert.equal(parada.resultado, 'parada')
  assert.deepEqual(parada.rebote[0], { x: .5, y: 1 })
  assert.ok(parada.rebote.at(-1).x > .5)
  assert.ok(parada.rebote.every(({ x, y }) => x <= 1 && y <= 1))
  const gol = resolver(.9, .5, { x: .1, y: .5 })
  const fuera = resolver(1, .5, { x: 0, y: .5 }, () => 1)
  assert.equal(gol.resultado, 'gol')
  assert.equal(fuera.resultado, 'fuera')
  for (const tiro of [gol, fuera]) {
    assert.equal(Object.hasOwn(tiro, 'rebote'), false)
    assert.equal(tiro.trayectoria.length, 9)
  }
})

function partida() {
  let ahora = 0
  const jugadores = ['a', 'b'].map(id => ({
    id, nombre: 'Perfil sintético ' + id, conectado: true, cpu: false,
  }))
  const { ctx, registro } = crearCtxFalso({ jugadores, ahora: () => ahora, aleatorio: () => .5 })
  const juego = new Penaltis(ctx)
  juego.init()
  for (const jugador of jugadores) juego.onPlayerInput(jugador.id, { tipo: INPUT.CONFIRMAR }, ahora)
  return {
    juego, registro,
    estado: () => juego.getHostState().juego.estado,
    avanzar(ms) { ahora += ms; juego.tick(ahora) },
    enviar(id, entrada) { juego.onPlayerInput(id, entrada, ahora) },
  }
}

test('publica rebote solo tras resolver; deja intactos el fallo y el plazo, y suena al llegar el balón', () => {
  const p = partida()
  p.enviar('a', { tipo: INPUT.APUNTAR, x: .625, y: .375 })
  p.enviar('b', { tipo: INPUT.APUNTAR, x: .6, y: .4 })
  p.enviar('b', { tipo: INPUT.CONFIRMAR })
  p.enviar('a', { tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO })
  p.avanzar(700)
  assert.equal(p.estado().ultimo, null)
  assert.doesNotMatch(JSON.stringify(p.estado()), /rebote|0.625|0.375/)
  p.enviar('a', { tipo: INPUT.CARGAR, fase: FASE_CARGA.FIN })
  assert.equal(p.estado().ultimo.resultado, 'parada')
  assert.deepEqual(p.estado().ultimo.rebote[0], { x: .625, y: .375 })
  assert.deepEqual(p.estado().goles, [0, 0])
  assert.deepEqual(p.estado().historial, [[false], []])
  assert.ok(!JSON.stringify(p.juego.getPlayerState('a')).includes('rebote'))
  // Ni el sonido ni el presentador cuentan el resultado antes de que se vea.
  p.avanzar(1109)
  assert.deepEqual(p.registro.eventosHost, [])
  p.avanzar(1)
  assert.deepEqual(p.registro.eventosHost, [{ tipo: 'sonido', datos: { nombre: 'fallo' } }])

  p.avanzar(1389)
  assert.equal(p.estado().fase, 'resultado')
  p.avanzar(1)
  assert.equal(p.estado().fase, 'preparar')
  assert.equal(p.estado().ultimo, null)
  assert.equal(p.registro.eventosHost.length, 1)
})

test('agotar el tiempo no crea una trayectoria ni un rebote', () => {
  const p = partida()
  p.avanzar(20000)
  const tiro = p.estado().ultimo
  assert.equal(tiro.resultado, 'tiempo')
  assert.deepEqual(tiro.trayectoria, [])
  assert.equal(Object.hasOwn(tiro, 'rebote'), false)
})

function vista(t, reducido = false) {
  function elemento() {
    return {
      hijos: [], style: {}, dataset: {}, clientWidth: 100, clientHeight: 100,
      classList: { add() {} },
      append(...hijos) { this.hijos.push(...hijos) },
      replaceChildren(...hijos) { this.hijos = hijos },
      animate(pasos, opciones) {
        const registro = { pasos, opciones, cancelada: false, cancel() { this.cancelada = true } }
        this.animaciones ??= []
        this.animaciones.push(registro)
        return registro
      },
    }
  }
  const anterior = { document: globalThis.document, window: globalThis.window }
  globalThis.document = { createElement: elemento }
  globalThis.window = { matchMedia: () => ({ matches: reducido }) }
  t.after(() => Object.assign(globalThis, anterior))
  const contenedor = elemento()
  const sonidos = []
  const montaje = montar(contenedor, { sonido: nombre => sonidos.push(nombre) })
  const porteria = contenedor.hijos[0].hijos[2].hijos[1]
  return { ...montaje, portero: porteria.hijos[1], balon: porteria.hijos[2], sonidos }
}

const paradaPublica = () => ({ ...resolver(.625, .375, { x: .6, y: .4 }), parada: { x: .6, y: .4 } })

test('la tele une los tramos sin salto a 850 ms, termina en reposo y no repite animación ni sonido', t => {
  const p = vista(t)
  const tiro = paradaPublica()
  p.actualizar({ fase: 'preparar', ronda: 1, ultimo: tiro })
  assert.equal(p.balon.hidden, true)
  assert.deepEqual(p.portero.style, { left: '50%', top: '75%' })
  assert.equal(p.balon.animaciones, undefined)

  const estado = { fase: 'resultado', ronda: 1, ultimo: tiro }
  p.actualizar(estado)
  const [vuelo] = p.balon.animaciones
  assert.deepEqual(p.portero.style, { left: '62.5%', top: '37.5%' })
  assert.equal(vuelo.opciones.duration, 1210)
  assert.equal(vuelo.pasos.length, tiro.trayectoria.length + tiro.rebote.length - 1)
  assert.equal(vuelo.pasos[8].offset, 850 / 1210)
  assert.equal(vuelo.pasos.at(-1).offset, 1)
  assert.equal(vuelo.pasos.at(-1).transform, 'translate(calc(-50% + 0px), calc(-50% + 0px))')
  const reposo = tiro.rebote.at(-1)
  assert.equal(p.balon.style.left, reposo.x * 100 + '%')
  assert.equal(p.balon.style.top, reposo.y * 100 + '%')
  p.actualizar(structuredClone(estado))
  assert.equal(p.balon.animaciones.length, 1)
  assert.deepEqual(p.sonidos, [])

  p.actualizar({ fase: 'preparar', ronda: 2 })
  assert.equal(vuelo.cancelada, true)
  assert.equal(p.balon.hidden, true)
  assert.deepEqual(p.portero.style, { left: '50%', top: '75%' })
  p.desmontar()
})

test('con movimiento reducido la tele solo muestra el contacto de la parada', t => {
  const p = vista(t, true)
  p.actualizar({ fase: 'resultado', ronda: 1, ultimo: paradaPublica() })
  assert.equal(p.balon.hidden, false)
  assert.deepEqual(p.balon.style, { left: '62.5%', top: '37.5%' })
  assert.deepEqual(p.portero.style, p.balon.style)
  assert.equal(p.balon.animaciones, undefined)
  p.desmontar()
})
