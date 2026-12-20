// H22: fotos de familia (subida, Quién es quién «Familia» y «¿Quién es el bebé?»).
// Todas las imágenes son JPEG sintéticos generados aquí: nunca fotos reales.
import assert from 'node:assert/strict'
import { on, once } from 'node:events'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { get } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { io } from 'socket.io-client'
import Partida from '../apps/buzzi/server.js'
import QuienEsElBebe from '../apps/buzzi/minijuegos/quien-es-el-bebe/server.js'
import { PREGUNTAS_FAMILIA } from '../apps/quien-es-quien/personajes.js'
import QuienEsQuien from '../apps/quien-es-quien/server.js'
import { ACCION, EV, FASE, INPUT, MANDO } from '../core/compartido/eventos.js'
import { MAX_FOTOS_FAMILIA, MIN_CARAS_QUIEN, RASGOS_FAMILIA } from '../core/compartido/familia.js'
import { crearFamilia } from '../core/servidor/familia.js'
import { jpegAcotado } from '../core/servidor/fotos.js'
import { arrancar } from '../core/servidor/index.js'
import { cargarPerfiles } from '../core/servidor/perfiles.js'
import { validaAccion } from '../core/servidor/seguridad.js'
import { crearContenidoDeSesion, Sesion } from '../core/servidor/sesion.js'
import { fotosDePrueba } from '../scripts/bots.js'
import { caraSintetica } from '../scripts/jpeg-sintetico.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

const perfiles = cargarPerfiles()
const RASGOS = { nino: false, gafas: true, barba: false, pendiente: false, gesto: 'sonríe', ojos: 'verdes', pelo: 'rubio', peinado: 'liso' }
const manifestQuien = JSON.parse(readFileSync(new URL('../apps/quien-es-quien/manifest.json', import.meta.url), 'utf8'))

function carpeta(t) {
  const dirDatos = mkdtempSync(join(tmpdir(), 'h22-fotos-'))
  t.after(() => rmSync(dirDatos, { recursive: true, force: true }))
  return dirDatos
}

function familiaCon(t, { caras = 0, rasgos = true, bebes = [] } = {}) {
  const dirDatos = carpeta(t)
  const familia = crearFamilia({ dirDatos, perfiles })
  for (let numero = 0; numero < caras; numero++) {
    const alta = familia.guardar({ datos: caraSintetica(numero), nombre: 'Cara ' + (numero + 1), ...(rasgos ? { rasgos: RASGOS } : {}) })
    assert.equal(alta.ok, true)
  }
  bebes.forEach((bebeDe, numero) => {
    assert.equal(familia.guardar({ datos: caraSintetica(numero, { bebe: true }), nombre: 'Bebé ' + (numero + 1), bebeDe }).ok, true)
  })
  return { familia, dirDatos }
}

test('la foto sintética de las pruebas es un JPEG válido de 256 px', () => {
  const foto = caraSintetica(1)
  assert.equal(jpegAcotado(foto), true)
  assert.ok(foto.length < 60 * 1024)
  assert.notDeepEqual(foto, caraSintetica(2))
})

test('familia: guarda, lista, renombra y borra; todo queda dentro del directorio de datos', t => {
  const { familia, dirDatos } = familiaCon(t)
  const alta = familia.guardar({ datos: caraSintetica(0), nombre: '  Tía   Prueba ', rasgos: RASGOS })
  assert.equal(alta.ok, true)
  assert.match(alta.id, /^[a-f0-9]{12}$/)
  assert.deepEqual(familia.lista(), [{ id: alta.id, nombre: 'Tía Prueba', rasgos: RASGOS, bebeDe: null }])
  assert.deepEqual(familia.leer(alta.id), caraSintetica(0))
  assert.deepEqual(readdirSync(dirDatos), ['familia'])
  assert.deepEqual(readdirSync(join(dirDatos, 'familia')).sort(), [`${alta.id}.jpg`, 'indice.json'])
  assert.equal(JSON.parse(readFileSync(join(dirDatos, 'familia', 'indice.json'), 'utf8')).formato, 1)

  assert.equal(familia.editar(alta.id, { nombre: 'Bebé', bebeDe: 'amets' }).ok, true)
  assert.deepEqual(familia.lista(), [{ id: alta.id, nombre: 'Bebé', rasgos: null, bebeDe: 'amets' }])
  // Otra instancia (un reinicio) lee lo mismo del disco.
  assert.deepEqual(crearFamilia({ dirDatos, perfiles }).lista(), familia.lista())

  assert.equal(familia.borrar(alta.id).ok, true)
  assert.deepEqual(familia.lista(), [])
  assert.equal(familia.leer(alta.id), null)
  assert.deepEqual(readdirSync(join(dirDatos, 'familia')), ['indice.json'])
})

test('familia: rechaza imágenes, nombres, rasgos y perfiles que no encajan', t => {
  const { familia } = familiaCon(t)
  const foto = caraSintetica(0)
  const casos = [
    [{ datos: Buffer.from('no soy una foto'), nombre: 'Cara' }, 'foto-invalida'],
    [{ datos: Buffer.concat([foto, Buffer.alloc(61 * 1024)]), nombre: 'Cara' }, 'foto-demasiado-grande'],
    [{ datos: 'data:image/png;base64,AAAA', nombre: 'Cara' }, 'foto-invalida'],
    [{ datos: foto, nombre: '' }, 'ficha-invalida'],
    [{ datos: foto, nombre: 'x'.repeat(25) }, 'ficha-invalida'],
    [{ datos: foto, nombre: '<b>Cara</b>' }, 'ficha-invalida'],
    [{ datos: foto, nombre: '../indice' }, 'ficha-invalida'],
    [{ datos: foto, nombre: 'Cara', rasgos: { gafas: true } }, 'ficha-invalida'],
    [{ datos: foto, nombre: 'Cara', rasgos: { ...RASGOS, pelo: 'verde' } }, 'ficha-invalida'],
    [{ datos: foto, nombre: 'Cara', bebeDe: 'desconocido' }, 'ficha-invalida'],
    [{ datos: foto, nombre: 'Cara', ruta: '/etc' }, 'foto-invalida'],
    [null, 'foto-invalida'],
  ]
  for (const [entrada, error] of casos) assert.deepEqual(familia.guardar(entrada), { ok: false, error })
  assert.deepEqual(familia.lista(), [])
  assert.equal(familia.editar('000000000000', { nombre: 'Cara' }).ok, false)
  assert.equal(familia.borrar('../indice').ok, false)
  assert.equal(familia.leer('../indice'), null)
  // El data URL JPEG que envía la página del portátil sí vale.
  assert.equal(familia.guardar({ datos: 'data:image/jpeg;base64,' + foto.toString('base64'), nombre: 'Cara' }).ok, true)
})

test('familia: límite de fotos e índice roto', t => {
  const { familia, dirDatos } = familiaCon(t, { caras: MAX_FOTOS_FAMILIA, rasgos: false })
  assert.deepEqual(familia.guardar({ datos: caraSintetica(0), nombre: 'Una más' }), { ok: false, error: 'familia-llena' })
  assert.equal(familia.recuento().caras, MAX_FOTOS_FAMILIA)
  assert.equal(familia.recuento().conRasgos, false)
  // Una ficha manipulada a mano (id que apunta fuera, o sin foto) no se sirve.
  const indice = join(dirDatos, 'familia', 'indice.json')
  const [buena] = familia.lista()
  writeFileSync(indice, JSON.stringify({ formato: 1, fotos: [buena, { id: '../../x', nombre: 'Mala' }, { id: 'abcdefabcdef', nombre: 'Sin foto' }] }))
  assert.deepEqual(crearFamilia({ dirDatos, perfiles }).lista(), [buena])
  writeFileSync(indice, 'esto no es JSON')
  assert.deepEqual(crearFamilia({ dirDatos, perfiles }).lista(), [])
})

test('opciones-app admite la colección de Quién es quién y nada más en ese mensaje', () => {
  assert.equal(validaAccion({ accion: ACCION.OPCIONES_APP, datos: { coleccion: 'familia' } }), true)
  assert.equal(validaAccion({ accion: ACCION.OPCIONES_APP, datos: { coleccion: 'otra' } }), false)
  assert.equal(validaAccion({ accion: ACCION.OPCIONES_APP, datos: { coleccion: 'familia', porEquipos: true } }), false)
})

// ---- ¿Quién es el bebé? ----

const jugadores = (...ids) => ids.map(id => ({ id, nombre: id.toUpperCase(), avatar: '⭐', conectado: true, cpu: id.startsWith('cpu'), puntos: 0 }))
const OPCIONES = ['ana', 'beto', 'cora', 'dani'].map(id => ({ id, nombre: id.toUpperCase(), avatar: '⭐' }))
const fotosBebe = (...perfilIds) => perfilIds.map((perfilId, numero) => ({ id: 'foto' + numero, perfilId, opciones: OPCIONES }))

function bebe({ ids = ['ana', 'beto', 'cora'], fotos = fotosBebe('ana', 'beto', 'dani'), opciones, aleatorio } = {}) {
  const reloj = { ms: 0 }
  const { ctx, registro } = crearCtxFalso({ jugadores: jugadores(...ids), contenido: { fotos }, opciones, ahora: () => reloj.ms, aleatorio })
  const juego = new QuienEsElBebe(ctx)
  juego.init()
  return { juego, ctx, registro, reloj }
}

test('bebé: puntos por acertar y por rapidez; el protagonista no puntúa su voto pero gana por despistar', () => {
  const { juego, ctx, registro, reloj } = bebe()
  // Ronda 1: la foto es de ANA, que juega.
  const tele = juego.getHostState()
  assert.equal(tele.foto, '/familia/foto0.jpg')
  assert.equal(tele.respuesta, null)
  assert.equal(tele.nitidez, 0)
  assert.equal(juego.getPlayerState('ana').mando.titulo, '¡Es tu foto! Disimula')
  const mando = juego.getPlayerState('beto').mando
  assert.equal(mando.modo, MANDO.VOTAR)
  assert.deepEqual(mando.opciones.map(({ valor }) => valor), ['ana', 'beto', 'cora', 'dani'])
  // Ningún mando recibe la foto ni la respuesta.
  assert.doesNotMatch(JSON.stringify(juego.getPlayerState('beto')), /foto0|familia/)

  juego.onPlayerInput('beto', { tipo: INPUT.VOTO, valor: 'ana' }, 2000)
  juego.onPlayerInput('beto', { tipo: INPUT.VOTO, valor: 'cora' }, 2500)
  juego.onPlayerInput('cora', { tipo: INPUT.VOTO, valor: 'nadie' }, 3000)
  juego.onPlayerInput('cora', { tipo: INPUT.VOTO, valor: 'dani' }, 4000)
  assert.equal(juego.fase, 'votando')
  juego.onPlayerInput('ana', { tipo: INPUT.VOTO, valor: 'ana' }, 5000)
  assert.equal(juego.fase, 'resultados')
  // Beto: 50 + 100 × (1 − 2/20) = 140. Ana: 40 por Cora, que falló. Su propio voto no cuenta.
  assert.deepEqual(registro.puntos.map(({ jugadorId, puntos }) => [jugadorId, puntos]), [['beto', 140], ['ana', 40]])
  const resultado = juego.getHostState()
  assert.equal(resultado.respuesta, 'ana')
  assert.equal(resultado.nitidez, 1)
  assert.deepEqual(resultado.aciertos, ['BETO'])
  assert.equal(juego.getPlayerState('beto').mando.modo, MANDO.ESPERA)

  // Ronda 3: la foto es de DANI, que no juega: todos votan con normalidad y nadie cobra por despistar.
  reloj.ms = 100000
  juego.tick(reloj.ms)
  reloj.ms = 200000
  juego.tick(reloj.ms)
  reloj.ms = 300000
  juego.tick(reloj.ms)
  assert.equal(juego.ronda, 3)
  registro.puntos.length = 0
  for (const id of ['ana', 'beto', 'cora']) juego.onPlayerInput(id, { tipo: INPUT.VOTO, valor: id === 'cora' ? 'dani' : 'beto' }, juego.inicio + 20000 - 1)
  assert.deepEqual(registro.puntos.map(({ jugadorId }) => jugadorId), ['cora'])
  assert.deepEqual(registro.presentador, [])
  juego.tick(juego.hasta)
  assert.equal(registro.terminado, true)
  assert.equal(ctx.contenido.restante('fotos'), 0)
})

test('bebé: la foto se aclara con el tiempo y la ronda se cierra sola', () => {
  const { juego, reloj } = bebe()
  reloj.ms = 8000
  juego.tick(8000)
  assert.equal(juego.getHostState().nitidez, 0.5)
  juego.tick(16000)
  assert.equal(juego.getHostState().nitidez, 1)
  juego.tick(20000)
  assert.equal(juego.fase, 'resultados')
  // Un voto fuera de plazo no cuenta.
  juego.onPlayerInput('beto', { tipo: INPUT.VOTO, valor: 'ana' }, 20001)
  assert.deepEqual(juego.getHostState().aciertos, [])
})

test('bebé: la CPU vota sola, y con todas las fotos vistas empieza otra vuelta', () => {
  const fotos = fotosBebe('dani', 'ana')
  const reloj = { ms: 0 }
  const { ctx, registro } = crearCtxFalso({ jugadores: jugadores('ana', 'cpu-1'), contenido: { fotos }, ahora: () => reloj.ms, aleatorio: () => 0 })
  let vueltas = 0
  const mostrado = ctx.contenido.mostrado
  const vistos = new Set()
  ctx.contenido.mostrado = (nombre, id) => { vistos.add(id); mostrado(nombre, id) }
  // El ctx de pruebas no reinicia: se simula que la vuelta nueva devuelve todas.
  ctx.contenido.reiniciar = () => { vueltas++ }
  const elegir = ctx.contenido.elegir
  ctx.contenido.elegir = (nombre, n) => vueltas ? fotos.slice(0, n) : elegir(nombre, n)
  ctx.contenido.mostrado('fotos', 'foto0')
  const juego = new QuienEsElBebe(ctx)
  juego.init()
  assert.equal(vueltas, 1)
  assert.equal(juego.total, 2)
  assert.equal(juego.turnoCpu('cpu-1', 'normal'), null)
  reloj.ms = 3000
  // Con azar 0 la CPU acierta.
  const voto = juego.turnoCpu('cpu-1', 'normal')
  assert.deepEqual(voto, { tipo: INPUT.VOTO, valor: 'dani' })
  juego.onPlayerInput('cpu-1', voto, 3000)
  assert.equal(juego.turnoCpu('cpu-1', 'normal'), null)
  assert.equal(registro.terminado, false)
})

test('bebé: sin fotos termina sin romperse y la ronda de prueba usa el ejemplo', () => {
  const vacio = bebe({ fotos: [] })
  assert.equal(vacio.registro.terminado, true)
  const prueba = bebe({ fotos: [{ id: 'demo', emoji: '👶' }], opciones: { prueba: true }, aleatorio: () => 0 })
  const tele = prueba.juego.getHostState()
  assert.equal(tele.foto, null)
  assert.equal(tele.emoji, '👶')
  assert.deepEqual(tele.opciones.map(({ id }) => id), ['ana', 'beto', 'cora'])
  assert.equal(prueba.juego.respuesta, 'ana')
})

test('bebé: sin fotos suficientes no entra en la rápida y a mano explica el motivo', t => {
  const meta = { id: 'quien-es-el-bebe', nombre: '¿Quién es el bebé?', jugadores_min: 2, jugadores_max: 5, admite_cpu: true, usa_contenido: true }
  const registro = new Map([[meta.id, { meta, Clase: QuienEsElBebe }]])
  const contenido = crearContenidoDeSesion({ dirSaves: carpeta(t) })
  const plan = modo => Partida.planificar(registro, [meta.id], 3, { modo, juegos: [meta.id] }, 0, contenido)
  assert.deepEqual(plan('rapida').juegos, [])
  assert.match(plan('manual').error, /Sube al menos 3 fotos de bebé/)
  // Tres fotos de la misma persona tampoco valen: no habría nada que adivinar.
  contenido.cargarExtra('quien-es-el-bebe/fotos', fotosBebe('ana', 'ana', 'ana'))
  assert.deepEqual(plan('rapida').juegos, [])
  contenido.cargarExtra('quien-es-el-bebe/fotos', fotosBebe('ana', 'beto', 'ana'))
  assert.equal(plan('rapida').juegos.length, 1)
  assert.equal(plan('manual').error, null)
  assert.deepEqual(plan('rapida').avisos, [])
  // El minijuego recibe las fotos por su contenido y las marca como vistas.
  const propio = contenido.paraMinijuego(meta.id, false)
  const [foto] = propio.elegir('fotos', 1)
  propio.mostrado('fotos', foto.id)
  assert.equal(propio.restante('fotos'), 2)
  assert.equal(contenido.paraMinijuego(meta.id, true).elegir('fotos', 1)[0].emoji, '👶')
})

// ---- Quién es quién, colección «Familia» ----

function sesionQuien(t, familia, ids = ['a', 'b']) {
  const lista = ids.map(id => ({ id, nombre: 'Jugador ' + id, avatar: '⭐', cpu: false, conectado: true, puntos: 0, control: 'normal' }))
  const sala = { codigo: 'QAAA', jugadores: lista, dispositivos: new Map(lista.map(j => [j.id, {}])), anfitrionId: 'a', puntosNoche: {} }
  const apps = new Map([[manifestQuien.id, { manifest: manifestQuien, Clase: QuienEsQuien }]])
  const sesion = new Sesion({ sala, apps, registro: new Map(), dirDatos: carpeta(t), familia, ahora: () => 0, aleatorio: () => .3 })
  sesion.presentador = { decir() {}, limpiar() {}, tick() {} }
  t.after(() => sesion.cerrar())
  sesion.fase = FASE.MENU
  sesion.seleccion = manifestQuien.id
  sesion.accion(ACCION.MENU_OK)
  return sesion
}

test('quién es quién: «Familia» no se puede elegir sin fotos suficientes', t => {
  const { familia } = familiaCon(t, { caras: MIN_CARAS_QUIEN - 1 })
  const sesion = sesionQuien(t, familia)
  assert.deepEqual(sesion.estadoHost().familia, { caras: MIN_CARAS_QUIEN - 1, minimo: MIN_CARAS_QUIEN, conRasgos: true })
  assert.equal(sesion.estadoJugador('a').preparacion.coleccion, 'personajes')
  sesion.accion(ACCION.OPCIONES_APP, { coleccion: 'familia' })
  assert.equal(sesion.opciones.coleccion, 'personajes')
  assert.match(sesion.errorPreparacion, /Sube al menos 8 fotos de familia/)
  // Al subir la que faltaba, la sesión se entera y ya deja elegirla.
  assert.equal(familia.guardar({ datos: caraSintetica(9), nombre: 'La octava', rasgos: RASGOS }).ok, true)
  sesion.refrescarFamilia()
  sesion.accion(ACCION.OPCIONES_APP, { coleccion: 'familia' })
  assert.equal(sesion.opciones.coleccion, 'familia')
  assert.equal(sesion.errorPreparacion, null)
})

test('quién es quién: tablero con las fotos, sin dibujos, y solo preguntas en voz alta si faltan rasgos', t => {
  const { familia } = familiaCon(t, { caras: 9, rasgos: false, bebes: ['amets'] })
  const sesion = sesionQuien(t, familia)
  sesion.accion(ACCION.OPCIONES_APP, { coleccion: 'familia' })
  // Contra la CPU hacen falta rasgos en todas las fotos.
  sesion.accion(ACCION.ELEGIR_JUGADORES, { perfiles: ['a', 'b'], cpu: [{ dificultad: 'normal' }] })
  sesion.accion(ACCION.MENU_OK)
  assert.match(sesion.errorPreparacion, /pon rasgos a todas las fotos/)
  sesion.accion(ACCION.ELEGIR_JUGADORES, { perfiles: ['a', 'b'], cpu: [] })
  sesion.accion(ACCION.MENU_OK)
  sesion.accion(ACCION.SALTAR)
  assert.equal(sesion.fase, FASE.JUGANDO)
  assert.equal(sesion.estadoHost().juego.estado.total, 9)
  const { estado, mando } = sesion.estadoJugador(sesion.juego.portavoz(sesion.juego.atacante).id)
  // Nueve caras (la foto de bebé no entra), con su nombre real y marcadas como foto.
  assert.equal(estado.tablero.length, 9)
  assert.ok(estado.tablero.every(cara => cara.foto === true && /^Cara \d$/.test(cara.nombre)))
  assert.ok(estado.tablero.some(cara => cara.id === estado.secreto))
  assert.deepEqual(mando.opciones.map(({ valor }) => valor), ['oral'])
  // La tele no recibe caras ni nombres: solo siluetas.
  assert.doesNotMatch(JSON.stringify(sesion.estadoHost().juego), /Cara \d/)
})

test('quién es quién: con rasgos hay preguntas de familia y la CPU sabe jugar', t => {
  const { familia } = familiaCon(t, { caras: 8 })
  const fotos = familia.caras()
  const reloj = { ms: 0 }
  const { ctx } = crearCtxFalso({
    jugadores: jugadores('ana', 'cpu-1'), opciones: { coleccion: 'familia' }, ahora: () => reloj.ms, aleatorio: () => 0,
    contenido: { 'quien-es-quien/familia': fotos },
  })
  ctx.contenido.todos = () => fotos
  const juego = new QuienEsQuien(ctx)
  juego.init()
  assert.equal(juego.tablero.length, 8)
  assert.equal(juego.preguntas, PREGUNTAS_FAMILIA)
  // Cada pregunta de familia corresponde a un rasgo que el anfitrión puede poner.
  for (const { campo, valor } of PREGUNTAS_FAMILIA) {
    const admitidos = RASGOS_FAMILIA[campo]
    assert.ok(admitidos === true ? valor === true : admitidos.includes(valor), campo)
  }
  reloj.ms = 5000
  const turno = juego.turnoCpu('cpu-1', 'normal') ?? juego.getPlayerState('ana').mando
  assert.ok(turno.tipo === INPUT.VOTO || turno.opciones.some(({ valor }) => valor.startsWith('pregunta:')))
})

// ---- Servidor real: quién puede subir, ver y borrar ----

test('servidor: solo el anfitrión y la tele gestionan las fotos; los mandos las ven; nada sale por HTTP a la LAN', async t => {
  const dirDatos = carpeta(t)
  const app = await arrancar({ puerto: 0, dirDatos })
  const origen = `http://127.0.0.1:${app.puerto}`
  const sockets = []
  t.after(async () => {
    for (const socket of sockets) socket.disconnect()
    await app.cerrar()
  })
  const conectar = async () => {
    const socket = io(origen, { reconnection: false, transports: ['websocket'] })
    sockets.push(socket)
    await once(socket, 'connect')
    return socket
  }
  const pedir = (socket, evento, datos) => socket.timeout(3000).emitWithAck(evento, datos)
  const tele = await conectar()
  const sala = await pedir(tele, EV.HOST_CREAR_SALA, {})
  const anfitrion = await conectar()
  const invitado = await conectar()
  const ajeno = await conectar()
  assert.equal((await pedir(anfitrion, EV.JUGADOR_UNIRSE, { sala: sala.sala, perfilId: 'leire' })).ok, true)
  assert.equal((await pedir(invitado, EV.JUGADOR_UNIRSE, { sala: sala.sala, perfilId: 'amets' })).ok, true)

  const ficha = { datos: caraSintetica(0), nombre: 'Prueba', rasgos: RASGOS }
  assert.deepEqual(await pedir(invitado, EV.FAMILIA_GUARDAR, ficha), { ok: false, error: 'no-autorizado' })
  assert.deepEqual(await pedir(ajeno, EV.FAMILIA_GUARDAR, ficha), { ok: false, error: 'no-autorizado' })
  assert.deepEqual(await pedir(invitado, EV.FAMILIA_LISTA, {}), { ok: false, error: 'no-autorizado' })
  const alta = await pedir(anfitrion, EV.FAMILIA_GUARDAR, ficha)
  assert.equal(alta.ok, true)
  const lista = await pedir(anfitrion, EV.FAMILIA_LISTA, {})
  assert.deepEqual(lista.fotos, [{ id: alta.id, nombre: 'Prueba', rasgos: RASGOS, bebeDe: null }])
  assert.equal(lista.perfiles.length, 5)
  assert.equal((await pedir(anfitrion, EV.FAMILIA_EDITAR, { id: alta.id, nombre: 'Otra' })).ok, true)
  assert.deepEqual(await pedir(invitado, EV.FAMILIA_BORRAR, { id: alta.id }), { ok: false, error: 'no-autorizado' })

  // La foto llega a los mandos unidos (tablero de Quién es quién), nunca a una conexión sin perfil.
  const vista = await pedir(invitado, EV.FAMILIA_FOTO, { id: alta.id })
  assert.equal(vista.ok, true)
  assert.deepEqual(Buffer.from(vista.datos), caraSintetica(0))
  assert.deepEqual(await pedir(ajeno, EV.FAMILIA_FOTO, { id: alta.id }), { ok: false, error: 'no-autorizado' })
  assert.equal((await pedir(invitado, EV.FAMILIA_FOTO, { id: '../indice' })).ok, false)

  // HTTP: solo desde el portátil con nombre local; con el nombre de la LAN no existe.
  const estadoConHost = async (ruta, host) => {
    const consulta = get(origen + ruta, { headers: { Host: host } })
    const [respuesta] = await once(consulta, 'response')
    respuesta.resume()
    return respuesta.statusCode
  }
  const ruta = `/familia/${alta.id}.jpg`
  const local = await fetch(origen + ruta)
  assert.equal(local.status, 200)
  assert.equal(local.headers.get('cache-control'), 'no-store')
  assert.deepEqual(Buffer.from(await local.arrayBuffer()), caraSintetica(0))
  for (const direccion of [ruta, '/familia', '/api/familia']) assert.equal(await estadoConHost(direccion, '192.168.1.20:3000'), 404)
  assert.equal((await fetch(origen + '/familia')).status, 200)

  // La página del portátil escribe con su cabecera; sin ella (otra web) no.
  const enviar = (direccion, cuerpo, cabeceras = { 'X-KabiGames-Familia': '1' }) => fetch(origen + direccion, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...cabeceras }, body: JSON.stringify(cuerpo),
  })
  const bebe = { datos: 'data:image/jpeg;base64,' + caraSintetica(1, { bebe: true }).toString('base64'), nombre: 'Bebé', bebeDe: 'amets' }
  assert.equal((await enviar('/api/familia', bebe, {})).status, 403)
  const porWeb = await (await enviar('/api/familia', bebe)).json()
  assert.equal(porWeb.ok, true)
  assert.equal((await (await fetch(origen + '/api/familia')).json()).fotos.length, 2)
  assert.equal((await (await enviar(`/api/familia/${porWeb.id}/borrar`, {})).json()).ok, true)
  assert.equal((await enviar('/api/familia', { ...bebe, datos: 'x'.repeat(200 * 1024) })).status, 413)

  // Nada de esto llega al checkpoint ni a otro sitio del directorio de datos.
  assert.deepEqual(readdirSync(join(dirDatos, 'familia')).sort(), [`${alta.id}.jpg`, 'indice.json'])
  for (const archivo of readdirSync(dirDatos)) {
    if (archivo !== 'familia') assert.doesNotMatch(readFileSync(join(dirDatos, archivo), 'utf8'), /Otra|Prueba/)
  }

  // Con una partida en marcha las fotos no se tocan.
  tele.emit(EV.HOST_ACCION, { accion: ACCION.EMPEZAR })
  tele.emit(EV.HOST_ACCION, { accion: ACCION.MENU_OK })
  tele.emit(EV.HOST_ACCION, { accion: ACCION.MENU_OK })
  for await (const [estado] of on(tele, EV.HOST_ESTADO, { signal: AbortSignal.timeout(3000) })) {
    if (estado.fase === FASE.EXPLICACION || estado.fase === FASE.JUGANDO) break
  }
  assert.deepEqual(await pedir(anfitrion, EV.FAMILIA_BORRAR, { id: alta.id }), { ok: false, error: 'en-partida' })
  assert.equal((await (await enviar(`/api/familia/${alta.id}/borrar`, {})).json()).error, 'en-partida')
})

test('las fotos de prueba de los bots traen caras con rasgos y bebés de varios perfiles', t => {
  const { familia } = familiaCon(t)
  for (const foto of fotosDePrueba(['leire', 'amets'])) assert.equal(familia.guardar(foto).ok, true)
  const recuento = familia.recuento()
  assert.deepEqual([recuento.caras, recuento.conRasgos, recuento.bebes, recuento.bebesDistintos], [10, true, 2, 2])
})
