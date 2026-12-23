import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { esAsistido, VENTAJA } from '../../ventaja.js'

const TESOROS = 3
const MAX_JUGADORES = 5
export const ANCHO = 1.6 // el mapa mide 1.6 x 1 (apaisado, como la tele)
const ALTO = 1
const MARGEN = 0.08 // ni tesoros ni exploradores pegados al borde
const DISTANCIA_SALIDA = 0.55 // todos empiezan igual de lejos de su tesoro: es justo
export const PASO = 0.1 // lo que se avanza con cada ¡Cavar!
export const RADIO_TESORO = 0.09 // cavar a esta distancia o menos encuentra el tesoro
const VELOCIDAD_GIRO = 2.4 // radianes por segundo con el giro máximo (±15° de muñeca)
const PAUSA_CAVAR_MS = 500 // entre palada y palada: no vale aporrear el botón
const TIEMPO_TESORO_MS = 40000
// Cuando el primero encuentra su tesoro, a los demás les quedan como mucho 20 s:
// quien acaba pronto no mira el plazo entero (regla de la casa: nadie más de 30 s parado).
const APREMIO_MS = 20000
const REVELA_MS = 3500
const VIBRACION_MS = 30
const HOYOS_VISIBLES = 6
const DECORADOS = ['🌴', '🪨', '🌵', '🦀', '🐚', '⛺']
const PUNTOS_PUESTO = [100, 70, 50, 30, 20]
// Retraso inicial, error al apuntar (radianes) y pausa antes de cavar de la CPU.
const CPU = { facil: [3000, 1.3, 1500], normal: [2000, 0.8, 1000], dificil: [1000, 0.35, 600] }
const NOMBRES_CALOR = ['Helado 🧊', 'Frío', 'Tibio', '¡Caliente! 🔥', '¡Te quemas! Cava aquí']

const recortar = (valor, minimo, maximo) => Math.min(maximo, Math.max(minimo, valor))
const redondear = valor => Math.round(valor * 100) / 100

// 0 helado ... 4 a una palada del tesoro.
export function calor(distancia) {
  if (distancia <= RADIO_TESORO + PASO) return 4
  if (distancia <= 0.3) return 3
  if (distancia <= 0.45) return 2
  return distancia <= 0.65 ? 1 : 0
}

// Diferencia de ángulo con signo, de -π a π.
function giroHacia(desde, hasta) {
  return Math.atan2(Math.sin(hasta - desde), Math.cos(hasta - desde))
}

function generarIsla(aleatorio) {
  const punto = () => ({
    x: redondear(MARGEN + aleatorio() * (ANCHO - 2 * MARGEN)),
    y: redondear(MARGEN + aleatorio() * (ALTO - 2 * MARGEN)),
  })
  const decorados = Array.from({ length: 7 }, () => ({ ...punto(), icono: DECORADOS[Math.floor(aleatorio() * DECORADOS.length)] }))
  const puestos = []
  while (puestos.length < MAX_JUGADORES) {
    const tesoro = punto()
    const angulo = aleatorio() * 2 * Math.PI
    const salida = {
      x: redondear(tesoro.x + Math.cos(angulo) * DISTANCIA_SALIDA),
      y: redondear(tesoro.y + Math.sin(angulo) * DISTANCIA_SALIDA),
    }
    // La salida debe caer dentro de la isla; si no, se prueba con otro tesoro.
    const dentro = salida.x >= MARGEN && salida.x <= ANCHO - MARGEN && salida.y >= MARGEN && salida.y <= ALTO - MARGEN
    if (dentro) puestos.push({ tesoro, salida })
  }
  return { decorados, puestos }
}

// Mapa nuevo: una isla por tesoro, con el tesoro y la salida de cada puesto de jugador.
export function generarMapa(aleatorio, islas = TESOROS) {
  return { islas: Array.from({ length: islas }, () => generarIsla(aleatorio)) }
}

export default class BrujulaDelTesoro extends JuegoBase {
  init() {
    this.totalTesoros = this.ctx.opciones.prueba ? 1 : TESOROS
    this.multiplicador = this.ctx.opciones.rondaFinal ? 2 : 1
    const crear = () => generarMapa(this.ctx.aleatorio, this.totalTesoros)
    this.mapa = this.ctx.recorrido?.(crear) ?? crear()
    this.tesoro = 0
    this.finalizada = false
    this.ultimoTick = this.ctx.ahora()
    this.nuevoTesoro(this.ultimoTick)
  }

  nuevoTesoro(ahora) {
    this.isla = this.mapa.islas[this.tesoro]
    this.tesoro++
    this.fase = 'jugando'
    this.desde = ahora
    this.hasta = ahora + TIEMPO_TESORO_MS
    this.encontrados = 0
    this.exploradores = new Map()
    for (const [i, { id }] of this.ctx.jugadores().entries()) {
      const { tesoro, salida } = this.isla.puestos[i % MAX_JUGADORES]
      this.exploradores.set(id, {
        margen: esAsistido(this.ctx, id) ? VENTAJA.TESORO : 0,
        x: salida.x, y: salida.y, tesoro, angulo: -Math.PI / 2, giro: 0, hoyos: [], tendencia: 0,
        encontrado: false, puesto: 0, puntos: 0, pausaHasta: 0, cpu: null,
      })
    }
  }

  distancia(explorador) {
    return Math.max(0, Math.hypot(explorador.tesoro.x - explorador.x, explorador.tesoro.y - explorador.y) - explorador.margen)
  }

  onPlayerInput(jugadorId, input) {
    const explorador = this.exploradores.get(jugadorId)
    if (!explorador || this.finalizada || this.fase !== 'jugando' || explorador.encontrado) return
    if (input?.tipo === INPUT.GIRAR && Number.isFinite(input.valor)) {
      explorador.giro = recortar(input.valor, -1, 1)
    } else if (input?.tipo === INPUT.ACCION) {
      this.cavar(jugadorId, explorador, this.ctx.ahora())
    }
  }

  cavar(jugadorId, explorador, ahora) {
    if (ahora < explorador.pausaHasta) return
    explorador.pausaHasta = ahora + PAUSA_CAVAR_MS
    const antes = this.distancia(explorador)
    explorador.x = recortar(explorador.x + Math.cos(explorador.angulo) * PASO, MARGEN / 2, ANCHO - MARGEN / 2)
    explorador.y = recortar(explorador.y + Math.sin(explorador.angulo) * PASO, MARGEN / 2, ALTO - MARGEN / 2)
    const ahoraDista = this.distancia(explorador)
    // La pista de la tele: 1 si esta palada acerca, -1 si aleja.
    explorador.tendencia = ahoraDista < antes ? 1 : -1
    if (ahoraDista > RADIO_TESORO) {
      explorador.hoyos = [...explorador.hoyos, { x: redondear(explorador.x), y: redondear(explorador.y) }].slice(-HOYOS_VISIBLES)
      this.ctx.eventoHost('sonido', { nombre: 'pulsar' })
    } else {
      this.encontrar(jugadorId, explorador)
    }
    this.ctx.actualizar()
  }

  encontrar(jugadorId, explorador) {
    explorador.encontrado = true
    explorador.giro = 0
    explorador.puesto = ++this.encontrados
    const base = PUNTOS_PUESTO[explorador.puesto - 1] ?? PUNTOS_PUESTO.at(-1)
    explorador.puntos = this.ctx.opciones.prueba ? 0 : base * this.multiplicador
    this.ctx.sumarPuntos(jugadorId, base, 'Encontró su tesoro')
    this.ctx.eventoHost('sonido', { nombre: 'acierto' })
    this.ctx.eventoHost('atril', { jugadorId, efecto: 'saltar' })
    if (explorador.puesto === 1) {
      this.ctx.eventoHost('presentador', { animacion: 'celebrar' })
      // El apremio solo acorta el plazo, nunca lo alarga.
      this.hasta = Math.min(this.hasta, this.ctx.ahora() + APREMIO_MS)
    }
    // Vibración corta solo al dar con el tesoro.
    const humano = this.ctx.jugadores().some(({ id, cpu }) => id === jugadorId && !cpu)
    if (humano) this.ctx.eventoJugador(jugadorId, 'vibrar', { ms: VIBRACION_MS })
  }

  tick(ahora) {
    if (this.finalizada) return
    const dt = Math.min((ahora - this.ultimoTick) / 1000, 0.25)
    this.ultimoTick = ahora
    if (this.fase === 'jugando') {
      for (const explorador of this.exploradores.values()) {
        if (!explorador.encontrado) explorador.angulo += explorador.giro * VELOCIDAD_GIRO * dt
      }
      const conectados = new Set(this.ctx.jugadores().filter(({ conectado }) => conectado).map(({ id }) => id))
      const todos = [...this.exploradores].every(([id, { encontrado }]) => encontrado || !conectados.has(id))
      if (todos || ahora >= this.hasta) {
        this.fase = 'revela'
        this.hasta = ahora + REVELA_MS
      }
    } else if (ahora >= this.hasta) {
      if (this.tesoro >= this.totalTesoros) {
        this.finalizada = true
        this.ctx.terminar()
        return
      }
      this.nuevoTesoro(ahora)
    }
    this.ctx.actualizar()
  }

  // La CPU espera, apunta hacia su tesoro con el despiste de su nivel y cava; en cada palada vuelve a apuntar.
  turnoCpu(id, dificultad) {
    const explorador = this.exploradores.get(id)
    if (!explorador || this.fase !== 'jugando' || explorador.encontrado) return null
    const [demora, error, pausa] = CPU[dificultad] ?? CPU.normal
    const ahora = this.ctx.ahora()
    explorador.cpu ??= { arranque: this.desde + demora + 1000 * this.ctx.aleatorio(), objetivo: null, listo: null }
    const cpu = explorador.cpu
    if (ahora < cpu.arranque) return null
    if (cpu.objetivo === null) {
      const bueno = Math.atan2(explorador.tesoro.y - explorador.y, explorador.tesoro.x - explorador.x)
      // Al lado del tesoro ya no se despista: se ve el brillo.
      const despiste = this.distancia(explorador) <= RADIO_TESORO + PASO ? 0.2 : error
      cpu.objetivo = bueno + (this.ctx.aleatorio() * 2 - 1) * despiste
    }
    const falta = giroHacia(explorador.angulo, cpu.objetivo)
    if (Math.abs(falta) > 0.12) {
      cpu.listo = null
      return { tipo: INPUT.GIRAR, valor: redondear(recortar(falta * 1.5, -1, 1)) }
    }
    cpu.listo ??= ahora
    if (explorador.giro !== 0) return { tipo: INPUT.GIRAR, valor: 0 }
    if (ahora - cpu.listo < pausa) return null
    cpu.objetivo = null
    cpu.listo = null
    return { tipo: INPUT.ACCION }
  }

  getHostState() {
    const nombres = new Map(this.ctx.jugadores().map(({ id, nombre, avatar, color }) => [id, { nombre, avatar, color }]))
    const revela = this.fase === 'revela'
    return {
      tesoro: this.tesoro,
      totalTesoros: this.totalTesoros,
      fase: this.fase,
      restante: Math.max(0, Math.ceil((this.hasta - this.ultimoTick) / 1000)),
      ancho: ANCHO,
      decorados: this.isla.decorados,
      jugadores: [...this.exploradores].map(([jugadorId, explorador]) => ({
        jugadorId, ...nombres.get(jugadorId),
        x: redondear(explorador.x),
        y: redondear(explorador.y),
        angulo: redondear(explorador.angulo),
        hoyos: explorador.hoyos,
        calor: explorador.encontrado ? 4 : calor(this.distancia(explorador)),
        tendencia: explorador.tendencia,
        encontrado: explorador.encontrado,
        puesto: explorador.puesto,
        puntos: explorador.puntos,
        // El tesoro solo viaja a la tele cuando ya no hay nada que esconder.
        ...(revela || explorador.encontrado ? { cofre: explorador.tesoro } : {}),
      })),
    }
  }

  getPlayerState(jugadorId) {
    const explorador = this.exploradores.get(jugadorId)
    if (!explorador) return { mando: { modo: MANDO.ESPERA, texto: 'Sigue la partida en la tele' } }
    if (explorador.encontrado) {
      const texto = '¡Tesoro encontrado! Puesto ' + explorador.puesto
      return { mando: { modo: MANDO.ESPERA, texto, titulo: texto, hecho: true } }
    }
    if (this.fase === 'revela') return { mando: { modo: MANDO.ESPERA, texto: 'Se acabó el tiempo. ¡Mira dónde estaba!' } }
    const pista = explorador.tendencia > 0 ? ' · ¡Te acercas!' : explorador.tendencia < 0 ? ' · Te alejas…' : ''
    const texto = NOMBRES_CALOR[calor(this.distancia(explorador))] + pista
    return { mando: { modo: MANDO.INCLINAR, eje: 'girar', boton: '¡Cavar!', texto } }
  }
}
