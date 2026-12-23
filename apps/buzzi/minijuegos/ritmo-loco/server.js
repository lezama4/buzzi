import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO, NIVEL } from '../../../../core/compartido/eventos.js'
import { VENTAJA } from '../../ventaja.js'

const GOLPES = [4, 5, 6] // Cada ronda, un ritmo más largo.
const CORTA_MS = 300
const LARGA_MS = 600
const PASADAS = 2 // La tele toca el ritmo dos veces para que dé tiempo a aprenderlo.
const ENTRADA_MS = 1200 // Silencio antes de cada pasada.
const COLA_MS = 800
const MARGEN_MS = 5000 // Tiempo de sobra para repetirlo con calma.
const RESULTADOS_MS = 7000
const ENTRE_TOQUES_MS = 85 // Rebotes del dedo: dos toques tan juntos cuentan como uno.
const ERROR_CERO_MS = 250 // Error medio por pausa que deja la precisión en cero.
const TOLERANCIA_NINO_MS = 25
const JITTER_MAX_MS = 60 // Una red muy mala no regala más perdón que este.
const ERROR_CPU = { facil: 260, normal: 160, dificil: 80 }

// Tres ritmos (uno por ronda) como listas de pausas entre golpes.
export function crearRitmos(aleatorio) {
  return GOLPES.map(golpes => {
    const pausas = []
    for (let i = 1; i < golpes; i++) pausas.push(aleatorio() < 0.5 ? CORTA_MS : LARGA_MS)
    if (pausas.every(pausa => pausa === pausas[0])) {
      // Todo igual no es un ritmo: se cambia una pausa para que haya cortas y largas.
      const indice = Math.floor(aleatorio() * pausas.length)
      pausas[indice] = pausas[indice] === CORTA_MS ? LARGA_MS : CORTA_MS
    }
    return pausas
  })
}

// Precisión de 0 a 100 comparando pausas, no horas: el retraso fijo de la red no cuenta.
export function precision(pausas, marcas, tolerancia = 0) {
  let total = 0
  for (let i = 0; i < pausas.length; i++) {
    const hecha = marcas[i + 1] - marcas[i]
    // Una pausa que falta (golpes de menos) vale como el peor error.
    const error = Number.isFinite(hecha) ? Math.max(0, Math.abs(hecha - pausas[i]) - tolerancia) : ERROR_CERO_MS
    total += Math.min(ERROR_CERO_MS, error)
  }
  return Math.round(100 * (1 - total / pausas.length / ERROR_CERO_MS))
}

export default class RitmoLoco extends JuegoBase {
  init() {
    const crear = () => crearRitmos(this.ctx.aleatorio)
    // El recorrido guarda la firma de los tres ritmos: no se repiten de una noche a otra.
    this.ritmos = this.ctx.recorrido?.(crear) ?? crear()
    this.ronda = 0
    this.totalRondas = this.ctx.opciones.prueba ? 1 : GOLPES.length
    this.multiplicador = this.ctx.opciones.rondaFinal ? 2 : 1
    this.finalizada = false
    this.iniciarRonda(this.ctx.ahora())
  }

  iniciarRonda(ahora) {
    this.ronda++
    this.pausas = this.ritmos[this.ronda - 1]
    this.patron = [0]
    for (const pausa of this.pausas) this.patron.push(this.patron.at(-1) + pausa)
    const duracion = this.patron.at(-1)
    // Momentos (desde que empieza la escucha) en que la tele toca cada golpe de cada pasada.
    this.tiempos = []
    for (let pasada = 0; pasada < PASADAS; pasada++) {
      const inicio = ENTRADA_MS + pasada * (duracion + ENTRADA_MS)
      this.tiempos.push(...this.patron.map(golpe => inicio + golpe))
    }
    this.fase = 'escucha'
    this.hasta = ahora + this.tiempos.at(-1) + COLA_MS
    this.toques = new Map()
    this.planes = new Map()
    this.resultados = []
  }

  tick(ahora) {
    if (this.finalizada) return
    if (this.fase === 'escucha') {
      if (ahora < this.hasta) return
      this.fase = 'repite'
      this.desde = ahora
      this.hasta = ahora + this.patron.at(-1) + MARGEN_MS
    } else if (this.fase === 'repite') {
      let cambio = false
      for (const [id, plan] of this.planes) {
        // Los toques de la CPU entran con su hora planeada, no con la del tick.
        while (plan.length && plan[0] <= ahora) cambio = this.registrar(id, plan.shift()) || cambio
      }
      if (this.todosListos() || ahora >= this.hasta) this.cerrarRonda(ahora)
      else if (!cambio) return
    } else {
      if (ahora < this.hasta) return
      if (this.ronda === this.totalRondas) {
        this.finalizada = true
        this.ctx.terminar()
        return
      }
      this.iniciarRonda(ahora)
    }
    this.ctx.actualizar()
  }

  registrar(id, t) {
    const lista = this.toques.get(id) ?? []
    if (lista.length >= this.patron.length || t - (lista.at(-1) ?? -Infinity) < ENTRE_TOQUES_MS) return false
    lista.push(t)
    this.toques.set(id, lista)
    return true
  }

  onPlayerInput(id, input, t) {
    if (this.fase !== 'repite' || input?.tipo !== INPUT.PULSAR ||
        !Number.isFinite(t) || t < this.desde || t >= this.hasta ||
        !this.ctx.jugadores().some(jugador => jugador.id === id && jugador.conectado)) return
    if (!this.registrar(id, t)) return
    if (this.todosListos()) this.cerrarRonda(this.ctx.ahora())
    this.ctx.actualizar()
  }

  // La CPU no pulsa: el servidor le planea un ritmo con un poco de error según su dificultad.
  turnoCpu(id, dificultad) {
    if (this.fase !== 'repite' || this.planes.has(id) || !Object.hasOwn(ERROR_CPU, dificultad) ||
        !this.ctx.jugadores().some(jugador => jugador.id === id && jugador.cpu && jugador.conectado)) return null
    const azar = this.ctx.aleatorio
    const plan = [this.desde + 900 + azar() * 700]
    for (const pausa of this.pausas) {
      const tropiezo = (azar() - azar()) * ERROR_CPU[dificultad]
      plan.push(plan.at(-1) + Math.max(ENTRE_TOQUES_MS, pausa + tropiezo))
    }
    this.planes.set(id, plan)
    return null
  }

  todosListos() {
    return this.ctx.jugadores().every(({ id, conectado }) =>
      !conectado || this.toques.get(id)?.length === this.patron.length)
  }

  cerrarRonda(ahora) {
    this.resultados = this.ctx.jugadores().map(({ id, nivel, asistido }) => {
      const toques = this.toques.get(id) ?? []
      const marcas = toques.map(t => Math.round(t - toques[0]))
      // Cada pausa se mide entre dos llegadas: el vaivén de la red de ese móvil se perdona.
      const jitter = Math.min(JITTER_MAX_MS, this.ctx.latencia?.(id)?.jitter ?? 0)
      const tolerancia = jitter + (asistido ? VENTAJA.RITMO_MS : nivel === NIVEL.NINO ? TOLERANCIA_NINO_MS : 0)
      const acierto = toques.length > 1 ? precision(this.pausas, marcas, tolerancia) : 0
      this.ctx.sumarPuntos(id, acierto, 'Ritmo repetido')
      return { jugadorId: id, marcas, precision: acierto, puntos: this.ctx.opciones.prueba ? 0 : acierto * this.multiplicador }
    }).sort((a, b) => b.precision - a.precision)
    this.fase = 'resultados'
    this.hasta = ahora + RESULTADOS_MS
    const [mejor, segundo] = this.resultados
    if (mejor.precision > 0) this.ctx.eventoHost('sonido', { nombre: 'acierto' })
    if (mejor.precision >= 90 && mejor.precision === segundo?.precision) this.ctx.presentador?.('empate', {})
    else if (mejor.precision >= 90) this.ctx.presentador?.('acierto-espectacular', { jugadorId: mejor.jugadorId })
  }

  getHostState() {
    const { ronda, totalRondas, fase, patron, tiempos, resultados } = this
    return {
      ronda, totalRondas, fase, patron, tiempos, resultados,
      jugadores: this.ctx.jugadores().map(({ id, nombre, avatar, color }) => ({
        id, nombre, avatar, color, toques: this.toques.get(id)?.length ?? 0,
      })),
    }
  }

  getPlayerState(id) {
    if (this.fase === 'escucha') return { mando: { modo: MANDO.ESPERA, texto: '👂 Escucha el ritmo en la tele' } }
    if (this.fase === 'resultados') return { mando: { modo: MANDO.ESPERA, texto: 'Mira tu partitura en la tele' } }
    const hechos = this.toques.get(id)?.length ?? 0
    if (hechos === this.patron.length) {
      const texto = '¡Ritmo enviado!'
      return { mando: { modo: MANDO.ESPERA, texto, titulo: texto, hecho: true } }
    }
    const texto = hechos ? hechos + ' de ' + this.patron.length : '¡Repite el ritmo!'
    return { mando: { modo: MANDO.PULSADOR, texto } }
  }
}
