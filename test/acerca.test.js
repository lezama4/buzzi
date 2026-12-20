import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import SeAcercaMas from '../apps/buzzi/minijuegos/se-acerca-mas/server.js'
import { INPUT, MANDO, NIVEL } from '../core/compartido/eventos.js'
import { adaptarMando } from '../core/entrada/mandos.js'
import { crearContenidoDeSesion } from '../core/servidor/sesion.js'

const ID = 'se-acerca-mas'
const EJEMPLO = {
  id: 'primera', pregunta: '¿Cuántas fichas estimas?', nivel: 'normal', unidad: 'fichas',
  respuesta: 50, minimo: 10, maximo: 60, escena: 'fichas', nota: 'Eran 50 fichas.',
}
const abrirJson = nombre => JSON.parse(readFileSync(new URL('../apps/buzzi/data/se-acerca-mas/' + nombre, import.meta.url)))

function preparar({ cantidad = 3, cpu = [], azar = () => .45, contenido, prueba = false, controles = [] } = {}) {
  const jugadores = Array.from({ length: cantidad }, (_, i) => ({
    id: 'p' + i, nombre: 'Perfil ' + i, avatar: '⭐', cpu: cpu.includes(i), conectado: true,
    ...controles[i],
  }))
  const premios = []
  const mostradas = []
  const datos = [EJEMPLO, { ...EJEMPLO, id: 'segunda' }, { ...EJEMPLO, id: 'tercera' }]
  let ahora = 0
  let terminaciones = 0
  const juego = new SeAcercaMas({
    jugadores: () => jugadores, ahora: () => ahora, opciones: { prueba }, aleatorio: azar,
    contenido: contenido ?? {
      elegir(coleccion, cantidad, { nivel } = {}) {
        assert.equal(coleccion, 'preguntas')
        return datos.filter(dato => !mostradas.includes(dato.id) && (!nivel || dato.nivel === nivel)).slice(0, cantidad)
      },
      mostrado(coleccion, id) { mostradas.push(id) },
    },
    sumarPuntos: (id, puntos) => premios.push([id, puntos]),
    actualizar() {},
    terminar() { terminaciones++ },
  })
  juego.init()
  return {
    juego, jugadores, premios, mostradas,
    get terminaciones() { return terminaciones },
    host: () => juego.getHostState(),
    mando: id => juego.getPlayerState(id).mando,
    avanzar(ms) { ahora += ms; juego.tick(ahora) },
    enviar(id, valor) { juego.onPlayerInput(id, { tipo: INPUT.TEXTO, valor }, ahora) },
  }
}

test('el banco tiene casos de ambos niveles, con rangos, ids y fuente; el demo es ajeno al banco', () => {
  const banco = abrirJson('preguntas.json')
  const demo = abrirJson('demo.json')
  const todos = [...banco, ...demo]
  assert.equal(demo.length, 1)
  assert.equal(new Set(todos.map(({ id }) => id)).size, todos.length)
  assert.equal(new Set(todos.map(({ pregunta }) => pregunta)).size, todos.length)
  for (const nivel of ['facil', 'normal']) assert.ok(banco.filter(dato => dato.nivel === nivel).length >= 5)
  for (const { respuesta, nota, minimo, maximo, fuente, verificado } of todos) {
    assert.ok(Number.isInteger(respuesta) && minimo < respuesta && respuesta < maximo)
    assert.ok(nota.length > 0 && fuente.length > 10)
    assert.equal(verificado, true)
  }
})

test('la estimación y el cálculo son privados hasta que cierran las respuestas', () => {
  const p = preparar()
  const host = p.host()
  const mando = p.mando('p1')
  assert.equal(mando.modo, MANDO.ESCRIBIR)
  assert.ok(mando.sugerencias.every(sugerencia => /^\d+$/u.test(sugerencia)))
  const sencillo = adaptarMando(mando, 'sencillo').sencillo
  assert.deepEqual(sencillo.opciones.map(({ input }) => input), mando.sugerencias.map(valor => ({ tipo: INPUT.TEXTO, valor })))
  assert.equal(p.mando('no-participa').modo, MANDO.ESPERA)
  p.enviar('fuera', '50')
  p.enviar('p0', '49,98')
  assert.deepEqual(p.mando('p1'), mando)
  assert.equal(p.mando('p0').hecho, true)
  assert.deepEqual(p.host(), { ...host, participantes: host.participantes.map((persona, i) => ({ ...persona, listo: i === 0 })) })
  assert.ok(!['respuesta', 'nota', 'resultados'].some(campo => Object.hasOwn(p.host(), campo)))
  assert.deepEqual(p.premios, [])
})

test('las sugerencias dependen del intervalo y el azar, no de la respuesta ni de su posición', () => {
  const alternativas = [15, 50, 59].map(respuesta => preparar({
    contenido: { elegir: () => [{ ...EJEMPLO, respuesta }], mostrado() {} },
  }).mando('p0').sugerencias)
  assert.deepEqual(alternativas[0], alternativas[1])
  assert.deepEqual(alternativas[1], alternativas[2])
  const otraSemilla = preparar({ azar: () => .99 }).mando('p0').sugerencias
  assert.notDeepEqual(otraSemilla, alternativas[0])
  assert.notDeepEqual([...otraSemilla].sort(), [...alternativas[0]].sort())
  for (const opciones of [...alternativas, otraSemilla]) {
    assert.equal(new Set(opciones).size, 3)
    assert.ok(opciones.every(valor => Number(valor) >= EJEMPLO.minimo && Number(valor) <= EJEMPLO.maximo))
  }
})

test('distancias decimales equidistantes comparten puesto y ambos reciben 100 puntos base', () => {
  const p = preparar()
  p.enviar('p0', '49.90')
  p.enviar('p1', '50,10')
  p.enviar('p2', '40')
  const revelado = p.host()
  assert.equal(revelado.fase, 'revelar')
  assert.equal(revelado.respuesta, 50)
  assert.equal(revelado.nota, 'Eran 50 fichas.')
  assert.deepEqual(revelado.resultados, [
    { id: 'p0', estimacion: 49.9, distancia: .1, puesto: 1, puntos: 100 },
    { id: 'p1', estimacion: 50.1, distancia: .1, puesto: 1, puntos: 100 },
    { id: 'p2', estimacion: 40, distancia: 10, puesto: 3, puntos: 0 },
  ])
  p.enviar('p2', '50')
  p.avanzar(5999)
  assert.deepEqual(p.premios, [['p0', 100], ['p1', 100]])
  p.avanzar(1)
  assert.equal(p.host().ronda, 2)
  assert.equal(p.mando('p0').hecho, false)
  assert.equal(p.mando('p0').titulo, 'Tu estimación · fichas')
})

test('quien se queda a un 10 % de la cifra comparte el primer puesto sin el bono de exacto', () => {
  const p = preparar()
  p.enviar('p0', '50')
  p.enviar('p1', '45')
  p.enviar('p2', '56')
  assert.deepEqual(p.host().resultados.map(({ id, puesto, puntos }) => [id, puesto, puntos]),
    [['p0', 1, 150], ['p1', 1, 100], ['p2', 3, 0]])
})

test('juega en solitario: valida formato, premia un exacto y no da puntos por omisión', () => {
  const p = preparar({ cantidad: 1 })
  for (const invalido of ['-2', '1e1', '50kg', '5,123', '1.000,00', '1000000']) p.enviar('p0', invalido)
  assert.match(p.mando('p0').texto, /solo un número/)
  assert.equal(p.mando('p0').hecho, false)
  p.enviar('p0', '50')
  assert.deepEqual(p.premios, [['p0', 150]])
  p.avanzar(6000)
  p.avanzar(18000)
  assert.deepEqual(p.host().resultados, [])
  assert.deepEqual(p.premios, [['p0', 150]])
  p.avanzar(6000)
  p.avanzar(18000)
  p.avanzar(6000)
  p.avanzar(6000)
  assert.equal(p.terminaciones, 1)
  assert.deepEqual(p.mostradas, ['primera', 'segunda', 'tercera'])
})

test('una persona y 2 o 4 CPU completan la ronda, y una respuesta desconectada no se registra', () => {
  for (const cantidad of [3, 5]) {
    const cpu = Array.from({ length: cantidad - 1 }, (_, i) => i + 1)
    const p = preparar({ cantidad, cpu, azar: () => .5 })
    p.jugadores[0].conectado = false
    p.enviar('p0', '50')
    assert.equal(p.mando('p0').hecho, false)
    p.jugadores[0].conectado = true
    p.enviar('p0', '40')
    assert.equal(p.juego.turnoCpu('p1', 'normal'), null)
    p.avanzar(2800)
    for (const indice of cpu) {
      const id = 'p' + indice
      const entrada = p.juego.turnoCpu(id, 'normal')
      assert.equal(entrada.tipo, INPUT.TEXTO)
      p.enviar(id, entrada.valor)
    }
    assert.equal(p.host().fase, 'revelar')
    assert.equal(p.host().resultados.length, cantidad)
    assert.equal(p.host().resultados[0].puesto, 1)
  }
})

test('el servicio real separa niveles y demo y no repite contenido entre partidas', t => {
  const dirSaves = mkdtempSync(join(tmpdir(), 'buzzi-acerca-'))
  t.after(() => rmSync(dirSaves, { recursive: true, force: true }))
  const servicio = crearContenidoDeSesion({ dirSaves, aleatorio: () => .25 })
  const contenido = servicio.paraMinijuego(ID, false)
  const faciles = new Set(abrirJson('preguntas.json').filter(dato => dato.nivel === 'facil').map(({ pregunta }) => pregunta))
  const usadas = new Set()
  for (let partida = 0; partida < 2; partida++) {
    const p = preparar({ contenido, cantidad: 1, controles: [{ nivel: NIVEL.NINO }] })
    for (let ronda = 0; ronda < 3; ronda++) {
      const { pregunta } = p.host()
      assert.ok(faciles.has(pregunta))
      assert.ok(!usadas.has(pregunta))
      usadas.add(pregunta)
      p.avanzar(18000)
      p.avanzar(6000)
    }
    assert.equal(p.terminaciones, 1)
  }
  assert.equal(servicio.restanteMinijuego(ID), abrirJson('preguntas.json').length - 6)
  const p = preparar({ contenido: servicio.paraMinijuego(ID, true), cantidad: 1, prueba: true })
  assert.equal(p.host().pregunta, abrirJson('demo.json')[0].pregunta)
  p.enviar('p0', '36')
  assert.equal(p.host().respuesta, 36)
  p.avanzar(6000)
  assert.equal(p.terminaciones, 1)
  assert.deepEqual(p.premios, [])
  assert.equal(servicio.restanteMinijuego(ID), abrirJson('preguntas.json').length - 6)
})


function azarParaValor(minimo, maximo, objetivo) {
  const cantidad = maximo - minimo + 1
  let llamada = 0
  return () => {
    const tramo = llamada++
    if (tramo >= 3) return 0.5
    const inicio = minimo + Math.floor(cantidad * tramo / 3)
    const fin = minimo + Math.floor(cantidad * (tramo + 1) / 3) - 1
    return objetivo >= inicio && objetivo <= fin ? (objetivo - inicio + 0.5) / (fin - inicio + 1) : 0.5
  }
}

test('cada entero de los intervalos reales puede aparecer en un botón', () => {
  const intervalos = new Map(abrirJson('preguntas.json').concat(abrirJson('demo.json'))
    .map(({ minimo, maximo }) => [`${minimo}:${maximo}`, { minimo, maximo }]))
  for (const { minimo, maximo } of intervalos.values()) {
    for (let objetivo = minimo; objetivo <= maximo; objetivo++) {
      const dato = { ...EJEMPLO, minimo, maximo }
      const p = preparar({ cantidad: 1, azar: azarParaValor(minimo, maximo, objetivo),
        contenido: { elegir: () => [dato], mostrado() {} } })
      const opciones = p.mando('p0').sugerencias
      assert.equal(opciones.length, 3)
      assert.equal(new Set(opciones).size, 3)
      assert.ok(opciones.includes(String(objetivo)), `${objetivo} no alcanzable en ${minimo}–${maximo}`)
    }
  }
})

test('mando sencillo puede obtener el bono exacto con una acción ofrecida', () => {
  const dato = abrirJson('preguntas.json').find(pregunta => pregunta.id === 'dientes-leche')
  const azar = azarParaValor(dato.minimo, dato.maximo, dato.respuesta)
  const p = preparar({ cantidad: 1, azar,
    contenido: { elegir: () => [dato], mostrado() {} }, controles: [{ control: 'sencillo' }] })
  const sencillo = adaptarMando(p.mando('p0'), 'sencillo').sencillo
  assert.equal(sencillo.tipo, 'opciones')
  const exacta = sencillo.opciones.find(opcion => opcion.input.valor === String(dato.respuesta))
  assert.ok(exacta)
  assert.equal(exacta.input.tipo, INPUT.TEXTO)
  p.enviar('p0', exacta.input.valor)
  assert.deepEqual(p.premios, [['p0', 150]])
})

test('los tres valores son comunes y estables sin indicar precisión antes de revelar', () => {
  const p = preparar({ controles: [{ control: 'sencillo' }, { control: 'normal' }, { control: 'movimiento' }] })
  const sugerencias = p.mando('p0').sugerencias
  for (const jugador of ['p0', 'p1', 'p2']) {
    const mando = p.mando(jugador)
    assert.deepEqual(mando.sugerencias, sugerencias)
    assert.ok(!Object.hasOwn(mando, 'respuesta') && !Object.hasOwn(mando, 'correcta'))
  }
  const opciones = adaptarMando(p.mando('p0'), 'sencillo').sencillo.opciones
  assert.ok(opciones.every(opcion => !Object.hasOwn(opcion, 'correcta')))
  p.enviar('p0', opciones[0].input.valor)
  p.avanzar(1000)
  assert.deepEqual(p.mando('p1').sugerencias, sugerencias)
  const host = p.host()
  assert.ok(!['respuesta', 'nota', 'resultados'].some(clave => Object.hasOwn(host, clave)))
})

test('el orden se baraja independientemente de los valores elegidos', () => {
  const azar = valores => { let indice = 0; return () => valores[indice++] ?? 0.5 }
  const a = preparar({ cantidad: 1, azar: azar([0.3, 0.4, 0.5, 0, 0]) }).mando('p0').sugerencias
  const b = preparar({ cantidad: 1, azar: azar([0.3, 0.4, 0.5, 0.99, 0.99]) }).mando('p0').sugerencias
  assert.deepEqual([...a].sort(), [...b].sort())
  assert.notDeepEqual(a, b)
})

test('un intervalo mínimo de dos enteros no inventa ni duplica opciones', () => {
  const dato = { ...EJEMPLO, minimo: 0, maximo: 1, respuesta: 1 }
  const p = preparar({ cantidad: 1, azar: () => 0.5, contenido: { elegir: () => [dato], mostrado() {} } })
  const opciones = p.mando('p0').sugerencias
  assert.deepEqual([...opciones].sort(), ['0', '1'])
})
