import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { esAsistido, VENTAJA } from '../../ventaja.js'

const COLORES = ['Azul', 'Naranja', 'Verde', 'Amarillo']
const INACTIVIDAD_MS = 6000
const CPU = { facil: [1500, 0.45], normal: [1050, 0.7], dificil: [700, 0.9] }

export default class PasaLaBomba extends JuegoBase {
  init() {
    this.orden = this.ctx.jugadores().map(({ id }) => id)
    this.totalTurnos = this.ctx.opciones.prueba ? this.orden.length : this.orden.length * 2
    this.ronda = 0
    this.casilla = 0
    this.indice = -1
    this.ultimo = null
    this.finalizada = false
    this.siguiente(this.ctx.ahora())
  }

  vecinas() {
    // Las cuatro casillas forman un circuito, sin saltos diagonales.
    return [(this.casilla + 1) % COLORES.length, (this.casilla + COLORES.length - 1) % COLORES.length]
  }

  siguiente(ahora) {
    const conectados = new Set(this.ctx.jugadores().filter(({ conectado }) => conectado).map(({ id }) => id))
    for (let salto = 1; this.ronda < this.totalTurnos && salto <= this.orden.length; salto++) {
      const indice = (this.indice + salto) % this.orden.length
      if (!conectados.has(this.orden[indice])) continue
      this.indice = indice
      this.titular = this.orden[indice]
      this.ronda++
      const vecinas = this.vecinas()
      this.estrella = vecinas[Math.floor(this.ctx.aleatorio() * vecinas.length)]
      this.desde = ahora
      this.hastaInactividad = ahora + INACTIVIDAD_MS + (esAsistido(this.ctx, this.titular) ? VENTAJA.RESPUESTA_MS : 0)
      this.turnoCpuActual = null
      if (this.ronda > 1) this.ctx.eventoHost('atril', { jugadorId: this.titular, efecto: 'saltar' })
      this.ctx.actualizar()
      return
    }
    this.finalizada = true
    this.ctx.terminar()
  }

  tick(ahora) {
    if (this.finalizada) return
    const titular = this.ctx.jugadores().find(({ id }) => id === this.titular)
    if (titular?.conectado && ahora < this.hastaInactividad) return
    this.ultimo = { nombre: titular?.nombre ?? 'Jugador', puntos: 0, sinPase: true }
    this.siguiente(ahora)
  }

  onPlayerInput(id, input, t) {
    if (this.finalizada || id !== this.titular || input?.tipo !== INPUT.COLOR ||
        !this.vecinas().includes(input.valor) || !Number.isFinite(t) || t < this.desde || t >= this.hastaInactividad) return
    const jugador = this.ctx.jugadores().find(jugador => jugador.id === id && jugador.conectado)
    if (!jugador) return
    const puntos = input.valor === this.estrella ? 60 : 30
    this.casilla = input.valor
    this.ultimo = { nombre: jugador.nombre, puntos, sinPase: false }
    this.ctx.sumarPuntos(id, puntos, 'Pase a la casilla')
    this.siguiente(t)
  }

  turnoCpu(id, dificultad) {
    if (this.finalizada || id !== this.titular) return null
    const ahora = this.ctx.ahora()
    if (ahora >= this.hastaInactividad) return null
    if (!this.turnoCpuActual) {
      const [demora, acierto] = CPU[dificultad] ?? CPU.normal
      const valor = this.ctx.aleatorio() < acierto ? this.estrella : this.vecinas().find(casilla => casilla !== this.estrella)
      this.turnoCpuActual = { valor, cuando: ahora + demora + 300 * this.ctx.aleatorio(), enviado: false }
    }
    const turno = this.turnoCpuActual
    if (turno.enviado || ahora < turno.cuando) return null
    turno.enviado = true
    return { tipo: INPUT.COLOR, valor: turno.valor }
  }

  getHostState() {
    return { casilla: this.casilla, estrella: this.estrella, turno: this.ronda, totalTurnos: this.totalTurnos,
      titular: this.ctx.jugadores().find(({ id }) => id === this.titular)?.nombre, ultimo: this.ultimo,
      // La tele resalta las casillas a las que se puede pasar la patata.
      vecinas: this.vecinas() }
  }

  getPlayerState(id) {
    const esTurno = !this.finalizada && id === this.titular
    return { mando: esTurno
      ? { modo: MANDO.COLORES, etiquetas: COLORES, texto: '¡Tu turno! Elige una casilla vecina.',
        deshabilitados: [0, 1, 2, 3].filter(color => !this.vecinas().includes(color)) }
      : { modo: MANDO.ESPERA, texto: this.textoEspera() } }
  }

  // Quien espera ve de quién es el turno para no quedarse sin nada que mirar.
  textoEspera() {
    const titular = this.ctx.jugadores().find(({ id }) => id === this.titular)
    if (this.finalizada || !titular) return 'Sigue la patata en la tele.'
    return 'Ahora juega ' + titular.nombre + '. Sigue la patata en la tele y espera tu turno.'
  }
}
