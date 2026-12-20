import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import Telefono from '../apps/buzzi/minijuegos/telefono-escacharrado/server.js'
import { generarPlantillas, MAX_PLANTILLA } from '../apps/buzzi/minijuegos/telefono-escacharrado/plantillas.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'
import { adaptarMando } from '../core/entrada/mandos.js'

const nombres = ['Amets', 'Leire', 'Belén', 'Atxitxe', 'Koldobika']
const lote = id => [{ id, puntos: [{ x: 0.1, y: 0.2 }, { x: 0.3, y: 0.4 }] }]
const texto = valor => ({ tipo: INPUT.TEXTO, valor })

function preparar(cantidad, { prueba = false, sinBanco = false, cpus = 0 } = {}) {
  let ahora = 0
  let final = 0
  const lecturas = []
  const mostradas = []
  const jugadores = nombres.slice(0, cantidad).map((nombre, i) => ({
    id: 'j' + i, nombre, conectado: true, cpu: i >= cantidad - cpus,
  }))
  const puntos = new Map()
  const juego = new Telefono({
    jugadores: () => jugadores, ahora: () => ahora, opciones: { prueba },
    contenido: {
      elegir(coleccion, { n }) {
        lecturas.push(coleccion)
        return sinBanco ? [] : Array.from({ length: n }, (_, i) => ({
          id: coleccion + '-' + i, texto: coleccion + ' de prueba ' + i,
        }))
      },
      mostrado: (coleccion, id) => mostradas.push([coleccion, id]),
    },
    aleatorio: () => 0.5,
    sumarPuntos(id, cantidad) { puntos.set(id, (puntos.get(id) ?? 0) + cantidad) }, actualizar() {},
    terminar() { final++ },
  })
  juego.init()
  return {
    juego, jugadores, lecturas, mostradas, puntos, get final() { return final },
    get ahora() { return ahora },
    tick(t) { ahora = t; juego.tick(ahora) },
  }
}

test('con 2 personas la cadena tiene dos pasos y llega a la galería', () => {
  const entorno = preparar(2)
  const { juego, tick } = entorno
  assert.equal(juego.getHostState().pasos, 2)
  juego.onPlayerInput('j0', texto('Un pato con gafas'), 100)
  juego.onPlayerInput('j1', texto('Una nube de queso'), 200)
  tick(1000)
  assert.equal(juego.getHostState().tarea, 'dibujo')
  tick(13000)
  assert.equal(juego.getHostState().fase, 'galeria')
  tick(13000 + 4000)
  tick(13000 + 8000)
  assert.equal(entorno.final, 1)
})

test('el banco conserva 60 frases y el generador reproduce las 81 plantillas de hasta 60 caracteres', async () => {
  const banco = nombre => new URL('../apps/buzzi/data/telefono-escacharrado/' + nombre, import.meta.url)
  const frases = JSON.parse(await readFile(banco('frases.json'), 'utf8'))
  const plantillas = JSON.parse(await readFile(banco('plantillas.json'), 'utf8'))
  assert.equal(new Set(frases.map(({ texto }) => texto)).size, 60)
  assert.equal(frases[0].texto, 'Un pingüino hace surf en una sopa')
  assert.equal(frases[19].texto, 'Un canguro prepara limonada en el desierto')
  assert.deepEqual(plantillas, generarPlantillas())
  assert.equal(new Set(plantillas.map(({ id }) => id)).size, 81)
  assert.ok(plantillas.every(({ texto }) => texto.length <= MAX_PLANTILLA))
})

test('las sugerencias se registran solo al mostrarse al dueño y no se marcan dos veces', () => {
  const { juego, lecturas, mostradas } = preparar(3)
  assert.deepEqual(lecturas, ['frases', 'plantillas'])
  assert.deepEqual(mostradas, [])
  assert.equal(juego.getPlayerState('j1').mando.sugerencias.length, 2)
  juego.getPlayerState('j1')
  assert.deepEqual(mostradas, [['frases', 'frases-1'], ['plantillas', 'plantillas-1']])
  const sugerencias = juego.getPlayerState('j2').mando.sugerencias
  assert.ok(!sugerencias.some(sugerencia => sugerencia.endsWith('1')))
})

test('nadie ve otra cadena y el adivinador recibe solo su dibujo previo', () => {
  const entorno = preparar(3)
  const { juego } = entorno
  const frase = 'Un secreto de prueba'
  juego.onPlayerInput('j0', texto(frase), 1)
  juego.onPlayerInput('j1', texto('Un pato al sol'), 1)
  juego.onPlayerInput('j2', texto('Una bicicleta verde'), 1)
  assert.ok(!JSON.stringify(juego.getHostState()).includes(frase))
  entorno.tick(2)
  assert.equal(juego.getPlayerState('j1').mando.texto, frase)
  assert.notEqual(juego.getPlayerState('j0').mando.texto, frase)
  juego.trazos('j1', lote('trazo-privado'), 3)
  assert.deepEqual(juego.getPlayerState('j1').mando.dibujo, lote('trazo-privado'))
  assert.ok(!JSON.stringify(juego.getHostState()).includes('trazo-privado'))
  assert.ok(!JSON.stringify(juego.getPlayerState('j0')).includes('trazo-privado'))

  entorno.tick(12002)
  const adivinador = juego.getPlayerState('j2').mando
  assert.equal(adivinador.modo, MANDO.ESCRIBIR)
  assert.deepEqual(adivinador.dibujoPrevio, lote('trazo-privado'))
  assert.ok(!JSON.stringify(adivinador).includes(frase))
  assert.ok(!JSON.stringify(juego.getHostState()).includes('trazo-privado'))
  assert.ok(!JSON.stringify(juego.getPlayerState('j0')).includes('trazo-privado'))
  const sencillo = adaptarMando(adivinador, 'sencillo')
  assert.equal(sencillo.sencillo.tipo, 'opciones')
  assert.equal(sencillo.sencillo.opciones.length, 3)
  for (const id of ['j0', 'j1', 'j2']) juego.onPlayerInput(id, texto('Interpretación sintética'), 12003)
  entorno.tick(12003)
  assert.equal(juego.getHostState().fase, 'galeria')
  assert.equal(juego.getHostState().cadena.entradas[0].texto, frase)
})

for (const cantidad of [4, 5]) {
  test(cantidad + ' participantes: cada uno hace un paso en cada cadena, incluso si se agota el plazo', () => {
    const entorno = preparar(cantidad)
    const { juego, jugadores } = entorno
    for (let paso = 0; paso < cantidad; paso++) {
      for (const { id } of jugadores.slice(0, -1)) {
        if (paso % 2) juego.trazos(id, lote(id), entorno.ahora + 1)
        else juego.onPlayerInput(id, texto('Entrada del ' + id), entorno.ahora + 1)
      }
      assert.equal(juego.getHostState().cadena, undefined)
      entorno.tick(entorno.ahora + 12000)
    }
    const asignados = jugadores.map(({ nombre }) => nombre).sort()
    for (let pagina = 1; pagina <= cantidad; pagina++) {
      const estado = juego.getHostState()
      assert.equal(estado.pagina, pagina)
      assert.equal(estado.cadena.entradas.length, cantidad)
      assert.deepEqual(estado.cadena.entradas.map(({ autor }) => autor).sort(), asignados)
      assert.ok(Buffer.byteLength(JSON.stringify(estado)) < 64 * 1024)
      entorno.tick(entorno.ahora + 4000)
    }
    assert.equal(entorno.final, 1)
  })
}

test('sin banco y durante el ensayo, el mando sencillo conserva una salida sin teclado', () => {
  const entorno = preparar(3, { prueba: true, sinBanco: true })
  const mando = adaptarMando(entorno.juego.getPlayerState('j0').mando, 'sencillo')
  assert.deepEqual(entorno.lecturas, ['demo'])
  assert.deepEqual(entorno.mostradas, [])
  assert.equal(mando.sencillo.tipo, 'opciones')
  const libre = mando.sencillo.opciones[0].input
  entorno.juego.onPlayerInput('j0', libre, 1)
  entorno.tick(12000)
  assert.equal(entorno.juego.getPlayerState('j1').mando.texto, 'Haz un dibujo libre.')
})

test('la ficha admite CPU', async () => {
  const ruta = new URL('../apps/buzzi/minijuegos/telefono-escacharrado/meta.json', import.meta.url)
  assert.equal(JSON.parse(await readFile(ruta, 'utf8')).admite_cpu, true)
})

for (const [humanos, sinBanco] of [[2, false], [1, false], [1, true]]) {
  test(humanos + ' persona(s) + CPU' + (sinBanco ? ' sin banco' : '') + ': la CPU escribe, dibuja y adivina sin hacer esperar', () => {
    const entorno = preparar(humanos + 1, { cpus: 1, sinBanco })
    const { juego, jugadores } = entorno
    const personas = jugadores.filter(({ cpu }) => !cpu)
    const robot = jugadores.find(({ cpu }) => cpu)
    assert.equal(entorno.final, 0, 'la partida no se cancela por haber una CPU')
    assert.equal(juego.getHostState().pasos, humanos + 1)
    // La CPU solo gasta del banco la frase que usa.
    assert.equal(entorno.mostradas.length, sinBanco ? 0 : 1)
    for (let paso = 0; paso < humanos + 1; paso++) {
      const { tarea, listos } = juego.getHostState()
      assert.equal(listos, 1, 'la CPU entrega nada más empezar el paso ' + tarea)
      for (const { id } of personas) {
        if (tarea === 'dibujo') juego.trazos(id, lote('t-' + id), entorno.ahora + 1)
        else juego.onPlayerInput(id, texto('Entrada de ' + id), entorno.ahora + 1)
      }
      // Los textos se cierran en cuanto acaban las personas; el dibujo, con el reloj.
      entorno.tick(entorno.ahora + (tarea === 'dibujo' ? 12000 : 1))
    }
    assert.equal(juego.getHostState().fase, 'galeria')
    const entradas = juego.cadenas.flatMap(cadena => cadena.entradas).filter(({ autor }) => autor === robot.nombre)
    assert.equal(entradas.length, humanos + 1)
    for (const entrada of entradas) {
      if (entrada.tipo === 'dibujo') assert.ok(entrada.dibujo.length > 0, 'la CPU dibuja algo')
      else assert.ok(entrada.texto.length > 0 && entrada.texto.length <= 100, 'la CPU escribe algo')
    }
    assert.equal(entorno.puntos.get(robot.id), 20 * (humanos + 1))
  })
}

test('una partida solo de CPU no empieza', () => {
  assert.equal(preparar(2, { cpus: 2 }).final, 1)
})
