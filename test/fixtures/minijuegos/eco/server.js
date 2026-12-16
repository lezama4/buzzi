import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { MANDO } from '../../../../core/compartido/eventos.js'

const TOTAL = 3

export default class Eco extends JuegoBase {
  init() {
    this.pulsaciones = 0
    this.ultima = null
  }

  onPlayerInput(jugadorId, input, t) {
    if (input.tipo !== 'pulsar') return
    this.pulsaciones++
    this.ultima = t
    this.ctx.sumarPuntos(jugadorId, 10, 'eco')
    this.ctx.eventoHost('sonido', { nombre: 'pulsar' })
    this.ctx.eventoJugador(jugadorId, 'vibrar', { ms: 30 })
    if (this.pulsaciones === TOTAL) this.ctx.terminar()
    else this.ctx.actualizar()
  }

  getHostState() {
    return { pulsaciones: this.pulsaciones, total: TOTAL, ultima: this.ultima }
  }

  getPlayerState() {
    return { mando: { modo: MANDO.PULSADOR }, restantes: TOTAL - this.pulsaciones }
  }
}
