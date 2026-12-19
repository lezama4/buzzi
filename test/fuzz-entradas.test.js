// Entradas raras pero con forma válida (las que sí pasan el filtro del servidor) en todas las apps y
// minijuegos: ningún juego debe lanzar una excepción, porque la sesión lo cerraría a mitad de partida.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { ACCION, FASE, FASE_CARGA, INPUT, MANDO } from '../core/compartido/eventos.js'
import { normalizarAccion } from '../core/entrada/acciones.js'
import { cargarApps, cargarJuegos } from '../core/servidor/registro.js'
import { Salas } from '../core/servidor/salas.js'
import { validaAccion } from '../core/servidor/seguridad.js'
import { Sesion } from '../core/servidor/sesion.js'
import { crearAzar, elegirInput, FOTO_DE_PRUEBA, wavDePrueba } from '../scripts/bots.js'

const absoluta = relativa => fileURLToPath(new URL(relativa, import.meta.url))
const apps = await cargarApps(absoluta('../apps/'))
const registro = await cargarJuegos(absoluta('../apps/buzzi/minijuegos/'))
const SEMILLAS = [1, 2]
const SEGUNDOS = 240

// Valores que suelen romper un `objeto[valor]`, un `lista[valor]` o un `Number(valor)`.
const VALORES = [
  'x', 'y'.repeat(128), 0, -1, 99, 2 ** 53 - 1, '__proto__', 'constructor', 'toString', 'length', 'null', 'undefined',
  'cpu-1', 'mando-0', 'mando-1', 'tirar', 'ficha-0', 'ficha-9', 'bingo', 'linea', 'auto', 'sin-micro', 'saltar',
  'pregunta:gafas', 'pregunta:', 'adivinar:x', 'adivinar:', 'respuesta:si', 'respuesta:quizas', 'tombola', 'globos',
  'camellos', 'izquierda', 'derecha', 'objeto', 'A', 'B', 'E', 'si', 'no', '0', '1', '-1', '1e309', ' ', '🦊',
]
const TEXTOS = ['', ' ', 'a'.repeat(2048), '<script>alert(1)</script>', '0', '-1', '1e309', 'NaN', '🦊🦊🦊', '__proto__', 'Un pato\ncon gafas\t!']
const EJES = [-1, 0, 1, -1e308, 1e308, 0.5, Number.MIN_VALUE, -0]

function entradasRaras() {
  const lista = [INPUT.PULSAR, INPUT.CONFIRMAR, INPUT.ACCION, INPUT.SECUNDARIA, INPUT.SALTAR].map(tipo => ({ tipo }))
  for (const valor of VALORES) {
    for (const tipo of [INPUT.VOTO, INPUT.ELEGIR, INPUT.SABOTAJE]) lista.push({ tipo, valor })
  }
  for (const valor of TEXTOS) lista.push({ tipo: INPUT.TEXTO, valor })
  for (const valor of [-5, 0, 1, 2, 3, 99]) lista.push({ tipo: INPUT.COLOR, valor })
  for (const x of EJES) {
    for (const y of EJES) {
      lista.push({ tipo: INPUT.MOVER, x, y })
      lista.push({ tipo: INPUT.APUNTAR, x, y })
    }
    lista.push({ tipo: INPUT.GIRAR, valor: x })
    lista.push({ tipo: INPUT.LANZAR, intensidad: x })
  }
  lista.push({ tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO }, { tipo: INPUT.CARGAR, fase: FASE_CARGA.FIN })
  lista.push({ tipo: INPUT.FOTO, datos: FOTO_DE_PRUEBA })
  // Solo cuenta lo que el servidor dejaría pasar de verdad.
  return lista.map(normalizarAccion).filter(Boolean)
}

// Órdenes del anfitrión con forma válida que no tocan a la app en curso (ni terminan ni vuelven al menú).
const ORDENES = [
  { accion: ACCION.MENU_MOVER, datos: { dx: 1 } },
  { accion: ACCION.MENU_MOVER, datos: { dy: -1e308 } },
  { accion: ACCION.MENU_OK },
  { accion: ACCION.EMPEZAR },
  { accion: ACCION.EMPEZAR, datos: { modo: 'manual', juegos: ['no-existe', '__proto__'] } },
  { accion: ACCION.ELEGIR_JUGADORES, datos: { perfiles: ['nadie'], cpu: 'muchas', cambioCpu: { tipo: 'anadir', dificultad: {} } } },
  { accion: ACCION.OPCIONES_APP, datos: { pausa: true } },
  { accion: ACCION.OPCIONES_APP, datos: { pausa: false } },
  { accion: ACCION.OPCIONES_APP, datos: { velocidad: 'rapida' } },
  { accion: ACCION.OPCIONES_APP, datos: { bolas: 90, partidas: 3 } },
  { accion: ACCION.OPCIONES_APP, datos: { porEquipos: true } },
  { accion: ACCION.OPCIONES_APP, datos: { bomba: true } },
  { accion: ACCION.OPCIONES_APP, datos: { rapido: true } },
  { accion: ACCION.OPCIONES_APP, datos: { reanudar: true } },
  { accion: ACCION.OPCIONES_APP, datos: { modoCarrera: 'monedas' } },
  { accion: ACCION.OPCIONES_APP, datos: { modo: 'manual', juegos: ['semaforo', 'toString'] } },
  { accion: ACCION.REPETIR_EXPLICACION },
  { accion: ACCION.RONDA_PRUEBA },
  { accion: ACCION.SIGUIENTE },
].filter(validaAccion)

const RARAS = entradasRaras()
const TRAZOS = [
  [], [{ id: 'a', puntos: [] }], [{ id: '__proto__', puntos: [{ x: 0, y: 0 }] }],
  [{ id: 'b', puntos: Array.from({ length: 48 }, (_, i) => ({ x: i / 47, y: 1 })) }],
]

function agitar(t, { app, minijuego, humanos, cpu, semilla }) {
  const dirDatos = mkdtempSync(join(tmpdir(), 'buzzi-h16-fuzz-'))
  const errores = t.mock.method(console, 'error', () => {})
  const azar = crearAzar(semilla)
  const elegir = lista => lista[Math.floor(azar() * lista.length)]
  let hora = 0
  let sesion
  t.after(() => {
    try { sesion?.cerrar() }
    finally { rmSync(dirDatos, { recursive: true, force: true }) }
  })
  const perfiles = new Map(Array.from({ length: humanos }, (_, i) => {
    const id = 'mando-' + i
    return [id, { id, nombre: 'Perfil ' + i, control: ['sencillo', 'normal', 'movimiento'][i % 3], nivel: i === 1 ? 'nino' : 'adulto' }]
  }))
  const ids = [...perfiles.keys()]
  const salas = new Salas({ perfiles, fecha: () => hora })
  const sala = salas.crear({ codigo: 'ABCD' })
  const credenciales = new Map(ids.map(id => [id, salas.unirse({ sala: sala.codigo, perfilId: id }).tokenDispositivo]))
  // Como el servidor real: cada cambio compone el estado de la tele y de todos los mandos.
  const publicar = () => {
    sesion.estadoHost()
    for (const id of ids) sesion.estadoJugador(id)
  }
  sesion = new Sesion({ sala, apps, registro, partidaRapida: [], dirDatos, ahora: () => hora, aleatorio: azar, publicar })
  sesion.accion(ACCION.EMPEZAR)
  for (let i = 0; i < apps.size && sesion.seleccion !== app; i++) sesion.accion(ACCION.MENU_MOVER, { dx: 1 })
  sesion.accion(ACCION.MENU_OK)
  if (minijuego) sesion.accion(ACCION.OPCIONES_APP, { modo: 'manual', juegos: [minijuego] })
  if (cpu) sesion.accion(ACCION.ELEGIR_JUGADORES, { perfiles: ids, cpu: Array.from({ length: cpu }, () => ({ dificultad: 'normal' })) })
  sesion.accion(ACCION.MENU_OK)
  // Algunos minijuegos no admiten esta combinación de jugadores: no hay nada que agitar.
  if (sesion.fase !== FASE.EXPLICACION) return { jugado: false, errores }
  for (const id of ids) sesion.entendido(id)
  assert.equal(sesion.fase, FASE.JUGANDO)

  const fuera = new Set()
  for (let paso = 0; paso < SEGUNDOS * 10 && sesion.fase === FASE.JUGANDO; paso++) {
    hora += 100
    sesion.tick()
    if (paso % 5) continue
    const tele = sesion.estadoHost()
    if (tele.faseJuego === FASE.MARCADOR) sesion.accion(ACCION.SIGUIENTE)
    else if (azar() < .05) {
      const orden = elegir(ORDENES)
      sesion.accion(orden.accion, orden.datos)
    }
    for (const id of ids) {
      if (sesion.fase !== FASE.JUGANDO) break
      if (fuera.has(id)) {
        if (azar() < .3) {
          fuera.delete(id)
          salas.unirse({ sala: sala.codigo, perfilId: id, tokenDispositivo: credenciales.get(id) })
          sesion.cambioJugadores()
        }
        continue
      }
      if (azar() < .03) {
        fuera.add(id)
        salas.desconectar(sala, id)
        sesion.cambioJugadores()
        continue
      }
      const mando = sesion.estadoJugador(id).mando
      if (mando.modo === MANDO.ENTENDIDO) sesion.entendido(id)
      if (mando.modo === MANDO.DIBUJAR) sesion.trazos(id, elegir(TRAZOS), hora, sesion.ronda)
      if (mando.modo === MANDO.GRABAR && azar() < .5 && sesion.aceptaAudio(id)) {
        sesion.recibirAudio(id, sesion.audio.guardar(id, wavDePrueba(), 'audio/wav'))
      }
      // La mitad de las veces juega bien, para que la partida avance hasta sus fases finales.
      const buena = azar() < .5 ? normalizarAccion(elegirInput(mando, azar)) : null
      sesion.input(id, buena ?? elegir(RARAS), hora)
      if (sesion.fase === FASE.JUGANDO) sesion.input(id, elegir(RARAS), hora)
    }
  }
  return { jugado: true, errores }
}

function comprobar(t, caso) {
  const { errores } = agitar(t, caso)
  const fallos = errores.mock.calls.map(llamada => llamada.arguments.map(a => a?.stack ?? a).join(' '))
  assert.deepEqual(fallos, [], `${caso.minijuego ?? caso.app} con semilla ${caso.semilla} registró un fallo`)
}

for (const [app, { manifest }] of apps) {
  if (app === 'buzzi' || manifest.estado !== 'disponible') continue
  for (const semilla of SEMILLAS) {
    test(`${app} aguanta entradas raras (semilla ${semilla})`, t => {
      comprobar(t, { app, humanos: 3, cpu: semilla % 2 ? 2 : 0, semilla })
      comprobar(t, { app, humanos: 2, cpu: 0, semilla: semilla + 10 })
    })
  }
}

for (const [minijuego] of registro) {
  for (const semilla of SEMILLAS) {
    test(`KabiBuzzi · ${minijuego} aguanta entradas raras (semilla ${semilla})`, t => {
      comprobar(t, { app: 'buzzi', minijuego, humanos: 3, cpu: 0, semilla })
      comprobar(t, { app: 'buzzi', minijuego, humanos: 5, cpu: 0, semilla: semilla + 10 })
      comprobar(t, { app: 'buzzi', minijuego, humanos: 2, cpu: 0, semilla: semilla + 20 })
    })
  }
}

// Fuera del juego no hay red de seguridad: una excepción en el menú o en la preparación tumbaría el servidor.
const ORDENES_DE_SALA = [
  ...ORDENES,
  { accion: ACCION.ELEGIR_JUGADORES, datos: { perfiles: [] } },
  { accion: ACCION.ELEGIR_JUGADORES, datos: { perfiles: ['mando-0', 'mando-0'] } },
  { accion: ACCION.ELEGIR_JUGADORES, datos: { perfiles: ['__proto__'] } },
  ...[null, 'x', 7, [null], [{ dificultad: {} }], { length: 3 }, [{}, {}, {}, {}, {}, {}], [{ dificultad: 'dificil' }]].map(cpu =>
    ({ accion: ACCION.ELEGIR_JUGADORES, datos: { perfiles: ['mando-0', 'mando-1'], cpu } })),
  ...[null, [], 'x', { tipo: 'anadir' }, { tipo: 'anadir', dificultad: 'imposible' }, { tipo: 'quitar' }, { tipo: 'quitar' },
    { tipo: 'dificultad', indice: 1e9, dificultad: 'facil' }, { tipo: 'dificultad', indice: 0, dificultad: null },
    { tipo: '__proto__' }].map(cambioCpu => ({ accion: ACCION.ELEGIR_JUGADORES, datos: { perfiles: [], cambioCpu } })),
  { accion: ACCION.OPCIONES_APP, datos: { modo: 'manual', juegos: [] } },
  { accion: ACCION.OPCIONES_APP, datos: { modo: 'rapida', juegos: 'todos', porEquipos: 'si' } },
  { accion: ACCION.OPCIONES_APP, datos: { partidas: 3 } },
  { accion: ACCION.OPCIONES_APP, datos: { seguras: false } },
  { accion: ACCION.LIBERAR_PERFIL, datos: { perfilId: '__proto__' } },
  { accion: ACCION.LIBERAR_PERFIL, datos: { perfilId: 'nadie' } },
  { accion: ACCION.SALTAR },
  { accion: ACCION.TERMINAR },
  { accion: ACCION.VOLVER_MENU },
].filter(validaAccion)

test('el menú, la preparación y los resultados aguantan cualquier orden con forma válida', t => {
  const dirDatos = mkdtempSync(join(tmpdir(), 'buzzi-h16-sala-'))
  t.after(() => rmSync(dirDatos, { recursive: true, force: true }))
  t.mock.method(console, 'error', () => {})
  const azar = crearAzar(5)
  let hora = 0
  let sesion
  const ids = ['mando-0', 'mando-1', 'mando-2']
  const perfiles = new Map(ids.map(id => [id, { id, nombre: id, control: 'normal', nivel: 'adulto' }]))
  const salas = new Salas({ perfiles, fecha: () => hora })
  const sala = salas.crear({ codigo: 'ABCD' })
  for (const id of ids) salas.unirse({ sala: sala.codigo, perfilId: id })
  const publicar = () => {
    sesion.estadoHost()
    for (const id of ids) sesion.estadoJugador(id)
  }
  sesion = new Sesion({
    sala, apps, registro, partidaRapida: [...registro.keys()], dirDatos, ahora: () => hora, aleatorio: azar, publicar,
    liberar: () => false,
  })
  t.after(() => sesion.cerrar())
  const fases = new Set()
  for (let paso = 0; paso < 6000; paso++) {
    const orden = ORDENES_DE_SALA[Math.floor(azar() * ORDENES_DE_SALA.length)]
    fases.add(sesion.fase)
    // Dentro del juego solo se deja pasar el tiempo: sus entradas ya se agitan arriba.
    if (sesion.fase === FASE.EXPLICACION && azar() < .5) for (const id of ids) sesion.entendido(id)
    sesion.accion(orden.accion, orden.datos)
    hora += 100
    sesion.tick()
  }
  for (const fase of [FASE.MENU, FASE.PREPARAR, FASE.EXPLICACION, FASE.JUGANDO, FASE.RESULTADOS]) {
    assert.ok(fases.has(fase), 'no se llegó a la fase ' + fase)
  }
})
