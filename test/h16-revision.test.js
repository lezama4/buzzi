import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { ACCION, FASE, MANDO } from '../core/compartido/eventos.js'
import { cargarApps } from '../core/servidor/registro.js'
import { crearRecuerdos } from '../core/servidor/recuerdos.js'
import { Sesion } from '../core/servidor/sesion.js'
import Parchis from '../apps/parchis/server.js'

// Regresiones de la revisión H16 (merges manuales del 2026-12-19).
const apps = await cargarApps('apps')

function directorio(t) {
  const dir = mkdtempSync(join(tmpdir(), 'h16-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

// Sesión mínima ya en la preparación de la app pedida.
function preparar(dirDatos, appId, cantidad) {
  const jugadores = Array.from({ length: cantidad }, (_, i) => ({
    id: 'alias-' + i, nombre: 'Prueba ' + i, conectado: true, puntos: 0, control: 'normal',
  }))
  const sala = { jugadores, anfitrionId: jugadores[0].id, puntosNoche: {},
    dispositivos: new Map(jugadores.map(j => [j.id, true])) }
  const s = new Sesion({ apps, sala, dirDatos, ahora: () => 0, aleatorio: () => .42 })
  s.presentador = { decir() {}, limpiar() {}, tick() {} }
  s.accion(ACCION.EMPEZAR)
  for (let i = 0; i < apps.size && s.seleccion !== appId; i++) s.accion(ACCION.MENU_MOVER, { dx: 1 })
  s.accion(ACCION.MENU_OK)
  assert.equal(s.fase, FASE.PREPARAR)
  const jugar = () => {
    s.accion(ACCION.MENU_OK)
    for (const j of jugadores) s.entendido(j.id)
  }
  return { s, jugar }
}

test('el mando de inclinar no cae en la grabadora (break perdido en un merge)', async t => {
  const ruta = nombre => new URL('../core/' + nombre, import.meta.url)
  const fuente = readFileSync(ruta('cliente/play/mando.js'), 'utf8')
    .replace('/core/compartido/eventos.js', ruta('compartido/eventos.js').href)
    .replace('../comun/dibujo.js', ruta('cliente/comun/dibujo.js').href)
    .replace('./sensores.js', ruta('cliente/play/sensores.js').href)
  const { crearPintorMando } = await import('data:text/javascript;base64,' + Buffer.from(fuente).toString('base64'))
  const previo = globalThis.document
  function nodo(tipo) {
    return {
      tipo, dataset: {}, children: [], classList: { toggle() {}, add() {}, remove() {} },
      setAttribute() {},
      append(...hijos) { this.children.push(...hijos) },
      replaceChildren(...hijos) { this.children = hijos },
      addEventListener() {},
      querySelectorAll(tag) { return this.children.filter(n => n.tipo === tag) },
    }
  }
  globalThis.document = { createElement: nodo }
  t.after(() => { globalThis.document = previo })
  let grabadoras = 0
  const pintar = crearPintorMando(nodo('div'), { enviar() {}, crearGrabadora: () => { grabadoras++ } })
  pintar({ modo: MANDO.INCLINAR, eje: 'mover', texto: 'Inclina' }, true)
  assert.equal(grabadoras, 0)
  pintar({ modo: MANDO.GRABAR, clave: 'a' }, true)
  assert.equal(grabadoras, 1)
})

test('Penaltis con un solo humano recibe una CPU y no se queda esperando rival', t => {
  const { s, jugar } = preparar(directorio(t), 'penaltis', 1)
  jugar()
  assert.equal(s.fase, FASE.JUGANDO)
  assert.equal(s.cpus.length, 1)
  assert.notEqual(s.juego.fase, 'esperando-rival')
  s.cerrar()
})

test('toda app que admite CPU la añade sola con un único humano', t => {
  for (const [id, { manifest }] of apps) {
    if (manifest.admite_cpu !== true || manifest.estado !== 'disponible') continue
    const { s, jugar } = preparar(directorio(t), id, 1)
    jugar()
    assert.equal(s.cpus.length, 1, id)
    s.cerrar()
  }
})

test('los recuerdos nunca tiran la partida: disco que falla o archivo con forma rara', t => {
  const dir = directorio(t)
  // Un archivo donde debería haber un directorio hace fallar la escritura.
  const estorbo = join(dir, 'estorbo')
  writeFileSync(estorbo, 'x')
  const avisos = t.mock.method(console, 'warn', () => {})
  const sinDisco = crearRecuerdos(join(estorbo, 'datos'))
  assert.doesNotThrow(() => sinDisco.guardar('ultimaRapida', ['semaforo']))
  assert.deepEqual(sinDisco.leer('ultimaRapida'), ['semaforo'])
  assert.equal(avisos.mock.callCount(), 1)
  for (const raro of ['{"recuerdos":null,"formato":1}', '{"recuerdos":[1],"formato":1}', 'null']) {
    writeFileSync(join(dir, 'recuerdos.json'), raro)
    assert.equal(crearRecuerdos(dir).leer('ultimaRapida'), undefined, raro)
  }
})

test('un guardado de Parchís irrecuperable se retira y deja empezar otra partida', t => {
  const dir = directorio(t)
  const primera = preparar(dir, 'parchis', 2)
  primera.jugar()
  assert.equal(primera.s.fase, FASE.JUGANDO)
  primera.s.cerrar()
  const [nombre] = readdirSync(join(dir, 'partidas'))
  const archivo = join(dir, 'partidas', nombre)
  // Pasa la lectura superficial pero el tablero no es válido.
  writeFileSync(archivo, JSON.stringify({ ...JSON.parse(readFileSync(archivo, 'utf8')), turno: 99 }))
  const errores = t.mock.method(console, 'error', () => {})
  const vuelta = preparar(dir, 'parchis', 2)
  assert.equal(vuelta.s.opciones.reanudar, true)
  vuelta.jugar()
  assert.equal(vuelta.s.fase, FASE.PREPARAR)
  assert.match(vuelta.s.errorPreparacion, /No se pudo recuperar/)
  vuelta.jugar()
  assert.equal(vuelta.s.fase, FASE.JUGANDO)
  assert.equal(errores.mock.callCount(), 0)
  vuelta.s.cerrar()
})

test('el tercer seis no devuelve a casa una ficha que ya está en la meta', () => {
  const jugadores = [{ id: 'a', conectado: true }, { id: 'b', conectado: true }]
  const juego = new Parchis({
    opciones: {}, jugadores: () => jugadores, ahora: () => 0, aleatorio: () => .999,
    actualizar() {}, eventoHost() {}, presentador() {}, sumarPuntos() {}, terminar() {},
  })
  juego.init()
  juego.fichas[0] = [juego.meta, 10, -1, -1]
  juego.seises = 2
  juego.ultima = 0
  juego.fase = 'tirar'
  juego.tirar()
  assert.deepEqual(juego.fichas[0], [juego.meta, 10, -1, -1])
})

test('un clip que termina de descargarse tras parar o desmontar ya no suena en la tele', async t => {
  const { crearReproductor } = await import('../core/cliente/comun/clips.js')
  const previos = { fetch: globalThis.fetch, Audio: globalThis.Audio, crear: URL.createObjectURL, revocar: URL.revokeObjectURL }
  t.after(() => {
    Object.assign(globalThis, { fetch: previos.fetch, Audio: previos.Audio })
    Object.assign(URL, { createObjectURL: previos.crear, revokeObjectURL: previos.revocar })
  })
  let entregar
  let sonados = 0
  globalThis.fetch = () => new Promise(resolver => { entregar = () => resolver({ ok: true, blob: async () => ({}) }) })
  globalThis.Audio = class {
    addEventListener(tipo, fin) { if (tipo === 'ended') this.fin = fin }
    pause() {}
    async play() {
      sonados++
      this.fin()
    }
  }
  URL.createObjectURL = () => 'blob:clip'
  URL.revokeObjectURL = () => {}
  const salida = { context: { createMediaElementSource: () => ({ connect() {}, disconnect() {} }) } }
  const reproductor = crearReproductor({ salidaAudio: () => salida })
  const tardio = reproductor.reproducir('/api/audio/a')
  reproductor.parar()
  entregar()
  assert.equal(await tardio, false)
  assert.equal(sonados, 0)
  assert.equal(await reproductor.reproducir('/api/audio/a'), true)
  assert.equal(sonados, 1)
})
