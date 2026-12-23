import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'

const DURACION = 20000
const DESCANSO = 6000
// Una ronda sin respuesta del protagonista no tiene nada que enseñar: se pasa rápido.
const DESCANSO_ANULADA = 3500
// Puntos de quien acierta y del protagonista por cada amigo que le acierta.
export const PUNTOS_ACIERTO = 100
export const PUNTOS_PROTAGONISTA = 50

// Cuántas veces es protagonista cada uno: con pocos jugadores, varias; con muchos, una.
export function vueltasPara(numJugadores) {
  if (numJugadores <= 2) return 3
  if (numJugadores === 3) return 2
  return 1
}

// Orden de protagonistas: todos por turnos, repetido las vueltas que toquen.
export function ordenProtagonistas(ids, vueltas, aleatorio) {
  const orden = []
  let anterior = null
  for (let vuelta = 0; vuelta < vueltas; vuelta++) {
    const mezcla = [...ids]
    for (let i = mezcla.length - 1; i > 0; i--) {
      const j = Math.floor(aleatorio() * (i + 1))
      ;[mezcla[i], mezcla[j]] = [mezcla[j], mezcla[i]]
    }
    // Evita que el último de una vuelta repita como primero de la siguiente.
    if (mezcla.length > 1 && mezcla[0] === anterior) mezcla.push(mezcla.shift())
    orden.push(...mezcla)
    anterior = mezcla.at(-1)
  }
  return orden
}

export default class QueHaContestado extends JuegoBase {
  static elementosPorPartida = 6

  init() {
    this.terminado = false
    this.ronda = 0
    const ids = this.ctx.jugadores().filter(j => j.cpu || j.conectado).map(j => j.id)
    const orden = ordenProtagonistas(ids, vueltasPara(ids.length), () => this.ctx.aleatorio())
    this.orden = this.ctx.opciones.prueba ? orden.slice(0, 1) : orden
    this.total = this.orden.length
    this.nuevaRonda(this.ctx.ahora())
  }

  nuevaRonda(ahora) {
    const pregunta = this.ctx.contenido?.elegir('preguntas', 1)[0]
    if (!pregunta || !this.orden.length) return this.finalizar()
    // Un protagonista que se ha ido no puede contestar: su turno pasa al siguiente de la lista.
    while (this.ronda < this.total && !this.presente(this.orden[this.ronda])) this.ronda++
    if (this.ronda >= this.total) return this.finalizar()
    this.protagonistaId = this.orden[this.ronda]
    this.ronda++
    this.pregunta = pregunta
    this.respuestas = new Map()
    this.planesCpu = new Map()
    this.resultados = []
    this.respuestaReal = null
    this.anulada = false
    this.fase = 'jugando'
    this.inicio = ahora
    this.hasta = ahora + DURACION
    this.ctx.contenido.mostrado('preguntas', pregunta.id)
    this.ctx.actualizar()
  }

  // Quienes responden esta ronda: todos los que están conectados y las CPU.
  participantes() {
    return this.ctx.jugadores().filter(j => j.cpu || j.conectado)
  }

  presente(id) {
    return this.participantes().some(j => j.id === id)
  }

  tick(ahora) {
    if (this.terminado || ahora < this.hasta) return
    if (this.fase === 'jugando') this.revelar(ahora)
    else if (this.ronda >= this.total) this.finalizar()
    else this.nuevaRonda(ahora)
  }

  onPlayerInput(id, input, t) {
    if (this.fase !== 'jugando' || !Number.isFinite(t) || t < this.inicio || t >= this.hasta ||
        input?.tipo !== INPUT.COLOR || !Number.isInteger(input.valor) || input.valor < 0 || input.valor > 3 ||
        this.respuestas.has(id) || !this.participantes().some(j => j.id === id)) return
    this.respuestas.set(id, input.valor)
    if (this.participantes().every(j => this.respuestas.has(j.id))) this.revelar(t)
    else this.ctx.actualizar()
  }

  // La CPU elige al azar entre las cuatro opciones, sea protagonista o adivinadora.
  turnoCpu(id, dificultad) {
    const jugador = this.ctx.jugadores().find(j => j.id === id && j.cpu)
    if (!jugador || this.fase !== 'jugando' || this.respuestas.has(id)) return null
    if (!this.planesCpu.has(id)) {
      const espera = 2000 + Math.floor(this.ctx.aleatorio() * 6000)
      const valor = Math.min(3, Math.floor(this.ctx.aleatorio() * 4))
      this.planesCpu.set(id, { tiempo: this.inicio + espera, valor })
    }
    const plan = this.planesCpu.get(id)
    return this.ctx.ahora() >= plan.tiempo ? { tipo: INPUT.COLOR, valor: plan.valor } : null
  }

  revelar(ahora) {
    if (this.fase !== 'jugando') return
    // Sin la respuesta del protagonista (se desconectó o se le acabó el tiempo) no hay nada que
    // adivinar. Inventarla al azar repartía puntos por pura suerte: la ronda se anula y nadie puntúa.
    if (!this.respuestas.has(this.protagonistaId)) return this.anular(ahora)
    this.respuestaReal = this.respuestas.get(this.protagonistaId)
    const adivinadores = this.participantes().filter(j => j.id !== this.protagonistaId)
    this.resultados = adivinadores.map(({ id, nombre, avatar }) => {
      const eleccion = this.respuestas.has(id) ? this.respuestas.get(id) : null
      return { jugadorId: id, nombre, avatar, eleccion, acierto: eleccion === this.respuestaReal }
    })
    const aciertos = this.resultados.filter(r => r.acierto)
    for (const { jugadorId } of aciertos) this.ctx.sumarPuntos(jugadorId, PUNTOS_ACIERTO, 'Adivinó la respuesta')
    if (aciertos.length) this.ctx.sumarPuntos(this.protagonistaId, PUNTOS_PROTAGONISTA * aciertos.length, 'Le acertaron')
    this.presentarResultado(aciertos.length)
    this.fase = 'revelacion'
    this.hasta = ahora + DESCANSO
    this.ctx.actualizar()
  }

  anular(ahora) {
    this.anulada = true
    this.resultados = []
    this.fase = 'revelacion'
    this.hasta = ahora + DESCANSO_ANULADA
    this.ctx.actualizar()
  }

  presentarResultado(aciertos) {
    if (!this.resultados.length) return
    if (aciertos === this.resultados.length) {
      this.ctx.presentador?.('acierto-espectacular', { jugadorId: this.protagonistaId })
    } else if (aciertos === 0) {
      this.ctx.presentador?.('fallo-tonto', {})
    }
  }

  finalizar() {
    if (this.terminado) return
    this.terminado = true
    this.ctx.terminar()
  }

  getHostState() {
    const protagonista = this.ctx.jugadores().find(j => j.id === this.protagonistaId)
    const revelando = this.fase === 'revelacion'
    return {
      ronda: this.ronda, total: this.total, fase: this.fase,
      pregunta: this.pregunta?.pregunta, opciones: this.pregunta?.opciones ?? [],
      protagonista: { id: this.protagonistaId, nombre: protagonista?.nombre ?? 'Jugador', avatar: protagonista?.avatar ?? '' },
      // Solo se dice quién ha contestado, nunca qué, hasta la revelación.
      listos: this.participantes().filter(j => this.respuestas?.has(j.id)).map(j => j.id),
      respuesta: revelando ? this.respuestaReal : null,
      resultados: revelando ? this.resultados : [],
      anulada: revelando && this.anulada,
    }
  }

  getPlayerState(id) {
    if (this.fase !== 'jugando') {
      const texto = this.anulada ? 'Faltó la respuesta: ronda sin puntos' : 'Mira la respuesta en la tele'
      return { mando: { modo: MANDO.ESPERA, texto } }
    }
    const protagonista = this.ctx.jugadores().find(j => j.id === this.protagonistaId)
    const esProtagonista = id === this.protagonistaId
    const titulo = esProtagonista ? 'Tu respuesta, en secreto' : `¿Qué ha contestado ${protagonista?.nombre ?? 'el protagonista'}?`
    const texto = esProtagonista ? `Contesta por ti: ${this.pregunta?.pregunta}` : `Adivina: ${this.pregunta?.pregunta}`
    return { mando: { modo: MANDO.COLORES, titulo, texto, etiquetas: this.pregunta?.opciones ?? [], hecho: this.respuestas.has(id) } }
  }
}
