import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { VENTAJA } from '../../ventaja.js'

const ETIQUETAS = ['Azul', 'Naranja', 'Verde', 'Amarillo']
const PASO_MS = 850
const LUZ_MS = 600
const RESPUESTA_MS = 10000
const REPASO_MS = 1100
const RITMO_CPU = { facil: [900, 0.32], normal: [650, 0.16], dificil: [420, 0.05] }

export default class SimonDice extends JuegoBase {
  init() {
    this.ronda = 0
    this.totalRondas = this.ctx.opciones.prueba ? 1 : 3
    this.nuevaRonda(this.ctx.ahora())
  }

  nuevaRonda(ahora) {
    this.ronda++
    this.secuencia = Array.from({ length: this.ronda + 1 }, () => Math.floor(this.ctx.aleatorio() * ETIQUETAS.length))
    this.respuestas = new Map(this.ctx.jugadores().map(({ id }) => [id, { aciertos: 0, fin: false, ultimo: -Infinity }]))
    this.turnosCpu = new Map()
    this.fase = 'mirar'
    this.desde = ahora
    this.hasta = ahora + this.secuencia.length * PASO_MS
    this.paso = 0
    this.color = this.secuencia[0]
  }

  tick(ahora) {
    if (this.fase === 'mirar') {
      if (ahora >= this.hasta) {
        this.fase = 'responder'
        this.desde = ahora
        // Con Atxitxe en la mesa hay más tiempo; si todos acaban antes, no se espera.
        const asistido = this.ctx.jugadores().some(({ asistido, conectado }) => asistido && conectado)
        this.hasta = ahora + RESPUESTA_MS + (asistido ? VENTAJA.RESPUESTA_MS : 0)
        this.color = null
      } else {
        const pasado = ahora - this.desde
        const paso = Math.floor(pasado / PASO_MS)
        const color = pasado % PASO_MS < LUZ_MS ? this.secuencia[paso] : null
        if (paso === this.paso && color === this.color) return
        this.paso = paso
        this.color = color
      }
    } else if (this.fase === 'responder' && (ahora >= this.hasta || this.todosRespondieron())) {
      this.fase = 'repaso'
      this.hasta = ahora + REPASO_MS
    } else if (this.fase === 'repaso' && ahora >= this.hasta) {
      if (this.ronda === this.totalRondas) {
        this.fase = 'fin'
        this.ctx.terminar()
        return
      }
      this.nuevaRonda(ahora)
    } else return
    this.ctx.actualizar()
  }

  todosRespondieron() {
    return this.ctx.jugadores().every(({ id, conectado }) => !conectado || this.respuestas.get(id)?.fin)
  }

  onPlayerInput(id, input, t) {
    const respuesta = this.respuestas.get(id)
    if (this.fase !== 'responder' || input?.tipo !== INPUT.COLOR || !Number.isInteger(input.valor) ||
        input.valor < 0 || input.valor >= ETIQUETAS.length ||
        !respuesta || respuesta.fin || !Number.isFinite(t) || t < this.desde || t >= this.hasta ||
        t - respuesta.ultimo < 120 || !this.ctx.jugadores().some(jugador => jugador.id === id && jugador.conectado)) return
    respuesta.ultimo = t
    if (input.valor !== this.secuencia[respuesta.aciertos]) respuesta.fin = true
    else {
      respuesta.aciertos++
      const completa = respuesta.aciertos === this.secuencia.length
      this.ctx.sumarPuntos(id, completa ? 45 : 20, 'Color en orden')
      respuesta.fin = completa
    }
    this.ctx.actualizar()
  }

  turnoCpu(id, dificultad) {
    const respuesta = this.respuestas.get(id)
    const ahora = this.ctx.ahora()
    if (this.fase !== 'responder' || !respuesta || respuesta.fin || ahora >= this.hasta) return null
    const [demora, error] = RITMO_CPU[dificultad] ?? RITMO_CPU.normal
    const objetivo = this.turnosCpu.get(id)
    if (objetivo === undefined || ahora >= objetivo) {
      this.turnosCpu.set(id, ahora + demora + 150 * this.ctx.aleatorio())
    }
    if (objetivo === undefined || ahora < objetivo) return null
    let valor = this.secuencia[respuesta.aciertos]
    if (this.ctx.aleatorio() < error) valor = (valor + 1) % ETIQUETAS.length
    return { tipo: INPUT.COLOR, valor }
  }

  getHostState() {
    return { fase: this.fase, ronda: this.ronda, totalRondas: this.totalRondas,
      paso: this.paso, longitud: this.secuencia.length, color: this.color,
      ...(this.fase === 'repaso' ? { secuencia: [...this.secuencia] } : {}) }
  }

  getPlayerState(id) {
    const respuesta = this.respuestas.get(id)
    if (this.fase !== 'responder') {
      return { mando: { modo: MANDO.ESPERA, texto: this.fase === 'mirar' ? 'Mira la secuencia en la tele.' : 'Mira el repaso.' } }
    }
    return { mando: { modo: MANDO.COLORES, etiquetas: ETIQUETAS,
      texto: 'Color ' + Math.min((respuesta?.aciertos ?? 0) + 1, this.secuencia.length) + ' de ' + this.secuencia.length,
      hecho: !!respuesta?.fin } }
  }
}
