import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { tiempoQueCuenta } from '../../ventaja.js'

const ESCUCHA_MS = 14000
const RESPUESTA_MS = 3200
const repeticionEn = ms => Math.min(2, Math.floor(ms / 4500))

export default class QueSuena extends JuegoBase {
  static elementosPorPartida = 5

  init() {
    this.ronda = 0
    this.total = this.ctx.opciones.prueba ? 1 : QueSuena.elementosPorPartida
    this.siguiente(this.ctx.ahora())
  }

  siguiente(ahora) {
    const [sonido] = this.ctx.contenido.elegir('sonidos', 1)
    if (!sonido) return this.ctx.terminar()
    this.ronda++
    this.sonido = sonido
    this.opciones = [...sonido.opciones]
    for (let i = this.opciones.length - 1; i > 0; i--) {
      const j = Math.floor(this.ctx.aleatorio() * (i + 1))
      ;[this.opciones[i], this.opciones[j]] = [this.opciones[j], this.opciones[i]]
    }
    this.inicio = ahora
    this.hasta = ahora + ESCUCHA_MS
    this.repeticion = 0
    this.revelado = false
    this.respuestas = new Set()
    this.planes = new Map()
    this.ctx.contenido.mostrado('sonidos', sonido.id)
    this.ctx.actualizar()
  }

  tick(ahora) {
    if (ahora >= this.hasta) {
      if (!this.revelado) return this.revelar(ahora)
      if (this.ronda === this.total) return this.ctx.terminar()
      return this.siguiente(ahora)
    }
    const repeticion = repeticionEn(ahora - this.inicio)
    if (!this.revelado && repeticion !== this.repeticion) {
      this.repeticion = repeticion
      this.ctx.actualizar()
    }
  }

  revelar(ahora) {
    this.revelado = true
    this.hasta = ahora + RESPUESTA_MS
    this.ctx.actualizar()
  }

  onPlayerInput(id, input, t) {
    if (this.revelado || !Number.isFinite(t) || t < this.inicio || t >= this.hasta ||
        input?.tipo !== INPUT.COLOR || !Number.isInteger(input.valor) || input.valor < 0 || input.valor > 3 ||
        this.respuestas.has(id)) return
    const activos = this.ctx.jugadores().filter(j => j.conectado)
    if (!activos.some(j => j.id === id)) return
    this.respuestas.add(id)
    if (this.opciones[input.valor] === this.sonido.respuesta) {
      this.ctx.sumarPuntos(id, 100 - 20 * repeticionEn(tiempoQueCuenta(this.ctx, id, t - this.inicio)), 'Sonido reconocido')
    }
    if (activos.every(j => this.respuestas.has(j.id))) this.revelar(t)
    else this.ctx.actualizar()
  }

  turnoCpu(id, dificultad) {
    if (this.revelado || this.respuestas.has(id)) return null
    if (!this.planes.has(id)) {
      const nivel = dificultad === 'dificil' ? 2 : dificultad === 'normal' ? 1 : 0
      const correcta = this.opciones.indexOf(this.sonido.respuesta)
      const acierto = this.ctx.aleatorio() < 0.5 + 0.2 * nivel
      this.planes.set(id, { demora: 9500 - 3000 * nivel, valor: acierto ? correcta : (correcta + 1) % 4 })
    }
    const plan = this.planes.get(id)
    return this.ctx.ahora() - this.inicio >= plan.demora ? { tipo: INPUT.COLOR, valor: plan.valor } : null
  }

  getHostState() {
    return {
      ronda: this.ronda, total: this.total, sonido: this.sonido.id, audio: this.sonido.audio, credito: this.sonido.credito, repeticion: this.repeticion,
      opciones: this.opciones, pista: this.sonido.pista,
      respuesta: this.revelado ? this.sonido.respuesta : null,
    }
  }

  getPlayerState(id) {
    if (this.revelado) return { mando: { modo: MANDO.ESPERA, texto: '¡Mira la solución en la tele!' } }
    return { mando: {
      modo: MANDO.COLORES, titulo: 'Escucha la tele', etiquetas: this.opciones,
      texto: this.repeticion ? this.sonido.pista : '¿Qué reconoces?', hecho: this.respuestas.has(id),
    } }
  }
}
