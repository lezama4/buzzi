import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import QuienEsQuien, { emparejar } from '../apps/quien-es-quien/server.js'
import { crearBancoPersonajes } from '../apps/quien-es-quien/personajes.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'
import { puedeReaccionar } from '../core/compartido/reacciones.js'
import { validaInput } from '../core/servidor/seguridad.js'

const meta = JSON.parse(readFileSync(new URL('../apps/quien-es-quien/manifest.json', import.meta.url)))

// azar constante 0.999: el sorteo deja a los jugadores en su orden (m0, m1, m2...).
function preparar({ cantidad, cpu = [], azar = () => 0.999, recorrido }) {
  const jugadores = Array.from({ length: cantidad }, (_, indice) => ({
    id: 'm' + indice, nombre: 'Perfil ' + indice, cpu: cpu.includes(indice), conectado: true,
  }))
  const usados = new Set()
  const banco = crearBancoPersonajes()
  const contenido = {
    elegir(_coleccion, numero, { filtro = () => true } = {}) {
      return banco.filter(personaje => !usados.has(personaje.id) && filtro(personaje)).slice(0, numero)
    },
    mostrado(_coleccion, id) { usados.add(id) },
  }
  const premios = []
  const finales = []
  const avisos = []
  let ahora = 0
  const juego = new QuienEsQuien({
    meta, contenido, recorrido, ahora: () => ahora, aleatorio: azar, jugadores: () => jugadores, actualizar() {},
    presentador: (tipo, opciones) => avisos.push([tipo, opciones?.jugadorId]),
    sumarPuntos: (id, puntos) => premios.push([id, puntos]),
    terminar: resultados => finales.push(resultados),
  })
  juego.init()
  const p = {
    juego, jugadores, premios, finales, avisos,
    reloj: () => ahora,
    host: () => juego.getHostState().juego.estado,
    jugador: id => juego.getPlayerState(id),
    avanzar(ms) {
      // Como la sesión: un tick cada 100 ms y, tras cada uno, el turno de las CPU.
      for (const fin = ahora + ms; ahora < fin;) {
        ahora += 100
        juego.tick(ahora)
        for (const { id } of jugadores.filter(jugador => jugador.cpu)) {
          const accion = juego.turnoCpu(id, 'normal')
          if (accion) juego.onPlayerInput(id, accion, ahora)
        }
      }
    },
    enviar(id, valor) {
      const entrada = { tipo: INPUT.VOTO, valor }
      assert.equal(validaInput(entrada), true)
      juego.onPlayerInput(id, entrada, ahora)
    },
    // Sin reloj, el turno solo pasa si se juega: uno pregunta y el otro contesta la verdad.
    jugarTurno(id) {
      const { duelo } = juego.partidaDe(id)
      const [atacante, defensor] = [duelo.atacante, duelo.defensor].map(({ miembros }) => miembros[0].id)
      if (duelo.etapa === 'preguntar') {
        p.enviar(atacante, p.jugador(atacante).mando.opciones.find(({ valor }) => valor.startsWith('pregunta:')).valor)
      }
      for (const valor of ['respuesta:si', 'respuesta:no']) if (duelo.etapa === 'responder') p.enviar(defensor, valor)
    },
    hastaSuTurno(id) {
      for (let i = 0; i < 4 && !p.jugador(id).estado.puedeAdivinar; i++) p.jugarTurno(id)
      assert.ok(p.jugador(id).estado.puedeAdivinar)
    },
    // Gana el duelo quien adivina: espera a su turno y acierta el secreto del rival.
    ganar(id, rival) {
      p.hastaSuTurno(id)
      p.enviar(id, 'adivinar:' + p.jugador(rival).estado.secreto)
    },
  }
  return p
}

test('cuadro: con 3 y 5 pasa directo el mejor del sorteo y nadie descansa dos veces', () => {
  assert.deepEqual(emparejar(['a', 'b', 'c', 'd'], new Set()), { duelos: [['a', 'b'], ['c', 'd']], pase: null })
  assert.deepEqual(emparejar(['a', 'b', 'c'], new Set()), { duelos: [['b', 'c']], pase: 'a' })
  assert.deepEqual(emparejar(['a', 'b', 'c', 'd', 'e'], new Set()), { duelos: [['b', 'c'], ['d', 'e']], pase: 'a' })
  // Segunda ronda con 5: «a» ya tuvo pase, así que ahora descansa «b».
  assert.deepEqual(emparejar(['a', 'b', 'd'], new Set(['a'])), { duelos: [['a', 'd']], pase: 'b' })
  assert.deepEqual(emparejar(['a', 'b'], new Set(['a'])), { duelos: [['a', 'b']], pase: null })
})

test('con 4: dos semifinales a la vez con tableros cortos y secretos distintos, final y podio', () => {
  const p = preparar({ cantidad: 4 })
  assert.equal(p.host().torneo, true)
  assert.equal(p.host().etapa, 'cuadro')
  assert.equal(p.host().ronda, 'Semifinales')
  assert.deepEqual(p.host().cuadro[0].duelos.map(({ jugadores }) => jugadores), [['Perfil 0', 'Perfil 1'], ['Perfil 2', 'Perfil 3']])
  assert.match(p.jugador('m0').mando.texto, /juegas contra Perfil 1/)
  assert.equal(p.jugador('m0').mando.modo, MANDO.ESPERA)
  p.avanzar(6000)
  assert.equal(p.host().etapa, 'duelos')
  assert.equal(p.host().duelos.length, 2)
  const estados = ['m0', 'm1', 'm2', 'm3'].map(id => p.jugador(id).estado)
  assert.ok(estados.every(({ tablero }) => tablero.length === 16))
  assert.equal(new Set(estados.map(({ secreto }) => secreto)).size, 4)
  assert.ok(p.host().duelos.every(({ turnos }) => turnos === 10))
  // Ningún secreto llega a la tele.
  for (const { secreto } of estados) assert.ok(!JSON.stringify(p.host()).includes(secreto))
  p.ganar('m0', 'm1')
  assert.equal(p.host().cuadro[0].duelos[0].ganador, 'Perfil 0')
  // La otra semifinal sigue: el que ya ganó espera con las reacciones del mando.
  p.avanzar(4000)
  assert.equal(p.host().etapa, 'duelos')
  assert.match(p.jugador('m0').mando.texto, /Has ganado tu duelo/)
  assert.ok(puedeReaccionar({ fase: 'jugando', mando: p.jugador('m0').mando }))
  p.ganar('m3', 'm2')
  p.avanzar(4000)
  assert.equal(p.host().ronda, 'Final')
  assert.equal(p.host().final, true)
  assert.deepEqual(p.host().cuadro[1].duelos[0].jugadores, ['Perfil 0', 'Perfil 3'])
  // Los eliminados apuestan en la final.
  assert.equal(p.jugador('m1').mando.modo, MANDO.VOTAR)
  assert.deepEqual(p.jugador('m1').mando.opciones.map(({ valor }) => valor), ['apuesta:m0', 'apuesta:m3'])
  p.enviar('m1', 'apuesta:m3')
  p.enviar('m1', 'apuesta:m0')
  p.enviar('m2', 'apuesta:m0')
  p.enviar('m0', 'apuesta:m0')
  assert.deepEqual(p.host().apuestas, [{ jugador: 'Perfil 1', por: 'Perfil 3' }, { jugador: 'Perfil 2', por: 'Perfil 0' }])
  assert.match(p.jugador('m1').mando.texto, /Has apostado por Perfil 3/)
  p.avanzar(6000)
  p.ganar('m3', 'm0')
  p.avanzar(4000)
  assert.deepEqual(p.finales, [[
    { jugadorId: 'm3', puesto: 1, puntos: 100 }, { jugadorId: 'm0', puesto: 2, puntos: 60 },
    { jugadorId: 'm1', puesto: 3, puntos: 40 }, { jugadorId: 'm2', puesto: 3, puntos: 30 },
  ]])
  assert.deepEqual(p.premios, [['m1', 10], ['m0', 60], ['m1', 30], ['m2', 30], ['m3', 100]])
  const tipos = p.avisos.map(([tipo]) => tipo).filter(tipo => tipo.startsWith('quien-') && !tipo.includes('pregunta'))
  assert.deepEqual(tipos, ['quien-cuadro', 'quien-duelo', 'quien-duelo', 'quien-final'])
  assert.ok(p.avisos.some(([tipo, id]) => tipo === 'quien-duelo' && id === 'm3'))
  // El acierto de la final lo celebra el podio: sus frases hablan de un marcador que aquí solo tiene apuestas.
  assert.ok(!p.avisos.some(([tipo]) => tipo === 'acierto-espectacular'))
})

test('con 3: el del pase directo apuesta mientras mira y luego juega la final', () => {
  const p = preparar({ cantidad: 3 })
  assert.equal(p.host().ronda, 'Semifinal')
  assert.equal(p.host().pase, 'Perfil 0')
  assert.equal(p.jugador('m0').mando.titulo, 'Pasas directo')
  assert.deepEqual(p.jugador('m0').mando.opciones.map(({ etiqueta }) => etiqueta),
    ['Perfil 1 gana a Perfil 2', 'Perfil 2 gana a Perfil 1'])
  p.avanzar(6000)
  // Los que juegan no pueden apostar; el que mira, sí, también con el duelo empezado.
  p.enviar('m1', 'apuesta:m1')
  p.enviar('m0', 'apuesta:intruso')
  p.enviar('m0', 'apuesta:m2')
  assert.deepEqual(p.host().apuestas, [{ jugador: 'Perfil 0', por: 'Perfil 2' }])
  p.ganar('m2', 'm1')
  assert.deepEqual(p.premios, [['m0', 10]])
  p.avanzar(4000)
  assert.equal(p.host().ronda, 'Final')
  assert.deepEqual(p.host().cuadro[1].duelos[0].jugadores, ['Perfil 0', 'Perfil 2'])
  p.avanzar(6000)
  p.ganar('m0', 'm2')
  p.avanzar(4000)
  assert.deepEqual(p.finales[0].map(({ jugadorId, puesto, puntos }) => [jugadorId, puesto, puntos]),
    [['m0', 1, 110], ['m2', 2, 60], ['m1', 3, 30]])
})

test('las apuestas se cierran a los 20 s de empezar los duelos', () => {
  const p = preparar({ cantidad: 3 })
  p.avanzar(6000 + 20000)
  assert.equal(p.host().apuestasAbiertas, false)
  assert.equal(p.jugador('m0').mando.modo, MANDO.ESPERA)
  p.enviar('m0', 'apuesta:m1')
  assert.deepEqual(p.host().apuestas, [])
})

test('desconexión a mitad de duelo: quien falta dos veces seguidas pierde y el torneo sigue', () => {
  const p = preparar({ cantidad: 4 })
  p.avanzar(6000)
  const inicio = p.reloj()
  p.jugadores[1].conectado = false
  // Semifinal m0-m1: a m1 se le salta una vez (15 s de margen) y a la segunda pierde.
  for (let i = 0; i < 600 && !p.host().cuadro[0].duelos[0].ganador; i++) {
    p.avanzar(100)
    const { mando } = p.jugador('m0')
    if (mando.modo === MANDO.VOTAR && p.jugador('m0').estado.puedeAdivinar) p.enviar('m0', 'pregunta:gafas')
  }
  assert.equal(p.host().cuadro[0].duelos[0].ganador, 'Perfil 0')
  assert.equal(p.host().duelos[0].motivo, 'ausente')
  assert.ok(p.reloj() - inicio <= 30000)
})

test('sin acierto, el duelo corto lo gana quien tiene menos caras en pie sin tumbar la del rival', () => {
  const p = preparar({ cantidad: 3 })
  p.avanzar(6000)
  const propio = p.jugador('m2').estado
  const rival = p.jugador('m1').estado.secreto
  const sobra = propio.tablero.find(({ id }) => id !== rival && id !== propio.secreto)
  p.enviar('m2', 'descartar:' + sobra.id)
  // m1 tumba más caras, pero entre ellas la buena: no le vale.
  for (const { id } of p.jugador('m1').estado.tablero.slice(0, 16)) p.enviar('m1', 'descartar:' + id)
  for (let i = 0; i < 10; i++) p.jugarTurno('m2')
  assert.equal(p.host().duelos[0].motivo, 'caras')
  assert.equal(p.host().cuadro[0].duelos[0].ganador, 'Perfil 2')
})

test('si todos sueltan el móvil, el torneo acaba solo: a los desconectados no se les espera sin fin', () => {
  for (const [cantidad, cpu] of [[3, [2]], [4, [3]], [5, [4]], [5, []]]) {
    const p = preparar({ cantidad, cpu })
    for (const jugador of p.jugadores) if (!jugador.cpu) jugador.conectado = false
    p.avanzar(12 * 60000)
    assert.equal(p.finales.length, 1, 'jugadores: ' + cantidad)
    assert.deepEqual(p.finales[0].map(({ puesto }) => puesto), [1, 2, ...Array(cantidad - 2).fill(3)])
    assert.equal(p.host().cuadro.length, cantidad === 5 ? 3 : 2)
  }
})

// Regla de la casa: nadie pasa más de 30 s sin poder hacer nada. Quien mira un duelo entero
// (puede durar minutos) tiene las reacciones, y su mando se lo dice.
test('quien mira tras apostar o sin apostar tiene reacciones y el mando se lo recuerda', () => {
  const mira = (p, id) => {
    const { fase, mando } = p.jugador(id)
    assert.equal(puedeReaccionar({ fase, mando }), true)
    assert.match(mando.texto, /emojis/)
  }
  const apostado = preparar({ cantidad: 3 })
  apostado.avanzar(6000)
  apostado.enviar('m0', 'apuesta:m2')
  assert.match(apostado.jugador('m0').mando.texto, /Has apostado por Perfil 2/)
  mira(apostado, 'm0')
  const sinApostar = preparar({ cantidad: 3 })
  sinApostar.avanzar(6000 + 20000)
  mira(sinApostar, 'm0')
})

// --- Ritmo a velocidad normal (lo que los bots rápidos no ven) ---

test('un duelo entre dos CPU se juega: el tablero se fija aunque nadie reciba su mando', () => {
  // Con historial de tableros (como en la sesión real), el tablero queda pendiente hasta publicar un mando.
  const p = preparar({ cantidad: 4, cpu: [2, 3], recorrido: crear => crear() })
  p.avanzar(6000)
  assert.deepEqual(p.host().cuadro[0].duelos[1].jugadores, ['Perfil 2', 'Perfil 3'])
  p.avanzar(12000)
  const robots = p.host().duelos[1]
  assert.ok(robots.ultima, 'ya se ha preguntado y respondido')
  // Antes se quedaban 15 s parados en cada turno. Ahora preguntan, pero sin correr: la pregunta
  // tiene que poder leerse en la tele (unos 3 s por pregunta y otros tantos por respuesta).
  assert.ok(robots.turno >= 2 && robots.turno <= 3, 'turno ' + robots.turno)
})

test('en el torneo cada duelo resuelto se comenta una sola vez y nadie habla del marcador', () => {
  const p = preparar({ cantidad: 4 })
  assert.equal(p.juego.comentaMarcador, true)
  p.avanzar(6000)
  // Con dos duelos a la vez no se comentan las preguntas: no se sabría de cuál se habla.
  p.enviar(p.host().duelos[0].jugador === 'Perfil 0' ? 'm0' : 'm1', 'pregunta:gafas')
  p.jugarTurno('m0')
  assert.equal(p.host().duelos[0].turno, 2)
  assert.ok(!p.avisos.some(([tipo]) => tipo.includes('pregunta')))
  p.ganar('m0', 'm1')
  // Fallar al adivinar da el duelo al rival: m3 pasa de ronda.
  p.hastaSuTurno('m2')
  const fallo = p.jugador('m2').estado.tablero.find(({ id }) => id !== p.jugador('m3').estado.secreto).id
  p.enviar('m2', 'adivinar:' + fallo)
  const deDuelo = p.avisos.map(([tipo]) => tipo).filter(tipo => !tipo.includes('pregunta') && tipo !== 'quien-cuadro')
  assert.deepEqual(deDuelo, ['quien-duelo', 'quien-duelo'])
  // En la final no hay «quien-duelo» (el campeón lo celebra el podio): se comenta el acierto o el fallo.
  p.avanzar(4000 + 6000)
  p.hastaSuTurno('m0')
  const otro = p.jugador('m0').estado.tablero.find(({ id }) => id !== p.jugador('m3').estado.secreto).id
  p.enviar('m0', 'adivinar:' + otro)
  assert.deepEqual(p.avisos.at(-1), ['quien-fallo', 'm0'])
})

test('con 2 jugadores el duelo deja al comentarista del núcleo contar chistes', () => {
  const p = preparar({ cantidad: 2 })
  assert.notEqual(p.juego.comentaMarcador, true)
})
