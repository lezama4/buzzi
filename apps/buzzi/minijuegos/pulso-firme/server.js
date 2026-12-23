import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { esAsistido, VENTAJA } from '../../ventaja.js'

const TRAMOS = 3
const PUNTOS_TRAMO = 10 // el cable tiene un punto de control por unidad de avance
// Cuánto puede subir o bajar el cable de un punto al siguiente en cada tramo: fácil, medio y difícil.
const SALTO_TRAMO = [0.2, 0.38, 0.55]
const ALTURA_MAXIMA = 0.8 // el cable se mueve entre -0.8 y 0.8; el aro, entre -1 y 1
export const HOLGURA = 0.2 // hueco entre el centro del aro y el cable antes de tocarlo
const AVANCE = 1 // unidades por segundo: el aro avanza solo
const VELOCIDAD_ARO = 1.1 // unidades por segundo arriba/abajo con la inclinación máxima (±15°)
const PASO_S = 0.05 // la física avanza en pasos fijos, aunque el tick sea de 100 ms
const ATURDIDO_MS = 1000 // tras tocar el cable el aro se queda quieto: pierde tiempo, pero nadie queda fuera
const INMUNE_MS = 600 // al volver, un momento sin chispazos para recolocarse
const PREPARACION_MS = 2000
const MARGEN_MS = 20000 // tiempo extra sobre el recorrido limpio antes de cortar la carrera
const RESULTADOS_MS = 5000
const VIBRACION_MS = 30
const PUNTOS_PUESTO = [100, 70, 50, 30, 20]
const PUNTOS_SIN_LLEGAR = 10
const PUNTOS_SIN_TOCAR = 20
// Ganancia con la que la CPU sigue el cable y temblor de su muñeca.
const CPU = { facil: [4.5, 1.25], normal: [5, 1.1], dificil: [8, 0.7] }

const recortar = (valor, minimo, maximo) => Math.min(maximo, Math.max(minimo, valor))
const redondear = valor => Math.round(valor * 100) / 100

// Cable nuevo: una altura por punto de control. Empieza plano y cada tramo se retuerce más.
export function generarCable(aleatorio, tramos = TRAMOS) {
  const puntos = [0, 0]
  for (let i = 2; i <= tramos * PUNTOS_TRAMO; i++) {
    const salto = SALTO_TRAMO[Math.min(Math.floor(i / PUNTOS_TRAMO), SALTO_TRAMO.length - 1)]
    // Siempre se mueve al menos medio salto para que no salgan rectas aburridas.
    const cambio = salto * (0.5 + 0.5 * aleatorio()) * (aleatorio() < 0.5 ? -1 : 1)
    const anterior = puntos[i - 1]
    // Si se saldría del tablero, la curva va hacia el otro lado.
    const siguiente = Math.abs(anterior + cambio) > ALTURA_MAXIMA ? anterior - cambio : anterior + cambio
    puntos.push(redondear(siguiente))
  }
  return { puntos }
}

// Altura del cable en x: curva suave (coseno) entre los dos puntos de control vecinos.
export function alturaCable(puntos, x) {
  const i = recortar(Math.floor(x), 0, puntos.length - 2)
  const mezcla = (1 - Math.cos(recortar(x - i, 0, 1) * Math.PI)) / 2
  return puntos[i] + (puntos[i + 1] - puntos[i]) * mezcla
}

export default class PulsoFirme extends JuegoBase {
  init() {
    const ahora = this.ctx.ahora()
    const tramos = this.ctx.opciones.prueba ? 1 : TRAMOS
    const crear = () => generarCable(this.ctx.aleatorio, tramos)
    this.cable = (this.ctx.recorrido?.(crear) ?? crear()).puntos
    this.largo = this.cable.length - 1
    this.multiplicador = this.ctx.opciones.rondaFinal ? 2 : 1
    this.inicio = ahora + PREPARACION_MS
    this.fin = this.inicio + (this.largo / AVANCE) * 1000 + MARGEN_MS
    this.fase = 'preparacion'
    this.ultimoTick = ahora
    this.llegados = 0
    this.resultados = []
    this.finalizada = false
    this.aros = new Map()
    for (const { id } of this.ctx.jugadores()) {
      this.aros.set(id, { asistido: esAsistido(this.ctx, id), x: 0, y: 0, iy: 0, toques: 0, aturdidoHasta: null, inmuneHasta: 0, puesto: 0, tiempo: null })
    }
  }

  onPlayerInput(jugadorId, input) {
    const aro = this.aros.get(jugadorId)
    if (!aro || this.finalizada || input?.tipo !== INPUT.MOVER || !Number.isFinite(input.y)) return
    aro.iy = recortar(input.y, -1, 1)
  }

  tick(ahora) {
    if (this.finalizada) return
    const dt = Math.min((ahora - this.ultimoTick) / 1000, 0.25)
    this.ultimoTick = ahora
    if (this.fase === 'preparacion' && ahora >= this.inicio) this.fase = 'jugando'
    if (this.fase === 'jugando') {
      const humanos = new Set(this.ctx.jugadores().filter(({ cpu }) => !cpu).map(({ id }) => id))
      for (const [id, aro] of this.aros) this.mover(id, aro, dt, ahora, humanos.has(id))
      const conectados = new Set(this.ctx.jugadores().filter(({ conectado }) => conectado).map(({ id }) => id))
      const todos = [...this.aros].every(([id, { puesto }]) => puesto > 0 || !conectados.has(id))
      if (todos || ahora >= this.fin) this.cerrar(ahora)
    } else if (this.fase === 'resultados' && ahora >= this.hasta) {
      this.finalizada = true
      this.ctx.terminar()
      return
    }
    this.ctx.actualizar()
  }

  mover(id, aro, dt, ahora, humano) {
    if (aro.puesto > 0) return
    if (aro.aturdidoHasta !== null) {
      if (ahora < aro.aturdidoHasta) return
      // Vuelve centrado en el cable y con un momento de respiro.
      aro.y = alturaCable(this.cable, aro.x)
      aro.aturdidoHasta = null
      aro.inmuneHasta = ahora + INMUNE_MS
    }
    for (let restante = dt; restante > 1e-9; restante -= PASO_S) {
      const paso = Math.min(PASO_S, restante)
      aro.x += AVANCE * paso
      aro.y = recortar(aro.y + aro.iy * VELOCIDAD_ARO * paso, -1, 1)
      if (aro.x >= this.largo) return this.llegar(id, aro, ahora)
      if (ahora >= aro.inmuneHasta && Math.abs(aro.y - alturaCable(this.cable, aro.x)) > HOLGURA * (aro.asistido ? VENTAJA.HOLGURA : 1)) {
        return this.tocar(id, aro, ahora, humano)
      }
    }
  }

  tocar(id, aro, ahora, humano) {
    aro.toques++
    aro.aturdidoHasta = ahora + ATURDIDO_MS * (aro.asistido ? VENTAJA.ATURDIDO : 1)
    this.ctx.eventoHost('sonido', { nombre: 'fallo' })
    // Vibración corta solo en el chispazo.
    if (humano) this.ctx.eventoJugador(id, 'vibrar', { ms: VIBRACION_MS })
  }

  llegar(id, aro, ahora) {
    aro.x = this.largo
    aro.puesto = ++this.llegados
    aro.tiempo = (ahora - this.inicio) / 1000
    this.ctx.eventoHost('sonido', { nombre: 'acierto' })
    this.ctx.eventoHost('atril', { jugadorId: id, efecto: 'saltar' })
    if (aro.puesto === 1) this.ctx.eventoHost('presentador', { animacion: 'celebrar' })
  }

  cerrar(ahora) {
    this.fase = 'resultados'
    this.hasta = ahora + RESULTADOS_MS
    this.resultados = this.nombres().map(({ jugadorId, ...resto }) => {
      const { x, toques, puesto, tiempo } = this.aros.get(jugadorId)
      const limpio = puesto > 0 && toques === 0
      const base = (puesto > 0 ? PUNTOS_PUESTO[puesto - 1] ?? PUNTOS_PUESTO.at(-1) : PUNTOS_SIN_LLEGAR) + (limpio ? PUNTOS_SIN_TOCAR : 0)
      this.ctx.sumarPuntos(jugadorId, base, puesto > 0 ? 'Llegó al final del cable' : 'Recorrió parte del cable')
      const puntos = this.ctx.opciones.prueba ? 0 : base * this.multiplicador
      return { jugadorId, ...resto, x, toques, puesto, limpio, tiempo: tiempo === null ? null : redondear(tiempo), puntos }
    // Primero quien llegó, por orden; después, quien más lejos se quedó.
    }).sort((a, b) => (a.puesto || 99) - (b.puesto || 99) || b.x - a.x)
  }

  nombres() {
    return this.ctx.jugadores().map(({ id, nombre, avatar, color }) => ({ jugadorId: id, nombre, avatar, color }))
  }

  // La CPU persigue la altura del cable un pelín por delante, con el temblor de su nivel.
  turnoCpu(id, dificultad) {
    const aro = this.aros.get(id)
    if (!aro || this.fase !== 'jugando' || aro.puesto > 0 || aro.aturdidoHasta !== null) return null
    const [ganancia, temblor] = CPU[dificultad] ?? CPU.normal
    const ruido = (this.ctx.aleatorio() * 2 - 1) * temblor
    const objetivo = alturaCable(this.cable, aro.x + 0.1)
    return { tipo: INPUT.MOVER, x: 0, y: redondear(recortar(ganancia * (objetivo - aro.y) + ruido, -1, 1)) }
  }

  getHostState() {
    const restante = this.fase === 'preparacion' ? Math.ceil((this.inicio - this.ultimoTick) / 1000)
      : Math.max(0, Math.ceil((this.fin - this.ultimoTick) / 1000))
    return {
      fase: this.fase,
      restante,
      cable: this.cable,
      puntosTramo: PUNTOS_TRAMO,
      holgura: HOLGURA,
      aros: this.nombres().map(({ jugadorId, ...resto }) => {
        const { x, y, toques, aturdidoHasta, puesto } = this.aros.get(jugadorId)
        return { jugadorId, ...resto, x: redondear(x), y: redondear(y), toques, chispa: aturdidoHasta !== null, puesto }
      }),
      resultados: this.resultados,
    }
  }

  getPlayerState(jugadorId) {
    const aro = this.aros.get(jugadorId)
    if (this.fase === 'resultados' || !aro) return { mando: { modo: MANDO.ESPERA, texto: 'Mira los resultados en la tele' } }
    if (aro.puesto > 0) {
      const texto = '¡Has llegado! Puesto ' + aro.puesto
      return { mando: { modo: MANDO.ESPERA, texto, titulo: texto, hecho: true } }
    }
    const texto = this.fase === 'preparacion' ? '¡Prepárate! El aro sale en un momento'
      : aro.aturdidoHasta !== null ? '¡Bzzz! Has tocado el cable' : 'Sube y baja el aro sin tocar el cable'
    return { mando: { modo: MANDO.INCLINAR, eje: 'mover', vertical: true, texto } }
  }
}
