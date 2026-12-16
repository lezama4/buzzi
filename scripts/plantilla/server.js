import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { MANDO } from '../../../../core/compartido/eventos.js'

// El primer jugador que pulsa tres veces gana cien puntos.
export default class Juego extends JuegoBase {
  init() {
    this.pulsaciones = {}
    this.ganador = null
  }

  // La hora recibida procede del servidor y determina el final de la ronda.
  onPlayerInput(jugadorId, input, t) {
    if (input?.tipo !== 'pulsar' || this.ganador !== null) return
    this.pulsaciones[jugadorId] = (this.pulsaciones[jugadorId] || 0) + 1
    if (this.pulsaciones[jugadorId] === 3) {
      this.ctx.sumarPuntos(jugadorId, 100)
      this.ctx.eventoHost('sonido', { nombre: 'acierto' })
      this.ganador = jugadorId
      this.fin = t + 3000
    }
    this.ctx.actualizar()
  }

  tick(ahora) {
    if (this.ganador !== null && ahora >= this.fin) this.ctx.terminar()
  }

  getHostState() {
    return { pulsaciones: this.pulsaciones, ganador: this.ganador }
  }

  getPlayerState(jugadorId) {
    if (this.ganador !== null) return { mando: { modo: MANDO.ESPERA, texto: '¡Hecho!' } }
    const faltan = 3 - (this.pulsaciones[jugadorId] || 0)
    return { mando: { modo: MANDO.PULSADOR, texto: `Te faltan ${faltan}` } }
  }
}
