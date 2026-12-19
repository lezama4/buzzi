import assert from 'node:assert/strict'
import test from 'node:test'
import Penaltis from '../apps/penaltis/server.js'
import { FASE_CARGA, INPUT } from '../core/compartido/eventos.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

const ALIAS = ['A', 'B', 'C', 'D', 'E']
const ACTUAL = ['AB', 'AC', 'AD', 'AE', 'BC', 'BD', 'BE', 'CD', 'CE', 'DE']
const ALTERNATIVA = ['AB', 'CD', 'EA', 'AC', 'AD', 'BC', 'BD', 'BE', 'CE', 'DE']
const PLAZO_TIRO = 20000
const PRESENTACION = 2500

function preparar(alternativa = false) {
  const jugadores = ALIAS.map(id => ({ id, nombre: id, conectado: true, cpu: false }))
  let ahora = 0
  let fin
  const { ctx, registro } = crearCtxFalso({ jugadores, ahora: () => ahora, aleatorio: () => .5 })
  ctx.terminar = resultados => { fin = resultados }
  const juego = new Penaltis(ctx)
  juego.init()
  if (alternativa) {
    // AB ya está abierto y no cambia. Solo se reordena la lista de la instancia.
    const pendientes = juego.parejas.filter(([a, b]) => ![[0, 1], [2, 3], [0, 4]].some(
      ([primero, segundo]) => a === primero && b === segundo,
    ))
    juego.parejas = [[0, 1], [2, 3], [4, 0], ...pendientes]
  }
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

function clasificacion(partida) {
  return partida.estado().clasificacion.map(({ jugadorId, puesto, puntos, favor, contra }) => (
    [jugadorId, puesto, puntos, favor, contra]
  ))
}

function medidasDeEspera(partida, marcas) {
  return ALIAS.map(id => {
    const { turnoTiro, turnoPortero, tiro, accionPortero, confirmacion, acciones } = marcas.get(id)
    const tiempos = [0, ...acciones, partida.hora]
    return {
      id, turnoTiro, turnoPortero, tiro, accionPortero, confirmacion,
      esperaMaxima: Math.max(...tiempos.slice(1).map((hora, i) => hora - tiempos[i])),
    }
  })
}

function tiroActivo(partida, marcas, gol, carga) {
  const { tiradorId, porteroId } = partida.estado()
  const tirador = marcas.get(tiradorId)
  const portero = marcas.get(porteroId)
  assert.equal(partida.mando(tiradorId).rol, 'tirador')
  assert.equal(partida.mando(porteroId).rol, 'portero')
  tirador.turnoTiro ??= partida.hora
  portero.turnoPortero ??= partida.hora
  partida.enviar(tiradorId, { tipo: INPUT.APUNTAR, x: gol ? .9 : .5, y: .5 })
  tirador.acciones.push(partida.hora)
  partida.avanzar(100)
  partida.enviar(porteroId, { tipo: INPUT.APUNTAR, x: gol ? .1 : .5, y: .5 })
  portero.accionPortero ??= partida.hora
  portero.acciones.push(partida.hora)
  partida.avanzar(100)
  partida.enviar(tiradorId, { tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO })
  tirador.acciones.push(partida.hora)
  partida.avanzar(100)
  partida.enviar(porteroId, { tipo: INPUT.CONFIRMAR })
  assert.equal(partida.mando(porteroId).hecho, true)
  portero.confirmacion ??= partida.hora
  portero.acciones.push(partida.hora)
  partida.avanzar(carga - 100)
  assert.equal(partida.mando(tiradorId).cargaTranscurridaMs, carga)
  partida.enviar(tiradorId, { tipo: INPUT.CARGAR, fase: FASE_CARGA.FIN })
  tirador.tiro ??= partida.hora
  tirador.acciones.push(partida.hora)
  const { ultimo, fase } = partida.estado()
  assert.equal(fase, 'resultado')
  assert.equal(ultimo.resultado, gol ? 'gol' : 'parada')
  assert.equal(ultimo.potencia, carga / 1600)
}

function ligaConMuerteSubita(alternativa) {
  const partida = preparar(alternativa)
  const marcas = new Map(ALIAS.map(id => [id, { acciones: [] }]))
  const observadas = []
  for (const [indice, pareja] of (alternativa ? ALTERNATIVA : ACTUAL).entries()) {
    const estado = partida.estado()
    const previa = clasificacion(partida)
    assert.equal(estado.encuentro, indice + 1)
    assert.equal(estado.totalEncuentros, 10)
    observadas.push(estado.jugadores.map(jugador => jugador.id).join(''))
    assert.equal(observadas.at(-1), pareja)
    // Con 5 participantes la tanda es de 2 tiros por lado: cuatro intentos activos y 0–0.
    for (let intento = 0; intento < 4; intento++) {
      tiroActivo(partida, marcas, false, intento % 2 === 0 ? 400 : 1000)
      assert.deepEqual(clasificacion(partida), previa)
      assert.equal(partida.estado().muerteSubita, false)
      partida.avanzar(PRESENTACION)
    }
    // Un 0–0 es empate (1 punto cada uno), no hay muerte súbita y empieza el siguiente cruce.
    const porId = filas => filas.map(([id, , puntos, favor, contra]) => [id, puntos, favor, contra])
      .sort(([a], [b]) => a.localeCompare(b))
    const esperada = porId(previa).map(([id, puntos, favor, contra]) => [id, puntos + (pareja.includes(id) ? 1 : 0), favor, contra])
    assert.deepEqual(porId(clasificacion(partida)), esperada)
    assert.equal(clasificacion(partida).reduce((total, [, , puntos]) => total + puntos, 0), (indice + 1) * 2)
  }
  assert.equal(new Set(observadas.map(pareja => [...pareja].sort().join(''))).size, 10)
  assert.equal(partida.estado().ronda, 40)
  assert.ok(partida.fin)
  return { partida, medidas: medidasDeEspera(partida, marcas) }
}

test('cinco participantes: reordenar el turno no cambia los empates, la potencia ni la clasificación', t => {
  const actual = ligaConMuerteSubita(false)
  const alternativa = ligaConMuerteSubita(true)
  assert.equal(actual.partida.hora, 136000)
  assert.equal(alternativa.partida.hora, actual.partida.hora)
  assert.deepEqual(actual.partida.fin, alternativa.partida.fin)
  const clasificada = [
    ['A', 1, 4, 0, 0], ['B', 1, 4, 0, 0], ['C', 1, 4, 0, 0], ['D', 1, 4, 0, 0], ['E', 1, 4, 0, 0],
  ]
  assert.deepEqual(clasificacion(actual.partida), clasificada)
  assert.deepEqual(clasificacion(alternativa.partida), clasificada)

  // Tiempos desde el inicio de la liga, por separado del máximo sin actividad de juego.
  const primeras = medidas => medidas.map(({ id, tiro, accionPortero }) => [id, tiro, accionPortero])
  assert.deepEqual(primeras(actual.medidas), [
    ['A', 600, 3200], ['B', 4300, 100], ['C', 17900, 13700], ['D', 31500, 27300], ['E', 45100, 40900],
  ])
  assert.deepEqual(primeras(alternativa.medidas), [
    ['A', 600, 3200], ['B', 4300, 100], ['C', 14200, 16800], ['D', 17900, 13700], ['E', 27800, 30400],
  ])
  for (const [nombre, resultado] of [['actual', actual], ['AB, CD, EA', alternativa]]) {
    t.diagnostic(nombre + ' (ms): ' + JSON.stringify(resultado.medidas))
  }
})

test('falta un rol: el plazo resuelve el tiro y una tanda 0–0 acaba en empate, sin muerte súbita infinita', t => {
  // No se repite el ensayo de ausencia total: alguien actúa en cada fase de preparar.
  for (const rol of ['portero', 'tirador']) {
    const partida = preparar()
    const tiros = []
    // Con 5 participantes la tanda es de 2 tiros por lado: cuatro intentos cierran el primer cruce.
    for (let intento = 0; intento < 4; intento++) {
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
      const { ultimo } = partida.estado()
      tiros.push(ultimo.resultado)
      assert.equal(ultimo.potencia, rol === 'portero' ? null : .5)
      partida.avanzar(PRESENTACION)
    }
    const cierre = partida.estado()
    assert.deepEqual(tiros, Array(4).fill(rol === 'portero' ? 'tiempo' : 'parada'))
    assert.equal(partida.hora, 90000)
    // El 0–0 no elige ganador: cada uno suma 1 punto y empieza el segundo cruce.
    assert.equal(cierre.encuentro, 2)
    assert.deepEqual(cierre.tiros, [0, 0])
    assert.equal(cierre.muerteSubita, false)
    assert.equal(partida.fin, undefined)
    assert.deepEqual(cierre.clasificacion.map(({ jugadorId, puntos }) => [jugadorId, puntos]),
      [['A', 1], ['B', 1], ['C', 0], ['D', 0], ['E', 0]])
    assert.deepEqual(partida.registro.puntos, [])
  }
})
