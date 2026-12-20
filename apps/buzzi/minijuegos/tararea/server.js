import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'

const COLECCION = 'canciones'
const MAX_RONDAS = 4
const MAX_SEGUNDOS = 8
const SIN_MICRO = 'sin-micro'
// 22 s para adivinar + 6 s de revelación: quien tararea mira menos de 30 s seguidos.
const TIEMPOS = { tararear: 26000, adivinar: 22000, revelar: 6000, saltado: 3500 }
const ACIERTO = 100
const BONO_TARAREO = 50

function mezclar(lista, azar) {
  const copia = [...lista]
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1))
    const anterior = copia[i]
    copia[i] = copia[j]
    copia[j] = anterior
  }
  return copia
}

export default class Tararea extends JuegoBase {
  static elementosPorPartida = MAX_RONDAS

  init() {
    const jugadores = this.ctx.jugadores()
    this.participantes = new Map(jugadores.map(jugador => [jugador.id, jugador]))
    // Solo las personas tararean: la CPU no tiene micro y se limita a adivinar.
    this.humanos = jugadores.filter(({ cpu }) => !cpu).map(({ id }) => id)
    this.total = this.ctx.opciones.prueba ? 1 : Math.min(this.humanos.length, MAX_RONDAS)
    this.ronda = 0
    this.terminado = false
    this.turnosCpu = new Map()
    if (!this.humanos.length) return this.finalizar()
    this.nuevoTurno(this.ctx.ahora())
  }

  nuevoTurno(ahora) {
    const banco = this.ctx.contenido
    const cancion = banco?.elegir(COLECCION, 1)[0]
    if (!cancion) return this.finalizar()
    this.ctx.audio?.limpiar()
    this.ronda++
    this.cancion = cancion
    this.tarareadorId = this.humanos[(this.ronda - 1) % this.humanos.length]
    this.clip = null
    this.respuestas = new Map()
    this.resultados = []
    this.turnosCpu.clear()
    // Las canciones salen en el orden del banco sin repetirse; las cuatro opciones se barajan.
    this.opciones = mezclar([cancion.titulo, ...cancion.falsas.slice(0, 3)], this.ctx.aleatorio)
    if (!this.ctx.opciones.prueba) banco.mostrado(COLECCION, cancion.id)
    this.cambiarFase('tararear', ahora)
  }

  cambiarFase(fase, ahora) {
    this.fase = fase
    this.desde = ahora
    this.hasta = ahora + TIEMPOS[fase]
    this.segundos = TIEMPOS[fase] / 1000
    this.ctx.actualizar()
  }

  finalizar() {
    if (this.terminado) return
    this.terminado = true
    this.ctx.terminar()
  }

  end() {
    this.ctx.audio?.limpiar()
  }

  adivinadores() {
    return this.ctx.jugadores().filter(({ id, conectado, cpu }) =>
      id !== this.tarareadorId && this.participantes.has(id) && (cpu || conectado))
  }

  tarareadorActivo() {
    return this.ctx.jugadores().some(({ id, conectado }) => id === this.tarareadorId && conectado)
  }

  // Si nadie tararea no hay canción que adivinar: el turno se salta con humor.
  saltar(ahora) {
    this.ctx.presentador?.('sin-micro', { jugadorId: this.tarareadorId })
    this.cambiarFase('saltado', ahora)
  }

  siguienteTurno(ahora) {
    if (this.ronda >= this.total) return this.finalizar()
    this.nuevoTurno(ahora)
  }

  tick(ahora) {
    if (this.terminado) return
    if (this.fase === 'tararear' && !this.tarareadorActivo()) return this.saltar(ahora)
    if (ahora >= this.hasta) {
      if (this.fase === 'tararear') return this.saltar(ahora)
      if (this.fase === 'adivinar') return this.revelar(ahora)
      return this.siguienteTurno(ahora)
    }
    const segundos = Math.ceil((this.hasta - ahora) / 1000)
    if (segundos === this.segundos) return
    this.segundos = segundos
    this.ctx.actualizar()
  }

  // ---- Audio: solo el protagonista, solo mientras graba ----
  aceptaAudio(id) {
    return !this.terminado && this.fase === 'tararear' && id === this.tarareadorId && !this.clip
  }

  onAudio(id, clip) {
    if (!this.aceptaAudio(id)) return
    this.clip = clip
    this.empezarAdivinar(this.ctx.ahora())
  }

  empezarAdivinar(ahora) {
    this.cambiarFase('adivinar', ahora)
  }

  onPlayerInput(id, input, t) {
    if (this.terminado) return
    if (this.fase === 'tararear' && id === this.tarareadorId && input?.tipo === INPUT.VOTO && input.valor === SIN_MICRO) {
      return this.saltar(t)
    }
    if (this.fase !== 'adivinar' || input?.tipo !== INPUT.COLOR || this.respuestas.has(id)) return
    if (!this.adivinadores().some(jugador => jugador.id === id)) return
    if (!Number.isInteger(input.valor) || input.valor < 0 || input.valor >= this.opciones.length) return
    this.respuestas.set(id, input.valor)
    if (this.adivinadores().every(jugador => this.respuestas.has(jugador.id))) return this.revelar(t)
    this.ctx.actualizar()
  }

  revelar(ahora) {
    const correcta = this.opciones.indexOf(this.cancion.titulo)
    let aciertos = 0
    this.resultados = this.adivinadores().map(({ id }) => {
      const eleccion = this.respuestas.get(id)
      const acierto = eleccion === correcta
      if (acierto) {
        aciertos++
        this.ctx.sumarPuntos(id, ACIERTO, 'Canción acertada')
      }
      return { id, eleccion: eleccion ?? null, acierto }
    })
    if (aciertos) this.ctx.sumarPuntos(this.tarareadorId, BONO_TARAREO * aciertos, 'Tarareo reconocido')
    if (aciertos === this.resultados.length && aciertos) this.ctx.presentador?.('acierto-espectacular', { jugadorId: this.tarareadorId })
    else if (!aciertos) this.ctx.presentador?.('fallo-tonto', { jugadorId: this.tarareadorId })
    this.cambiarFase('revelar', ahora)
  }

  turnoCpu(id) {
    const ahora = this.ctx.ahora()
    if (this.terminado || this.fase !== 'adivinar' || this.respuestas.has(id)) return null
    if (!this.adivinadores().some(jugador => jugador.id === id && jugador.cpu)) return null
    if (!this.turnosCpu.has(id)) this.turnosCpu.set(id, this.desde + 3000 + 6000 * this.ctx.aleatorio())
    if (ahora < this.turnosCpu.get(id)) return null
    // La CPU no oye nada: adivina al azar.
    return { tipo: INPUT.COLOR, valor: Math.floor(this.ctx.aleatorio() * this.opciones.length) }
  }

  nombreDe(id) {
    return this.participantes.get(id)?.nombre ?? 'Alguien'
  }

  getHostState() {
    if (!this.cancion) return {}
    const revelar = this.fase === 'revelar'
    return {
      fase: this.fase, ronda: this.ronda, total: this.total, segundos: this.segundos,
      tarareadorId: this.tarareadorId, maxSegundos: MAX_SEGUNDOS,
      participantes: [...this.participantes.values()].map(({ id, nombre, avatar }) => ({
        id, nombre, avatar, listo: this.respuestas.has(id),
      })),
      audio: this.clip && ['adivinar', 'revelar'].includes(this.fase) ? '/api/audio/' + this.clip.id : null,
      ...(['adivinar', 'revelar'].includes(this.fase) ? { opciones: [...this.opciones] } : {}),
      ...(revelar ? { respuesta: this.cancion.titulo, resultados: this.resultados.map(r => ({ ...r })) } : {}),
    }
  }

  getPlayerState(id) {
    const espera = texto => ({ mando: { modo: MANDO.ESPERA, texto } })
    if (!this.cancion || !this.participantes.has(id)) return espera('Mira la tele.')
    const tarareador = id === this.tarareadorId
    const nombre = this.nombreDe(this.tarareadorId)
    switch (this.fase) {
      case 'tararear':
        if (!tarareador) return espera(nombre + ' va a tararear una canción. ¡Prepara las orejas!')
        return { mando: {
          modo: MANDO.GRABAR, titulo: 'Tararea: ' + this.cancion.titulo,
          texto: 'Sin letra: solo «la la la». ¡Que no la adivinen enseguida!',
          maxSegundos: MAX_SEGUNDOS, clave: 'tararea-' + this.ronda, sinMicro: SIN_MICRO, hecho: Boolean(this.clip),
        } }
      case 'adivinar':
        if (tarareador) return espera('Tu tarareo suena en la tele. ¡No digas nada!')
        return { mando: {
          modo: MANDO.COLORES, titulo: '¿Qué canción es?', texto: 'Escucha la tele y elige.',
          etiquetas: [...this.opciones], hecho: this.respuestas.has(id),
        } }
      case 'saltado':
        return espera('Este turno se salta. ¡Sin micro no hay concierto!')
      default: {
        const mio = this.resultados.find(resultado => resultado.id === id)
        if (tarareador) return espera('Era «' + this.cancion.titulo + '».')
        return espera((mio?.acierto ? '¡Acertaste! ' : 'No era esa. ') + 'Era «' + this.cancion.titulo + '».')
      }
    }
  }
}
