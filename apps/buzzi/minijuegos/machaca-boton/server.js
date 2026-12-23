import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { VENTAJA } from '../../ventaja.js'

const CUENTA_MS = 1500
const VENTANA_MS = 8000
const ENTRE_TOQUES_MS = 85
const RITMO_CPU = { facil: [490, 690], normal: [350, 490], dificil: [230, 350] }

export default class MachacaBoton extends JuegoBase {
  init() {
    this.fase = 'cuenta'
    this.desde = this.ctx.ahora() + CUENTA_MS
    this.hasta = 0
    this.restantes = Math.ceil(CUENTA_MS / 1000)
    this.toques = new Map()
    this.pulsados = new Map()
    this.ultimos = new Map()
    this.turnosCpu = new Map()
    this.cambio = false
  }

  tick(ahora) {
    if (this.fase === 'fin') return
    if (this.fase === 'cuenta' && ahora >= this.desde) {
      // Los ocho segundos cuentan desde que el servidor publica la salida.
      this.fase = 'pulsa'
      this.desde = ahora
      this.hasta = ahora + VENTANA_MS
      this.cambio = true
    }
    if (this.fase === 'pulsa' && ahora >= this.hasta) {
      this.fase = 'fin'
      this.ctx.terminar()
      return
    }
    const limite = this.fase === 'cuenta' ? this.desde : this.hasta
    const segundos = Math.max(0, Math.ceil((limite - ahora) / 1000))
    if (this.cambio || segundos !== this.restantes) {
      this.restantes = segundos
      this.cambio = false
      this.ctx.actualizar()
    }
  }

  onPlayerInput(id, input, t) {
    if (this.fase !== 'pulsa' || input?.tipo !== INPUT.PULSAR ||
        !Number.isFinite(t) || t < this.desde || t >= this.hasta ||
        t - (this.ultimos.get(id) ?? -Infinity) < ENTRE_TOQUES_MS) return
    const jugador = this.ctx.jugadores().find(jugador => jugador.id === id && jugador.conectado)
    if (!jugador) return
    const antes = this.toques.get(id) ?? 0
    const pulsados = (this.pulsados.get(id) ?? 0) + 1
    const cuentan = Math.floor(pulsados * (jugador.asistido ? VENTAJA.TOQUE : 1))
    const valor = cuentan - antes
    this.ultimos.set(id, t)
    this.pulsados.set(id, pulsados)
    this.toques.set(id, cuentan)
    this.ctx.sumarPuntos(id, valor, 'Toque a tiempo')
    // Los toques se agrupan en la siguiente actualización del servidor.
    this.cambio = true
  }

  turnoCpu(id, dificultad) {
    if (this.fase !== 'pulsa') return null
    const ahora = this.ctx.ahora()
    if (ahora >= this.hasta) return null
    const [minimo, maximo] = RITMO_CPU[dificultad] ?? RITMO_CPU.normal
    const objetivo = this.turnosCpu.get(id)
    if (objetivo === undefined || ahora >= objetivo) {
      this.turnosCpu.set(id, ahora + minimo + (maximo - minimo) * this.ctx.aleatorio())
    }
    return objetivo !== undefined && ahora >= objetivo ? { tipo: INPUT.PULSAR } : null
  }

  getHostState() {
    return {
      fase: this.fase, restantes: this.restantes,
      jugadores: this.ctx.jugadores().map(({ id, nombre, avatar, color }) => (
        { id, nombre, avatar, color, toques: this.toques.get(id) ?? 0 })),
    }
  }

  getPlayerState() {
    return { mando: this.fase === 'pulsa'
      ? { modo: MANDO.PULSADOR, texto: '¡Toca, toca!' }
      : { modo: MANDO.ESPERA, texto: 'Espera a ¡Ya! en la tele.' } }
  }
}
