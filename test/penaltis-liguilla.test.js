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
  for (const jugador of jugadores) juego.onPlayerInput(jugador.id, { tipo: INPUT.CONFIRMAR }, ahora)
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

test('un duelo resuelto en diez tiros termina sin desempate', () => {
  const p = preparar(2)
  for (let i = 0; i < 10; i++) { tiro(p, i !== 9); p.avanzar(2500) }
  assert.equal(p.estado().muerteSubita, false)
  assert.deepEqual(p.fin.map(({ jugadorId, puesto, puntos }) => [jugadorId, puesto, puntos]),
    [['m0', 1, 100], ['m1', 2, 80]])
})

test('duelo mantiene privada la preparación y conserva los perfiles', () => {
  const p = preparar(2)
  p.enviar('m0', { tipo: INPUT.APUNTAR, x: .23, y: .37 })
  p.enviar('m1', { tipo: INPUT.APUNTAR, x: .68, y: .51 })
  assert.equal(p.estado().ultimo, null)
  assert.doesNotMatch(JSON.stringify(p.estado()), /objetivo|parada|0.23|0.37|0.68|0.51/)
  assert.deepEqual(p.estado().jugadores.map(j => j.id), ['m0', 'm1'])
  assert.equal(Object.hasOwn(p.juego.getPlayerState('m0'), 'clasificacion'), false)
})

test('con 3, 4 y 5 el ganador se queda, juegan todos y nunca hay más de dos en el campo', () => {
  for (const cantidad of [3, 4, 5]) {
    // Gana siempre quien entra (lado 1) o siempre quien ya estaba (lado 0).
    for (const lado of [0, 1]) {
      const p = preparar(cantidad)
      const duelos = []
      while (!p.fin) {
        const { encuentro, jugadores, tiradorId, totalEncuentros } = p.estado()
        assert.equal(totalEncuentros, cantidad - 1)
        assert.equal(jugadores.length, 2)
        duelos[encuentro - 1] ??= jugadores.map(j => j.id)
        tiro(p, tiradorId === jugadores[lado].id)
        p.avanzar(2500)
      }
      assert.equal(duelos.length, cantidad - 1)
      assert.equal(new Set(duelos.flat()).size, cantidad)
      for (let i = 1; i < duelos.length; i++) assert.equal(duelos[i][0], duelos[i - 1][lado])
      assert.equal(p.fin[0].jugadorId, duelos.at(-1)[lado])
      assert.equal(p.fin.length, cantidad)
      assert.ok(p.fin.every(r => r.puntos === 120 - r.puesto * 20))
    }
  }
})

test('mientras espera, un jugador puede animar y no ve ni toca el tiro; si se va, cede el turno', () => {
  const p = preparar(4)
  const { jugadores } = p.estado()
  const [uno, dos] = p.jugadores.filter(j => !jugadores.some(({ id }) => id === j.id))
  assert.equal(p.juego.getPlayerState(uno.id).mando.rol, 'espectador')
  p.enviar(uno.id, { tipo: INPUT.CONFIRMAR })
  assert.equal(p.juego.getPlayerState(uno.id).mando.hecho, true)
  const primero = p.juego.jugadores[p.juego.cola[0]].id
  const segundo = primero === uno.id ? dos.id : uno.id
  p.juego.ctx.jugadores = () => p.jugadores.map(j => ({ ...j, conectado: j.id !== primero }))
  for (let i = 0; i < 10; i++) { tiro(p, i % 2 === 0); p.avanzar(2500) }
  assert.equal(p.estado().encuentro, 2)
  assert.equal(p.estado().jugadores[1].id, segundo)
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
    nombre, puesto: i < 2 ? 1 : 3, victorias: i < 2 ? 3 : 0, favor: 0, contra: 0,
  }))
  vista.actualizar({ ...base, clasificacion })
  assert.equal(escena.dataset.liguilla, 'true')
  assert.equal(escena.hijos[1], marcador)
  assert.equal(escena.hijos[2], campo)
  const [tabla] = escena.hijos[4].hijos
  const [leyenda, , cuerpo] = tabla.hijos
  assert.equal(leyenda.textContent, 'El ganador se queda')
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
