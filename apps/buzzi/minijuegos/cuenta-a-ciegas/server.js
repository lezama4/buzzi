import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO, NIVEL } from '../../../../core/compartido/eventos.js'

const RONDAS = 3
const OBJETIVO_MIN = 5
const OBJETIVO_MAX = 15
const ANUNCIO_MS = 4000
const VISIBLE_MS = 2000 // El reloj de la tele se esconde a los dos segundos.
const MINIMO_MS = 1000 // Un toque nada más empezar es un despiste, no una respuesta.
const EXTRA_MS = 6000 // Quien se pase de largo aún puede pulsar un rato.
const RESULTADOS_MS = 8000
const ERROR_CERO_MS = 3000 // Fallar por tres segundos o más no puntúa.
const VENTAJA_NINO_MS = 150
const LATENCIA_MAX_MS = 400
const ERROR_CPU = { facil: 2400, normal: 1400, dificil: 600 }

// Tres tiempos distintos (en segundos) para las tres rondas.
export function crearObjetivos(aleatorio) {
  const libres = []
  for (let segundos = OBJETIVO_MIN; segundos <= OBJETIVO_MAX; segundos++) libres.push(segundos)
  const objetivos = []
  while (objetivos.length < RONDAS) {
    objetivos.push(...libres.splice(Math.floor(aleatorio() * libres.length), 1))
  }
  return objetivos
}

export default class CuentaACiegas extends JuegoBase {
  init() {
    const crear = () => crearObjetivos(this.ctx.aleatorio)
    // El recorrido guarda la firma del trío de tiempos: no se repite de una noche a otra.
    this.objetivos = this.ctx.recorrido?.(crear) ?? crear()
    this.ronda = 0
    this.totalRondas = this.ctx.opciones.prueba ? 1 : RONDAS
    this.multiplicador = this.ctx.opciones.rondaFinal ? 2 : 1
    this.finalizada = false
    this.iniciarRonda(this.ctx.ahora())
  }

  iniciarRonda(ahora) {
    this.ronda++
    this.objetivo = this.objetivos[this.ronda - 1]
    // La última ronda de una partida de verdad lleva distracciones en la tele.
    this.distracciones = this.totalRondas > 1 && this.ronda === this.totalRondas
    this.fase = 'anuncio'
    this.hasta = ahora + ANUNCIO_MS
    this.marcas = new Map()
    this.planes = new Map()
    this.resultados = []
  }

  tick(ahora) {
    if (this.finalizada) return
    if (this.fase === 'anuncio') {
      if (ahora < this.hasta) return
      // El tiempo cuenta desde que el servidor publica la salida.
      this.fase = 'cuenta'
      this.desde = ahora
      this.hasta = ahora + this.objetivo * 1000 + EXTRA_MS
    } else if (this.fase === 'cuenta') {
      let cambio = false
      for (const [id, marca] of this.planes) {
        if (this.marcas.has(id) || this.desde + marca > ahora) continue
        this.marcas.set(id, marca)
        cambio = true
      }
      if (this.todosListos() || ahora >= this.hasta) this.cerrarRonda(ahora)
      else if (!cambio) return
    } else {
      if (ahora < this.hasta) return
      if (this.ronda === this.totalRondas) {
        this.finalizada = true
        this.ctx.terminar()
        return
      }
      this.iniciarRonda(ahora)
    }
    this.ctx.actualizar()
  }

  onPlayerInput(id, input, t) {
    if (this.fase !== 'cuenta' || input?.tipo !== INPUT.PULSAR || !Number.isFinite(t) ||
        t < this.desde + MINIMO_MS || t >= this.hasta || this.marcas.has(id) ||
        !this.ctx.jugadores().some(jugador => jugador.id === id && jugador.conectado)) return
    // El toque tardó media ida y vuelta en llegar: se descuenta lo que mide la sala.
    const viaje = Math.min(LATENCIA_MAX_MS, this.ctx.latencia?.(id)?.media ?? 0) / 2
    this.marcas.set(id, t - this.desde - viaje)
    this.ctx.eventoHost('sonido', { nombre: 'pulsar' })
    if (this.todosListos()) this.cerrarRonda(this.ctx.ahora())
    this.ctx.actualizar()
  }

  // La CPU no pulsa: el servidor decide cuánto se equivoca según su dificultad.
  turnoCpu(id, dificultad) {
    if (this.fase !== 'cuenta' || this.planes.has(id) || !Object.hasOwn(ERROR_CPU, dificultad) ||
        !this.ctx.jugadores().some(jugador => jugador.id === id && jugador.cpu && jugador.conectado)) return null
    const despiste = (this.ctx.aleatorio() - this.ctx.aleatorio()) * ERROR_CPU[dificultad]
    this.planes.set(id, Math.max(MINIMO_MS, this.objetivo * 1000 + despiste))
    return null
  }

  todosListos() {
    return this.ctx.jugadores().every(({ id, conectado }) => !conectado || this.marcas.has(id))
  }

  cerrarRonda(ahora) {
    const meta = this.objetivo * 1000
    this.resultados = this.ctx.jugadores().map(({ id, nivel }) => {
      const marca = this.marcas.get(id)
      if (marca === undefined) return { jugadorId: id, segundos: null, error: Infinity, puntos: 0 }
      const error = Math.abs(marca - meta)
      const perdon = nivel === NIVEL.NINO ? VENTAJA_NINO_MS : 0
      const base = Math.round(100 * Math.max(0, 1 - Math.max(0, error - perdon) / ERROR_CERO_MS))
      this.ctx.sumarPuntos(id, base, 'Cuenta a ciegas')
      const puntos = this.ctx.opciones.prueba ? 0 : base * this.multiplicador
      return { jugadorId: id, segundos: Math.round(marca / 10) / 100, error, puntos }
    }).sort((a, b) => a.error - b.error)
    this.fase = 'resultados'
    this.hasta = ahora + RESULTADOS_MS
    const [mejor] = this.resultados
    if (mejor.puntos > 0 || mejor.error < ERROR_CERO_MS) this.ctx.eventoHost('sonido', { nombre: 'acierto' })
    if (mejor.error < 250) this.ctx.presentador?.('acierto-espectacular', { jugadorId: mejor.jugadorId })
    else if (mejor.error < 700) this.ctx.presentador?.('casi', { jugadorId: mejor.jugadorId })
  }

  getHostState() {
    const { ronda, totalRondas, fase, objetivo, distracciones } = this
    return {
      ronda, totalRondas, fase, objetivo, distracciones, visibleMs: VISIBLE_MS,
      // El error solo sirve para ordenar: la tele pinta los segundos de cada marca.
      resultados: this.resultados.map(({ jugadorId, segundos, puntos }) => ({ jugadorId, segundos, puntos })),
      jugadores: this.ctx.jugadores().map(({ id, nombre, avatar, color }) => ({
        id, nombre, avatar, color, listo: this.marcas.has(id),
      })),
    }
  }

  getPlayerState(id) {
    if (this.fase === 'anuncio') {
      return { mando: { modo: MANDO.ESPERA, texto: 'Prepárate para contar ' + this.objetivo + ' segundos' } }
    }
    if (this.fase === 'resultados') return { mando: { modo: MANDO.ESPERA, texto: 'Mira el reloj en la tele' } }
    if (this.marcas.has(id)) {
      const texto = '¡Apuntado! A ver qué tal…'
      return { mando: { modo: MANDO.ESPERA, texto, titulo: texto, hecho: true } }
    }
    return { mando: { modo: MANDO.PULSADOR, texto: 'Pulsa a los ' + this.objetivo + ' s' } }
  }
}
