import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crearGenerador } from '../../core/presentador/generador.js'
import { crearPresentador } from '../../core/presentador/index.js'
import { nucleoGenerado } from '../ayudas/frases-generadas.js'
import { crearContenido } from '../../core/servidor/contenido/index.js'

const piezas = JSON.parse(readFileSync(new URL('../../core/presentador/piezas.json', import.meta.url), 'utf8'))
const TIPOS = Object.keys(piezas.nucleos)
const TONOS = ['burla', 'animo', 'chiste', 'rima', 'dato']
const PERMITIDOS = ['nombre', 'lider', 'margen', 'ventaja', 'perseguidor', 'distancia', 'igualados', 'racha', 'malas',
  'rota', 'aciertos', 'victorias', 'desde', 'juego', 'ronda', 'restan', 'ultima', 'partida', 'empates', 'puntos', 'campeon',
  'bolas', 'llevados', 'faltan']
// Datos que hablan del jugador aludido: sin su nombre en la frase no se sabría de quién son.
const PROPIOS = ['ventaja', 'perseguidor', 'distancia', 'racha', 'malas', 'rota', 'aciertos', 'victorias', 'desde', 'puntos', 'llevados', 'faltan']
const marcadores = texto => [...texto.matchAll(/\{([a-z]+)\}/g)].map(([, clave]) => clave)

// Aleatorio sembrado: la misma semilla da siempre la misma noche.
function sembrado(semilla) {
  let estado = semilla
  return () => {
    estado = (estado + 0x6D2B79F5) | 0
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function familia() {
  return [
    { id: 'atxitxe', nombre: 'Atxitxe', puntos: 0 }, { id: 'leire', nombre: 'Leire', puntos: 0 },
    { id: 'belen', nombre: 'Belén', puntos: 0 }, { id: 'amets', nombre: 'Amets', puntos: 0 },
    { id: 'koldobika', nombre: 'Koldobika', puntos: 0 },
  ]
}

// Simula una noche: varias partidas con rondas, aciertos, fallos, empates y podio.
function noche(semilla, partidas = 3) {
  const aleatorio = sembrado(semilla)
  const generador = crearGenerador({ aleatorio })
  const perfiles = familia()
  const frases = []
  function evento(tipo, jugador, datos = {}) {
    generador.anotar(tipo, jugador?.id, perfiles)
    const contexto = { jugadorId: jugador?.id, perfiles, datos, partida: { juego: 'KabiBuzzi' } }
    const frase = generador.generar(tipo, contexto)
    if (frase) frases.push({ tipo, ...frase })
  }
  for (let partida = 0; partida < partidas; partida++) {
    for (const perfil of perfiles) perfil.puntos = 0
    evento('inicio', perfiles[partida % 5])
    for (let ronda = 1; ronda <= 8; ronda++) {
      const jugador = perfiles[Math.floor(aleatorio() * 5)]
      const datos = { juego: 'El mentiroso', ronda, rondas: 8 }
      const suerte = aleatorio()
      if (suerte < 0.5) {
        jugador.puntos += 10 + Math.floor(aleatorio() * 3) * 5
        evento('acierto-espectacular', jugador, datos)
      } else if (suerte < 0.75) evento('fallo-tonto', jugador, datos)
      else if (suerte < 0.9) evento('empate', undefined, datos)
      else evento('casi', jugador, datos)
    }
    const ganador = [...perfiles].sort((a, b) => b.puntos - a.puntos)[0]
    evento('podio', ganador)
    evento('final')
  }
  return frases
}

test('las piezas tienen forma válida, marcadores conocidos y género neutro', () => {
  for (const grupo of ['arranques', 'remates']) {
    for (const ambiente of ['bueno', 'malo', 'tenso', 'neutro']) {
      const lista = piezas[grupo][ambiente]
      assert.ok(lista.length >= 10 && new Set(lista).size === lista.length, `${grupo}.${ambiente}`)
      for (const texto of lista) assert.ok(texto.length <= 60 && !/[{}]/.test(texto) && /[.!?]$/.test(texto), texto)
    }
  }
  const vistos = new Set()
  for (const tipo of TIPOS) {
    assert.ok(piezas.nucleos[tipo].length >= 10, tipo)
    assert.ok(piezas.nucleos[tipo].some(({ texto }) => !texto.includes('{nombre}')), `${tipo}: falta uno sin nombre`)
    for (const { texto, tono, si = [] } of piezas.nucleos[tipo]) {
      assert.ok(!vistos.has(texto), `repetido: ${texto}`)
      vistos.add(texto)
      assert.ok(TONOS.includes(tono), texto)
      const usados = [...marcadores(texto), ...si]
      assert.ok(usados.every(clave => PERMITIDOS.includes(clave)), texto)
      if (usados.some(clave => PROPIOS.includes(clave))) assert.ok(texto.includes('{nombre}'), texto)
      // Sin género en los perfiles, nada de adjetivos pegados al nombre.
      assert.doesNotMatch(texto, /\{nombre\},? (está|va|sigue|viene) \p{L}+(ado|ada|ido|ida)\b/u, texto)
    }
  }
})

test('una noche simulada da frases variadas, sin repetir, con buena concordancia y dentro del límite', () => {
  for (const semilla of [1, 7, 2026]) {
    const frases = noche(semilla, 4)
    const textos = frases.map(({ texto }) => texto)
    assert.ok(frases.length >= 30, `semilla ${semilla}: ${frases.length} frases`)
    // La repetición exacta la impide el historial del presentador (prueba de más abajo); aquí basta con que sea rara.
    assert.ok(new Set(textos).size >= textos.length - 2, 'demasiadas frases repetidas')
    for (const { texto, tono } of frases) {
      assert.ok(texto.length <= 110, `${texto.length}: ${texto}`)
      assert.ok(texto.split(/\s+/).length < 20, `20 palabras o más: ${texto}`)
      assert.ok(TONOS.includes(tono))
      assert.doesNotMatch(texto, /[{}]|undefined|NaN|null/, texto)
      assert.doesNotMatch(texto, /\b1 (puntos|victorias|rondas|aciertos|empates)\b|\b([2-9]|\d\d+) (punto|victoria)\b/, texto)
      assert.doesNotMatch(texto, /quedan 1 |queda \d+ rondas/, texto)
    }
  }
})

test('no encadena la misma estructura: ni el mismo núcleo ni el mismo arranque o remate seguidos', () => {
  const generador = crearGenerador({ aleatorio: sembrado(3) })
  const perfiles = familia()
  perfiles[1].puntos = 4
  const textos = []
  for (let i = 0; i < 5; i++) {
    generador.anotar('empate', undefined, perfiles)
    const frase = generador.generar('empate', { perfiles, datos: { juego: 'Semáforo', ronda: 2, rondas: 6 } })
    assert.ok(frase, `sin frase en la vuelta ${i}`)
    textos.push(frase.texto)
  }
  const nucleoDe = texto => nucleoGenerado('empate', texto)
  for (let i = 0; i < textos.length; i++) {
    assert.ok(nucleoDe(textos[i]), textos[i])
    // Diez núcleos de memoria: ninguno vuelve antes de diez frases.
    assert.ok(!textos.slice(Math.max(0, i - 9), i).some(previo => nucleoDe(previo) === nucleoDe(textos[i])), textos[i])
  }
  const extremos = texto => [texto.split(/(?<=[!.]) /)[0], texto.split(/(?<=[!.]) /).at(-1)]
  for (let i = 1; i < textos.length; i++) {
    const [arranque, remate] = extremos(textos[i])
    const esPieza = pieza => Object.values(piezas.arranques).flat().includes(pieza) || Object.values(piezas.remates).flat().includes(pieza)
    if (esPieza(arranque)) assert.notEqual(arranque, extremos(textos[i - 1])[0])
    if (esPieza(remate)) assert.notEqual(remate, extremos(textos[i - 1])[1])
  }
})

test('refleja el contexto real: rachas, ventaja, remontada, ronda y victorias de la noche', () => {
  // Con aleatorio 0.01 siempre se prefieren los núcleos con contexto y se elige el primero aplicable.
  const generador = crearGenerador({ aleatorio: () => 0.01 })
  const perfiles = familia()
  const decir = (tipo, jugadorId, datos) => {
    generador.anotar(tipo, jugadorId, perfiles)
    return generador.generar(tipo, { jugadorId, perfiles, datos }).texto
  }
  perfiles[1].puntos = 10
  generador.anotar('inicio', undefined, perfiles)
  generador.anotar('acierto-espectacular', 'leire', perfiles)
  generador.anotar('acierto-espectacular', 'leire', perfiles)
  assert.match(decir('acierto-espectacular', 'leire'), /Leire ya lleva 3 seguidas/)
  assert.match(decir('fallo-tonto', 'leire'), /Leire.*llevaba 3/)
  // Amets iba el último de cinco y se pone primero.
  perfiles[0].puntos = 5
  perfiles[2].puntos = 5
  perfiles[4].puntos = 5
  perfiles[3].puntos = 1
  generador.anotar('casi', undefined, perfiles)
  perfiles[3].puntos = 11
  const remontada = [decir('remontada', 'amets'), decir('remontada', 'amets'), decir('remontada', 'amets')].join(' | ')
  assert.match(remontada, /Amets remonta desde el último puesto/)
  assert.match(remontada, /en cabeza con 1 punto/)
  assert.match(decir('tension', undefined, { ronda: 8, rondas: 8 }), /la última ronda/)
  assert.match(decir('empate', undefined, { ronda: 6, rondas: 8 }), /Amets sigue en cabeza con 1 punto de ventaja/)
  generador.anotar('podio', 'amets', perfiles)
  generador.anotar('inicio', undefined, perfiles)
  assert.equal(generador.contexto(perfiles).campeon, 'amets')
  assert.match(decir('inicio', 'leire'), /tercera partida/)
  // Sin permiso para nombrar al jugador tampoco se cuentan sus datos.
  const anonima = generador.generar('acierto-espectacular', { jugadorId: 'leire', mencionar: false, perfiles })
  assert.doesNotMatch(anonima.texto, /Leire/)
})

test('pesa más según avanza la noche, sin pasar nunca del 70 %', () => {
  const generador = crearGenerador({ aleatorio: () => 0 })
  const inicial = generador.peso()
  generador.anotar('inicio')
  for (let i = 0; i < 10; i++) generador.anotar('empate')
  const media = generador.peso()
  for (let i = 0; i < 200; i++) generador.anotar('inicio')
  assert.ok(inicial < 0.2 && media > inicial + 0.2, `${inicial} → ${media}`)
  assert.equal(generador.peso(), 0.7)
})

test('es determinista con la misma semilla y no usa Math.random', t => {
  t.mock.method(Math, 'random', () => { throw new Error('Math.random prohibido') })
  assert.deepEqual(noche(42), noche(42))
  assert.notDeepEqual(noche(42), noche(43))
})

test('enganche externo: una frase aportada va primero, se valida y caduca; sin ella responde el local', () => {
  const generador = crearGenerador({ aleatorio: () => 0 })
  const perfiles = familia()
  assert.equal(generador.aportar({ tipo: 'empate', texto: 'x'.repeat(111) }), false)
  assert.equal(generador.aportar({ tipo: 'empate', texto: 'Hola {nombre}' }), false)
  // Una frase de 20 palabras no se lee desde el sofá, aunque quepa en el globo.
  assert.equal(generador.aportar({ tipo: 'empate', texto: Array(20).fill('ja').join(' ') }), false)
  assert.equal(generador.aportar({ tipo: 5, texto: 'Hola' }), false)
  assert.equal(generador.aportar({ tipo: 'empate', texto: ' Empate de película. ', tono: 'raro' }), true)
  assert.deepEqual(generador.generar('empate', { perfiles }), { texto: 'Empate de película.', tono: 'chiste', externa: true })
  assert.equal(generador.generar('empate', { perfiles }).externa, undefined)
  assert.equal(generador.aportar({ tipo: 'empate', texto: 'Llega tarde.' }), true)
  for (let i = 0; i < 13; i++) generador.anotar('casi', undefined, perfiles)
  assert.equal(generador.generar('empate', { perfiles }).externa, undefined)
  assert.equal(generador.contexto(perfiles).jugadores.length, 5)
})

function plato(t, opciones) {
  const dirSaves = mkdtempSync(join(tmpdir(), 'generador-'))
  t.after(() => rmSync(dirSaves, { recursive: true, force: true }))
  const mensajes = []
  let hora = 0
  const aleatorio = sembrado(5)
  const perfiles = familia()
  const motor = crearPresentador({
    ahora: () => hora, aleatorio, contenido: crearContenido({ dirSaves, aleatorio }), jugadores: () => perfiles,
    partida: () => ({ juego: 'Penaltis' }), eventoHost: (_, datos) => mensajes.push(datos), ...opciones,
  })
  const decir = (tipo, opcionesEvento) => {
    hora += 4000
    motor.decir(tipo, opcionesEvento)
  }
  return { motor, decir, mensajes, perfiles }
}

test('en el presentador se mezclan banco y generadas, cada vez más generadas y sin repetir en la noche', t => {
  const { decir, mensajes, perfiles } = plato(t)
  const banco = new Set(['acierto-espectacular', 'fallo-tonto', 'empate'].flatMap(tipo =>
    JSON.parse(readFileSync(new URL(`../../core/presentador/frases/${tipo}.json`, import.meta.url), 'utf8')))
    .map(({ texto }) => texto.replace(/\{[a-z]+\}/g, '')))
  decir('inicio')
  for (let i = 0; i < 60; i++) {
    const jugador = perfiles[i % 5]
    jugador.puntos += i % 3
    decir(['acierto-espectacular', 'fallo-tonto', 'empate'][i % 3], i % 3 === 2 ? {} : { jugadorId: jugador.id })
  }
  const textos = mensajes.map(({ texto }) => texto)
  assert.equal(textos.length, 61)
  assert.equal(new Set(textos).size, 61)
  assert.ok(textos.every(texto => texto.length <= 110 && !/[{}]|undefined/.test(texto)))
  // Del banco: las frases cuyo texto fijo coincide con una del archivo (se compara sin el nombre).
  const nombres = /Atxitxe|Leire|Belén|Amets|Koldobika/g
  const generadas = textos.map(texto => !banco.has(texto.replace(nombres, '')))
  const cuenta = tramo => tramo.filter(Boolean).length
  assert.ok(cuenta(generadas.slice(1, 21)) < cuenta(generadas.slice(41)), 'deben crecer con la noche')
  assert.ok(cuenta(generadas) >= 15 && cuenta(generadas) <= 50, `generadas: ${cuenta(generadas)}`)
})

test('el presentador usa la frase aportada y, con un banco inyectado o generador null, solo el banco', t => {
  const generador = crearGenerador({ aleatorio: () => 0 })
  generador.peso = () => 1
  const conAporte = plato(t, { generador })
  assert.equal(conAporte.motor.aportar({ tipo: 'empate', texto: 'Frase llegada de fuera.' }), true)
  conAporte.decir('empate')
  assert.equal(conAporte.mensajes[0].texto, 'Frase llegada de fuera.')
  assert.equal(conAporte.motor.contexto().eventos, 1)
  const soloBanco = plato(t, { banco: { empate: [{ texto: 'Del banco', tono: 'animo' }] } })
  soloBanco.decir('empate')
  assert.equal(soloBanco.mensajes[0].texto, 'Del banco')
  assert.equal(soloBanco.motor.aportar({ tipo: 'empate', texto: 'No hay quien la reciba.' }), false)
})

test('los comentarios del bingo cuentan el cartón de verdad y van sin arranque ni remate, para decirlos en voz alta', () => {
  const generador = crearGenerador({ aleatorio: sembrado(5) })
  const perfiles = [{ id: 'leire', nombre: 'Leire', puntos: 0 }, { id: 'amets', nombre: 'Amets', puntos: 0 }]
  const vistos = new Set()
  for (const tipo of ['bingo-va-ganando', 'bingo-va-perdiendo', 'bingo-falta-una']) {
    const propios = piezas.nucleos[tipo].map(({ texto }) => texto)
    for (let i = 0; i < 30; i++) {
      const datos = { bolas: 12, llevados: 7, faltan: tipo === 'bingo-falta-una' ? 1 : 2 }
      // Cuando todos sus núcleos son recientes no compone nada y el presentador tira del banco.
      const texto = generador.generar(tipo, { jugadorId: 'leire', perfiles, datos })?.texto
      if (!texto) continue
      vistos.add(texto)
      assert.doesNotMatch(texto, /[{}]|undefined/)
      assert.ok(texto.length <= 75, texto)
      // Solo el núcleo: tiene que coincidir con una plantilla una vez puestos los datos.
      const plantilla = propios.find(nucleo => nucleo
        .replace('{nombre}', 'Leire').replace('{bolas}', '12 bolas').replace('{llevados}', '7 números')
        .replace('{faltan}', datos.faltan === 1 ? '1 número' : '2 números') === texto)
      assert.ok(plantilla, texto)
    }
  }
  assert.ok(vistos.size >= 18, `solo ${vistos.size} frases distintas`)
  assert.ok(vistos.has('Han salido 12 bolas y Leire ya tiene 7 números. ¡Casi nada!'))
  // Sin datos del cartón solo valen los núcleos que no los piden.
  assert.equal(generador.generar('bingo-va-ganando', { perfiles }), undefined)
})

test('los momentos del parchís y del torneo de Quién es quién también se componen, con su contexto', () => {
  const generador = crearGenerador({ aleatorio: sembrado(3) })
  const perfiles = familia()
  generador.anotar('inicio', 'leire', perfiles)
  const vistos = new Set()
  for (const tipo of ['comida', 'barrera', 'tres-seises', 'quien-cuadro', 'quien-duelo', 'quien-final']) {
    for (let i = 0; i < 5; i++) {
      const frase = generador.generar(tipo, {
        jugadorId: 'leire', perfiles, partida: { juego: 'Parchís' }, datos: { ronda: 3, rondas: 4, unidad: 'ficha' },
      })
      assert.ok(frase, tipo)
      assert.doesNotMatch(frase.texto, /[{}]|undefined/, frase.texto)
      assert.ok(frase.texto.split(/\s+/).length < 20, frase.texto)
      vistos.add(frase.texto)
    }
  }
  // Lo que queda se cuenta en fichas, no en rondas.
  assert.ok([...vistos].some(texto => texto.includes('queda una ficha')))
  assert.ok(vistos.size >= 28, `solo ${vistos.size} frases distintas`)
})
