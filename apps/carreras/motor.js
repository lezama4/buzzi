// El reloj acumula el tiempo monotónico y aplica pasos iguales para todos.
export class MotorCarrera {
  constructor({ inicio = 0, frecuencia = 30, paso }) {
    if (!Number.isFinite(inicio) || !Number.isFinite(frecuencia) || frecuencia <= 0 || typeof paso !== 'function') {
      throw new Error('Configuración de carrera inválida')
    }
    this.ultimo = inicio
    this.pasoMs = 1000 / frecuencia
    this.pendiente = 0
    this.transcurrido = 0
    this.pasos = 0
    this.frecuencia = frecuencia
    this.paso = paso
  }

  avanzar(ahora) {
    if (!Number.isFinite(ahora) || ahora < this.ultimo) return 0
    this.pendiente += ahora - this.ultimo
    this.ultimo = ahora
    let pasos = 0
    // Conserva el retraso para procesarlo en llamadas posteriores si el sistema se atasca.
    while (this.pendiente + 1e-7 >= this.pasoMs && pasos < 300) {
      this.pendiente -= this.pasoMs
      this.pasos++
      // Se cuenta por pasos: sumando fracciones, a los 110 s faltaba una milésima.
      this.transcurrido = this.pasos * 1000 / this.frecuencia
      this.paso(this.pasoMs / 1000, this.transcurrido)
      pasos++
    }
    return pasos
  }
}
