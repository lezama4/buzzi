import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'

const DURACION = 20000
const DESCANSO = 4000
const RONDAS = 5

export default class QuienEsMasProbable extends JuegoBase {
  static elementosPorPartida = RONDAS

  init() {
    this.ronda = 0
    this.total = this.ctx.opciones.prueba ? 1 : RONDAS
    this.terminado = false
    this.nuevaRonda(this.ctx.ahora())
  }

  nuevaRonda(ahora) {
    const frase = this.ctx.contenido?.elegir('frases', 1)[0]
    if (!frase) return this.finalizar()
    this.ronda++
    this.frase = frase
    this.votos = new Map()
    this.fase = 'votando'
    this.inicio = ahora
    this.hasta = ahora + DURACION
    this.ctx.contenido.mostrado('frases', frase.id)
    this.ctx.actualizar()
  }

  tick(ahora) {
    if (this.terminado || ahora < this.hasta) return
    if (this.fase === 'votando') this.cerrar(ahora)
    else if (this.ronda >= this.total) this.finalizar()
    else this.nuevaRonda(ahora)
  }

  // Votan y se pueden votar todos los presentes; la CPU también (así 2 personas juegan con una CPU de tercera).
  participantes() {
    return this.ctx.jugadores().filter(j => j.conectado)
  }

  onPlayerInput(id, input, t) {
    const participantes = this.participantes()
    if (this.fase !== 'votando' || !Number.isFinite(t) || t < this.inicio || t >= this.hasta ||
        input?.tipo !== INPUT.VOTO || this.votos.has(id) || !participantes.some(j => j.id === id) ||
        !participantes.some(j => j.id === input.valor)) return
    this.votos.set(id, input.valor)
    if (participantes.every(j => this.votos.has(j.id))) this.cerrar(t)
    else this.ctx.actualizar()
  }

  // La CPU vota al azar entre quienes juegan, tras una pausa de 1 a 5 s como una persona.
  turnoCpu(id) {
    const ahora = this.ctx.ahora()
    if (this.fase !== 'votando' || this.votos.has(id) || ahora >= this.hasta) return null
    const cpu = this.ctx.jugadores().find(j => j.id === id && j.conectado && j.cpu)
    if (!cpu) return null
    this.esperaCpu ??= new Map()
    const clave = this.ronda + ':' + id
    if (!this.esperaCpu.has(clave)) this.esperaCpu.set(clave, this.inicio + 1000 + Math.floor(this.ctx.aleatorio() * 4000))
    if (ahora < this.esperaCpu.get(clave)) return null
    const candidatos = this.participantes()
    return { tipo: INPUT.VOTO, valor: candidatos[Math.floor(this.ctx.aleatorio() * candidatos.length)].id }
  }

  cerrar(ahora) {
    if (this.fase !== 'votando') return
    const cuentas = new Map()
    for (const id of this.votos.values()) cuentas.set(id, (cuentas.get(id) ?? 0) + 1)
    const maximo = Math.max(0, ...cuentas.values())
    const mayoria = new Set([...cuentas].filter(([, votos]) => votos === maximo).map(([id]) => id))
    for (const [id, voto] of this.votos) if (mayoria.has(voto)) this.ctx.sumarPuntos(id, 100, 'Coincidió con la mayoría')
    // La tele pinta nombre y avatar tal cual, sin buscarlos en los atriles.
    this.resultados = [...cuentas].map(([jugadorId, votos]) => {
      const jugador = this.ctx.jugadores().find(({ id }) => id === jugadorId)
      return { jugadorId, votos, nombre: jugador?.nombre ?? 'Jugador', avatar: jugador?.avatar ?? '', mayoria: mayoria.has(jugadorId) }
    }).sort((a, b) => b.votos - a.votos)
    this.fase = 'resultados'
    this.hasta = ahora + DESCANSO
    if (mayoria.size > 1) this.ctx.presentador?.('empate', {})
    this.ctx.actualizar()
  }

  finalizar() {
    if (this.terminado) return
    this.terminado = true
    this.ctx.terminar()
  }

  getHostState() {
    return { ronda: this.ronda, total: this.total, fase: this.fase, frase: this.frase?.texto,
      votados: this.votos.size, resultados: this.fase === 'resultados' ? this.resultados : [] }
  }

  getPlayerState(id) {
    if (this.fase !== 'votando') return { mando: { modo: MANDO.ESPERA, texto: 'Mira los votos en la tele. ¡Enseguida, otra pregunta!' } }
    const opciones = this.participantes()
      .map(j => ({ valor: j.id, etiqueta: j.nombre, avatar: j.avatar }))
    return { mando: { modo: MANDO.VOTAR, titulo: 'Vota en secreto', texto: '¿Quién es más probable que ' + this.frase?.texto,
      opciones, hecho: this.votos.has(id) } }
  }
}
