import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { tiempoQueCuenta } from '../../ventaja.js'

const DURACION = 20000
const DESCANSO = 3000
const RONDAS = 5

export default class QueEsEsto extends JuegoBase {
  static elementosPorPartida = RONDAS

  init() {
    this.ronda = 0
    this.total = this.ctx.opciones.prueba ? 1 : this.constructor.elementosPorPartida
    this.terminado = false
    this.nuevaRonda(this.ctx.ahora())
  }

  nuevaRonda(ahora) {
    const nivel = this.ronda % 2 ? 'normal' : 'facil'
    const obtener = filtro => this.ctx.contenido?.elegir('elementos', 1, filtro)[0]
    const elemento = obtener({ nivel }) ?? obtener({})
    if (!elemento) return this.finalizar()
    this.ronda++
    this.elemento = elemento
    this.respuestas = new Map()
    this.planesCpu = new Map()
    this.inicio = ahora
    this.hasta = ahora + DURACION
    this.fase = 'jugando'
    this.visibles = 0
    this.ctx.contenido.mostrado('elementos', elemento.id)
    this.ctx.actualizar()
  }

  tick(ahora) {
    if (this.terminado) return
    if (this.fase === 'resultados') {
      if (ahora >= this.hasta) {
        if (this.ronda >= this.total) this.finalizar()
        else this.nuevaRonda(ahora)
      }
      return
    }
    if (ahora >= this.hasta) return this.cerrar(ahora)
    const visibles = Math.min(9, Math.floor((ahora - this.inicio) / 2000))
    if (visibles !== this.visibles) {
      this.visibles = visibles
      this.ctx.actualizar()
    }
  }

  onPlayerInput(id, input, t) {
    if (this.fase !== 'jugando' || !Number.isFinite(t) || t < this.inicio || t >= this.hasta ||
        input?.tipo !== INPUT.COLOR || !Number.isInteger(input.valor) || input.valor < 0 || input.valor > 3 ||
        this.respuestas.has(id) || !this.ctx.jugadores().some(j => j.id === id && j.conectado)) return
    const acierto = this.elemento.opciones[input.valor] === this.elemento.respuesta
    const puntos = acierto ? Math.max(20, 100 - Math.floor(tiempoQueCuenta(this.ctx, id, t - this.inicio) / 2000) * 10) : 0
    this.respuestas.set(id, { jugadorId: id, acierto, puntos })
    if (puntos) this.ctx.sumarPuntos(id, puntos, 'Respuesta acertada')
    if (this.ctx.jugadores().filter(j => j.conectado).every(j => this.respuestas.has(j.id))) this.cerrar(t)
    else this.ctx.actualizar()
  }

  turnoCpu(id, dificultad) {
    const jugador = this.ctx.jugadores().find(j => j.id === id && j.cpu && j.conectado)
    if (!jugador || this.fase !== 'jugando' || this.respuestas.has(id)) return null
    if (!this.planesCpu.has(id)) {
      const espera = dificultad === 'dificil' ? 5000 : dificultad === 'facil' ? 12000 : 8000
      const acierta = this.ctx.aleatorio() < (dificultad === 'dificil' ? 0.9 : dificultad === 'facil' ? 0.55 : 0.75)
      const correcta = this.elemento.opciones.indexOf(this.elemento.respuesta)
      this.planesCpu.set(id, { tiempo: this.inicio + espera, valor: acierta ? correcta : (correcta + 1) % 4 })
    }
    const plan = this.planesCpu.get(id)
    return this.ctx.ahora() >= plan.tiempo ? { tipo: INPUT.COLOR, valor: plan.valor } : null
  }

  cerrar(ahora) {
    if (this.fase !== 'jugando') return
    this.fase = 'resultados'
    this.hasta = ahora + DESCANSO
    if ([...this.respuestas.values()].some(respuesta => respuesta.acierto)) this.ctx.presentador?.('acierto-espectacular', {})
    this.ctx.actualizar()
  }

  finalizar() {
    if (this.terminado) return
    this.terminado = true
    this.ctx.terminar()
  }

  getHostState() {
    return { ronda: this.ronda, total: this.total, fase: this.fase, emoji: this.elemento?.emoji,
      svg: this.elemento?.svg, foto: this.elemento?.foto, credito: this.elemento?.credito, opciones: this.elemento?.opciones ?? [], visibles: this.visibles,
      respuesta: this.fase === 'resultados' ? this.elemento?.respuesta : null,
      resultados: this.fase === 'resultados' ? [...this.respuestas.values()] : [] }
  }

  getPlayerState(id) {
    if (this.fase !== 'jugando') return { mando: { modo: MANDO.ESPERA, texto: 'Mira la respuesta en la tele' } }
    return { mando: { modo: MANDO.COLORES, titulo: '¿Qué es esto?', texto: 'Elige una respuesta',
      etiquetas: this.elemento.opciones, hecho: this.respuestas.has(id) } }
  }
}
