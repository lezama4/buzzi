// H20: la memoria de la noche (apps jugadas, memoria de las apps y del presentador) sobrevive a un reinicio.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { crearGenerador } from '../core/presentador/generador.js'
import { cargarCheckpoint, guardarCheckpoint } from '../core/servidor/checkpoint.js'
import { escribirJsonAtomico } from '../core/servidor/datos.js'
import { cargarApps, cargarJuegos } from '../core/servidor/registro.js'
import { Salas } from '../core/servidor/salas.js'
import { Sesion } from '../core/servidor/sesion.js'

const absoluta = relativa => fileURLToPath(new URL(relativa, import.meta.url))
const apps = await cargarApps(absoluta('../apps/'))
const registro = await cargarJuegos(absoluta('../apps/buzzi/minijuegos/'))
const ids = ['uno', 'dos', 'tres']

function crearSala(dirDatos) {
  const perfiles = new Map(ids.map(id => [id, { id, nombre: id, control: 'normal', nivel: 'adulto' }]))
  const salas = new Salas({ perfiles })
  const sala = salas.crear({ codigo: 'ABCD' })
  for (const id of ids) salas.unirse({ sala: sala.codigo, perfilId: id })
  sala.mandos = new Map()
  sala.sesion = new Sesion({ sala, apps, registro, partidaRapida: [...registro.keys()], dirDatos, ahora: () => 0 })
  return sala
}

function directorio(t) {
  const dirDatos = mkdtempSync(join(tmpdir(), 'buzzi-h20-memoria-'))
  t.after(() => rmSync(dirDatos, { recursive: true, force: true }))
  t.mock.method(console, 'warn', () => {})
  return dirDatos
}

test('el checkpoint guarda y restaura las apps jugadas, la memoria de las apps y la del presentador', t => {
  const dirDatos = directorio(t)
  const sala = crearSala(dirDatos)
  const { sesion } = sala
  sesion.appsJugadas.add('bingo').add('buzzi')
  sesion.memoriaApps.set('bingo', new Map([['cartones', new Set(['[[1,2]]', '[[3,4]]'])]]))
  sesion.memoriaApps.set('buzzi', new Map([['minijuegos', new Set(['semaforo'])]]))
  // Una partida con dos aciertos de «uno» y su podio; después empieza la segunda de la noche.
  for (const tipo of ['inicio', 'acierto-espectacular', 'acierto-espectacular', 'podio']) {
    sesion.presentador.decir(tipo, { jugadorId: 'uno' })
  }
  sesion.presentador.decir('inicio', { jugadorId: 'dos' })
  const antes = sesion.presentador.memoria()
  assert.equal(guardarCheckpoint(dirDatos, sala), true)

  const guardado = cargarCheckpoint(dirDatos)
  assert.equal(guardado.formato, 1)
  assert.deepEqual(guardado.copa.appsJugadas, ['bingo', 'buzzi'])
  const nueva = crearSala(dirDatos).sesion
  nueva.restaurarMemoria(guardado)
  assert.deepEqual([...nueva.appsJugadas], ['bingo', 'buzzi'])
  assert.deepEqual([...nueva.memoriaApps.get('bingo').get('cartones')], ['[[1,2]]', '[[3,4]]'])
  assert.deepEqual([...nueva.memoriaApps.get('buzzi').get('minijuegos')], ['semaforo'])
  const despues = nueva.presentador.memoria()
  assert.deepEqual(despues, antes)
  assert.equal(despues.generador.noche.partidas, 2)
  assert.equal(despues.generador.noche.campeon, 'uno')
  assert.deepEqual(despues.generador.jugadores.uno, { racha: 2, rota: 0, aciertos: 2, victorias: 1, peor: 0 })
})

test('un checkpoint antiguo (sin copa ni presentador) o con basura se carga igual y no rompe la sesión', t => {
  const dirDatos = directorio(t)
  const sala = crearSala(dirDatos)
  const base = { sala: 'ABCD', tokenTele: sala.tokenTele, dispositivos: {}, jugadores: [], puntosNoche: {}, actualizado: Date.now() }
  escribirJsonAtomico(join(dirDatos, 'sesion.json'), base)
  const antiguo = cargarCheckpoint(dirDatos)
  assert.ok(antiguo)
  sala.sesion.restaurarMemoria(antiguo)
  assert.equal(sala.sesion.appsJugadas.size, 0)

  const basura = {
    copa: { appsJugadas: ['bingo', 'no-existe', 7, null], apps: { bingo: { cartones: ['a', {}, 3, 'x'.repeat(500)], raro: 'no' }, otra: { a: [1] }, buzzi: null } },
    presentador: { generador: { noche: { partidas: -3, eventos: 'mil', ganador: 9 }, jugadores: { uno: { racha: 1e99 }, dos: 'x' } }, menciones: { uno: -1, dos: 2 } },
  }
  escribirJsonAtomico(join(dirDatos, 'sesion.json'), { ...base, ...basura })
  sala.sesion.restaurarMemoria(cargarCheckpoint(dirDatos))
  assert.deepEqual([...sala.sesion.appsJugadas], ['bingo'])
  assert.deepEqual([...sala.sesion.memoriaApps.get('bingo').get('cartones')], ['a', 3])
  assert.equal(sala.sesion.memoriaApps.has('otra'), false)
  const { generador, menciones } = sala.sesion.presentador.memoria()
  assert.deepEqual(generador, { noche: { eventos: 0, partidas: 0, empates: 0, ganador: undefined, campeon: undefined }, jugadores: {} })
  assert.deepEqual(menciones, { dos: 2 })
  for (const roto of [null, [], 'x', 5]) sala.sesion.restaurarMemoria({ copa: roto, presentador: roto })
})

test('lo que queda se cuenta en la unidad del juego: rondas, vueltas, bolas, fichas o tiros', () => {
  const piezas = {
    arranques: { neutro: [] }, remates: { neutro: [] },
    nucleos: { casi: [{ texto: 'Ojo, que {restan}.', tono: 'dato' }, { texto: 'Es {ultima}.', tono: 'dato' }], tension: [{ texto: 'Ronda {ronda}.', tono: 'dato' }] },
  }
  const frase = (tipo, datos) => crearGenerador({ piezas, aleatorio: () => 0 }).generar(tipo, { datos })?.texto
  assert.equal(frase('casi', { ronda: 2, rondas: 5 }), 'Ojo, que quedan 3 rondas.')
  assert.equal(frase('casi', { ronda: 2, rondas: 3, unidad: 'vuelta' }), 'Ojo, que queda una vuelta.')
  assert.equal(frase('casi', { ronda: 12, rondas: 30, unidad: 'bola' }), 'Ojo, que quedan 18 bolas.')
  assert.equal(frase('casi', { ronda: 3, rondas: 4, unidad: 'ficha' }), 'Ojo, que queda una ficha.')
  assert.equal(frase('casi', { ronda: 5, rondas: 5, unidad: 'tiro' }), 'Es el último tiro.')
  // Pasado el total (muerte súbita) o con una unidad desconocida no se dice cuánto queda.
  assert.equal(frase('casi', { ronda: 6, rondas: 5, unidad: 'tiro' }), undefined)
  assert.equal(frase('casi', { ronda: 1, rondas: 5, unidad: 'kilómetro' }), undefined)
  // «Ronda N» solo cuando de verdad son rondas.
  assert.equal(frase('tension', { ronda: 2, rondas: 5 }), 'Ronda 2.')
  assert.equal(frase('tension', { ronda: 2, rondas: 3, unidad: 'vuelta' }), undefined)
})

test('la victoria recién anotada entra en el checkpoint de la pantalla de resultados', t => {
  const dirDatos = directorio(t)
  const sala = crearSala(dirDatos)
  // Como el servidor real: el punto seguro se guarda cuando lo pide la sesión.
  sala.sesion = new Sesion({
    sala, apps, registro, partidaRapida: [...registro.keys()], dirDatos, ahora: () => 0,
    guardar: () => guardarCheckpoint(dirDatos, sala),
  })
  const { sesion } = sala
  sesion.app = apps.get('bingo')
  sesion.participantes = [...ids]
  const marcador = ids.map((jugadorId, indice) => ({ jugadorId, puntos: 30 - 10 * indice, puntosAntes: 0 }))
  sesion.finalizar(marcador, true)
  // Si el portátil se cae ahora, en la pantalla de resultados, la noche recuerda quién acaba de ganar.
  const { generador } = cargarCheckpoint(dirDatos).presentador
  assert.equal(generador.noche.ganador, 'uno')
  assert.equal(generador.jugadores.uno.victorias, 1)
  assert.deepEqual(cargarCheckpoint(dirDatos).copa.appsJugadas, ['bingo'])
  // Una partida abandonada no es un punto seguro nuevo ni una victoria.
  rmSync(join(dirDatos, 'sesion.json'))
  sesion.app = apps.get('bingo')
  sesion.finalizar(marcador, false)
  assert.equal(cargarCheckpoint(dirDatos), null)
})
