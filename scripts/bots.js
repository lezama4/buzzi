// Simulador de jugadores para probar sin móviles.
import { io } from 'socket.io-client'
import { EV, ACCION, FASE, MANDO } from '../core/compartido/eventos.js'
import { arrancar } from '../core/servidor/index.js'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const ESPERAS_PULSADOR = [[1400, 3000], [3650, 4050], [6250, 6500]]

// Lee y valida las opciones de la línea de comandos.
export function leerArgumentos(argv) {
  const opciones = { jugadores: 4, juego: 'rapida', url: undefined, ninos: 1, semilla: 42, juegosDir: undefined, prueba: false, lento: false }
  const campos = { '--jugadores': 'jugadores', '--juego': 'juego', '--url': 'url', '--ninos': 'ninos', '--semilla': 'semilla', '--juegos-dir': 'juegosDir' }
  for (let indice = 0; indice < argv.length; indice++) {
    const argumento = argv[indice]
    if (argumento === '--prueba' || argumento === '--lento') {
      opciones[argumento.slice(2)] = true
      continue
    }
    const campo = campos[argumento]
    if (!campo || !argv[indice + 1] || argv[indice + 1].startsWith('--')) throw new Error(`Argumento inválido: ${argumento}`)
    const valor = argv[++indice]
    opciones[campo] = ['jugadores', 'ninos', 'semilla'].includes(campo) ? Number(valor) : valor
  }
  if (!Number.isInteger(opciones.jugadores) || opciones.jugadores < 1 || opciones.jugadores > 8) throw new Error('jugadores debe estar entre 1 y 8')
  if (!Number.isInteger(opciones.ninos) || opciones.ninos < 0 || opciones.ninos > opciones.jugadores) throw new Error('ninos debe estar entre 0 y jugadores')
  if (!Number.isInteger(opciones.semilla)) throw new Error('semilla debe ser un entero')
  return opciones
}

// Genera una secuencia reproducible.
export function crearAzar(semilla) {
  return () => {
    semilla = (semilla + 0x6d2b79f5) | 0
    let valor = Math.imul(semilla ^ semilla >>> 15, 1 | semilla)
    valor ^= valor + Math.imul(valor ^ valor >>> 7, 61 | valor)
    return ((valor ^ valor >>> 14) >>> 0) / 4294967296
  }
}

// Reparte ritmos para que incluso una sala pequeña tenga bots impacientes y pacientes.
export function crearReaccion(semilla, indice) {
  const giro = Math.floor(crearAzar(semilla)() * ESPERAS_PULSADOR.length)
  const esperaInicial = ESPERAS_PULSADOR[(indice + giro) % ESPERAS_PULSADOR.length]
  const azar = crearAzar(semilla + indice + 1)
  return (reintento = false) => {
    const [minimo, maximo] = reintento ? [300, 900] : esperaInicial
    return minimo + Math.floor(azar() * (maximo - minimo + 1))
  }
}

// Elige una respuesta compatible con el mando.
export function elegirInput(mando, azar) {
  if (!mando || mando.hecho) return null
  const elegir = lista => lista[Math.floor(azar() * lista.length)]
  if (mando.modo === MANDO.PULSADOR) return { tipo: 'pulsar' }
  if (mando.modo === MANDO.COLORES) {
    const colores = [0, 1, 2, 3].filter(color => !(mando.deshabilitados || []).includes(color))
    return colores.length ? { tipo: 'color', valor: elegir(colores) } : null
  }
  if (mando.modo === MANDO.ESCRIBIR) {
    const sugerencias = mando.sugerencias || []
    const frases = ['Un pato con gafas', 'Trescientos', 'Una nube de queso']
    const valor = sugerencias.length && azar() < 0.5 ? elegir(sugerencias) : elegir(frases)
    return { tipo: 'texto', valor: valor.slice(0, mando.maxLength ?? valor.length) }
  }
  if (mando.modo === MANDO.VOTAR && mando.opciones?.length) return { tipo: 'voto', valor: elegir(mando.opciones).valor }
  if (mando.modo === MANDO.FANTASMA && mando.sabotajes?.length) return { tipo: 'sabotaje', valor: elegir(mando.sabotajes).valor }
  // El dibujo necesita trazos, no implementados todavía.
  return null
}

// Comprueba el contrato recibido por cada jugador.
export function comprobarEstadoJugador(estado) {
  const errores = []
  if (!estado?.yo?.id) errores.push('Falta yo.id')
  if (!Object.values(FASE).includes(estado?.fase)) errores.push('Fase desconocida')
  if (!Object.values(MANDO).includes(estado?.mando?.modo)) errores.push('Mando desconocido o ausente')
  return errores
}

// Ejecuta la partida y cierra conexiones y servidor incluso si falla.
export async function jugarPartida(opciones = {}) {
  const config = { jugadores: 4, juego: 'rapida', ninos: 1, semilla: 42, prueba: false, lento: false, ...opciones }
  const azar = crearAzar(config.semilla)
  const sockets = []
  const temporizadores = new Set()
  let app
  let terminado = false
  let fase = 'sin conexión'
  let cambio = Date.now()
  let anterior = ''
  let resolver
  let rechazar
  const resultado = new Promise((ok, error) => { resolver = ok; rechazar = error })
  resultado.catch(() => {})
  const programar = (funcion, tiempo) => {
    const timer = setTimeout(() => { temporizadores.delete(timer); if (!terminado) funcion() }, tiempo)
    temporizadores.add(timer)
    return timer
  }
  try {
    leerArgumentos(['--jugadores', String(config.jugadores), '--ninos', String(config.ninos), '--semilla', String(config.semilla)])
    if (!config.url) app = await arrancar({ puerto: 0, dirJuegos: config.juegosDir || 'apps/buzzi/minijuegos' })
    const origen = config.url || `http://127.0.0.1:${app.puerto}`
    const conectar = () => new Promise((ok, error) => {
      const socket = io(origen, { reconnection: false, transports: ['websocket'], timeout: 5000 })
      sockets.push(socket)
      socket.once('connect', () => ok(socket))
      socket.once('connect_error', error)
      socket.on('disconnect', motivo => { if (!terminado) rechazar(new Error(`Conexión cerrada: ${motivo}`)) })
    })
    const tele = await conectar()
    const sala = await tele.timeout(5000).emitWithAck(EV.HOST_CREAR_SALA, {})
    if (!sala.ok) throw new Error(`No se pudo crear la sala: ${sala.error}`)
    const bots = []
    let iniciado = false
    let pruebaPedida = false
    let marcadorPendiente = false
    let estadoTele
    // La última conexión puede confirmarse después de llegar el estado de sala.
    function empezar() {
      if (iniciado || bots.length !== config.jugadores || estadoTele?.jugadores?.length !== config.jugadores) return
      iniciado = true
      const datos = config.juego === 'rapida' ? { modo: 'rapida' } : { modo: 'manual', juegos: [config.juego] }
      bots[0].socket.emit(EV.ANFITRION_ACCION, { accion: ACCION.EMPEZAR, datos })
    }
    tele.on(EV.HOST_ESTADO, estado => {
      estadoTele = estado
      const serializado = JSON.stringify(estado)
      if (serializado !== anterior) cambio = Date.now()
      anterior = serializado
      fase = estado.fase
      empezar()
      if (fase === FASE.EXPLICACION && config.prueba && !pruebaPedida && bots.length) {
        pruebaPedida = true
        bots[0].socket.emit(EV.ANFITRION_ACCION, { accion: ACCION.RONDA_PRUEBA })
      }
      if (fase === FASE.MARCADOR && !marcadorPendiente) {
        marcadorPendiente = true
        programar(() => {
          marcadorPendiente = false
          if (fase === FASE.MARCADOR) bots[0].socket.emit(EV.ANFITRION_ACCION, { accion: ACCION.SIGUIENTE })
        }, 500)
      }
      if (fase === FASE.PODIO) {
        const jugadores = estado.jugadores || []
        const clasificacion = (estado.marcador || jugadores).map(entrada => ({
          nombre: jugadores.find(jugador => jugador.id === entrada.jugadorId)?.nombre || entrada.nombre,
          puntos: entrada.puntos,
        })).sort((primero, segundo) => segundo.puntos - primero.puntos)
        resolver({ ok: true, clasificacion, errores: [] })
      }
    })
    for (let indice = 0; indice < config.jugadores; indice++) {
      const socket = await conectar()
      const bot = { socket, pendiente: null, estado: null }
      const reaccion = crearReaccion(config.semilla, indice)
      bots.push(bot)

      function recibirEstado(estado) {
        const errores = comprobarEstadoJugador(estado)
        if (errores.length) return rechazar(new Error(errores.join(', ')))
        const anterior = bot.estado
        bot.estado = estado
        // Una instantánea no cambia la espera si el pulsador sigue activo.
        if (bot.pendiente && anterior.fase === estado.fase &&
            anterior.mando.modo === MANDO.PULSADOR && estado.mando.modo === MANDO.PULSADOR &&
            !estado.mando.hecho) return
        if (bot.pendiente) {
          clearTimeout(bot.pendiente)
          temporizadores.delete(bot.pendiente)
          bot.pendiente = null
        }
        evaluar()
      }

      function evaluar(reintento = false) {
        const { mando } = bot.estado
        if (mando.hecho) return
        const pulsador = mando.modo === MANDO.PULSADOR
        const entendido = mando.modo === MANDO.ENTENDIDO
        const input = elegirInput(mando, azar)
        if (!entendido && !input) return
        const espera = pulsador ? reaccion(reintento) + (config.lento ? 200 : 0)
          : config.lento ? 300 + Math.floor(azar() * 1701) : 50 + Math.floor(azar() * 351)
        bot.pendiente = programar(() => {
          bot.pendiente = null
          if (entendido) socket.emit(EV.JUGADOR_ENTENDIDO, {})
          else socket.emit(EV.JUGADOR_INPUT, input)
          // Algunos juegos aceptan varias pulsaciones sin cambiar el modo del mando.
          if (pulsador) evaluar(true)
        }, espera)
      }
      socket.on(EV.JUGADOR_ESTADO, recibirEstado)
      const ack = await socket.timeout(5000).emitWithAck(EV.JUGADOR_UNIRSE, {
        sala: sala.sala, nombre: `Bot${indice + 1}`, avatar: '🐙',
        nivel: indice >= config.jugadores - config.ninos ? 'nino' : 'adulto',
      })
      if (!ack.ok) throw new Error(`No se pudo unir Bot${indice + 1}: ${ack.error}`)
      empezar()
    }
    const vigilancia = setInterval(() => {
      if (Date.now() - cambio >= 30000) rechazar(new Error(`Atascado en fase ${fase} durante 30 s`))
    }, 1000)
    temporizadores.add(vigilancia)
    programar(() => rechazar(new Error('La partida superó 10 minutos')), 600000)
    return await resultado
  } catch (error) {
    return { ok: false, clasificacion: [], errores: [error.message] }
  } finally {
    terminado = true
    for (const timer of temporizadores) { clearTimeout(timer); clearInterval(timer) }
    for (const socket of sockets) socket.disconnect()
    if (app) await app.cerrar()
  }
}

// Ejecuta la simulación solo al invocar el archivo directamente.
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const opciones = leerArgumentos(process.argv.slice(2))
    const inicio = Date.now()
    const resultado = await jugarPartida(opciones)
    if (!resultado.ok) throw new Error(resultado.errores.join(', '))
    console.log('🏆 Clasificación')
    resultado.clasificacion.forEach((jugador, indice) => console.log(`${indice + 1}. ${jugador.nombre}  ${jugador.puntos}`))
    console.log(`✔ Partida completa en ${((Date.now() - inicio) / 1000).toFixed(1)} s`)
  } catch (error) {
    console.error(`✖ ${error.message}`)
    process.exitCode = 1
  }
}
