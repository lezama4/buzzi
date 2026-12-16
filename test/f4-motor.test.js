import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { io } from 'socket.io-client'
import { ACCION, EV, FASE, INPUT, MANDO } from '../core/compartido/eventos.js'
import { acumularTrazos, MAX_DIBUJOS_PAGINA, MAX_PUNTOS_DIBUJO, normalizarLoteTrazos, paginaDibujos } from '../core/entrada/dibujo.js'
import { arrancar } from '../core/servidor/index.js'
import { normalizarEnvioDibujo } from '../core/servidor/seguridad.js'
import { jugarPartida } from '../scripts/bots.js'

const trazo = (id = 'a', x = 0.12345) => ({ id, puntos: [{ x, y: 1 }] })

test('el transporte valida orden, coordenadas y tamaño sin reenviar campos del cliente', () => {
  const normal = normalizarEnvioDibujo({ ronda: 1, seq: 2, palabra: 'privada', trazos: [trazo()] })
  assert.deepEqual(normal, { ronda: 1, seq: 2, trazos: [trazo('a', 0.123)] })
  assert.equal(normalizarEnvioDibujo({ ronda: 1, trazos: [trazo()] }), null)
  assert.equal(normalizarEnvioDibujo({ ronda: 1, seq: -1, trazos: [trazo()] }), null)
  for (const x of ['0.2', NaN, 1.01, -0.01]) assert.equal(normalizarLoteTrazos([trazo('a', x)]), null)
  assert.equal(normalizarLoteTrazos([trazo('x'.repeat(25))]), null)
  assert.equal(normalizarLoteTrazos(Array.from({ length: 9 }, () => trazo())), null)
  assert.equal(normalizarLoteTrazos([{ id: 'a', puntos: Array(49).fill({ x: 0, y: 0 }) }]), null)
})

test('acumula sin mutar el dibujo, limita su tamaño y pagina la galería', () => {
  const anterior = [trazo('a', 0.1)]
  assert.deepEqual(acumularTrazos(anterior, [trazo('a', 0.9), trazo('b')]), [
    { id: 'a', puntos: [{ x: 0.1, y: 1 }, { x: 0.9, y: 1 }] }, trazo('b', 0.123),
  ])
  assert.equal(anterior[0].puntos.length, 1)
  const saturado = acumularTrazos([], Array.from({ length: 20 }, (_, i) => ({
    id: 'x'.repeat(21) + String(i).padStart(3, '0'),
    puntos: Array.from({ length: 20 }, () => ({ x: 0.999, y: 0.999 })),
  })))
  assert.equal(saturado.flatMap(({ puntos }) => puntos).length, MAX_PUNTOS_DIBUJO)
  const galeria = Array.from({ length: 25 }, () => saturado)
  assert.equal(paginaDibujos(galeria).dibujos.length, MAX_DIBUJOS_PAGINA)
  assert.equal(paginaDibujos(galeria, 4).dibujos.length, 1)
  assert.ok(Buffer.byteLength(JSON.stringify(paginaDibujos(galeria))) < 64 * 1024)
})

async function fixture(automatico = false) {
  const dirDatos = await mkdtemp(join(tmpdir(), 'buzzi-f4-datos-'))
  const dirJuegos = join(dirDatos, 'juegos')
  const archivo = join(dirJuegos, 'dibujo-fixture')
  await mkdir(archivo, { recursive: true })
  await writeFile(join(dirJuegos, 'package.json'), '{"type":"module"}')
  await writeFile(join(archivo, 'meta.json'), JSON.stringify({
    id: 'dibujo-fixture', nombre: 'Dibujo de prueba', jugadores_min: 1, jugadores_max: 5,
    frase_mando: 'Dibuja.', explicacion: ['Dibuja con el dedo.'], admite_cpu: false,
  }))
  const ruta = nombre => new URL('../' + nombre, import.meta.url).href
  await writeFile(join(archivo, 'server.js'), `
import JuegoBase from '${ruta('core/compartido/JuegoBase.js')}'
import { EV, INPUT, MANDO } from '${ruta('core/compartido/eventos.js')}'
import { acumularTrazos } from '${ruta('core/entrada/dibujo.js')}'
export default class Dibujo extends JuegoBase {
  init() {
    this.ronda = 1
    this.momento = 'dibujar'
    this.dibujo = []
    const [primero, segundo] = this.ctx.jugadores()
    this.autor = primero.id
    this.receptor = segundo?.id
  }
  getHostState() {
    return this.momento === 'galeria' ? { dibujo: this.dibujo } : { momento: this.momento }
  }
  getPlayerState(id) {
    if (this.momento === 'dibujar' && id === this.autor) return { mando: { modo: MANDO.DIBUJAR, dibujo: this.dibujo } }
    if (this.momento === 'adivinar' && id === this.receptor) return { mando: { modo: MANDO.ESCRIBIR, dibujoPrevio: this.dibujo } }
    return { mando: { modo: MANDO.ESPERA } }
  }
  trazos(id, trazos) {
    this.dibujo = acumularTrazos(this.dibujo, trazos)
    if (${automatico}) return this.ctx.terminar()
    this.ctx.actualizar()
  }
  onPlayerInput(id, input) {
    if (input.tipo !== INPUT.CONFIRMAR) return
    if (this.momento === 'dibujar' && id === this.autor) this.momento = 'adivinar'
    else if (this.momento === 'adivinar' && id === this.receptor) this.momento = 'galeria'
    else return
    this.ronda++
    this.ctx.actualizar()
    if (this.momento === 'galeria') {
      this.ctx.eventoHost(EV.DIBUJO_TRAZOS, { trazos: this.dibujo, palabra: 'privada' })
    }
  }
}
`)
  return { dirDatos, dirJuegos }
}

function observar(socket, evento, cumple) {
  return new Promise((ok, error) => {
    const timer = setTimeout(() => {
      socket.off(evento, recibir)
      error(new Error('No llegó ' + evento))
    }, 3500)
    function recibir(estado) {
      if (!cumple(estado)) return
      clearTimeout(timer)
      socket.off(evento, recibir)
      ok(estado)
    }
    socket.on(evento, recibir)
  })
}

test('Socket.IO: trazos privados, orden, rol de dibujo, reconexión y revelado explícito', { timeout: 14000 }, async t => {
  const archivos = await fixture()
  const app = await arrancar({ ...archivos, puerto: 0 })
  const sockets = []
  t.after(async () => {
    for (const socket of sockets) socket.disconnect()
    await app.cerrar()
    await rm(archivos.dirDatos, { recursive: true, force: true })
  })
  const origen = 'http://127.0.0.1:' + app.puerto
  const conectar = async () => {
    const socket = io(origen, { autoConnect: false, reconnection: false, transports: ['websocket'] })
    sockets.push(socket)
    const listo = once(socket, 'connect', { signal: AbortSignal.timeout(3000) })
    socket.connect()
    await listo
    return socket
  }
  const tele = await conectar()
  const eventos = []
  let host
  tele.on(EV.HOST_EVENTO, evento => eventos.push(evento))
  tele.on(EV.HOST_ESTADO, estado => { host = estado })
  const { sala } = await tele.timeout(2000).emitWithAck(EV.HOST_CREAR_SALA, {})
  const unirse = async (socket, perfilId, tokenDispositivo) => {
    const unido = await socket.timeout(2000).emitWithAck(EV.JUGADOR_UNIRSE, { sala, perfilId, tokenDispositivo })
    assert.equal(unido.ok, true)
    return unido.tokenDispositivo
  }
  let autor = await conectar()
  const token = await unirse(autor, 'atxitxe')
  const receptor = await conectar()
  await unirse(receptor, 'leire')
  const espectador = await conectar()
  await unirse(espectador, 'belen')
  let estadoEspectador
  espectador.on(EV.JUGADOR_ESTADO, estado => { estadoEspectador = estado })

  const acc = (accion, datos) => tele.emit(EV.HOST_ACCION, { accion, datos })
  const listo = observar(tele, EV.HOST_ESTADO, estado => estado.faseJuego === FASE.CORTINILLA)
  acc(ACCION.EMPEZAR)
  acc(ACCION.MENU_OK)
  acc(ACCION.ELEGIR_JUGADORES, { perfiles: ['atxitxe', 'leire'] })
  acc(ACCION.OPCIONES_APP, { modo: 'manual', juegos: ['dibujo-fixture'] })
  acc(ACCION.MENU_OK)
  autor.emit(EV.JUGADOR_ENTENDIDO, {})
  receptor.emit(EV.JUGADOR_ENTENDIDO, {})
  // Saltar por el mismo socket establece el orden respecto a las opciones de la tele.
  acc(ACCION.SALTAR)
  await listo
  const dibuja = observar(autor, EV.JUGADOR_ESTADO, estado => estado.mando.modo === MANDO.DIBUJAR)
  acc(ACCION.SIGUIENTE)
  acc(ACCION.SALTAR)
  const { ronda } = await dibuja
  const confirmado = observar(autor, EV.JUGADOR_ESTADO, estado => estado.mando.dibujo?.length === 1)
  receptor.emit(EV.DIBUJO_TRAZOS, { ronda, seq: 1, trazos: [trazo('intruso')] })
  espectador.emit(EV.DIBUJO_TRAZOS, { ronda, seq: 1, trazos: [trazo('intruso')] })
  autor.emit(EV.DIBUJO_TRAZOS, { ronda: ronda - 1, seq: 12, trazos: [trazo('viejo')] })
  autor.emit(EV.DIBUJO_TRAZOS, { ronda, seq: 1, trazos: [trazo()] })
  const estado = await confirmado
  assert.deepEqual(estado.mando.dibujo, [trazo('a', 0.123)])
  autor.emit(EV.DIBUJO_TRAZOS, { ronda, seq: 1, trazos: [trazo('duplicado')] })
  await autor.timeout(2000).emitWithAck(EV.JUGADOR_PERFILES, { sala })
  assert.equal(host.juego.estado.dibujo, undefined)
  assert.equal(estadoEspectador.mando.dibujo, undefined)
  assert.ok(!eventos.some(({ tipo }) => tipo === EV.DIBUJO_TRAZOS))

  autor.disconnect()
  autor = await conectar()
  const restaurado = observar(autor, EV.JUGADOR_ESTADO, estado => estado.mando.modo === MANDO.DIBUJAR)
  await unirse(autor, 'atxitxe', token)
  assert.deepEqual((await restaurado).mando.dibujo, [trazo('a', 0.123)])

  const previo = observar(receptor, EV.JUGADOR_ESTADO, estado => estado.mando.dibujoPrevio)
  autor.emit(EV.JUGADOR_INPUT, { tipo: INPUT.CONFIRMAR })
  assert.deepEqual((await previo).mando.dibujoPrevio, [trazo('a', 0.123)])
  assert.equal(host.juego.estado.dibujo, undefined)
  assert.ok(!eventos.some(({ tipo }) => tipo === EV.DIBUJO_TRAZOS))
  const publicado = observar(tele, EV.HOST_EVENTO, ({ tipo }) => tipo === EV.DIBUJO_TRAZOS)
  receptor.emit(EV.JUGADOR_INPUT, { tipo: INPUT.CONFIRMAR })
  const { datos } = await publicado
  assert.deepEqual(datos.trazos, [trazo('a', 0.123)])
  assert.equal(datos.palabra, undefined)
})

test('el bot cumple un turno de dibujo usando el transporte real', { timeout: 15000 }, async t => {
  const { dirDatos, dirJuegos } = await fixture(true)
  t.after(() => rm(dirDatos, { recursive: true, force: true }))
  const resultado = await jugarPartida({ jugadores: 1, minijuego: 'dibujo-fixture', juegosDir: dirJuegos })
  assert.equal(resultado.ok, true)
  assert.equal(resultado.faseFinal, FASE.MENU)
})
