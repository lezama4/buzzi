import JuegoBase from '../../../../core/compartido/JuegoBase.js'

export default class Medidor extends JuegoBase {
  init() {
    this.pulsaciones = 0
    this.ronda = 1
  }

  onPlayerInput(_jugadorId, accion) {
    if (accion.tipo === 'pulsar') this.pulsaciones++
    else if (accion.tipo === 'color') this.ronda++
    else return
    this.ctx.actualizar()
  }

  getHostState() {
    return { pulsaciones: this.pulsaciones }
  }
}
