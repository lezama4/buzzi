import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { tiempoQueCuenta, VENTAJA } from '../../ventaja.js'

const COLORES = ['Azul', 'Naranja', 'Verde', 'Amarillo']
const VENTANA_MS = 3200
const PAUSA_MS = 1000
const CPU = { facil: [900, 0.3], normal: [620, 0.15], dificil: [380, 0.04] }

export default class Cazador extends JuegoBase {
  init() {
    this.ronda = 0
    this.totalRondas = this.ctx.opciones.prueba ? 1 : 5
    this.objetivo = null
    this.orden = [0, 1, 2, 3]
    this.preparar(this.ctx.ahora())
  }

  preparar(ahora) {
    this.ronda++
    this.fase = 'espera'
    this.hasta = ahora + 650 + Math.floor(this.ctx.aleatorio() * 500)
    this.respuestas = new Map()
    this.turnosCpu = new Map()
  }

  tick(ahora) {
    if (this.fase === 'espera' && ahora >= this.hasta) {
      // Cambia de casilla para que no se pueda acertar con el botón anterior por inercia.
      const posibles = [0, 1, 2, 3].filter(color => color !== this.objetivo)
      this.objetivo = posibles[Math.floor(this.ctx.aleatorio() * posibles.length)]
      this.orden = this.ordenNuevo()
      this.fase = 'luz'
      this.desde = ahora
      this.hasta = ahora + VENTANA_MS
    } else if (this.fase === 'luz' && (ahora >= this.hasta || this.todosRespondieron())) {
      this.fase = 'marcas'
      this.hasta = ahora + PAUSA_MS
    } else if (this.fase === 'marcas' && ahora >= this.hasta) {
      if (this.ronda === this.totalRondas) {
        this.fase = 'fin'
        this.ctx.terminar()
        return
      }
      this.preparar(ahora)
    } else return
    this.ctx.actualizar()
  }

  // Los botones del móvil cambian de sitio en cada luz: una permutación nunca igual a la anterior.
  ordenNuevo() {
    const orden = [0, 1, 2, 3]
    for (let i = orden.length - 1; i > 0; i--) {
      const j = Math.floor(this.ctx.aleatorio() * (i + 1))
      ;[orden[i], orden[j]] = [orden[j], orden[i]]
    }
    // Si sale igual que la anterior, se gira una posición (así nunca se repite ni se atasca).
    if (orden.every((valor, i) => valor === this.orden[i])) orden.push(orden.shift())
    return orden
  }

  todosRespondieron() {
    return this.ctx.jugadores().every(({ id, conectado }) => !conectado || this.respuestas.has(id))
  }

  onPlayerInput(id, input, t) {
    if (this.fase !== 'luz' || input?.tipo !== INPUT.COLOR || !Number.isInteger(input.valor) ||
        input.valor < 0 || input.valor >= COLORES.length || this.respuestas.has(id) ||
        !Number.isFinite(t) || t < this.desde || t >= this.hasta) return
    const jugador = this.ctx.jugadores().find(jugador => jugador.id === id && jugador.conectado)
    if (!jugador) return
    const acierto = input.valor === this.objetivo
    const reaccion = tiempoQueCuenta(this.ctx, id, t - this.desde, VENTAJA.LUZ_MS)
    const puntos = acierto ? 40 + Math.floor(60 * (VENTANA_MS - reaccion) / VENTANA_MS) : 0
    this.respuestas.set(id, { nombre: jugador.nombre, acierto, puntos })
    if (acierto) this.ctx.sumarPuntos(id, puntos, 'Luz atrapada')
    this.ctx.actualizar()
  }

  turnoCpu(id, dificultad) {
    if (this.fase !== 'luz' || this.respuestas.has(id)) return null
    const ahora = this.ctx.ahora()
    if (ahora >= this.hasta) return null
    let turno = this.turnosCpu.get(id)
    if (!turno) {
      const [demora, error] = CPU[dificultad] ?? CPU.normal
      const valor = this.ctx.aleatorio() < error ? (this.objetivo + 1) % COLORES.length : this.objetivo
      turno = { valor, cuando: ahora + demora + 200 * this.ctx.aleatorio(), enviado: false }
      this.turnosCpu.set(id, turno)
    }
    if (turno.enviado || ahora < turno.cuando) return null
    turno.enviado = true
    return { tipo: INPUT.COLOR, valor: turno.valor }
  }

  getHostState() {
    return { fase: this.fase, ronda: this.ronda, totalRondas: this.totalRondas,
      objetivo: this.fase === 'espera' ? null : this.objetivo,
      resultados: this.fase === 'marcas' ? [...this.respuestas.values()] : [] }
  }

  getPlayerState(id) {
    return { mando: this.fase === 'luz'
      ? { modo: MANDO.COLORES, etiquetas: COLORES, orden: this.orden, texto: '¡Atrapa la luz!', hecho: this.respuestas.has(id) }
      : { modo: MANDO.ESPERA, texto: 'Espera a que aparezca la próxima luz.' } }
  }
}
