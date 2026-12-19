import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'

const DURACION_MS = 30000
const DURACION_PRUEBA_MS = 12000
const PREPARACION_MS = 2000
const RESULTADOS_MS = 5000
const CAIDA_MS = 2000 // tras caerse, la bolita vuelve al centro: nadie queda fuera
const RADIO_CENTRO = 0.3 // dentro de este radio (el borde es 1) puntúa
const PASO_S = 0.05 // la física avanza en pasos fijos, aunque el tick sea de 100 ms
const FUERZA_INCLINACION = 3.2 // aceleración con la inclinación máxima (±15°)
const EMPUJE_BORDE = 0.7 // cuanto más lejos del centro, más empuja hacia fuera
const DERIVA = 0.9 // la bandeja "cojea" hacia un lado que cambia cada pocos segundos
const CAMBIO_DERIVA_MS = 2500
const ROZAMIENTO = 1.4
const PUNTOS_POR_SEGUNDO = 3
// Ganancias del control proporcional-derivativo de la CPU y su temblor.
const CPU = { facil: [0.9,0.45,0.9], normal: [1.1,0.55,0.8], dificil: [1.3,0.7,0.7] }

const recortar = (valor, minimo, maximo) => Math.min(maximo, Math.max(minimo, valor))
const redondear = valor => Math.round(valor * 100) / 100

export default class Equilibrio extends JuegoBase {
  init() {
    const ahora = this.ctx.ahora()
    this.multiplicador = this.ctx.opciones.rondaFinal ? 2 : 1
    this.duracion = this.ctx.opciones.prueba ? DURACION_PRUEBA_MS : DURACION_MS
    this.inicio = ahora + PREPARACION_MS
    this.fin = this.inicio + this.duracion
    this.fase = 'preparacion'
    this.ultimoTick = ahora
    this.resultados = []
    this.finalizada = false
    this.bandejas = new Map()
    for (const { id } of this.ctx.jugadores()) {
      this.bandejas.set(id, { x: 0, y: 0, vx: 0, vy: 0, ix: 0, iy: 0, dx: 0, dy: 0, cambioDeriva: 0, caidoHasta: null, segundos: 0 })
    }
  }

  nuevaDeriva(bandeja, ahora) {
    const angulo = this.ctx.aleatorio() * 2 * Math.PI
    const fuerza = DERIVA * (0.6 + 0.4 * this.ctx.aleatorio())
    bandeja.dx = Math.cos(angulo) * fuerza
    bandeja.dy = Math.sin(angulo) * fuerza
    bandeja.cambioDeriva = ahora + CAMBIO_DERIVA_MS
  }

  onPlayerInput(jugadorId, input) {
    const bandeja = this.bandejas.get(jugadorId)
    if (!bandeja || this.finalizada || input?.tipo !== INPUT.MOVER) return
    if (!Number.isFinite(input.x) || !Number.isFinite(input.y)) return
    bandeja.ix = recortar(input.x, -1, 1)
    bandeja.iy = recortar(input.y, -1, 1)
  }

  tick(ahora) {
    if (this.finalizada) return
    const dt = Math.min((ahora - this.ultimoTick) / 1000, 0.25)
    this.ultimoTick = ahora
    if (this.fase === 'preparacion' && ahora >= this.inicio) {
      this.fase = 'jugando'
      for (const bandeja of this.bandejas.values()) this.nuevaDeriva(bandeja, ahora)
    }
    if (this.fase === 'jugando') {
      for (const [id, bandeja] of this.bandejas) this.mover(id, bandeja, dt, ahora)
      if (ahora >= this.fin) this.cerrar(ahora)
    } else if (this.fase === 'resultados' && ahora >= this.hasta) {
      this.finalizada = true
      this.ctx.terminar()
      return
    }
    this.ctx.actualizar()
  }

  mover(id, bandeja, dt, ahora) {
    if (bandeja.caidoHasta !== null) {
      if (ahora < bandeja.caidoHasta) return
      Object.assign(bandeja, { x: 0, y: 0, vx: 0, vy: 0, caidoHasta: null })
      this.nuevaDeriva(bandeja, ahora)
    }
    if (ahora >= bandeja.cambioDeriva) this.nuevaDeriva(bandeja, ahora)
    for (let restante = dt; restante > 1e-9; restante -= PASO_S) {
      const paso = Math.min(PASO_S, restante)
      bandeja.vx += (bandeja.dx + EMPUJE_BORDE * bandeja.x + FUERZA_INCLINACION * bandeja.ix - ROZAMIENTO * bandeja.vx) * paso
      bandeja.vy += (bandeja.dy + EMPUJE_BORDE * bandeja.y + FUERZA_INCLINACION * bandeja.iy - ROZAMIENTO * bandeja.vy) * paso
      bandeja.x += bandeja.vx * paso
      bandeja.y += bandeja.vy * paso
      const distancia = Math.hypot(bandeja.x, bandeja.y)
      if (distancia >= 1) {
        // Se cae por el borde: se queda pegada al borde y vuelve al centro pasados 2 s.
        bandeja.x /= distancia
        bandeja.y /= distancia
        bandeja.caidoHasta = ahora + CAIDA_MS
        this.ctx.eventoHost('sonido', { nombre: 'fallo' })
        return
      }
      if (distancia < RADIO_CENTRO) bandeja.segundos += paso
    }
  }

  cerrar(ahora) {
    this.fase = 'resultados'
    this.hasta = ahora + RESULTADOS_MS
    this.resultados = this.nombres().map(({ jugadorId, ...resto }) => {
      const segundos = this.bandejas.get(jugadorId).segundos
      const base = Math.round(segundos * PUNTOS_POR_SEGUNDO)
      this.ctx.sumarPuntos(jugadorId, base, 'Bolita en el centro')
      return { jugadorId, ...resto, segundos: redondear(segundos), puntos: this.ctx.opciones.prueba ? 0 : base * this.multiplicador }
    }).sort((a, b) => b.segundos - a.segundos)
    const [ganador] = this.resultados
    if (ganador?.segundos > 0) {
      this.ctx.eventoHost('sonido', { nombre: 'acierto' })
      this.ctx.eventoHost('atril', { jugadorId: ganador.jugadorId, efecto: 'saltar' })
      this.ctx.eventoHost('presentador', { animacion: 'celebrar' })
    }
  }

  nombres() {
    return this.ctx.jugadores().map(({ id, nombre, avatar, color }) => ({ jugadorId: id, nombre, avatar, color }))
  }

  // La CPU corrige con la posición y la velocidad de su bolita, con algo de temblor.
  turnoCpu(id, dificultad) {
    const bandeja = this.bandejas.get(id)
    if (!bandeja || this.fase !== 'jugando' || bandeja.caidoHasta !== null) return null
    const [kPosicion, kVelocidad, temblor] = CPU[dificultad] ?? CPU.normal
    const ruido = () => (this.ctx.aleatorio() * 2 - 1) * temblor
    return {
      tipo: INPUT.MOVER,
      x: recortar(-(kPosicion * bandeja.x + kVelocidad * bandeja.vx) + ruido(), -1, 1),
      y: recortar(-(kPosicion * bandeja.y + kVelocidad * bandeja.vy) + ruido(), -1, 1),
    }
  }

  getHostState() {
    const restante = this.fase === 'preparacion' ? Math.ceil((this.inicio - this.ultimoTick) / 1000)
      : Math.max(0, Math.ceil((this.fin - this.ultimoTick) / 1000))
    return {
      fase: this.fase,
      restante,
      bandejas: this.nombres().map(({ jugadorId, ...resto }) => {
        const { x, y, caidoHasta, segundos } = this.bandejas.get(jugadorId)
        return { jugadorId, ...resto, x: redondear(x), y: redondear(y), caido: caidoHasta !== null, segundos: redondear(segundos) }
      }),
      resultados: this.resultados,
    }
  }

  getPlayerState(jugadorId) {
    const bandeja = this.bandejas.get(jugadorId)
    if (this.fase === 'resultados' || !bandeja) return { mando: { modo: MANDO.ESPERA, texto: 'Mira los resultados en la tele' } }
    const texto = this.fase === 'preparacion' ? '¡Prepárate! Empieza en un momento'
      : bandeja.caidoHasta !== null ? '¡Plaf! La bolita vuelve al centro' : 'Mantén la bolita en el centro'
    return { mando: { modo: MANDO.INCLINAR, eje: 'mover', texto } }
  }
}
