import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'

const COLORES = ['Azul', 'Naranja', 'Verde', 'Amarillo']
const PLATAFORMAS = [0, 1, 2, 3]
const ELEGIR_MS = 7000
const TRAMPA_MS = 6000
const GIRO_MS = 1500
const CAIDA_MS = 3000
const HUNDIR = 'hundir'
// Con solo dos participantes una caída acabaría la partida: cada uno tiene dos vidas.
const VIDAS_DUELO = 2

export default class IslaQueSeHunde extends JuegoBase {
  init() {
    const total = this.ctx.jugadores().length
    const vidas = total === 2 ? VIDAS_DUELO : 1
    this.jugadores = this.ctx.jugadores().map(({ id, nombre, avatar, color }) => ({
      id, nombre, avatar, color, plataforma: null, fantasma: false, vidas, vidasMax: vidas,
    }))
    this.ronda = 0
    this.terminada = false
    this.iniciarRonda(this.ctx.ahora())
  }

  iniciarRonda(ahora) {
    this.ronda++
    this.elecciones = new Map()
    this.objetivo = null
    this.caida = null
    this.eliminadoId = null
    this.autorTrampaId = null
    for (const jugador of this.jugadores) jugador.plataforma = null
    this.cambiarFase('elegir', ahora, ELEGIR_MS)
  }

  cambiarFase(fase, ahora, duracion) {
    this.fase = fase
    this.desde = ahora
    this.hasta = ahora + duracion
    this.segundos = Math.ceil(duracion / 1000)
    this.turnosCpu = new Map()
    this.ctx.actualizar()
  }

  vivos() {
    return this.jugadores.filter(jugador => !jugador.fantasma)
  }

  // Fantasma, o herido en el duelo: quien ya ha caído una vez puede activar la trampa.
  puedeSabotear(jugador) {
    return jugador.fantasma || jugador.vidas < jugador.vidasMax
  }

  elegir(lista) {
    return lista[Math.floor(this.ctx.aleatorio() * lista.length)]
  }

  iniciarTrampa(ahora) {
    const vivos = this.vivos()
    for (const jugador of vivos) {
      if (jugador.plataforma !== null) continue
      jugador.plataforma = this.elegir(PLATAFORMAS)
      this.elecciones.set(jugador.id, ahora)
    }

    this.ocupadas = PLATAFORMAS.filter(plataforma => vivos.some(jugador => jugador.plataforma === plataforma))
    this.inicioObjetivos = Math.floor(this.ctx.aleatorio() * this.ocupadas.length)
    this.objetivo = this.ocupadas[this.inicioObjetivos]
    const duracion = this.ronda === 1 ? GIRO_MS : TRAMPA_MS
    this.cambiarFase('trampa', ahora, duracion)
  }

  hundir(ahora, autorTrampaId = null) {
    const candidatos = this.vivos().filter(jugador => jugador.plataforma === this.objetivo)
    const ultimo = Math.max(...candidatos.map(({ id }) => this.elecciones.get(id)))
    const empatados = candidatos.filter(({ id }) => this.elecciones.get(id) === ultimo)
    // Los empates de reloj (también al autoasignar) no dependen del orden de los mandos.
    const caido = empatados.length === 1 ? empatados[0] : this.elegir(empatados)
    caido.vidas--
    caido.fantasma = caido.vidas <= 0
    this.caida = this.objetivo
    this.eliminadoId = caido.id
    this.autorTrampaId = autorTrampaId
    const siguen = this.vivos().filter(jugador => jugador !== caido)
    if (!this.ctx.opciones.prueba) {
      for (const { id } of siguen) this.ctx.sumarPuntos(id, 20, 'Sobrevivió a la caída')
      if (caido.fantasma && siguen.length === 1) this.ctx.sumarPuntos(siguen[0].id, 60, 'Último en pie')
      if (autorTrampaId) this.ctx.sumarPuntos(autorTrampaId, 5, 'Activó la trampa')
    }
    this.cambiarFase('caida', ahora, CAIDA_MS)
  }

  tick(ahora) {
    if (this.terminada) return
    if (ahora >= this.hasta) {
      if (this.fase === 'elegir') this.iniciarTrampa(ahora)
      else if (this.fase === 'trampa') this.hundir(ahora)
      else if (this.ctx.opciones.prueba || this.vivos().length <= 1) {
        this.terminada = true
        this.ctx.terminar()
      } else this.iniciarRonda(ahora)
      return
    }

    const segundos = Math.ceil((this.hasta - ahora) / 1000)
    const giro = Math.floor((ahora - this.desde) / GIRO_MS)
    const objetivo = this.fase === 'trampa'
      ? this.ocupadas[(this.inicioObjetivos + giro) % this.ocupadas.length]
      : this.objetivo
    if (segundos === this.segundos && objetivo === this.objetivo) return
    this.segundos = segundos
    this.objetivo = objetivo
    this.ctx.actualizar()
  }

  aTiempo(t) {
    return !this.terminada && Number.isFinite(t) && t >= this.desde && t < this.hasta
  }

  onPlayerInput(id, input, t) {
    if (!this.aTiempo(t) || !this.ctx.jugadores().some(jugador => jugador.id === id && jugador.conectado)) return
    const jugador = this.jugadores.find(jugador => jugador.id === id)
    if (!jugador) return

    if (this.fase === 'elegir' && !jugador.fantasma && jugador.plataforma === null &&
        input?.tipo === INPUT.COLOR && PLATAFORMAS.includes(input.valor)) {
      jugador.plataforma = input.valor
      this.elecciones.set(id, t)
      this.ctx.actualizar()
    } else if (this.fase === 'trampa' && this.puedeSabotear(jugador) &&
        input?.tipo === INPUT.SABOTAJE && input.valor === HUNDIR) {
      // Solo vale hundir el objetivo que ya se ve en la tele.
      this.hundir(t, id)
    }
  }

  turnoCpu(id) {
    const ahora = this.ctx.ahora()
    if (!this.aTiempo(ahora) ||
        !this.ctx.jugadores().some(jugador => jugador.id === id && jugador.conectado && jugador.cpu)) return null
    const jugador = this.jugadores.find(jugador => jugador.id === id)
    if (!jugador) return null
    const elige = this.fase === 'elegir' && !jugador.fantasma && jugador.plataforma === null
    const sabotea = this.fase === 'trampa' && this.puedeSabotear(jugador)
    if (!elige && !sabotea) return null
    let turno = this.turnosCpu.get(id)
    if (!turno) {
      turno = { cuando: this.desde + 900 + Math.floor(this.ctx.aleatorio() * 4200), enviado: false }
      this.turnosCpu.set(id, turno)
    }
    if (turno.enviado || ahora < turno.cuando) return null
    turno.enviado = true
    // La CPU elige sin mirar dónde se colocaron las otras personas.
    return elige ? { tipo: INPUT.COLOR, valor: this.elegir(PLATAFORMAS) } : { tipo: INPUT.SABOTAJE, valor: HUNDIR }
  }

  getHostState() {
    return {
      fase: this.fase, ronda: this.ronda, segundos: this.segundos,
      // `trampa`: quién puede hundir la plataforma iluminada (fantasmas y, en el duelo, heridos).
      jugadores: this.jugadores.map(jugador => ({ ...jugador, trampa: this.puedeSabotear(jugador) })),
      objetivo: this.objetivo, caida: this.caida, eliminadoId: this.eliminadoId, autorTrampaId: this.autorTrampaId,
    }
  }

  textoElegir(jugador) {
    if (jugador.vidasMax === 1) return 'Elige una plataforma.'
    return `Elige una plataforma. Te ${jugador.vidas === 1 ? 'queda 1 vida' : 'quedan ' + jugador.vidas + ' vidas'}.`
  }

  getPlayerState(id) {
    const jugador = this.jugadores.find(jugador => jugador.id === id)
    if (!jugador) return { mando: { modo: MANDO.ESPERA, texto: 'Mira la isla en la tele.' } }
    if (this.fase === 'caida' && id === this.autorTrampaId) {
      const color = this.caida === 3 ? 'amarilla' : COLORES[this.caida].toLowerCase()
      return { mando: { modo: MANDO.ESPERA, titulo: 'Trampa activada', texto: '¡Has hundido la plataforma ' + color + '!' } }
    }
    if (this.fase === 'caida' && this.vivos().length === 1) {
      const texto = jugador.fantasma ? 'Ya queda un único superviviente. Mira la tele.' : '¡Eres el último en pie!'
      return { mando: { modo: MANDO.ESPERA, texto } }
    }
    if (this.fase === 'caida' && this.ctx.opciones.prueba) {
      return { mando: { modo: MANDO.ESPERA, texto: 'Fin de la ronda de ensayo. Mira la tele.' } }
    }
    const herido = !jugador.fantasma && this.puedeSabotear(jugador)
    if (herido && this.fase === 'trampa') return { mando: {
      modo: MANDO.FANTASMA, titulo: 'Estás herido',
      texto: 'Mira la plataforma iluminada y pulsa para hundirla.',
      sabotajes: [{ valor: HUNDIR, etiqueta: 'Activar trampa' }],
    } }
    if (jugador.fantasma) {
      if (this.fase === 'trampa') return { mando: {
        modo: MANDO.FANTASMA, titulo: 'Eres fantasma',
        texto: 'Mira la plataforma iluminada y pulsa para hundirla.',
        sabotajes: [{ valor: HUNDIR, etiqueta: 'Activar trampa' }],
      } }
      return { mando: {
        modo: MANDO.ESPERA, titulo: 'Eres fantasma',
        texto: 'Espera a la trampa. Podrás hundir la plataforma iluminada con un botón.',
      } }
    }
    if (this.fase === 'elegir') return { mando: {
      modo: MANDO.COLORES, texto: this.textoElegir(jugador), etiquetas: COLORES, hecho: jugador.plataforma !== null,
    } }
    if (this.fase === 'trampa' && this.ronda === 1) {
      return { mando: { modo: MANDO.ESPERA, texto: 'Esta vez toca a suertes: mira qué plataforma se ilumina.' } }
    }
    return { mando: { modo: MANDO.ESPERA, texto: 'Mira la isla en la tele.' } }
  }
}
