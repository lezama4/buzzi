import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { VENTAJA } from '../../ventaja.js'

const ETIQUETAS = ['Azul', 'Naranja', 'Verde', 'Amarillo']
// Cada ronda la luz va más rápido: 800, 730, 660, 590 y 520 ms por color.
const PASO_INICIAL_MS = 800
const PASO_MENOS_MS = 70
// La luz está encendida el 70 % del paso.
const LUZ_PARTE = 0.7
// Plazo para responder: base más un poco por cada color de la secuencia.
const RESPUESTA_BASE_MS = 5000
const RESPUESTA_POR_COLOR_MS = 1300
// Una partida perfecta (3+4+5+6+7 colores) da 25 x 10 + 5 x 20 = 350 puntos.
const PUNTOS_COLOR = 10
const PUNTOS_PREMIO = 20
const REPASO_MS = 1100
const RITMO_CPU = { facil: [900, 0.32], normal: [650, 0.16], dificil: [420, 0.05] }

export default class SimonDice extends JuegoBase {
  init() {
    this.ronda = 0
    this.totalRondas = this.ctx.opciones.prueba ? 1 : 5
    this.nuevaRonda(this.ctx.ahora())
  }

  nuevaRonda(ahora) {
    this.ronda++
    // 3, 4, 5, 6 y 7 colores; la ronda de prueba, solo 2.
    const longitud = this.ctx.opciones.prueba ? 2 : this.ronda + 2
    this.pasoMs = PASO_INICIAL_MS - PASO_MENOS_MS * (this.ronda - 1)
    this.luzMs = Math.round(this.pasoMs * LUZ_PARTE)
    this.secuencia = []
    for (let i = 0; i < longitud; i++) this.secuencia.push(this.colorNuevo())
    this.respuestas = new Map(this.ctx.jugadores().map(({ id }) => [id, { aciertos: 0, fin: false, ultimo: -Infinity }]))
    this.turnosCpu = new Map()
    this.fase = 'mirar'
    this.desde = ahora
    this.hasta = ahora + this.secuencia.length * this.pasoMs
    this.paso = 0
    this.color = this.secuencia[0]
  }

  // Nunca tres colores iguales seguidos: si toca, se pasa al siguiente.
  colorNuevo() {
    const n = this.secuencia.length
    let color = Math.floor(this.ctx.aleatorio() * ETIQUETAS.length)
    if (n >= 2 && this.secuencia[n - 1] === color && this.secuencia[n - 2] === color) color = (color + 1) % ETIQUETAS.length
    return color
  }

  tick(ahora) {
    if (this.fase === 'mirar') {
      if (ahora >= this.hasta) {
        this.fase = 'responder'
        this.desde = ahora
        // Con Atxitxe en la mesa hay más tiempo; si todos acaban antes, no se espera.
        const asistido = this.ctx.jugadores().some(({ asistido, conectado }) => asistido && conectado)
        this.hasta = ahora + RESPUESTA_BASE_MS + RESPUESTA_POR_COLOR_MS * this.secuencia.length + (asistido ? VENTAJA.RESPUESTA_MS : 0)
        this.color = null
      } else {
        const pasado = ahora - this.desde
        const paso = Math.floor(pasado / this.pasoMs)
        const color = pasado % this.pasoMs < this.luzMs ? this.secuencia[paso] : null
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
      this.ctx.sumarPuntos(id, completa ? PUNTOS_COLOR + PUNTOS_PREMIO : PUNTOS_COLOR, 'Color en orden')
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
