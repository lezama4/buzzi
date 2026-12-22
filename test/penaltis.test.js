import test from 'node:test'
import assert from 'node:assert/strict'
import Penaltis, { resolverTiro } from '../apps/penaltis/server.js'
import { FASE_CARGA, INPUT, MANDO } from '../core/compartido/eventos.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'

function crear(cantidad = 2, cpu = false) {
  let hora = 0
  const jugadores = Array.from({ length: cantidad }, (_, i) => ({ id: `j${i}`, nombre: `Jugador ${i}`,
    conectado: true, cpu, dificultad: 'normal', puntos: 0 }))
  const { ctx, registro } = crearCtxFalso({ jugadores, ahora: () => hora, aleatorio: () => 0.5 })
  let resultados
  ctx.terminar = datos => { resultados = datos; registro.terminado = true }
  const juego = new Penaltis(ctx)
  juego.init()
  for (const jugador of jugadores) if (!jugador.cpu) juego.onPlayerInput(jugador.id, { tipo: INPUT.CONFIRMAR }, hora)
  if (juego.fase === 'seleccion') { hora += 20000; juego.tick(hora) }
  return { juego, ctx, registro, jugadores, ahora: () => hora, resultados: () => resultados,
    avanzar(ms) { hora += ms; juego.tick(hora) } }
}

function tiro(p, gol) {
  const { juego } = p
  const tirador = juego.jugadores[juego.tirador].id
  const portero = juego.jugadores[juego.portero].id
  const entrada = (id, dato) => juego.onPlayerInput(id, dato, p.ahora())
  entrada(tirador, { tipo: INPUT.APUNTAR, x: gol ? 0.9 : 0.5, y: 0.5 })
  entrada(portero, { tipo: INPUT.APUNTAR, x: gol ? 0.1 : 0.5, y: 0.5 })
  entrada(tirador, { tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO })
  p.avanzar(300)
  entrada(portero, { tipo: INPUT.CONFIRMAR })
  p.avanzar(400)
  entrada(tirador, { tipo: INPUT.CARGAR, fase: FASE_CARGA.FIN })
  assert.equal(juego.ultimo.resultado, gol ? 'gol' : 'parada')
}

test('potencia usa tiempo del servidor y no revela decisiones hasta resolver', () => {
  const p = crear(2)
  const { juego } = p
  const entrada = (id, dato) => juego.onPlayerInput(id, dato, p.ahora())
  entrada('j0', { tipo: INPUT.APUNTAR, x: 0.9, y: 0.2 })
  entrada('j1', { tipo: INPUT.APUNTAR, x: 0.1, y: 0.7 })
  entrada('j1', { tipo: INPUT.CONFIRMAR })
  const publico = JSON.stringify(juego.getHostState())
  assert.ok(!publico.includes('objetivo') && !publico.includes('parada'))
  assert.deepEqual(juego.getPlayerState('j0').mando.objetivo, { x: 0.9, y: 0.2 })
  assert.ok(!JSON.stringify(juego.getPlayerState('j0')).includes('0.7'))
  assert.equal(juego.getHostState().juego.estado.plazas.length, 2)
  entrada('j0', { tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO })
  p.avanzar(800)
  entrada('j0', { tipo: INPUT.CARGAR, fase: FASE_CARGA.FIN, intensidad: 0 })
  assert.equal(juego.ultimo.potencia, 0.5)
  assert.ok(juego.getHostState().juego.estado.ultimo)
})

test('se limita la mira a diez por segundo sin bloquear carga ni confirmación', () => {
  const p = crear()
  const { juego } = p
  juego.onPlayerInput('j0', { tipo: INPUT.APUNTAR, x: 0.1, y: 0.1 }, p.ahora())
  p.avanzar(20)
  juego.onPlayerInput('j0', { tipo: INPUT.APUNTAR, x: 0.9, y: 0.9 }, p.ahora())
  assert.deepEqual(juego.tiro.objetivo, { x: 0.1, y: 0.1 })
  juego.onPlayerInput('j0', { tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO }, p.ahora())
  juego.onPlayerInput('j1', { tipo: INPUT.CONFIRMAR }, p.ahora())
  assert.equal(juego.tiro.cargaInicio, 20)
  assert.equal(juego.parada.confirmado, true)
  p.avanzar(80)
  juego.onPlayerInput('j0', { tipo: INPUT.APUNTAR, x: 0.9, y: 0.9 }, p.ahora())
  assert.deepEqual(juego.tiro.objetivo, { x: 0.9, y: 0.9 })
})

test('resolución distingue gol, parada y salida con condiciones reproducibles', () => {
  const base = { cargaMs: 700, tiempoParada: 1200, azar: () => 0.5 }
  assert.equal(resolverTiro({ ...base, objetivo: { x: 0.5, y: 0.5 }, parada: { x: 0.5, y: 0.5 } }).resultado, 'parada')
  assert.equal(resolverTiro({ ...base, objetivo: { x: 0.9, y: 0.9 }, parada: { x: 0.1, y: 0.1 } }).resultado, 'gol')
  assert.equal(resolverTiro({ ...base, cargaMs: 1600, azar: () => 1, objetivo: { x: 1, y: 1 }, parada: { x: 0, y: 0 } }).resultado, 'fuera')
})

test('con cinco tiros iguales hay desempate y solo se cierra tras la pareja completa', () => {
  const p = crear()
  for (let i = 0; i < 10; i++) { tiro(p, true); p.avanzar(2500) }
  assert.deepEqual(p.juego.tiros, [5, 5])
  assert.equal(p.juego.getHostState().juego.estado.muerteSubita, true)
  tiro(p, true); p.avanzar(2500)
  assert.equal(p.registro.terminado, false)
  tiro(p, false); p.avanzar(2500)
  assert.equal(p.registro.terminado, true)
  assert.deepEqual(p.resultados().map(j => [j.jugadorId, j.puesto, j.puntos]), [['j0', 1, 100], ['j1', 2, 80]])
})

test('quien sigue en pie va primero; los demás, por duelos y goles, con empates reales', () => {
  const { juego } = crear(4)
  juego.encuentro = 3
  juego.enPie = 2
  juego.clasificacion = [{ victorias: 2, favor: 8, contra: 5 }, { victorias: 0, favor: 2, contra: 4 },
    { victorias: 1, favor: 3, contra: 2 }, { victorias: 0, favor: 2, contra: 4 }]
  assert.deepEqual(juego.resultados().map(j => [j.jugadorId, j.puesto, j.puntos]),
    [['j2', 1, 100], ['j0', 2, 80], ['j1', 3, 60], ['j3', 3, 60]])
})

test('sin respuesta caduca el tiro; CPU usa las mismas acciones', () => {
  const p = crear()
  p.avanzar(20000)
  assert.equal(p.juego.fase, 'resultado')
  p.avanzar(2500)
  assert.equal(p.juego.ronda, 3)
  const cpu = crear(2, true)
  const id = cpu.juego.jugadores[cpu.juego.tirador].id
  assert.equal(cpu.juego.turnoCpu(id, 'normal'), null)
  cpu.avanzar(1400)
  assert.equal(cpu.juego.turnoCpu(id, 'normal').tipo, INPUT.APUNTAR)
})

test('la carga bloqueada sigue privada hasta confirmar el portero y rechaza entradas de terceros sin puntos', () => {
  const p = crear(2)
  const { juego } = p
  juego.onPlayerInput('j0', { tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO }, p.ahora())
  p.avanzar(700)
  juego.onPlayerInput('j0', { tipo: INPUT.CARGAR, fase: FASE_CARGA.FIN }, p.ahora())
  assert.equal(juego.fase, 'preparar')
  assert.equal(juego.getPlayerState('j0').mando.hecho, true)
  assert.equal(juego.getHostState().juego.estado.ultimo, null)
  juego.onPlayerInput('intruso', { tipo: INPUT.CONFIRMAR }, p.ahora())
  juego.onPlayerInput('intruso', { tipo: INPUT.CONFIRMAR }, p.ahora())
  assert.equal(juego.apoyos.size, 0)
  assert.equal(p.registro.puntos.length, 0)
  juego.onPlayerInput('j1', { tipo: INPUT.CONFIRMAR }, p.ahora())
  assert.equal(juego.fase, 'resultado')
})

test('parámetros de física de sesión tienen valores seguros y son comunes a jugadores', () => {
  const p = crear()
  p.ctx.opciones.fisica = { dispersionBase: 4, dispersionError: -2, dispersionPotencia: NaN, alcanceMaximo: 0.3 }
  const juego = new Penaltis(p.ctx)
  juego.init()
  assert.deepEqual(juego.fisica, { dispersionBase: 0.5, dispersionError: 0, dispersionPotencia: 0.06, alcanceMaximo: 0.3 })
})

test('cancelar carga no dispara y permite volver a cargar sin reiniciar el plazo', () => {
  const p = crear()
  const juego = p.juego
  const limite = juego.hasta
  juego.onPlayerInput('j0', { tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO }, p.ahora())
  p.avanzar(400)
  juego.onPlayerInput('j0', { tipo: INPUT.SECUNDARIA }, p.ahora())
  assert.equal(juego.tiro.cargaInicio, null)
  assert.equal(juego.tiro.bloqueado, false)
  assert.equal(juego.ultimo, null)
  assert.equal(juego.hasta, limite)
  juego.onPlayerInput('j0', { tipo: INPUT.CARGAR, fase: FASE_CARGA.FIN }, p.ahora())
  assert.equal(juego.tiro.bloqueado, false)
  juego.onPlayerInput('j0', { tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO }, p.ahora())
  p.avanzar(700)
  juego.onPlayerInput('j0', { tipo: INPUT.CARGAR, fase: FASE_CARGA.FIN }, p.ahora())
  juego.onPlayerInput('j1', { tipo: INPUT.CONFIRMAR }, p.ahora())
  assert.equal(juego.ultimo.potencia, 700 / 1600)
})

test('al vencer el plazo sin suelta válida cuenta fallo por tiempo, sin trayectoria', () => {
  const p = crear()
  p.juego.onPlayerInput('j0', { tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO }, p.ahora())
  p.avanzar(20000)
  assert.equal(p.juego.ultimo.resultado, 'tiempo')
  assert.deepEqual(p.juego.ultimo.trayectoria, [])
  assert.deepEqual(p.juego.goles, [0, 0])
  assert.deepEqual(p.juego.tiros, [1, 0])
})

test('postes y larguero cuentan fallo y efecto modifica trayectoria y resultado', () => {
  const fisica = { dispersionBase: 0, dispersionError: 0, dispersionPotencia: 0, alcanceMaximo: 0 }
  const base = { cargaMs: 1600, tiempoParada: 1200, azar: () => 0.5, fisica, parada: { x: 0.5, y: 0.8 } }
  assert.equal(resolverTiro({ ...base, objetivo: { x: 0.01, y: 0.5 } }).resultado, 'poste')
  assert.equal(resolverTiro({ ...base, objetivo: { x: 0.99, y: 0.5 } }).resultado, 'poste')
  assert.equal(resolverTiro({ ...base, objetivo: { x: 0.5, y: 0.01 } }).resultado, 'larguero')
  const recto = resolverTiro({ ...base, objetivo: { x: 0.95, y: 0.5 }, efecto: 0 })
  const curvo = resolverTiro({ ...base, objetivo: { x: 0.95, y: 0.5 }, efecto: 1 })
  assert.equal(recto.resultado, 'gol')
  assert.equal(curvo.resultado, 'fuera')
  assert.equal(curvo.trayectoria.length, 9)
  assert.ok(curvo.trayectoria[4].x > recto.trayectoria[4].x)
})

test('el efecto propio permanece privado hasta que ambos confirman', () => {
  const p = crear()
  p.juego.onPlayerInput('j0', { tipo: INPUT.GIRAR, valor: 1 }, p.ahora())
  assert.equal(p.juego.getPlayerState('j0').mando.efecto, 1)
  assert.equal(p.juego.getPlayerState('j1').mando.efecto, undefined)
  assert.equal(p.juego.getHostState().juego.estado.ultimo, null)
})

test('picado es privado, reversible antes de cargar y vuelve a normal en el siguiente intento', () => {
  const p = crear(2)
  const { juego } = p
  const elegir = (id, valor) => juego.onPlayerInput(id, { tipo: INPUT.ELEGIR, valor }, p.ahora())
  assert.equal(juego.getPlayerState('j0').mando.tipoTiro, 'normal')
  elegir('j1', 'picado')
  elegir('j0', 'invalido')
  assert.equal(juego.tiro.tipoTiro, 'normal')
  elegir('j0', 'picado')
  assert.equal(juego.getPlayerState('j0').mando.tipoTiro, 'picado')
  assert.equal(Object.hasOwn(juego.getPlayerState('j1').mando, 'tipoTiro'), false)
  assert.ok(!JSON.stringify(juego.getHostState()).includes('tipoTiro'))
  elegir('j0', 'normal')
  assert.equal(juego.tiro.tipoTiro, 'normal')
  elegir('j0', 'picado')
  juego.onPlayerInput('j0', { tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO }, p.ahora())
  elegir('j0', 'normal')
  assert.equal(juego.tiro.tipoTiro, 'picado')
  juego.onPlayerInput('j0', { tipo: INPUT.SECUNDARIA }, p.ahora())
  elegir('j0', 'normal')
  assert.equal(juego.tiro.tipoTiro, 'normal')
  elegir('j0', 'picado')
  juego.onPlayerInput('j0', { tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO }, p.ahora())
  p.avanzar(700)
  juego.onPlayerInput('j0', { tipo: INPUT.CARGAR, fase: FASE_CARGA.FIN }, p.ahora())
  juego.onPlayerInput('j1', { tipo: INPUT.CONFIRMAR }, p.ahora())
  assert.equal(juego.ultimo.tipoTiro, 'picado')
  p.avanzar(2500)
  assert.equal(juego.tiro.tipoTiro, 'normal')
})

test('el tiro picado traza un arco, se puede parar y no cambia la trayectoria normal', () => {
  const base = { objetivo: { x: 0.6, y: 0.7 }, parada: { x: 0.6, y: 0.7 }, cargaMs: 700,
    tiempoParada: 1200, azar: () => 0.5 }
  const normal = resolverTiro(base)
  const explicito = resolverTiro({ ...base, tipoTiro: 'normal' })
  const picado = resolverTiro({ ...base, tipoTiro: 'picado' })
  assert.deepEqual(normal, explicito)
  assert.equal(picado.resultado, 'parada')
  assert.equal(picado.tipoTiro, 'picado')
  assert.equal(picado.potencia, normal.potencia)
  assert.ok(picado.trayectoria[4].y < normal.trayectoria[4].y)
  assert.deepEqual(picado.trayectoria.at(-1), normal.trayectoria.at(-1))
})

test('la CPU puede elegir picado usando la misma entrada normalizada', () => {
  const p = crear(2, true)
  p.ctx.aleatorio = () => 0.1
  const jugador = p.juego.jugadores[p.juego.tirador].id
  p.avanzar(1400)
  let accion = p.juego.turnoCpu(jugador, 'normal')
  p.juego.onPlayerInput(jugador, accion, p.ahora())
  p.avanzar(300)
  accion = p.juego.turnoCpu(jugador, 'normal')
  p.juego.onPlayerInput(jugador, accion, p.ahora())
  p.avanzar(100)
  accion = p.juego.turnoCpu(jugador, 'normal')
  assert.deepEqual(accion, { tipo: INPUT.ELEGIR, valor: 'picado' })
  p.juego.onPlayerInput(jugador, accion, p.ahora())
  assert.equal(p.juego.tiro.tipoTiro, 'picado')
})

test('un mando ausente no tiene a todos esperando 20 s en cada penalti', () => {
  // Tirador sin batería: su turno se da por agotado tras un margen corto para volver.
  const p = crear(2)
  const { juego, jugadores } = p
  p.ctx.jugadores = () => jugadores
  jugadores[0].conectado = false
  p.avanzar(5900)
  assert.equal(juego.fase, 'preparar')
  p.avanzar(200)
  assert.equal(juego.fase, 'resultado')
  assert.equal(juego.ultimo.resultado, 'tiempo')

  // Portero sin batería: se queda en el centro y el tirador conserva sus 20 s.
  p.avanzar(2500)
  assert.equal(juego.fase, 'preparar')
  assert.equal(juego.jugadores[juego.portero].id, 'j0')
  p.avanzar(6100)
  assert.equal(juego.fase, 'preparar')
  assert.equal(juego.parada.confirmado, true)
  const entrada = dato => juego.onPlayerInput('j1', dato, p.ahora())
  entrada({ tipo: INPUT.APUNTAR, x: 0.9, y: 0.5 })
  entrada({ tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO })
  p.avanzar(700)
  entrada({ tipo: INPUT.CARGAR, fase: FASE_CARGA.FIN })
  assert.equal(juego.fase, 'resultado')
  assert.equal(juego.ultimo.resultado, 'gol')

  // Si vuelve a tiempo, juega su turno con normalidad.
  p.avanzar(2500)
  jugadores[0].conectado = true
  p.avanzar(10_000)
  assert.equal(juego.fase, 'preparar')
  assert.equal(juego.jugadores[juego.tirador].id, 'j0')
})

test('en el desempate el portero llega más lejos cada ronda, igual para los dos', () => {
  const { juego } = crear()
  const alcance = (tiros, lado) => {
    juego.tiros = tiros
    juego.lado = lado
    return juego.fisicaDelTiro().alcanceMaximo
  }
  assert.equal(alcance([4, 4], 0), juego.fisica.alcanceMaximo)
  assert.ok(alcance([5, 5], 0) > juego.fisica.alcanceMaximo)
  assert.equal(alcance([5, 5], 0), alcance([6, 5], 1))
  assert.ok(alcance([6, 6], 0) > alcance([5, 5], 0))
  assert.equal(alcance([20, 20], 0), alcance([7, 7], 0))
})

test('el desempate acaba en pocas rondas también cuando los dos tiran bien', () => {
  let semilla = 11
  const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647
  const sitio = () => ({ x: .15 + azar() * .7, y: .2 + azar() * .5 })
  const p = crear()
  let total = 0
  for (let caso = 0; caso < 300; caso++) {
    p.juego.tiros = [5, 5]
    let goles
    do {
      goles = [0, 1].map(lado => {
        p.juego.lado = lado
        const tiro = resolverTiro({ objetivo: sitio(), parada: sitio(), cargaMs: 700, tiempoParada: 1200, azar, fisica: p.juego.fisicaDelTiro() })
        p.juego.tiros[lado]++
        return tiro.resultado === 'gol'
      })
      total++
    } while (goles[0] === goles[1])
  }
  assert.ok(total / 300 < 3.5, `media de ${total / 300} rondas`)
})
