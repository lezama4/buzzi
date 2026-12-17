import { ACCION, FASE, INPUT, MANDO } from '../../core/compartido/eventos.js'
import JuegoBase from '../../core/compartido/JuegoBase.js'
import { normalizarAccion } from '../../core/entrada/acciones.js'
import { acumularTrazos } from '../../core/entrada/dibujo.js'
import { repartirEquipos } from './equipos.js'

const CORTINILLA_MS = 2500
const RULETA_MS = 6000
const DIBUJO_EQUIPOS = 'pictionary-equipos'
const modoDeJuego = cantidad => cantidad === 1 ? 'reto' : cantidad === 2 ? 'duelo' : 'normal'

export default class Partida extends JuegoBase {
  constructor(ctx) {
    super(ctx)
    const {
      sala, registro, partidaRapida = [], ahora = () => performance.now(), aleatorio,
      notificar = () => {}, eventoHost = () => {}, eventoJugador = () => {},
    } = ctx
    Object.assign(this, { sala, registro, partidaRapida, ahora, aleatorio, notificar, eventoHost, eventoJugador })
    this.secuencia = []
    this.indice = -1
    this.jugados = new Set()
    this.entendidos = new Set()
    this.puntosAntes = new Map()
    this.ronda = null
  }

  init() {
    this.empezar(this.ctx.opciones)
  }

  end() {
    this.cerrarRonda()
  }

  resultados() {
    return this.getHostState().marcador
  }

  get fase() { return this.sala.fase }
  get actual() { return this.secuencia[this.indice] }
  get final() { return this.indice === this.secuencia.length - 1 }
  get corta() { return !this.explicacionLarga && this.yaJugado }

  jugadores() {
    return this.sala.jugadores.map(jugador => ({ ...jugador }))
  }

  get cooperativo() {
    return this.actual?.meta.id === DIBUJO_EQUIPOS && this.numJugadores === 2
  }

  get equiposActuales() {
    if (this.cooperativo) return []
    return this.porEquipos || this.actual?.meta.id === DIBUJO_EQUIPOS ? this.equipos ?? [] : []
  }

  clasificacionEquipos() {
    const grupos = this.cooperativo
      ? [{ id: 'pareja', nombre: 'En pareja', miembros: this.sala.jugadores.map(j => j.id) }]
      : this.equiposActuales
    const tabla = grupos.map(equipo => {
      const miembros = this.sala.jugadores.filter(j => equipo.miembros.includes(j.id))
      // En un grupo de cinco nadie gana por tener una persona más.
      const suma = miembros.reduce((total, j) => total + j.puntos, 0)
      const inicio = this.porEquipos && !this.cooperativo
        ? 0 : miembros.reduce((total, j) => total + this.puntosAntes.get(j.id), 0)
      return { ...equipo, media: (suma - inicio) / miembros.length }
    })
    if (tabla.length === 2) {
      tabla[0].lider = tabla[0].media > tabla[1].media
      tabla[1].lider = tabla[1].media > tabla[0].media
    }
    return tabla
  }

  getHostState() {
    // El getter puede cerrar la ronda; compón la instantánea después de llamarlo.
    const ronda = this.ronda
    let estado = ronda && this.llamarJuego('getHostState', () => ronda.juego.getHostState())
    if (estado?.dibujo !== undefined) estado = { ...estado, dibujo: acumularTrazos(estado.dibujo) }
    const marcador = [FASE.MARCADOR, FASE.PODIO].includes(this.fase)
      ? this.sala.jugadores.map(({ id, puntos }) => ({
        jugadorId: id, puntos, puntosAntes: this.puntosAntes.get(id) ?? puntos,
      })).sort((a, b) => b.puntos - a.puntos)
      : []
    return {
      fase: this.fase, marcador,
      juego: this.actual ? {
        id: this.actual.meta.id, meta: this.actual.meta, numero: this.indice + 1,
        sorteo: this.sorteo, cooperativo: this.cooperativo, equipos: this.clasificacionEquipos(),
        total: this.secuencia.length, rondaFinal: this.final,
        prueba: this.ronda?.prueba ?? false, yaJugado: this.corta,
        entendidos: [...this.entendidos], estado: this.ronda === ronda ? estado ?? {} : {},
      } : null,
    }
  }

  getPlayerState(jugadorId) {
    const yo = this.sala.jugadores.find(jugador => jugador.id === jugadorId)
    if (!yo) return null
    const { meta } = this.actual ?? {}
    const ronda = this.ronda
    const estadoJuego = ronda && this.llamarJuego('getPlayerState', () => ronda.juego.getPlayerState(jugadorId))
    const { mando = { modo: MANDO.ESPERA }, ...estado } = (this.ronda === ronda ? estadoJuego : null) ?? {}
    const equipo = this.equiposActuales.find(e => e.miembros.includes(jugadorId))
    if (this.sorteo && equipo) {
      const pares = this.sala.jugadores.filter(j => j.id !== jugadorId && equipo.miembros.includes(j.id))
      mando.titulo = (equipo.id === 'sol' ? '☀ ' : '☾ ') + equipo.nombre
      mando.texto = pares.length ? 'Juegas con ' + pares.map(j => j.nombre).join(' y ') : '¡Representas a tu equipo!'
    }
    return {
      yo: { ...yo }, fase: this.fase, estado,
      juego: meta ? {
        id: meta.id, nombre: meta.nombre, numero: this.indice + 1, mandoPropio: this.actual.mandoPropio,
        equipo: equipo?.nombre,
        cooperativo: this.cooperativo, sorteo: this.sorteo,
        total: this.secuencia.length, prueba: this.ronda?.prueba ?? false,
      } : null,
      mando: this.fase === FASE.EXPLICACION ? {
        modo: MANDO.ENTENDIDO, texto: meta.frase_mando, icono: meta.icono,
        hecho: this.entendidos.has(jugadorId),
      } : mando,
    }
  }

  accion(accion, datos) {
    // La tele y el anfitrión comparten estas transiciones; fuera de fase no hacen nada.
    if (accion === ACCION.EMPEZAR && this.fase === FASE.SALA) return this.empezar(datos)

    if (accion === ACCION.TERMINAR && ![FASE.SALA, FASE.PODIO].includes(this.fase)) {
      const prueba = this.ronda?.prueba
      if (!this.cerrarRonda()) return this.salirRonda(prueba)
      this.entendidos.clear()
      return this.cambiarFase(FASE.PODIO)
    }

    if (accion === ACCION.SIGUIENTE) {
      if (this.fase === FASE.CORTINILLA) return this.explicar()
      if (this.fase === FASE.MARCADOR) {
        return this.final ? this.cambiarFase(FASE.PODIO) : this.cortinilla()
      }
    }

    if (accion === ACCION.SALTAR) {
      if (this.fase === FASE.EXPLICACION) return this.jugar()
      if (this.fase === FASE.JUGANDO) return this.terminarRonda()
    }

    if (accion === ACCION.RONDA_PRUEBA && this.fase === FASE.EXPLICACION) return this.jugar(true)

    if (accion === ACCION.REPETIR_EXPLICACION && this.fase === FASE.EXPLICACION) {
      const repiteLarga = !this.corta
      this.explicacionLarga = true
      this.explicar()
      // Si la explicación ya era larga, la instantánea no basta para reiniciar voz y demo.
      if (repiteLarga) this.eventoHost(ACCION.REPETIR_EXPLICACION, {})
    }
  }

  static admiteCpu(registro, partidaRapida, cantidad, datos, numCpu = 1) {
    return this.elegirMinijuegos(registro, partidaRapida, cantidad, datos, numCpu).length > 0
  }

  static elegirMinijuegos(registro, partidaRapida, cantidad, datos, numCpu = 0) {
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 5) return []
    const ids = datos?.modo === 'rapida' ? partidaRapida
      : datos?.modo === 'manual' && Array.isArray(datos.juegos) ? datos.juegos : []
    return ids.map(id => registro.get(id)).filter(disponible => {
      if (!disponible || (numCpu && disponible.meta.admite_cpu !== true)) return false
      if (datos.porEquipos && (cantidad < 2 || !disponible.meta.admite_equipos)) return false
      if (cantidad - numCpu < (disponible.meta.humanos_min ?? 1)) return false
      const { id, jugadores_min, jugadores_max } = disponible.meta
      // Semáforo ya funciona en modo reto sin CPU ni cambios en el minijuego.
      const minimo = id === 'semaforo' ? 1 : jugadores_min
      return cantidad >= minimo && cantidad <= jugadores_max
    })
  }

  static planificar(registro, partidaRapida, cantidad, datos, numCpu, contenido) {
    const compatibles = this.elegirMinijuegos(registro, partidaRapida, cantidad, datos, numCpu)
    const avisos = []
    const juegos = compatibles.filter(({ meta, Clase }) => {
      if (meta.usa_contenido === false) return true
      const restante = contenido?.restanteMinijuego?.(meta.id) ?? (meta.usa_contenido ? 0 : null)
      if (restante === null || restante >= 2 * (Clase?.elementosPorPartida ?? 1)) return true
      avisos.push({ id: meta.id, nombre: meta.nombre, restante })
      return restante > 0
    })
    const agotados = avisos.filter(({ restante }) => restante === 0)
    // La rápida puede omitir agotados; una selección explícita no se cambia a escondidas.
    const error = agotados.length && (datos?.modo === 'manual' || !juegos.length)
      ? 'Sin contenido nuevo: ' + agotados.map(({ nombre }) => nombre).join(', ') + '. Elige otro minijuego.'
      : null
    return { modo: modoDeJuego(cantidad), juegos: error ? [] : juegos, avisos, error }
  }

  empezar(datos) {
    const conectados = this.sala.jugadores.filter(({ conectado }) => conectado)
    const numCpu = conectados.filter(j => j.cpu).length
    const plan = Partida.planificar(this.registro, this.partidaRapida, conectados.length, datos, numCpu, this.ctx.contenido)
    if (!plan.juegos.length) return
    this.secuencia = plan.juegos
    this.modo = plan.modo
    this.numJugadores = conectados.length
    this.porEquipos = datos.porEquipos === true
    this.equipos = null
    this.cortinilla()
  }

  cambiarFase(fase) {
    this.sala.fase = fase
    if (fase === FASE.PODIO && this.ctx.terminar) return this.ctx.terminar(this.resultados())
    this.notificar()
  }

  cortinilla() {
    this.indice++
    // Un único sorteo por partida: ni reconectar ni repetir la explicación cambia el reparto.
    const necesitaEquipos = this.porEquipos || this.actual.meta.id === DIBUJO_EQUIPOS
    this.sorteo = necesitaEquipos && !this.cooperativo && !this.equipos
    if (this.sorteo) this.equipos = repartirEquipos(this.jugadores(), this.aleatorio)
    this.yaJugado = this.jugados.has(this.actual.meta.id)
    this.explicacionLarga = false
    // El marcador anima la diferencia respecto al comienzo de la ronda.
    this.puntosAntes = new Map(this.sala.jugadores.map(jugador => [jugador.id, jugador.puntos]))
    this.hastaCortinilla = this.ahora() + (this.sorteo ? RULETA_MS : CORTINILLA_MS)
    this.cambiarFase(FASE.CORTINILLA)
    this.eventoHost('sonido', { nombre: 'fanfarria' })
  }

  explicar() {
    this.sorteo = false
    this.entendidos.clear()
    this.cambiarFase(FASE.EXPLICACION)
  }

  entendido(jugadorId) {
    if (this.fase !== FASE.EXPLICACION || this.entendidos.has(jugadorId) ||
      !this.sala.jugadores.some(jugador => jugador.id === jugadorId && jugador.conectado && !jugador.cpu)) return
    this.entendidos.add(jugadorId)
    this.cambioJugadores()
  }

  cambioJugadores() {
    // Una desconexión también puede desbloquear la explicación.
    if (this.fase === FASE.EXPLICACION) {
      const conectados = this.sala.jugadores.filter(({ conectado, cpu }) => conectado && !cpu)
      if (conectados.length && conectados.every(jugador => this.entendidos.has(jugador.id))) return this.jugar()
    }
    this.notificar()
  }

  jugar(prueba = false) {
    const { meta, Clase } = this.actual
    const ronda = { prueba }
    const rondaFinal = this.final
    // El ctx solo puede modificar la partida entre la construcción y el cierre.
    const vigente = () => this.ronda === ronda && ronda.juego
    const ctx = {
      id: meta.id, meta, opciones: {
        prueba, rondaFinal, modo: this.modo, numJugadores: this.numJugadores,
        equipos: this.equiposActuales, cooperativo: this.cooperativo,
      },
      jugadores: () => this.jugadores(),
      contenido: this.ctx.contenido?.paraMinijuego(meta.id, prueba),
      sumarPuntos: (jugadorId, puntos, _motivo) => {
        if (!vigente() || prueba || !Number.isFinite(puntos)) return
        const jugador = this.sala.jugadores.find(jugador => jugador.id === jugadorId)
        if (jugador) jugador.puntos += puntos * (rondaFinal ? 2 : 1)
      },
      ahora: this.ahora,
      latencia: this.ctx.latencia,
      aleatorio: this.aleatorio,
      actualizar: () => { if (vigente()) this.notificar() },
      eventoHost: (tipo, datos) => { if (vigente()) this.eventoHost(tipo, datos) },
      eventoJugador: (id, tipo, datos) => { if (vigente()) this.eventoJugador(id, tipo, datos) },
      presentador: (tipo, opciones) => { if (vigente()) this.ctx.presentador?.(tipo, opciones) },
      terminar: () => { if (vigente()) this.terminarRonda() },
    }
    this.ronda = ronda
    this.entendidos.clear()
    this.sala.fase = FASE.JUGANDO
    ronda.juego = this.llamarJuego('constructor', () => new Clase(ctx))
    if (!vigente()) return
    this.llamarJuego('init', () => ronda.juego.init())
    if (vigente()) this.notificar()
  }

  llamarJuego(metodo, llamar) {
    const ronda = this.ronda
    try {
      return llamar()
    } catch (error) {
      console.error(`Falló el minijuego ${this.actual.meta.id} en ${metodo}.`, error)
      if (ronda && this.ronda === ronda) this.terminarRonda()
    }
  }

  cerrarRonda() {
    const ronda = this.ronda
    // Invalida el ctx antes de end() para impedir un cierre recursivo.
    this.ronda = null
    if (!ronda?.juego) return true
    return this.llamarJuego('end', () => {
      ronda.juego.end()
      return true
    })
  }

  terminarRonda() {
    const { prueba } = this.ronda
    this.cerrarRonda()
    this.salirRonda(prueba)
  }

  salirRonda(prueba) {
    if (prueba) return this.explicar()
    this.jugados.add(this.actual.meta.id)
    this.cambiarFase(FASE.MARCADOR)
  }

  tick(ahora = this.ahora()) {
    if (this.fase === FASE.CORTINILLA && ahora >= this.hastaCortinilla) return this.explicar()
    if (this.ronda) this.llamarJuego('tick', () => this.ronda.juego.tick(ahora))
  }

  turnoCpu(jugadorId, dificultad) {
    const ronda = this.ronda
    if (this.fase !== FASE.JUGANDO || !ronda?.juego || this.actual.meta.admite_cpu !== true) return null
    return this.llamarJuego('turnoCpu', () => ronda.juego.turnoCpu?.(jugadorId, dificultad))
  }

  onPlayerInput(jugadorId, input, t = this.ahora()) {
    const ronda = this.ronda
    if (!ronda || !this.sala.jugadores.some(jugador => jugador.id === jugadorId && jugador.conectado)) return
    const { juego } = ronda
    const limpio = normalizarAccion(input)
    if (!limpio) return
    if (limpio.tipo === INPUT.TEXTO) {
      const limite = this.llamarJuego('getPlayerState', () => juego.getPlayerState(jugadorId))?.mando?.maxLength
      if (this.ronda !== ronda) return
      const maxLength = Number.isSafeInteger(limite) && limite >= 0 ? limite : 60
      limpio.valor = limpio.valor.slice(0, maxLength)
    }
    this.llamarJuego('onPlayerInput', () => juego.onPlayerInput(jugadorId, limpio, t))
  }

  trazos(jugadorId, trazos, t) {
    const ronda = this.ronda
    if (this.fase !== FASE.JUGANDO || !ronda?.juego) return
    this.llamarJuego('trazos', () => ronda.juego.trazos?.(jugadorId, trazos, t))
  }
}
