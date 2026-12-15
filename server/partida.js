import { readFileSync } from 'node:fs'
import { ACCION, FASE, MANDO } from '../shared/eventos.js'

const contenidoCache = new Map()
const CORTINILLA_MS = 2500

function contenido(id, nombre) {
  if (!/^[\w-]+$/.test(nombre)) throw new Error('Nombre de contenido no válido.')
  const ruta = new URL(`../data/${id}/${nombre}.json`, import.meta.url)
  if (!contenidoCache.has(ruta.href)) {
    contenidoCache.set(ruta.href, JSON.parse(readFileSync(ruta, 'utf8')))
  }
  return contenidoCache.get(ruta.href)
}

export class Partida {
  constructor({
    sala, registro, partidaRapida = [], ahora = Date.now, aleatorio = Math.random,
    notificar = () => {}, eventoHost = () => {}, eventoJugador = () => {},
  }) {
    Object.assign(this, { sala, registro, partidaRapida, ahora, aleatorio, notificar, eventoHost, eventoJugador })
    this.secuencia = []
    this.indice = -1
    this.jugados = new Set()
    this.entendidos = new Set()
    this.puntosAntes = new Map()
    this.ronda = null
  }

  get fase() { return this.sala.fase }
  get actual() { return this.secuencia[this.indice] }
  get final() { return this.indice === this.secuencia.length - 1 }
  get corta() { return !this.explicacionLarga && this.yaJugado }

  jugadores() {
    return this.sala.jugadores.map(jugador => ({ ...jugador }))
  }

  estadoHost() {
    const { codigo, urls, ips, ipElegida, nombreJuego, anfitrionId } = this.sala
    const marcador = [FASE.MARCADOR, FASE.PODIO].includes(this.fase)
      ? this.sala.jugadores.map(({ id, puntos }) => ({
        jugadorId: id, puntos, puntosAntes: this.puntosAntes.get(id) ?? puntos,
      })).sort((a, b) => b.puntos - a.puntos)
      : []
    return {
      sala: codigo, urls, ips, ipElegida, nombreJuego, fase: this.fase,
      jugadores: this.jugadores(), anfitrionId, marcador,
      juego: this.actual ? {
        id: this.actual.meta.id, meta: this.actual.meta, numero: this.indice + 1,
        total: this.secuencia.length, rondaFinal: this.final,
        prueba: this.ronda?.prueba ?? false, yaJugado: this.corta,
        entendidos: [...this.entendidos], estado: this.ronda?.juego.getHostState() ?? {},
      } : null,
    }
  }

  estadoJugador(jugadorId) {
    const yo = this.sala.jugadores.find(jugador => jugador.id === jugadorId)
    if (!yo) return null
    const { meta } = this.actual ?? {}
    const { mando = { modo: MANDO.ESPERA }, ...estado } = this.ronda?.juego.getPlayerState(jugadorId) ?? {}
    return {
      yo: { ...yo }, esAnfitrion: this.sala.anfitrionId === jugadorId, fase: this.fase, estado,
      juego: meta ? {
        id: meta.id, nombre: meta.nombre, numero: this.indice + 1,
        total: this.secuencia.length, prueba: this.ronda?.prueba ?? false,
      } : null,
      mando: this.fase === FASE.EXPLICACION ? {
        modo: MANDO.ENTENDIDO, texto: meta.frase_mando, icono: meta.icono,
        hecho: this.entendidos.has(jugadorId),
      } : mando,
    }
  }

  accion(accion, datos) {
    if (accion === ACCION.EMPEZAR && this.fase === FASE.SALA) return this.empezar(datos)

    if (accion === ACCION.TERMINAR && ![FASE.SALA, FASE.PODIO].includes(this.fase)) {
      this.cerrarRonda()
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

  empezar(datos) {
    const cantidad = this.sala.jugadores.filter(jugador => jugador.conectado).length
    const ids = datos?.modo === 'rapida' ? this.partidaRapida
      : datos?.modo === 'manual' && Array.isArray(datos.juegos) ? datos.juegos : []
    const secuencia = ids.map(id => this.registro.get(id)).filter(disponible =>
      disponible && cantidad >= disponible.meta.jugadores_min && cantidad <= disponible.meta.jugadores_max)
    if (!secuencia.length || !cantidad) return
    this.secuencia = secuencia
    this.cortinilla()
  }

  cambiarFase(fase) {
    this.sala.fase = fase
    this.notificar()
  }

  cortinilla() {
    this.indice++
    this.yaJugado = this.jugados.has(this.actual.meta.id)
    this.explicacionLarga = false
    this.puntosAntes = new Map(this.sala.jugadores.map(jugador => [jugador.id, jugador.puntos]))
    this.hastaCortinilla = this.ahora() + CORTINILLA_MS
    this.cambiarFase(FASE.CORTINILLA)
    this.eventoHost('sonido', { nombre: 'fanfarria' })
  }

  explicar() {
    this.entendidos.clear()
    this.cambiarFase(FASE.EXPLICACION)
  }

  entendido(jugadorId) {
    if (this.fase !== FASE.EXPLICACION || this.entendidos.has(jugadorId) ||
      !this.sala.jugadores.some(jugador => jugador.id === jugadorId && jugador.conectado)) return
    this.entendidos.add(jugadorId)
    this.cambioJugadores()
  }

  cambioJugadores() {
    if (this.fase === FASE.EXPLICACION) {
      const conectados = this.sala.jugadores.filter(jugador => jugador.conectado)
      if (conectados.length && conectados.every(jugador => this.entendidos.has(jugador.id))) return this.jugar()
    }
    this.notificar()
  }

  jugar(prueba = false) {
    const { meta, Clase } = this.actual
    const ronda = { prueba }
    const rondaFinal = this.final
    // Los callbacks de una ronda anterior no pueden tocar la siguiente.
    const vigente = () => this.ronda === ronda
    const ctx = {
      id: meta.id, meta, opciones: { prueba, rondaFinal, modo: 'normal' },
      jugadores: () => this.jugadores(),
      contenido: nombre => contenido(meta.id, nombre),
      sumarPuntos: (jugadorId, puntos, _motivo) => {
        if (!vigente() || prueba || !Number.isFinite(puntos)) return
        const jugador = this.sala.jugadores.find(jugador => jugador.id === jugadorId)
        if (jugador) jugador.puntos += puntos * (rondaFinal ? 2 : 1)
      },
      ahora: this.ahora,
      aleatorio: this.aleatorio,
      actualizar: () => { if (vigente()) this.notificar() },
      eventoHost: (tipo, datos) => { if (vigente()) this.eventoHost(tipo, datos) },
      eventoJugador: (id, tipo, datos) => { if (vigente()) this.eventoJugador(id, tipo, datos) },
      terminar: () => { if (vigente()) this.terminarRonda() },
    }
    ronda.juego = new Clase(ctx)
    this.ronda = ronda
    this.entendidos.clear()
    this.sala.fase = FASE.JUGANDO
    ronda.juego.init()
    if (vigente()) this.notificar()
  }

  cerrarRonda() {
    const ronda = this.ronda
    this.ronda = null
    ronda?.juego.end()
  }

  terminarRonda() {
    const { prueba } = this.ronda
    this.cerrarRonda()
    if (prueba) return this.explicar()
    this.jugados.add(this.actual.meta.id)
    this.cambiarFase(FASE.MARCADOR)
  }

  tick() {
    const ahora = this.ahora()
    if (this.fase === FASE.CORTINILLA && ahora >= this.hastaCortinilla) return this.explicar()
    this.ronda?.juego.tick(ahora)
  }

  input(jugadorId, input, t = this.ahora()) {
    if (!this.ronda || !this.sala.jugadores.some(jugador => jugador.id === jugadorId && jugador.conectado)) return
    const juego = this.ronda.juego
    switch (input?.tipo) {
      case 'pulsar':
        return juego.onPlayerInput(jugadorId, { tipo: input.tipo }, t)
      case 'color':
        if (!Number.isInteger(input.valor) || input.valor < 0 || input.valor > 3) return
        break
      case 'texto': {
        if (typeof input.valor !== 'string') return
        const limite = juego.getPlayerState(jugadorId)?.mando?.maxLength
        const maxLength = Number.isSafeInteger(limite) && limite >= 0 ? limite : 60
        return juego.onPlayerInput(jugadorId, { tipo: input.tipo, valor: input.valor.slice(0, maxLength) }, t)
      }
      case 'voto':
      case 'sabotaje':
        if (input.valor === undefined) return
        break
      default:
        return
    }
    juego.onPlayerInput(jugadorId, { tipo: input.tipo, valor: input.valor }, t)
  }
}
