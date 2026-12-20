import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import Isla from '../apps/buzzi/minijuegos/isla-que-se-hunde/server.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'

const color = valor => ({ tipo: INPUT.COLOR, valor })
const hundir = { tipo: INPUT.SABOTAJE, valor: 'hundir' }

function preparar(cantidad = 3, { cpu = [], prueba = false, aleatorio = () => 0 } = {}) {
  let ahora = 0
  let finales = 0
  const jugadores = Array.from({ length: cantidad }, (_, indice) => ({
    id: 'j' + indice, nombre: 'Jugador ' + indice, avatar: '⭐', color: '#67b9ff',
    conectado: true, cpu: cpu.includes(indice),
  }))
  const puntos = new Map()
  const juego = new Isla({
    jugadores: () => jugadores, ahora: () => ahora, opciones: { prueba },
    aleatorio, actualizar() {},
    sumarPuntos(id, cantidad) { puntos.set(id, (puntos.get(id) ?? 0) + cantidad) },
    terminar() { finales++ },
  })
  juego.init()
  return {
    juego, jugadores, puntos, get finales() { return finales },
    tick(t) { ahora = t; juego.tick(t) },
  }
}

test('la ficha ofrece Isla a 2–5 participantes y admite CPU', async () => {
  const ruta = new URL('../apps/buzzi/minijuegos/isla-que-se-hunde/meta.json', import.meta.url)
  const meta = JSON.parse(await readFile(ruta, 'utf8'))
  assert.equal(meta.id, 'isla-que-se-hunde')
  assert.equal(meta.jugadores_min, 2)
  assert.equal(meta.jugadores_max, 5)
  assert.equal(meta.admite_cpu, true)
})

test('el primer sorteo dura 1,5 s y solo cae la última persona en subir', () => {
  const { juego, tick } = preparar()
  assert.deepEqual(Object.keys(juego.getHostState()).sort(),
    ['fase', 'ronda', 'segundos', 'jugadores', 'objetivo', 'caida', 'eliminadoId', 'autorTrampaId'].sort())
  assert.equal(juego.getHostState().fase, 'elegir')
  assert.equal(juego.getPlayerState('j0').mando.modo, MANDO.COLORES)
  juego.onPlayerInput('j0', color(4), 20)
  juego.onPlayerInput('j0', color(0), -1)
  juego.onPlayerInput('j0', color(0), 7000)
  assert.equal(juego.getHostState().jugadores[0].plataforma, null)
  juego.onPlayerInput('j0', color(0), 100)
  juego.onPlayerInput('j0', color(3), 101)
  juego.onPlayerInput('j1', color(0), 200)
  juego.onPlayerInput('j2', color(1), 300)
  assert.equal(juego.getPlayerState('j0').mando.hecho, true)

  tick(7000)
  assert.equal(juego.getHostState().fase, 'trampa')
  assert.equal(juego.getHostState().objetivo, 0)
  assert.match(juego.getPlayerState('j0').mando.texto, /Sorteo automático/)
  juego.onPlayerInput('j0', hundir, 8000)
  tick(8499)
  assert.equal(juego.getHostState().caida, null)
  tick(8500)
  const estado = juego.getHostState()
  assert.equal(estado.fase, 'caida')
  assert.equal(estado.caida, estado.objetivo)
  assert.equal(estado.eliminadoId, 'j1')
  assert.equal(estado.autorTrampaId, null)
  assert.deepEqual(estado.jugadores.map(({ plataforma, fantasma }) => [plataforma, fantasma]), [
    [0, false], [0, true], [1, false],
  ])
})

test('el primer fantasma fija únicamente el objetivo visible y recibe confirmación, sin prometer otra trampa final', () => {
  const entorno = preparar()
  const { juego, tick, puntos } = entorno
  juego.onPlayerInput('j0', color(0), 100)
  juego.onPlayerInput('j1', color(0), 200)
  juego.onPlayerInput('j2', color(1), 300)
  tick(7000)
  tick(8500)
  tick(11500)
  assert.equal(juego.ronda, 2)
  assert.equal(juego.getPlayerState('j1').mando.modo, MANDO.ESPERA)
  juego.onPlayerInput('j0', color(3), 11499)
  juego.onPlayerInput('j0', color(0), 11600)
  juego.onPlayerInput('j2', color(1), 11700)
  tick(18500)
  const fantasma = juego.getPlayerState('j1').mando
  assert.equal(fantasma.modo, MANDO.FANTASMA)
  assert.deepEqual(fantasma.sabotajes, [{ valor: 'hundir', etiqueta: 'Activar trampa' }])
  juego.onPlayerInput('j0', hundir, 19000)
  juego.onPlayerInput('j1', { tipo: INPUT.SABOTAJE, valor: '0' }, 19001)
  tick(19999)
  assert.equal(juego.getHostState().objetivo, 0)
  assert.equal(juego.getHostState().caida, null)
  tick(20000)
  assert.equal(juego.getHostState().objetivo, 1)
  juego.onPlayerInput('j1', { ...hundir, objetivo: 0 }, 20001)
  juego.onPlayerInput('j1', hundir, 20002)
  const estado = juego.getHostState()
  assert.equal(estado.caida, 1)
  assert.equal(estado.eliminadoId, 'j2')
  assert.equal(estado.autorTrampaId, 'j1')
  assert.equal(juego.getPlayerState('j1').mando.texto, '¡Has hundido la plataforma naranja!')
  assert.match(juego.getPlayerState('j2').mando.texto, /único superviviente/)
  assert.equal(juego.getPlayerState('j0').mando.texto, '¡Eres el último en pie!')
  assert.deepEqual([...puntos], [['j0', 100], ['j2', 20], ['j1', 5]])
  tick(23000)
  assert.equal(entorno.finales, 0)
  tick(23001)
  tick(24000)
  assert.equal(entorno.finales, 1)
})

test('la CPU juega la elección y el fantasma sin privilegios de entrada', () => {
  const { juego, tick } = preparar(3, { cpu: [1] })
  juego.onPlayerInput('j0', color(0), 50)
  juego.onPlayerInput('j2', color(1), 100)
  tick(899)
  assert.equal(juego.turnoCpu('j1'), null)
  assert.equal(juego.turnoCpu('j0'), null)
  tick(900)
  const eleccion = juego.turnoCpu('j1')
  assert.deepEqual(eleccion, color(0))
  juego.onPlayerInput('j1', eleccion, 900)
  assert.equal(juego.turnoCpu('j1'), null)
  tick(7000)
  assert.equal(juego.turnoCpu('j1'), null)
  tick(8500)
  assert.equal(juego.getHostState().eliminadoId, 'j1')
  tick(11500)
  assert.equal(juego.turnoCpu('j1'), null, 'el fantasma espera durante la elección')
  tick(18500)
  assert.equal(juego.turnoCpu('j1'), null)
  tick(19400)
  const trampa = juego.turnoCpu('j1')
  assert.deepEqual(trampa, hundir)
  juego.onPlayerInput('j1', trampa, 19400)
  assert.equal(juego.getHostState().autorTrampaId, 'j1')
  assert.equal(juego.turnoCpu('j1'), null)
})

for (const cantidad of [3, 4, 5]) {
  test(cantidad + ' participantes sin elegir: autoasignación, un caído por ronda y final acotado', () => {
    const entorno = preparar(cantidad, { aleatorio: () => 0.9 })
    const { juego, tick } = entorno
    let ahora = 0
    for (let ronda = 1; ronda < cantidad; ronda++) {
      tick(ahora += 7000)
      const trampa = juego.getHostState()
      assert.equal(trampa.fase, 'trampa')
      assert.equal(trampa.ronda, ronda)
      assert.equal(trampa.jugadores.filter(jugador => !jugador.fantasma && jugador.plataforma === 3).length,
        cantidad - ronda + 1)
      tick(ahora += ronda === 1 ? 1500 : 6000)
      const caida = juego.getHostState()
      assert.equal(caida.caida, 3)
      assert.equal(caida.autorTrampaId, null)
      assert.equal(caida.jugadores.filter(jugador => jugador.fantasma).length, ronda)
      tick(ahora += 3000)
    }
    assert.equal(entorno.finales, 1)
    assert.equal(juego.getHostState().jugadores.filter(jugador => !jugador.fantasma).length, 1)
  })
}

test('con 2 participantes hay dos vidas: dos rondas como mínimo y el herido ya puede activar la trampa', () => {
  const entorno = preparar(2, { aleatorio: () => 0.9 })
  const { juego, tick } = entorno
  assert.deepEqual(juego.getHostState().jugadores.map(({ vidas, vidasMax }) => [vidas, vidasMax]), [[2, 2], [2, 2]])
  assert.match(juego.getPlayerState('j0').mando.texto, /quedan 2 vidas/)
  let ahora = 0
  tick(ahora += 7000)
  tick(ahora += 1500)
  const primera = juego.getHostState()
  assert.equal(primera.fase, 'caida')
  const herido = primera.jugadores.find(({ id }) => id === primera.eliminadoId)
  assert.equal(herido.vidas, 1)
  assert.equal(herido.fantasma, false)
  tick(ahora += 3000)
  assert.equal(entorno.finales, 0, 'una caída no acaba el duelo')
  assert.equal(juego.getHostState().ronda, 2)
  assert.match(juego.getPlayerState(herido.id).mando.texto, /queda 1 vida/)

  tick(ahora += 7000)
  assert.equal(juego.getHostState().fase, 'trampa')
  assert.equal(juego.getPlayerState(herido.id).mando.modo, MANDO.FANTASMA)
  tick(ahora += 6000)
  assert.equal(juego.getHostState().eliminadoId, herido.id)
  tick(ahora += 3000)
  assert.equal(entorno.finales, 1)
  assert.equal(juego.getHostState().jugadores.filter(jugador => !jugador.fantasma).length, 1)
})

test('el ensayo permite ver una caída y termina sin puntos', () => {
  const entorno = preparar(4, { prueba: true })
  entorno.tick(7000)
  entorno.tick(8500)
  assert.match(entorno.juego.getPlayerState('j0').mando.texto, /Fin de la ronda de ensayo/)
  entorno.tick(11500)
  assert.equal(entorno.finales, 1)
  assert.equal(entorno.puntos.size, 0)
})

test('en el duelo la tele trata al herido como a un fantasma: anuncia su trampa y lo lista', async t => {
  const { montar } = await import('../apps/buzzi/minijuegos/isla-que-se-hunde/host.js')
  const elemento = () => {
    const pieza = { children: [], className: '', textContent: '', setAttribute() {},
      append(...hijos) { this.children.push(...hijos) }, replaceChildren(...hijos) { this.children = hijos } }
    pieza.classList = { toggle() {} }
    return pieza
  }
  const anterior = globalThis.document
  globalThis.document = { createElement: elemento }
  t.after(() => { globalThis.document = anterior })
  const textos = pieza => [pieza.textContent, ...pieza.children.flatMap(textos)]

  const entorno = preparar(2, { aleatorio: () => 0.9 })
  const { juego, tick } = entorno
  const contenedor = elemento()
  const vista = montar(contenedor)
  tick(7000)
  assert.ok(juego.getHostState().jugadores.every(({ trampa }) => trampa === false))
  vista.actualizar(juego.getHostState())
  assert.ok(textos(contenedor).some(texto => texto.startsWith('Sorteo')), 'la primera caída es un sorteo')
  tick(8500)
  tick(11500)
  tick(18500)
  const estado = juego.getHostState()
  const herido = estado.jugadores.find(({ vidas }) => vidas === 1)
  assert.equal(estado.fase, 'trampa')
  assert.deepEqual(estado.jugadores.map(({ trampa }) => trampa), estado.jugadores.map(({ vidas }) => vidas === 1))
  vista.actualizar(estado)
  const visto = textos(contenedor)
  assert.ok(visto.some(texto => texto.startsWith('👻 Trampa')), 'con un herido ya no es un sorteo')
  assert.ok(visto.includes('🩹 ' + herido.nombre), 'el herido aparece con los que tienen la trampa')
  assert.ok(!visto.includes('Aún no hay fantasmas'))
})
