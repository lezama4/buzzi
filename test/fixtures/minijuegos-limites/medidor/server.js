import { INPUT } from '../../../../core/compartido/eventos.js'
import JuegoBase from '../../../../core/compartido/JuegoBase.js'

export default class Medidor extends JuegoBase {
  init() {
    this.pulsaciones = 0
    this.ronda = 1
  }

  onPlayerInput(_jugadorId, accion) {
    if (accion.tipo === INPUT.PULSAR) this.pulsaciones++
    else if (accion.tipo === INPUT.COLOR) this.ronda++
    else if (accion.tipo === INPUT.MOVER) this.movimiento = accion
    else return
    this.ctx.actualizar()
  }

  getHostState() {
    return { pulsaciones: this.pulsaciones, movimiento: this.movimiento }
  }
}
