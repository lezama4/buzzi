import assert from 'node:assert/strict'
import test from 'node:test'
import { montar } from '../apps/penaltis/host.js'
import Penaltis from '../apps/penaltis/server.js'
import { FASE_CARGA, INPUT } from '../core/compartido/eventos.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

function preparar(cantidad) {
  const jugadores = Array.from({ length: cantidad }, (_, i) => ({
    id: 'm' + i, nombre: 'Perfil sintético ' + i, conectado: true, cpu: false,
  }))
  let ahora = 0
  let fin
  const { ctx } = crearCtxFalso({ jugadores, ahora: () => ahora, aleatorio: () => .5 })
  ctx.terminar = resultados => { fin = resultados }
  const juego = new Penaltis(ctx)
  juego.init()
  return {
    juego, jugadores,
    estado: () => juego.getHostState().juego.estado,
    get fin() { return fin },
    avanzar(ms) { ahora += ms; juego.tick(ahora) },
    enviar(id, entrada) { juego.onPlayerInput(id, entrada, ahora) },
  }
}

function tiro(p, gol) {
  const { tiradorId, porteroId } = p.estado()
  p.enviar(tiradorId, { tipo: INPUT.APUNTAR, x: gol ? .9 : .5, y: .5 })
  p.enviar(porteroId, { tipo: INPUT.APUNTAR, x: gol ? .1 : .5, y: .5 })
  p.enviar(tiradorId, { tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO })
  p.avanzar(300)
  p.enviar(porteroId, { tipo: INPUT.CONFIRMAR })
  p.avanzar(400)
  p.enviar(tiradorId, { tipo: INPUT.CARGAR, fase: FASE_CARGA.FIN })
  assert.equal(p.estado().ultimo.resultado, gol ? 'gol' : 'parada')
}

test('liguilla de tres acumula solo tandas cerradas, incluida muerte súbita, y conserva el empate final', () => {
  const p = preparar(3)
  assert.equal(p.estado().clasificacion.length, 3)
  assert.ok(p.estado().clasificacion.every(({ puesto, puntos }) => puesto === 1 && puntos === 0))
  const victorias = ['m0', 'm2', 'm1']
  for (const [i, ganador] of victorias.entries()) {
    const previo = p.estado().clasificacion
    assert.equal(p.estado().encuentro, i + 1)
    for (let j = 0; j < 10; j++) {
      tiro(p, true)
      assert.deepEqual(p.estado().clasificacion, previo)
      p.avanzar(2500)
    }
    assert.equal(p.estado().muerteSubita, true)
    for (let j = 0; j < 2; j++) {
      tiro(p, p.estado().tiradorId === ganador)
      assert.deepEqual(p.estado().clasificacion, previo)
      p.avanzar(2500)
    }
    assert.equal(p.estado().clasificacion.reduce((total, fila) => total + fila.puntos, 0), (i + 1) * 3)
  }
  assert.ok(p.fin)
  assert.deepEqual(p.estado().clasificacion.map(({ jugadorId, puesto, puntos, favor, contra }) =>
    [jugadorId, puesto, puntos, favor, contra]), [['m0', 1, 3, 11, 11], ['m1', 1, 3, 11, 11], ['m2', 1, 3, 11, 11]])
  assert.deepEqual(p.fin.map(({ puesto }) => puesto), [1, 1, 1])
})

test('liguilla de cinco incluye a quienes no juegan la tanda activa y mantiene privada la preparación', () => {
  const p = preparar(5)
  const inicial = p.estado().clasificacion
  assert.deepEqual(inicial.map(({ jugadorId }) => jugadorId), ['m0', 'm1', 'm2', 'm3', 'm4'])
  p.enviar('m0', { tipo: INPUT.APUNTAR, x: .23, y: .37 })
  p.enviar('m1', { tipo: INPUT.APUNTAR, x: .68, y: .51 })
  const preparando = p.estado()
  assert.deepEqual(preparando.clasificacion, inicial)
  assert.equal(preparando.ultimo, null)
  assert.doesNotMatch(JSON.stringify(preparando), /objetivo|parada|0.23|0.37|0.68|0.51/)
  assert.equal(Object.hasOwn(p.juego.getPlayerState('m0'), 'clasificacion'), false)
  p.avanzar(100)
  // Con 5 participantes la tanda es de 2 tiros por lado: 4 tiros cierran el cruce.
  for (let i = 0; i < 4; i++) {
    tiro(p, i % 2 === 0)
    assert.deepEqual(p.estado().clasificacion, inicial)
    p.avanzar(2500)
  }
  const cerrada = p.estado().clasificacion
  assert.deepEqual(cerrada.map(({ jugadorId, puesto, puntos, favor, contra }) => [jugadorId, puesto, puntos, favor, contra]), [
    ['m0', 1, 3, 2, 0], ['m2', 2, 0, 0, 0], ['m3', 2, 0, 0, 0], ['m4', 2, 0, 0, 0], ['m1', 5, 0, 0, 2],
  ])
  assert.deepEqual(p.estado().jugadores.map(({ id }) => id), ['m0', 'm2'])
  tiro(p, true)
  assert.deepEqual(p.estado().clasificacion, cerrada)
  assert.deepEqual(p.estado().goles, [1, 0])
})

test('con 4 participantes una tanda igualada es empate y no hay muerte súbita', () => {
  const p = preparar(4)
  for (let i = 0; i < 6; i++) {
    tiro(p, true)
    assert.equal(p.estado().muerteSubita, false)
    p.avanzar(2500)
  }
  const [m0, m1] = ['m0', 'm1'].map(id => p.estado().clasificacion.find(({ jugadorId }) => jugadorId === id))
  assert.deepEqual([m0.puntos, m0.favor, m0.contra, m1.puntos], [1, 3, 3, 1])
  assert.equal(p.estado().encuentro, 2)
})

test('el duelo conserva el contrato sin clasificación durante el tiro y después de resolverlo', () => {
  const p = preparar(2)
  assert.equal(Object.hasOwn(p.estado(), 'clasificacion'), false)
  tiro(p, true)
  assert.equal(Object.hasOwn(p.estado(), 'clasificacion'), false)
  assert.deepEqual(p.estado().goles, [1, 0])
})

function elemento(tipo) {
  return {
    tipo, hijos: [], dataset: {}, atributos: {}, style: {}, classList: { add() {} },
    setAttribute(clave, valor) { this.atributos[clave] = valor },
    append(...hijos) { for (const hijo of hijos) hijo.padre = this; this.hijos.push(...hijos) },
    replaceChildren(...hijos) { this.hijos = []; this.append(...hijos) },
    remove() { this.padre.hijos = this.padre.hijos.filter(hijo => hijo !== this) },
  }
}

test('la tele conserva marcador y campo del duelo; en liguilla respeta el orden, incluso empatados', t => {
  const anterior = globalThis.document
  globalThis.document = { createElement: elemento }
  t.after(() => { globalThis.document = anterior })
  const contenedor = elemento('div')
  const vista = montar(contenedor)
  const base = { fase: 'preparar', ronda: 1, historial: [[true], []], goles: [1, 0],
    jugadores: [{ id: 'm0', nombre: 'Sol' }, { id: 'm1', nombre: 'Luna' }] }
  vista.actualizar(base)
  const [escena] = contenedor.hijos
  const [, marcador, campo] = escena.hijos
  assert.equal(escena.hijos.length, 4)
  assert.deepEqual(marcador.hijos.map(({ hijos }) => hijos[1].textContent), ['1', '0'])

  const nombres = ['Vera', 'Alba', 'Nora', 'Inés', 'Cora']
  const clasificacion = nombres.map((nombre, i) => ({
    nombre, puesto: i < 2 ? 1 : 3, puntos: i < 2 ? 3 : 0, favor: 0, contra: 0,
  }))
  vista.actualizar({ ...base, clasificacion })
  assert.equal(escena.dataset.liguilla, 'true')
  assert.equal(escena.hijos[1], marcador)
  assert.equal(escena.hijos[2], campo)
  const [tabla] = escena.hijos[4].hijos
  const [leyenda, , cuerpo] = tabla.hijos
  assert.equal(leyenda.textContent, 'Liguilla · Tandas cerradas')
  assert.deepEqual(cuerpo.hijos.map(({ hijos }) => hijos[1].textContent), nombres)
  assert.deepEqual(cuerpo.hijos.map(({ hijos }) => hijos[0].textContent), ['1º', '1º', '3º', '3º', '3º'])
  const filas = cuerpo.hijos
  vista.actualizar({ ...base, clasificacion: structuredClone(clasificacion) })
  assert.equal(cuerpo.hijos, filas)

  vista.actualizar(base)
  assert.equal(escena.hijos.length, 4)
  assert.equal(escena.dataset.liguilla, undefined)
  vista.desmontar()
})
