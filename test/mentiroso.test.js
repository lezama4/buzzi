import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ElMentiroso from '../apps/buzzi/minijuegos/el-mentiroso/server.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'
import { adaptarMando } from '../core/entrada/mandos.js'

const preguntas = [1, 2, 3].map(n => ({
  id: 'pregunta-' + n, pregunta: 'Pregunta de prueba ' + n, respuesta: 'Verdad ' + n,
  sugerencias_nino: ['Una bici', 'Dos linternas', 'Un farol'],
  falsas_cpu: ['Una gaviota', 'Un delfín', 'Una jirafa', 'Un elefante', 'Una serpiente', 'Un tigre'],
  verificado: true,
}))

function preparar({ cantidad = 3, cpu = [], prueba = false, banco = preguntas, azar = () => 0.37 } = {}) {
  const jugadores = Array.from({ length: cantidad }, (_, i) => ({
    id: 'p' + i, nombre: 'Perfil ' + i, avatar: '⭐', cpu: cpu.includes(i), conectado: true,
  }))
  const mostradas = []
  const premios = []
  let ahora = 0
  let terminaciones = 0
  const juego = new ElMentiroso({
    jugadores: () => jugadores, ahora: () => ahora, opciones: { prueba }, aleatorio: azar,
    contenido: {
      elegir(coleccion, cantidad) {
        assert.equal(coleccion, 'preguntas')
        assert.equal(cantidad, 1)
        return banco.filter(({ id }) => !mostradas.includes(id)).slice(0, cantidad)
      },
      mostrado(coleccion, id) {
        assert.equal(coleccion, 'preguntas')
        mostradas.push(id)
      },
    },
    sumarPuntos: (id, puntos) => premios.push([id, puntos]),
    actualizar() {},
    terminar() { terminaciones++ },
  })
  juego.init()
  return {
    juego, jugadores, mostradas, premios,
    get terminaciones() { return terminaciones },
    host: () => juego.getHostState(),
    mando: id => juego.getPlayerState(id).mando,
    avanzar(ms) { ahora += ms; juego.tick(ahora) },
    escribir(id, valor) { juego.onPlayerInput(id, { tipo: INPUT.TEXTO, valor }, ahora) },
    votar(id, valor) { juego.onPlayerInput(id, { tipo: INPUT.VOTO, valor }, ahora) },
    enviar(id, entrada) { juego.onPlayerInput(id, entrada, ahora) },
  }
}

const buscar = (estado, texto) => estado.opciones.find(opcion => opcion.etiqueta === texto)

const dominioCorto = {
  id: 'siete-mentiras', pregunta: 'Pregunta sintética con pocas falsas.', respuesta: 'Verdad sintética',
  sugerencias_nino: ['Falsa A', 'Falsa B', 'Falsa C'],
  falsas_cpu: ['Falsa D', 'Falsa E', 'Falsa F', 'Falsa G'],
}

function desconocidas(p, indice, sugerencias) {
  return p.mando('p' + indice).opciones.filter(({ etiqueta }) => !sugerencias.includes(etiqueta))
}

test('para tres mandos, incluso colisionando las dos mentiras rivales, la verdad no queda sola', () => {
  const p = preparar({ banco: [dominioCorto] })
  const lotes = p.jugadores.map(({ id }) => p.mando(id).sugerencias)
  const elegidas = [
    lotes[0].find(texto => lotes[2].includes(texto)),
    lotes[1].find(texto => lotes[2].includes(texto)),
  ]
  elegidas.push(lotes[2].find(texto => !elegidas.includes(texto)))
  assert.ok(elegidas.every(Boolean))
  assert.equal(new Set(elegidas).size, 3)
  elegidas.forEach((texto, i) => p.escribir('p' + i, texto))
  const mesa = p.host().opciones
  assert.equal(mesa.length, 5, 'Las cuatro cartas iniciales dejarían la verdad sola para p2.')
  assert.equal(mesa.filter(({ etiqueta }) => etiqueta !== dominioCorto.respuesta && !lotes.flat().includes(etiqueta)).length, 1)
  for (const [i, lote] of lotes.entries()) {
    assert.ok(desconocidas(p, i, lote).length >= 2)
    assert.ok(!buscar(p.mando('p' + i), elegidas[i]))
  }
})

test('un mando que envía texto libre falso conserva dos desconocidas aunque reconozca a ambos rivales', () => {
  const p = preparar({ banco: [dominioCorto] })
  const lotes = p.jugadores.map(({ id }) => p.mando(id).sugerencias)
  p.escribir('p0', lotes[0].find(texto => lotes[2].includes(texto)))
  p.escribir('p1', lotes[1].find(texto => lotes[2].includes(texto)))
  p.escribir('p2', 'Mi mentira libre')
  assert.equal(p.host().opciones.length, 5)
  assert.ok(!buscar(p.mando('p2'), 'Mi mentira libre'))
  assert.ok(desconocidas(p, 2, lotes[2]).length >= 2)
})

test('demo y dato real de seis falsas: tríos distintos aunque se solapen y papeleta con al menos dos desconocidas', () => {
  const demo = JSON.parse(readFileSync(new URL('../apps/buzzi/data/el-mentiroso/demo.json', import.meta.url)))[0]
  const real = JSON.parse(readFileSync(new URL('../apps/buzzi/data/el-mentiroso/preguntas.json', import.meta.url)))[0]
  for (const dato of [demo, real]) {
    for (const cantidad of [3, 4, 5]) {
      const p = preparar({ banco: [dato], cantidad })
      const lotes = p.jugadores.map(({ id }) => p.mando(id).sugerencias)
      const usadas = new Set()
      assert.equal(new Set(lotes.map(lote => [...lote].sort().join('|'))).size, cantidad)
      assert.ok(lotes.every(lote => lote.length === 3 && !lote.includes(dato.respuesta)))
      for (let i = 0; i < cantidad; i++) {
        const [primera] = lotes[i]
        const opcion = lotes[i].find(texto => !usadas.has(texto)) ?? primera
        usadas.add(opcion)
        p.escribir('p' + i, opcion)
      }
      assert.ok(p.host().opciones.length <= 6)
      for (const [i, lote] of lotes.entries()) assert.ok(desconocidas(p, i, lote).length >= 2)
    }
  }
})

test('reconectar no cambia sugerencias, y cinco mandos reciben lotes disjuntos si el banco alcanza', () => {
  let tiradas = 0
  const alternativas = Array.from({ length: 18 }, (_, i) => 'Mentira ' + i)
  const dato = { id: 'amplia', pregunta: 'Pregunta amplia', respuesta: 'Verdad', sugerencias_nino: alternativas.slice(0, 3), falsas_cpu: alternativas.slice(0, 6), alternativas, verificado: true }
  const p = preparar({ banco: [dato], cantidad: 5, azar: () => { tiradas++; return .37 } })
  const alRepartir = tiradas
  const lotes = p.jugadores.map(({ id }) => p.mando(id).sugerencias)
  assert.equal(new Set(lotes.flat()).size, 15)
  assert.ok(!lotes.flat().includes(dato.respuesta))
  const id = 'p2'
  p.jugadores[2].conectado = false
  p.avanzar(1000)
  p.jugadores[2] = { ...p.jugadores[2], conectado: true }
  assert.deepEqual(p.mando(id).sugerencias, lotes[2])
  p.mando(id).sugerencias.pop()
  assert.deepEqual(p.mando(id).sugerencias, lotes[2])
  assert.equal(tiradas, alRepartir)
})

test('las coincidencias de texto entre mandos conservan autoría y las ausencias no descubren la verdad', () => {
  const p = preparar({ banco: [dominioCorto] })
  const lotes = p.jugadores.map(({ id }) => p.mando(id).sugerencias)
  const comun = lotes[0].find(texto => lotes[2].includes(texto))
  assert.ok(comun)
  p.escribir('p0', comun)
  p.escribir('p2', comun.toUpperCase() + '.')
  p.avanzar(14000)
  const carta = buscar(p.host(), comun)
  for (const id of ['p0', 'p2']) assert.ok(!buscar(p.mando(id), comun))
  assert.ok(desconocidas(p, 1, lotes[1]).length >= 2)
  p.votar('p1', carta.valor)
  p.avanzar(12000)
  assert.deepEqual(buscar(p.host(), comun).autores, ['Perfil 0', 'Perfil 2'])
  assert.deepEqual(p.premios, [['p0', 50], ['p2', 50]])
})

test('un mando sencillo y dos CPU mantienen la votación ciega con el banco de siete falsas', () => {
  const p = preparar({ banco: [dominioCorto], cpu: [1, 2] })
  const conocidas = p.mando('p0').sugerencias
  p.escribir('p0', conocidas[0])
  p.avanzar(3000)
  for (const id of ['p1', 'p2']) {
    const propuesta = p.juego.turnoCpu(id, 'normal')
    assert.ok(dominioCorto.falsas_cpu.includes(propuesta.valor))
    p.enviar(id, propuesta)
  }
  assert.equal(p.host().fase, 'votar')
  assert.ok(desconocidas(p, 0, conocidas).length >= 2)
  assert.ok(p.host().opciones.every(opcion => Object.keys(opcion).join(',') === 'valor,etiqueta'))
})

test('la escritura es privada, no filtra la solución ni señala una coincidencia', () => {
  const p = preparar()
  const antes = p.mando('p0')
  assert.equal(antes.modo, MANDO.ESCRIBIR)
  assert.ok(adaptarMando(antes, 'sencillo').sencillo.opciones.every(({ input }) => input.tipo === INPUT.TEXTO))
  assert.deepEqual(p.host().opciones, [])
  assert.ok(!JSON.stringify([p.host(), antes]).includes('Verdad 1'))
  p.escribir('fuera', 'No participa')
  p.escribir('p0', '¡Vérdad 1!')
  assert.deepEqual(p.mando('p0'), { ...antes, hecho: true })
  p.escribir('p1', 'Mentira privada')
  assert.ok(!JSON.stringify([p.host(), p.mando('p2')]).includes('Mentira privada'))
  p.escribir('p1', 'Intento de cambiarla')
  p.escribir('p2', 'Otra mentira')
  const papeleta = p.host().opciones
  assert.ok(papeleta.every(opcion => Object.keys(opcion).join(',') === 'valor,etiqueta'))
  assert.equal(papeleta.length, 4)
  assert.ok(!buscar(p.host(), 'Intento de cambiarla'))
  assert.ok(!buscar(p.mando('p0'), 'Verdad 1'))
  assert.ok(!buscar(p.mando('p1'), 'Mentira privada'))
  assert.ok(buscar(p.mando('p2'), 'Mentira privada'))
  assert.equal(p.mando('p0').modo, MANDO.VOTAR)
  assert.ok(adaptarMando(p.mando('p0'), 'sencillo').sencillo.opciones.every(({ input }) => input.tipo === INPUT.VOTO))
})

test('la revelación muestra autoría y votos y puntúa una vez por acierto o por jugador engañado', () => {
  const p = preparar()
  p.escribir('p0', 'Una pista falsa')
  p.escribir('p1', 'Dos pistas falsas')
  p.escribir('p2', 'Tres pistas falsas')
  const verdad = buscar(p.host(), 'Verdad 1')
  const mentira = buscar(p.host(), 'Una pista falsa')
  p.votar('p0', mentira.valor)
  assert.equal(p.mando('p0').hecho, false)
  p.votar('p0', verdad.valor)
  p.votar('p1', mentira.valor)
  p.votar('p1', verdad.valor)
  assert.deepEqual(p.premios, [])
  assert.ok(p.host().participantes.every(persona => !('puntos' in persona)))
  p.votar('p2', mentira.valor)
  const cierre = p.host()
  assert.equal(cierre.fase, 'revelar')
  assert.deepEqual(buscar(cierre, 'Verdad 1'), { ...verdad, correcta: true, autores: [], votos: 1 })
  assert.deepEqual(buscar(cierre, 'Una pista falsa'), { ...mentira, correcta: false, autores: ['Perfil 0'], votos: 2 })
  assert.deepEqual(cierre.participantes.map(({ puntos }) => puntos), [200, 0, 0])
  p.votar('p2', verdad.valor)
  assert.deepEqual(p.premios, [['p0', 100], ['p0', 50], ['p0', 50]])
})

test('dos mentiras iguales comparten autoría y ninguno de sus autores puede votar la carta', () => {
  const p = preparar()
  p.escribir('p0', 'Un avión')
  p.escribir('p1', 'un AVION.')
  p.escribir('p2', 'Dos barcos')
  const carta = buscar(p.host(), 'Un avión')
  for (const id of ['p0', 'p1']) {
    p.votar(id, carta.valor)
    assert.equal(p.mando(id).hecho, false)
    assert.ok(!buscar(p.mando(id), 'Un avión'))
  }
  p.votar('p2', carta.valor)
  p.avanzar(12000)
  assert.deepEqual(buscar(p.host(), 'Un avión').autores, ['Perfil 0', 'Perfil 1'])
  assert.deepEqual(p.premios, [['p0', 50], ['p1', 50]])
})

test('una persona y cuatro CPU completan la ronda con mentiras de falsas_cpu y votos válidos', () => {
  for (const cantidad of [3, 5]) {
    const cpu = Array.from({ length: cantidad - 1 }, (_, i) => i + 1)
    const p = preparar({ cpu, cantidad, azar: () => 0 })
    p.escribir('p0', 'Respuesta del jugador')
    assert.equal(p.juego.turnoCpu('p1', 'normal'), null)
    p.avanzar(1200)
    const falsas = cpu.map(indice => {
      const id = 'p' + indice
      const entrada = p.juego.turnoCpu(id, 'normal')
      assert.equal(entrada.tipo, INPUT.TEXTO)
      assert.ok(preguntas[0].falsas_cpu.includes(entrada.valor))
      p.enviar(id, entrada)
      return entrada.valor
    })
    assert.equal(new Set(falsas).size, cpu.length)
    assert.equal(p.host().fase, 'votar')
    p.votar('p0', buscar(p.host(), falsas[0]).valor)
    p.avanzar(1200)
    for (const indice of cpu) {
      const id = 'p' + indice
      const entrada = p.juego.turnoCpu(id, 'dificil')
      assert.deepEqual(entrada, { tipo: INPUT.VOTO, valor: buscar(p.host(), 'Verdad 1').valor })
      p.enviar(id, entrada)
    }
    assert.equal(p.host().fase, 'revelar')
    assert.ok(p.premios.some(([id, puntos]) => id === 'p1' && puntos === 50))
  }
})

test('los plazos cierran aunque no haya envíos; se muestran tres preguntas distintas', () => {
  const p = preparar()
  let anterior
  p.jugadores[0].conectado = false
  for (const pregunta of preguntas) {
    assert.equal(p.host().pregunta, pregunta.pregunta)
    assert.equal(p.host().fase, 'inventar')
    p.escribir('p0', 'Un desconectado no puede responder')
    assert.equal(p.mando('p0').hecho, false)
    p.avanzar(13999)
    assert.equal(p.host().fase, 'inventar')
    p.avanzar(1)
    assert.equal(p.host().fase, 'votar')
    assert.ok(p.host().opciones.length >= 3)
    if (anterior) {
      p.votar('p1', anterior)
      assert.equal(p.mando('p1').hecho, false)
    }
    anterior = p.host().opciones[0].valor
    p.avanzar(12000)
    assert.equal(p.host().fase, 'revelar')
    p.avanzar(5000)
  }
  assert.deepEqual(p.mostradas, preguntas.map(({ id }) => id))
  p.avanzar(90000)
  assert.equal(p.terminaciones, 1)
  assert.deepEqual(p.premios, [])
})

test('el ejemplo local solo juega una pregunta y no gasta historial ni suma puntos', () => {
  const banco = JSON.parse(readFileSync(new URL('../apps/buzzi/data/el-mentiroso/demo.json', import.meta.url)))
  const p = preparar({ banco, prueba: true })
  assert.equal(p.host().total, 1)
  for (let i = 0; i < 3; i++) p.escribir('p' + i, banco[0].sugerencias_nino[i])
  const verdad = buscar(p.host(), banco[0].respuesta).valor
  for (let i = 0; i < 3; i++) p.votar('p' + i, verdad)
  assert.equal(p.host().fase, 'revelar')
  p.avanzar(5000)
  assert.equal(p.terminaciones, 1)
  assert.deepEqual(p.mostradas, [])
  assert.deepEqual(p.premios, [])
})
