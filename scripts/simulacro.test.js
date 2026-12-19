import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ACCION, EV, FASE, MANDO } from '../core/compartido/eventos.js'
import { normalizarAccion } from '../core/entrada/acciones.js'
import { admiteOrden, esRegistro, normalizarEnvioDibujo, validaAccion } from '../core/servidor/seguridad.js'
import {
  NOCHE, crearContador, crearOcio, leerOpciones, mensajesBasura, puedeActuar, repeticionesMaximas, tablaInforme,
} from './simulacro.js'

test('la noche recorre todas las apps y KabiBuzzi dos veces', () => {
  const apps = NOCHE.filter(etapa => etapa.app).map(etapa => etapa.app)
  for (const app of ['buzzi', 'bingo', 'quien-es-quien', 'parchis', 'penaltis', 'carriles', 'karts', 'obstaculos', 'barracas']) {
    assert.ok(apps.includes(app), app)
  }
  assert.equal(apps.filter(app => app === 'buzzi').length, 2)
  assert.ok(NOCHE.some(etapa => etapa.reinicio))
})

test('lee las opciones y rechaza las que no existen', () => {
  assert.deepEqual(leerOpciones(['--solo', 'bingo,reinicio', '--sin-fallos', '--puerto', '5204']).solo, ['bingo', 'reinicio'])
  assert.equal(leerOpciones(['--sin-fallos']).fallos, false)
  assert.throws(() => leerOpciones(['--solo', 'ajedrez']), /Etapa desconocida/)
  assert.throws(() => leerOpciones(['--rapido', '1']), /Argumento inválido/)
  assert.throws(() => leerOpciones(['--semilla']), /Falta el valor/)
})

test('el contador da totales y el segundo más cargado, y se vacía al extraer', () => {
  const contador = crearContador()
  contador.sumar(100, 1000)
  contador.sumar(50, 1500)
  contador.sumar(10, 2100)
  assert.deepEqual(contador.extraer(), { eventos: 3, bytes: 160, pico: 2 })
  assert.deepEqual(contador.extraer(), { eventos: 0, bytes: 0, pico: 0 })
})

test('mide la espera más larga sin poder hacer nada', () => {
  const estado = (modo, extra = {}) => ({ fase: FASE.JUGANDO, faseJuego: FASE.JUGANDO, juego: { id: 'semaforo' }, mando: { modo, texto: 'Mira la tele' }, ...extra })
  assert.equal(puedeActuar(estado(MANDO.PULSADOR)), true)
  assert.equal(puedeActuar(estado(MANDO.ESPERA)), false)
  assert.equal(puedeActuar({ ...estado(MANDO.VOTAR), mando: { modo: MANDO.VOTAR, hecho: true } }), false)
  assert.equal(puedeActuar(estado(MANDO.ESPERA, { espectador: true })), true)
  assert.equal(puedeActuar(estado(MANDO.ESPERA, { fase: FASE.MENU })), true)
  const ocio = crearOcio()
  ocio.observar(estado(MANDO.ESPERA), 1000)
  ocio.observar(estado(MANDO.ESPERA), 20_000)
  ocio.observar(estado(MANDO.PULSADOR), 36_000)
  ocio.observar(estado(MANDO.ESPERA), 40_000)
  assert.deepEqual(ocio.extraer(41_000), { ms: 35_000, donde: 'semaforo · jugando · Mira la tele' })
  assert.equal(ocio.extraer(50_000).ms, 0)
})

test('el servidor rechaza toda la basura antes de que llegue a un juego', () => {
  for (const [evento, datos] of mensajesBasura('leire')) {
    if (evento === EV.JUGADOR_INPUT) {
      // Igual que en el servidor: la acción debe ser válida y también su ronda y su secuencia.
      const aceptado = normalizarAccion(datos) && admiteOrden(datos)
      assert.ok(!aceptado, 'input aceptado: ' + JSON.stringify(datos)?.slice(0, 80))
    }
    if (evento === EV.JUGADOR_ENTENDIDO) assert.ok(!(esRegistro(datos) && admiteOrden(datos)))
    if (evento === EV.DIBUJO_TRAZOS) assert.equal(normalizarEnvioDibujo(datos), null)
    if (evento === EV.HOST_ACCION && datos?.accion === ACCION.MENU_MOVER) assert.equal(validaAccion(datos), false)
    if (datos?.accion === 'inventada') assert.equal(validaAccion(datos), false)
  }
})

test('la segunda rápida solo puede repetir lo que no cabe entre los nuevos', () => {
  assert.equal(repeticionesMaximas(24), 0)
  assert.equal(repeticionesMaximas(20), 0)
  assert.equal(repeticionesMaximas(14), 6)
  assert.equal(repeticionesMaximas(8), 10)
})

test('la tabla del informe tiene una fila por etapa', () => {
  const memoria = heapUsed => ({ memoria: { heapUsed, rss: 0 }, temporizadores: 6 })
  const tabla = tablaInforme([
    { nombre: 'Reinicio', total: 800, incidencias: [] },
    {
      nombre: 'Bingo', app: 'bingo', total: 60_000, jugando: 50_000, incidencias: [{}], picoRss: 90 * 1024 * 1024,
      memoriaAntes: memoria(10 * 1024 * 1024), memoriaDespues: memoria(12 * 1024 * 1024),
      red: { tele: { eventos: 600, bytes: 6_144_000, pico: 20 }, mandos: [{ eventos: 300, pico: 9 }, { eventos: 120, pico: 4 }] },
      ocio: { ms: 31_000 }, fallos: { cortes: 2, basura: 1, teles: 1 },
    },
  ])
  const filas = tabla.split('\n')
  assert.equal(filas.length, 4)
  assert.match(filas[3], /\| Bingo \| 50\.0 \/ 60\.0 \| 10\.0 → 12\.0 \(\+2\.0\) \| 90\.0 \| 6 → 6 \| 10\.0 \(20\) · 100\.0 \| 5\.0 \(9\) \| 31\.0 ⚠ \|/)
})
