import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import PasaLaBomba from '../apps/buzzi/minijuegos/pasa-la-bomba/server.js'
import { VENTAJA } from '../apps/buzzi/ventaja.js'
import { INPUT, MANDO } from '../core/compartido/eventos.js'
import { crearAzar } from '../scripts/bots.js'

const DATOS = JSON.parse(readFileSync(new URL('../apps/buzzi/data/pasa-la-bomba/datos.json', import.meta.url), 'utf8'))
const voto = valor => ({ tipo: INPUT.VOTO, valor })

function jugadoresDe(cantidad, cpu = false) {
  const nombres = ['amets', 'leire', 'belen', 'koldo', 'atxitxe']
  return nombres.slice(0, cantidad).map(id => ({ id, nombre: id, avatar: '🙂', conectado: true, cpu }))
}

// Un banco mínimo que se comporta como el del núcleo: sin repetir lo ya marcado.
function banco() {
  const usados = new Set()
  return {
    elegir: (_c, { filtro } = {}) => DATOS.filter(dato => !usados.has(dato.id) && (!filtro || filtro(dato))).slice(0, 1),
    mostrado: (_c, id) => usados.add(id),
    todos: () => DATOS,
  }
}

function partida({ jugadores = jugadoresDe(3), semilla = 7, prueba = false, azar } = {}) {
  let ahora = 0
  let finales = 0
  const puntos = new Map()
  const azaroso = azar ?? crearAzar(semilla)
  const juego = new PasaLaBomba({
    jugadores: () => jugadores, ahora: () => ahora, opciones: { prueba }, aleatorio: azaroso, contenido: banco(),
    actualizar() {}, eventoHost() {}, eventoJugador() {},
    sumarPuntos(id, cantidad) { puntos.set(id, (puntos.get(id) ?? 0) + cantidad) },
    terminar() { finales++ },
  })
  juego.init()
  return {
    juego, jugadores, puntos, get finales() { return finales }, get ahora() { return ahora },
    tick(t) { ahora = t; juego.tick(t) },
    // Avanza de 100 en 100 ms, como el servidor.
    avanzar(ms) {
      const fin = ahora + ms
      while (ahora < fin) this.tick(ahora + 100)
    },
  }
}

// Avanza hasta que el globo estalle y devuelve cuánto aire llevaba, en ms de reloj.
function hastaEstallido(entorno, tope = 120000) {
  const inicio = entorno.ahora
  while (entorno.juego.fase === 'pregunta' && entorno.ahora - inicio < tope) entorno.tick(entorno.ahora + 100)
  return entorno.ahora - inicio
}

test('el globo nunca estalla antes de 30 s hinchándose, ni pasa de 55 s', () => {
  for (let semilla = 1; semilla <= 60; semilla++) {
    const entorno = partida({ semilla })
    const ms = hastaEstallido(entorno)
    assert.equal(entorno.juego.fase, 'estallido', 'semilla ' + semilla)
    assert.ok(ms >= 30000 && ms <= 55100, `semilla ${semilla}: estalló a los ${ms} ms`)
  }
  const justo = partida({ azar: () => 0 })
  justo.avanzar(29900)
  assert.equal(justo.juego.fase, 'pregunta')
})

test('la ronda de prueba estalla entre 10 y 14 s y termina tras un estallido', () => {
  const entorno = partida({ prueba: true, semilla: 3 })
  const ms = hastaEstallido(entorno)
  assert.ok(ms >= 10000 && ms <= 14100, 'estalló a los ' + ms)
  assert.equal(entorno.finales, 0)
  entorno.avanzar(4000)
  assert.equal(entorno.juego.fase, 'fin')
  entorno.avanzar(4000)
  assert.equal(entorno.finales, 1)
})

test('el globo no se hincha al elegir a quién pasarlo ni al enseñar el dato', () => {
  const entorno = partida({ semilla: 5 })
  const { juego } = entorno
  entorno.avanzar(2000)
  const aireAntes = juego.getHostState().aire
  const titular = juego.titular
  juego.onPlayerInput(titular, voto(juego.verdad), entorno.ahora)
  assert.equal(juego.fase, 'dato')
  const aireEnDato = juego.aire
  entorno.avanzar(1100)
  assert.equal(juego.aire, aireEnDato, 'enseñando el dato')
  entorno.avanzar(200)
  assert.equal(juego.fase, 'pasar')
  entorno.avanzar(5000)
  assert.equal(juego.aire, aireEnDato, 'eligiendo a quién pasarlo')
  assert.ok(aireEnDato >= 2000 && aireAntes >= 2)
  juego.onPlayerInput(titular, voto(juego.candidatos()[0]), entorno.ahora)
  assert.equal(juego.fase, 'pregunta')
  entorno.avanzar(1000)
  assert.ok(juego.aire > aireEnDato, 'vuelve a hincharse con el nuevo dato')
})

test('quien falla sigue con el globo y otro dato; quien acierta elige a quién pasarlo', () => {
  const entorno = partida({ semilla: 9 })
  const { juego } = entorno
  const primero = juego.titular
  const datoViejo = juego.dato.id
  const falso = juego.verdad === 'mayor' ? 'menor' : 'mayor'
  juego.onPlayerInput('no-existe', voto(falso), 10)
  juego.onPlayerInput(primero, voto(falso), 20)
  entorno.avanzar(1300)
  assert.equal(juego.fase, 'pregunta')
  assert.equal(juego.titular, primero)
  assert.notEqual(juego.dato.id, datoViejo)
  const bien = juego.verdad
  juego.onPlayerInput(primero, voto(bien), entorno.ahora)
  entorno.avanzar(1300)
  assert.equal(juego.fase, 'pasar')
  assert.equal(juego.getPlayerState(primero).mando.modo, MANDO.VOTAR)
  assert.equal(juego.getPlayerState(primero).mando.opciones.length, 2)
  // Solo el que lo tiene puede pasarlo, y solo a otro vivo.
  juego.onPlayerInput(juego.candidatos()[0], voto(primero), entorno.ahora)
  juego.onPlayerInput(primero, voto(primero), entorno.ahora)
  assert.equal(juego.fase, 'pasar')
  const destino = juego.candidatos()[1]
  juego.onPlayerInput(primero, voto(destino), entorno.ahora)
  assert.equal(juego.titular, destino)
  assert.equal(juego.fase, 'pregunta')
})

test('si no elige a quién, a los 7 s se pasa al azar; con un solo posible, el pase es automático', () => {
  const entorno = partida({ semilla: 11 })
  const { juego } = entorno
  const primero = juego.titular
  juego.onPlayerInput(primero, voto(juego.verdad), 10)
  entorno.avanzar(1300)
  assert.equal(juego.fase, 'pasar')
  entorno.avanzar(7100)
  assert.equal(juego.fase, 'pregunta')
  assert.notEqual(juego.titular, primero)

  const dos = partida({ jugadores: jugadoresDe(2), semilla: 11 })
  const otro = dos.juego.titular
  dos.juego.onPlayerInput(otro, voto(dos.juego.verdad), 10)
  dos.avanzar(1300)
  assert.equal(dos.juego.fase, 'pregunta')
  assert.notEqual(dos.juego.titular, otro)
})

test('el estado público no delata el límite ni cuánto le queda al globo', () => {
  const instancia = limite => {
    const entorno = partida({ semilla: 21 })
    entorno.juego.limite = limite
    entorno.avanzar(20000)
    return entorno
  }
  const corto = instancia(30000)
  const largo = instancia(54321)
  const publico = entorno => JSON.stringify([entorno.juego.getHostState(), ...entorno.jugadores.map(({ id }) => entorno.juego.getPlayerState(id))])
  assert.equal(publico(corto), publico(largo))
  assert.ok(!publico(largo).includes('54321') && !publico(largo).includes('54.3'))
  assert.ok(!/limite|restante|proporci/i.test(publico(corto)))
  assert.equal(corto.juego.getHostState().aire, 20)
})

test('el aire se publica cada medio segundo mientras se hincha', () => {
  const entorno = partida({ semilla: 4 })
  let publicaciones = 0
  entorno.juego.ctx.actualizar = () => { publicaciones++ }
  entorno.avanzar(5000)
  assert.ok(publicaciones >= 9 && publicaciones <= 11, 'publicó ' + publicaciones)
})

test('el perfil asistido hincha el globo más despacio, sin ningún rastro en el estado', () => {
  const normal = partida({ semilla: 2 })
  const asistida = partida({ jugadores: jugadoresDe(3).map((j, i) => ({ ...j, asistido: i === 0 })), semilla: 2 })
  assert.equal(normal.juego.titular, asistida.juego.titular)
  normal.avanzar(10000)
  asistida.avanzar(10000)
  assert.equal(normal.juego.aire, 10000)
  assert.ok(Math.abs(asistida.juego.aire - 10000 * VENTAJA.GLOBO) < 1)
  const estado = JSON.stringify([asistida.juego.getHostState(), asistida.juego.getPlayerState('amets')])
  assert.ok(!/asist|ayuda|ventaja/i.test(estado))
})

test('eliminación hasta quedar uno: gana, y los puntos van por orden de caída más 10 por dato', () => {
  const entorno = partida({ jugadores: jugadoresDe(3), semilla: 6 })
  const { juego, puntos } = entorno
  const primero = juego.titular
  juego.onPlayerInput(primero, voto(juego.verdad), 10)
  entorno.avanzar(1300)
  juego.onPlayerInput(primero, voto(juego.candidatos()[0]), entorno.ahora)
  let globos = 0
  while (entorno.finales === 0 && entorno.ahora < 600000) {
    entorno.tick(entorno.ahora + 100)
    if (juego.fase === 'estallido' && juego.globo > globos) globos = juego.globo
  }
  assert.equal(entorno.finales, 1)
  assert.equal(globos, 2, 'con tres jugadores caen dos globos')
  assert.equal(juego.vivos.size, 1)
  const [ganador] = juego.vivos
  assert.equal(juego.ganador, ganador)
  const [primeroEnCaer, segundoEnCaer] = juego.caidos
  assert.equal(puntos.get(ganador) - 10 * juego.aciertos.get(ganador), 300)
  assert.equal(puntos.get(segundoEnCaer) - 10 * juego.aciertos.get(segundoEnCaer), 200)
  assert.equal(puntos.get(primeroEnCaer) - 10 * juego.aciertos.get(primeroEnCaer), 130)
  assert.equal(puntos.get(primero) >= 10 && juego.aciertos.get(primero) >= 1, true)
})

test('quien se desconecta con el globo lo pasa solo; si queda uno conectado, gana', () => {
  const entorno = partida({ jugadores: jugadoresDe(3), semilla: 8 })
  const { juego, jugadores } = entorno
  const primero = juego.titular
  jugadores.find(({ id }) => id === primero).conectado = false
  entorno.avanzar(100)
  assert.notEqual(juego.titular, primero)
  assert.equal(juego.fase, 'pregunta')
  assert.ok(jugadores.find(({ id }) => id === juego.titular).conectado)
  // Vuelve y sigue vivo.
  jugadores.find(({ id }) => id === primero).conectado = true
  assert.ok(juego.vivos.has(primero))
  // Se van todos menos uno: termina y gana ese.
  const quedan = juego.titular
  for (const jugador of jugadores) jugador.conectado = jugador.id === quedan
  entorno.avanzar(100)
  assert.equal(juego.fase, 'fin')
  assert.equal(juego.ganador, quedan)
  entorno.avanzar(4000)
  assert.equal(entorno.finales, 1)
})

test('quien ya ha caído apuesta quién será el siguiente: acierta y suma 20, y nadie se queda sin nada', () => {
  const entorno = partida({ jugadores: jugadoresDe(4), semilla: 13 })
  const { juego, puntos } = entorno
  hastaEstallido(entorno)
  const caido = juego.ultimoCaido
  entorno.avanzar(4000)
  assert.equal(juego.fase, 'pregunta')
  assert.equal(juego.getPlayerState(caido).mando.modo, MANDO.VOTAR)
  assert.equal(juego.getPlayerState(caido).mando.opciones.length, 3)
  // Los que siguen vivos no pueden apostar.
  const vivo = juego.vivosConectados()[0]
  juego.onPlayerInput(vivo, voto(vivo), entorno.ahora)
  assert.equal(juego.apuestas.size, 0)
  juego.onPlayerInput(caido, voto(caido), entorno.ahora)
  assert.equal(juego.apuestas.size, 0, 'no se puede apostar por quien ya cayó')
  const elegido = juego.titular
  juego.onPlayerInput(caido, voto(elegido), entorno.ahora)
  assert.equal(juego.getPlayerState(caido).mando.modo, MANDO.ESPERA)
  juego.onPlayerInput(caido, voto(vivo), entorno.ahora)
  assert.equal(juego.apuestas.get(caido), elegido, 'solo una apuesta por globo')
  hastaEstallido(entorno)
  assert.equal(juego.ultimoCaido, elegido)
  assert.deepEqual(juego.getHostState().acertaron, [caido])
  assert.equal(puntos.get(caido), 20)
})

test('Patata caliente con solo CPU: la partida se completa sola y termina una vez', () => {
  for (const [dificultad, cantidad] of [['facil', 2], ['normal', 3], ['dificil', 5]]) {
    const entorno = partida({ jugadores: jugadoresDe(cantidad, true), semilla: 17 + cantidad })
    const { juego } = entorno
    let segundos = 0
    while (entorno.finales === 0 && entorno.ahora < 1800000) {
      entorno.tick(entorno.ahora + 100)
      for (const { id } of entorno.jugadores) {
        const accion = juego.turnoCpu(id, dificultad)
        if (accion) juego.onPlayerInput(id, accion, entorno.ahora)
      }
      segundos = entorno.ahora / 1000
    }
    assert.equal(entorno.finales, 1, `${cantidad} CPU: terminó`)
    assert.equal(juego.vivos.size, 1)
    assert.ok(segundos > 30 * (cantidad - 1), `${cantidad} CPU: ${segundos} s`)
  }
})

test('los datos que salen se equilibran entre «mayor» y «menor» y no se repiten en la partida', () => {
  const entorno = partida({ semilla: 31 })
  const { juego } = entorno
  const ids = new Set()
  for (let i = 0; i < 40; i++) {
    ids.add(juego.dato.id)
    juego.onPlayerInput(juego.titular, voto(juego.verdad), entorno.ahora)
    entorno.avanzar(1300)
    if (juego.fase === 'pasar') juego.onPlayerInput(juego.titular, voto(juego.candidatos()[0]), entorno.ahora)
  }
  assert.equal(ids.size, 40)
  assert.ok(Math.abs(juego.verdades.mayor - juego.verdades.menor) <= 1, JSON.stringify(juego.verdades))
})

test('sin banco de datos la partida no se bloquea', () => {
  const entorno = partida({ semilla: 3 })
  entorno.juego.ctx.contenido = undefined
  entorno.juego.sacarDato(entorno.ahora)
  assert.equal(entorno.juego.fase, 'pregunta')
  assert.ok(entorno.juego.dato.pregunta)
})
