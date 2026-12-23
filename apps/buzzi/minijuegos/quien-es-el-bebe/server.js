import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { tiempoQueCuenta } from '../../ventaja.js'

const DURACION = 20000
const DESCANSO = 6000
const RONDAS = 3
// La foto empieza muy borrosa y se aclara en ocho pasos; al final se ve nítida unos segundos.
const PASOS = 8
const TIEMPO_NITIDA = 16000
const PUNTOS_ACIERTO = 50
const PUNTOS_RAPIDEZ = 100
const PUNTOS_DESPISTE = 40
// Cuánto acierta la CPU: no conoce a la familia, así que tantea con más o menos suerte.
const ACIERTO_CPU = { facil: .25, normal: .45, dificil: .65 }

export default class QuienEsElBebe extends JuegoBase {
  static elementosPorPartida = RONDAS

  init() {
    this.ronda = 0
    this.terminado = false
    this.fotos = this.elegirFotos(this.ctx.opciones.prueba ? 1 : RONDAS)
    this.total = this.fotos.length
    if (!this.total) return this.finalizar()
    this.nuevaRonda(this.ctx.ahora())
  }

  // Sin repetir hasta haberlas visto todas: cuando no quedan nuevas se empieza otra vuelta.
  elegirFotos(cantidad) {
    const contenido = this.ctx.contenido
    let fotos = contenido?.elegir('fotos', cantidad) ?? []
    if (fotos.length < cantidad && contenido?.reiniciar) {
      contenido.reiniciar('fotos')
      fotos = contenido.elegir('fotos', cantidad)
    }
    return fotos
  }

  nuevaRonda(ahora) {
    const foto = this.fotos[this.ronda]
    this.ronda++
    this.foto = foto
    // En la ronda de prueba no hay foto real: el «bebé» es uno de los que juegan, al azar.
    const jugadores = this.ctx.jugadores()
    this.opciones = foto.opciones ?? jugadores.map(({ id, nombre, avatar }) => ({ id, nombre, avatar }))
    this.respuesta = foto.perfilId ?? this.opciones[Math.floor(this.ctx.aleatorio() * this.opciones.length)].id
    this.votos = new Map()
    this.esperaCpu = new Map()
    this.fase = 'votando'
    this.inicio = ahora
    this.hasta = ahora + DURACION
    this.paso = 0
    this.ctx.contenido.mostrado('fotos', foto.id)
    this.ctx.actualizar()
  }

  tick(ahora) {
    if (this.terminado) return
    if (ahora >= this.hasta) {
      if (this.fase === 'votando') return this.cerrar()
      if (this.ronda >= this.total) return this.finalizar()
      return this.nuevaRonda(ahora)
    }
    if (this.fase !== 'votando') return
    const paso = Math.min(PASOS, Math.floor((ahora - this.inicio) / (TIEMPO_NITIDA / PASOS)))
    if (paso === this.paso) return
    this.paso = paso
    this.ctx.actualizar()
  }

  participantes() {
    return this.ctx.jugadores().filter(jugador => jugador.conectado)
  }

  onPlayerInput(id, input, t) {
    const participantes = this.participantes()
    if (this.fase !== 'votando' || !Number.isFinite(t) || t < this.inicio || t >= this.hasta ||
        input?.tipo !== INPUT.VOTO || this.votos.has(id) || !participantes.some(jugador => jugador.id === id) ||
        !this.opciones.some(opcion => opcion.id === input.valor)) return
    this.votos.set(id, { valor: input.valor, t })
    if (participantes.every(jugador => this.votos.has(jugador.id))) this.cerrar()
    else this.ctx.actualizar()
  }

  // La CPU vota tras una pausa de 3 a 12 s; acierta según su dificultad y, si no, elige a otro al azar.
  turnoCpu(id, dificultad) {
    const ahora = this.ctx.ahora()
    if (this.fase !== 'votando' || this.votos.has(id) || ahora >= this.hasta) return null
    if (!this.esperaCpu.has(id)) this.esperaCpu.set(id, this.inicio + 3000 + Math.floor(this.ctx.aleatorio() * 9000))
    if (ahora < this.esperaCpu.get(id)) return null
    if (this.ctx.aleatorio() < (ACIERTO_CPU[dificultad] ?? ACIERTO_CPU.normal)) return { tipo: INPUT.VOTO, valor: this.respuesta }
    const otros = this.opciones.filter(opcion => opcion.id !== this.respuesta)
    const elegido = otros[Math.floor(this.ctx.aleatorio() * otros.length)] ?? this.opciones[0]
    return { tipo: INPUT.VOTO, valor: elegido.id }
  }

  // El protagonista ya sabe la respuesta: su voto solo sirve para disimular y no puntúa.
  // A cambio gana puntos por cada rival que no le reconoce.
  cerrar() {
    if (this.fase !== 'votando') return
    const rivales = this.participantes().filter(jugador => jugador.id !== this.respuesta)
    this.aciertos = []
    for (const { id } of rivales) {
      const voto = this.votos.get(id)
      if (voto?.valor !== this.respuesta) continue
      const rapidez = 1 - tiempoQueCuenta(this.ctx, id, voto.t - this.inicio) / DURACION
      this.ctx.sumarPuntos(id, PUNTOS_ACIERTO + Math.round(PUNTOS_RAPIDEZ * rapidez), 'Reconoció al bebé')
      this.aciertos.push(id)
    }
    const despistados = rivales.length - this.aciertos.length
    const juegaProtagonista = this.participantes().some(jugador => jugador.id === this.respuesta)
    if (juegaProtagonista && despistados) {
      this.ctx.sumarPuntos(this.respuesta, PUNTOS_DESPISTE * despistados, 'Nadie le reconoció de bebé')
    }
    if (rivales.length && this.aciertos.length === rivales.length) {
      this.ctx.presentador?.('acierto-espectacular', { jugadorId: this.aciertos[0] })
    }
    this.fase = 'resultados'
    this.hasta = this.ctx.ahora() + DESCANSO
    this.ctx.actualizar()
  }

  finalizar() {
    if (this.terminado) return
    this.terminado = true
    this.ctx.terminar()
  }

  getHostState() {
    const resuelta = this.fase === 'resultados'
    const nombres = new Map(this.ctx.jugadores().map(({ id, nombre }) => [id, nombre]))
    return {
      ronda: this.ronda, total: this.total, fase: this.fase,
      // La tele (localhost) es la única que pide la foto; los mandos solo reciben nombres.
      foto: this.foto?.perfilId ? `/familia/${this.foto.id}.jpg` : null,
      emoji: this.foto?.emoji ?? '👶',
      nitidez: resuelta ? 1 : this.paso / PASOS,
      opciones: (this.opciones ?? []).map(({ id, nombre, avatar }) => ({ id, nombre, avatar })),
      votados: this.votos?.size ?? 0,
      respuesta: resuelta ? this.respuesta : null,
      aciertos: resuelta ? this.aciertos.map(id => nombres.get(id) ?? 'Jugador') : [],
    }
  }

  getPlayerState(id) {
    if (this.fase !== 'votando') {
      const acerto = this.aciertos?.includes(id)
      const texto = id === this.respuesta ? '¡Eras tú! Mira la tele.' : acerto ? '¡Has acertado!' : 'Mira la tele: ¡ahí está la respuesta!'
      return { mando: { modo: MANDO.ESPERA, texto } }
    }
    const protagonista = id === this.respuesta
    return { mando: {
      modo: MANDO.VOTAR,
      titulo: protagonista ? '¡Es tu foto! Disimula' : '¿Quién es el bebé?',
      texto: protagonista ? 'Vota a cualquiera para despistar: ganas puntos por cada uno que falle.' : 'Mira la tele y vota. ¡Cuanto antes, más puntos!',
      opciones: this.opciones.map(({ id: valor, nombre, avatar }) => ({ valor, etiqueta: nombre, avatar })),
      hecho: this.votos.has(id),
    } }
  }
}
