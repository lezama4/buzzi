import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { MANDO, NIVEL } from '../../../../core/compartido/eventos.js'
import { VENTAJA } from '../../ventaja.js'

const TOTAL_RONDAS = 5
const ROJO_MIN_MS = 2000
const ROJO_MAX_MS = 6000
const VERDE_MS = 3000
const RESULTADOS_MS = 3000
const VENTAJA_NINO_MS = 150 // Descuento en la reacción para que niños y adultos compitan.
const PUNTOS_PUESTO = [100, 70, 50]
const PUNTOS_RESTO = 30
const CASTIGO_ROJO = 50
const REACCION_CPU = { facil: [550, 800], normal: [350, 550], dificil: [220, 380] }

export default class Semaforo extends JuegoBase {
  init() {
    this.ronda = 0
    this.totalRondas = this.ctx.opciones.prueba ? 1 : TOTAL_RONDAS
    this.multiplicador = this.ctx.opciones.rondaFinal ? 2 : 1
    this.finalizada = false
    this.iniciarRonda(this.ctx.ahora())
  }

  iniciarRonda(ahora) {
    this.ronda++
    this.luz = 'rojo'
    this.inicioRonda = ahora
    this.hasta = ahora + ROJO_MIN_MS + Math.floor(this.ctx.aleatorio() * (ROJO_MAX_MS - ROJO_MIN_MS + 1))
    this.pulsaciones = new Map()
    this.turnosCpu = new Map()
    this.resultados = []
    this.orden = []
  }

  tick(ahora) {
    if (this.finalizada) return
    if (this.luz === 'resultados') {
      if (ahora < this.hasta) return
      if (this.ronda === this.totalRondas) {
        this.finalizada = true
        this.ctx.terminar()
        return
      }
      this.iniciarRonda(ahora)
    } else if (this.todosRespondieron() || (this.luz === 'verde' && ahora >= this.hasta)) {
      this.cerrarRonda(ahora)
      return
    } else if (this.luz === 'rojo' && ahora >= this.hasta) {
      // La reacción empieza al publicar el verde, no al vencer el plazo del rojo.
      this.luz = 'verde'
      this.verdeDesde = ahora
      this.hasta = ahora + VERDE_MS
    } else {
      return
    }
    this.ctx.actualizar()
  }

  turnoCpu(jugadorId, dificultad) {
    if (this.finalizada || this.luz === 'resultados' || this.pulsaciones.has(jugadorId)) return null
    let turno = this.turnosCpu.get(jugadorId)
    if (!turno) {
      if (!Object.hasOwn(REACCION_CPU, dificultad) ||
          !this.ctx.jugadores().some(({ id, cpu, conectado }) => id === jugadorId && cpu && conectado)) return null
      const [minimo, maximo] = REACCION_CPU[dificultad]
      const demora = minimo + Math.floor(this.ctx.aleatorio() * (maximo - minimo + 1))
      const sePrecipita = this.luz === 'rojo' && dificultad === 'facil' && this.ctx.aleatorio() < 0.1
      turno = { demora, rojo: sePrecipita ? this.hasta - 400 : Infinity, enviado: false }
      this.turnosCpu.set(jugadorId, turno)
    }
    // El reloj del verde real también rige para la CPU si se pierde el turno en rojo.
    const objetivo = this.luz === 'rojo' ? turno.rojo : this.verdeDesde + turno.demora
    const ahora = this.ctx.ahora()
    if (turno.enviado || ahora < objetivo || ahora >= this.hasta) return null
    turno.enviado = true
    return { tipo: 'pulsar' }
  }

  onPlayerInput(jugadorId, input, t) {
    if (input?.tipo !== 'pulsar' || !Number.isFinite(t) || t < this.inicioRonda ||
        this.luz === 'resultados' || this.pulsaciones.has(jugadorId)) return
    const jugador = this.ctx.jugadores().find(jugador => jugador.id === jugadorId && jugador.conectado)
    if (!jugador) return

    if (this.luz === 'rojo' || t < this.verdeDesde) {
      // El núcleo duplica la resta en la final: limita la base antes de aplicarla.
      const limite = Math.max(0, jugador.puntos ?? 0) / this.multiplicador
      const puntos = this.puntuar(jugadorId, -Math.min(CASTIGO_ROJO, limite), 'Pulsó en rojo')
      this.pulsaciones.set(jugadorId, { jugadorId, t, ms: null, puntos, enRojo: true })
      this.ctx.eventoHost('sonido', { nombre: 'fallo' })
      this.ctx.eventoHost('atril', { jugadorId, efecto: 'apagar' })
      this.ctx.eventoHost('presentador', { animacion: 'burlarse' })
    } else {
      if (t >= this.hasta) return
      const ventaja = jugador.asistido ? VENTAJA.REFLEJO_MS : jugador.nivel === NIVEL.NINO ? VENTAJA_NINO_MS : 0
      // Se redondea a milisegundos enteros: la tele los muestra tal cual.
      const real = t - this.verdeDesde
      const minimo = jugador.asistido ? Math.min(real, VENTAJA.REFLEJO_MINIMO_MS) : 0
      const ms = Math.max(0, Math.round(Math.max(minimo, real - ventaja)))
      this.pulsaciones.set(jugadorId, { jugadorId, t, ms, enRojo: false })
      this.ctx.eventoHost('sonido', { nombre: 'pulsar' })
      this.ctx.eventoHost('atril', { jugadorId, efecto: 'iluminar' })
    }

    if (this.todosRespondieron()) this.cerrarRonda(this.ctx.ahora())
    else this.ctx.actualizar()
  }

  todosRespondieron() {
    return this.ctx.jugadores().every(({ id, conectado }) => !conectado || this.pulsaciones.has(id))
  }

  puntuar(jugadorId, base, motivo) {
    this.ctx.sumarPuntos(jugadorId, base || 0, motivo)
    return this.ctx.opciones.prueba ? 0 : (base || 0) * this.multiplicador
  }

  cerrarRonda(ahora) {
    const pulsaciones = [...this.pulsaciones.values()]
    // Los puestos se adjudican juntos: puede ganar una pulsación procesada después.
    const aciertos = pulsaciones.filter(({ enRojo }) => !enRojo)
      .sort((a, b) => a.ms - b.ms || a.t - b.t || a.jugadorId.localeCompare(b.jugadorId))
    const fallos = pulsaciones.filter(({ enRojo }) => enRojo)
    this.orden = aciertos.map(({ jugadorId }) => jugadorId)
    const puestos = []
    const empatados = new Set()
    for (let indice = 0; indice < aciertos.length; indice++) {
      const acierto = aciertos[indice]
      const anterior = aciertos[indice - 1]
      const jitterA = this.ctx.latencia?.(acierto.jugadorId)?.jitter
      const jitterB = anterior && this.ctx.latencia?.(anterior.jugadorId)?.jitter
      const empate = Number.isFinite(jitterA) && Number.isFinite(jitterB) &&
        Math.abs(acierto.t - anterior.t) < jitterA + jitterB
      puestos.push(empate ? puestos[indice - 1] : indice)
      if (empate) {
        empatados.add(indice - 1)
        empatados.add(indice)
      }
    }
    this.resultados = aciertos.map(({ jugadorId, ms }, indice) => ({
      jugadorId, ms, puntos: this.puntuar(jugadorId, PUNTOS_PUESTO[puestos[indice]] ?? PUNTOS_RESTO, 'Pulsó en verde'),
      enRojo: false, ...(empatados.has(indice) ? { empate: true } : {}),
    }))
    if (empatados.size) this.ctx.presentador?.('empate', {})
    for (const { jugadorId, puntos } of fallos) this.resultados.push({ jugadorId, ms: null, puntos, enRojo: true })

    this.luz = 'resultados'
    this.hasta = ahora + RESULTADOS_MS
    const [ganador] = this.orden
    if (ganador !== undefined) {
      this.ctx.eventoHost('sonido', { nombre: 'acierto' })
      this.ctx.eventoHost('atril', { jugadorId: ganador, efecto: 'saltar' })
      this.ctx.eventoHost('presentador', { animacion: 'celebrar' })
    }
    this.ctx.actualizar()
  }

  getHostState() {
    const { ronda, totalRondas, luz, resultados, orden } = this
    return { ronda, totalRondas, luz, resultados, orden }
  }

  getPlayerState(jugadorId) {
    if (this.luz === 'resultados') return { mando: { modo: MANDO.ESPERA, texto: 'Mira los resultados en la tele' } }
    const pulsacion = this.pulsaciones.get(jugadorId)
    if (pulsacion?.enRojo) return { mando: { modo: MANDO.BLOQUEADO, texto: '¡Pulsaste en rojo!' } }
    if (pulsacion) {
      // El shell muestra el título en lugar del texto cuando la respuesta ya está hecha.
      const texto = `Tardaste ${(pulsacion.ms / 1000).toFixed(2).replace('.', ',')} s`
      return { mando: { modo: MANDO.ESPERA, texto, titulo: texto, hecho: true } }
    }
    return { mando: { modo: MANDO.PULSADOR, texto: this.luz === 'rojo' ? '¡Espera al verde!' : '¡PULSA!' } }
  }
}
