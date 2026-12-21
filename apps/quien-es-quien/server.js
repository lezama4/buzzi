import { FASE, INPUT, MANDO } from '../../core/compartido/eventos.js'
import Duelo, { mezclar } from './duelo.js'

// Con 2 jugadores la partida es un duelo (duelo.js, sin cambios). Con 3 a 5 es un «torneo rápido por
// parejas»: duelos cortos uno contra uno, los de una misma ronda a la vez, hasta que queda un campeón.

// El cuadro se enseña unos segundos antes de cada ronda: da tiempo a leerlo y a apostar.
const CUADRO_MS = 6000
// Las apuestas siguen abiertas al empezar los duelos, pero se cierran antes de que se vea quién va a ganar.
const APUESTA_MS = 20000
// Duelo corto: 16 caras y 5 turnos por lado (4 preguntas buenas dejan una cara y el quinto turno la adivina).
// Responder sí o no es rápido: 7 s. Como mucho 10 × (15 + 7) s = 3 min 40 s por duelo.
const DUELO_CORTO = { caras: 16, turnos: 10, responder: 7000 }
const PODIO = [100, 60, 30]
const PUNTOS_APUESTA = 10
// Lo que cada duelo dice al acabar. En el torneo lo sustituye «quien-duelo», que nombra a quien pasa de ronda.
const FIN_DE_DUELO = new Set(['acierto-espectacular', 'quien-fallo'])
const cartel = (valor, etiqueta) => ({ valor, etiqueta })

// Empareja a los que siguen en el torneo, en el orden del sorteo. Si son impares, pasa directo
// el mejor del sorteo que todavía no haya tenido pase: nadie descansa dos veces.
export function emparejar(vivos, conPase) {
  const resto = [...vivos]
  let pase = null
  if (resto.length % 2) {
    const indice = Math.max(0, resto.findIndex(id => !conPase.has(id)))
    pase = resto.splice(indice, 1)[0]
  }
  const duelos = []
  for (let i = 0; i < resto.length; i += 2) duelos.push([resto[i], resto[i + 1]])
  return { duelos, pase }
}

function nombreDeRonda(vivos, duelos) {
  if (vivos === 2) return 'Final'
  if (vivos > 4) return 'Primera ronda'
  return duelos > 1 ? 'Semifinales' : 'Semifinal'
}

export default class QuienEsQuien extends Duelo {
  init() {
    const jugadores = this.ctx.jugadores()
    if (jugadores.length < 3 || jugadores.length > 5) return super.init()
    this.torneo = true
    // Los puntos del torneo son los del podio final: el comentarista del núcleo, que mira el marcador,
    // decía que «va ganando» quien solo había acertado una apuesta de 10 puntos.
    this.comentaMarcador = true
    this.fase = FASE.JUGANDO
    this.terminado = false
    this.orden = mezclar(jugadores.map(({ id }) => id), this.ctx.aleatorio)
    this.nombres = new Map(jugadores.map(({ id, nombre }) => [id, nombre]))
    this.vivos = [...this.orden]
    this.conPase = new Set()
    this.rondas = []
    this.premios = new Map()
    this.iniciarRonda(this.ctx.ahora())
  }

  iniciarRonda(ahora) {
    const { duelos, pase } = emparejar(this.vivos, this.conPase)
    if (pase) this.conPase.add(pase)
    const final = this.vivos.length === 2
    this.actual = {
      nombre: nombreDeRonda(this.vivos.length, duelos.length), final, pase,
      duelos: duelos.map(ids => ({ ids, duelo: null, ganador: null, cerrado: false })),
    }
    this.rondas.push(this.actual)
    this.apuestas = new Map()
    this.apuestasAbiertas = true
    this.cierreApuestas = ahora + CUADRO_MS + APUESTA_MS
    this.etapa = 'cuadro'
    this.hasta = ahora + CUADRO_MS
    this.segundos = Math.ceil(CUADRO_MS / 1000)
    this.ctx.presentador?.(final ? 'quien-final' : 'quien-cuadro', { prioridad: 'alta' })
    this.ctx.actualizar()
  }

  empezarDuelos() {
    // Los duelos de una ronda se juegan a la vez: cada uno pide secretos distintos.
    const reservados = new Set()
    const contenido = this.ctx.contenido && Object.create(this.ctx.contenido)
    if (contenido) {
      contenido.elegir = (coleccion, cantidad) => {
        const elegidos = this.ctx.contenido.elegir(coleccion, cantidad, { filtro: ({ id }) => !reservados.has(id) })
        for (const { id } of elegidos) reservados.add(id)
        return elegidos
      }
    }
    this.etapa = 'duelos'
    for (const partida of this.actual.duelos) {
      partida.duelo = new Duelo({
        ...this.ctx, duelo: DUELO_CORTO, contenido,
        jugadores: () => {
          const todos = this.ctx.jugadores()
          return partida.ids.map(id => todos.find(jugador => jugador.id === id)).filter(Boolean)
        },
        // Los puntos del torneo son los del podio; ganar un duelo solo da el pase.
        sumarPuntos() {},
        // Un solo comentario por duelo resuelto: con dos seguidos, el segundo salía ya con el cuadro siguiente.
        // En la final se comenta el fallo; el acierto lo celebra el podio (y sus frases hablan de un
        // marcador que aquí solo tiene las apuestas).
        presentador: (tipo, opciones) => {
          if (FIN_DE_DUELO.has(tipo) && (tipo !== 'quien-fallo' || !this.actual.final)) return false
          // Con dos duelos a la vez, un «¡buena pregunta!» no dice de quién: solo se comentan si queda uno.
          if (tipo.startsWith('quien-pregunta') && this.actual.duelos.filter(({ ganador }) => !ganador).length > 1) return false
          return this.ctx.presentador?.(tipo, opciones)
        },
        terminar: () => {
          this.anotar(partida)
          partida.cerrado = true
        },
      })
      partida.duelo.init()
    }
    this.ctx.actualizar()
  }

  // Apunta al ganador en cuanto el duelo se resuelve, sin esperar a que se retire su tablero.
  anotar(partida) {
    if (partida.ganador) return
    const { duelo, ids } = partida
    if (!duelo || (!duelo.terminado && duelo.etapa !== 'resolver')) return
    // Un duelo cortado sin ganador lo pasa el de mejor sorteo: el torneo nunca se queda parado.
    partida.ganador = duelo.ganador?.miembros[0].id ?? ids[0]
    for (const [apostador, elegido] of this.apuestas) {
      if (elegido !== partida.ganador) continue
      this.premios.set(apostador, (this.premios.get(apostador) ?? 0) + PUNTOS_APUESTA)
      this.ctx.sumarPuntos(apostador, PUNTOS_APUESTA, 'Acertó la apuesta')
    }
    // El campeón lo celebra el podio de la sesión.
    if (!this.actual.final) this.ctx.presentador?.('quien-duelo', { jugadorId: partida.ganador, prioridad: 'alta' })
  }

  cerrarRonda(ahora) {
    const ganadores = new Set(this.actual.duelos.map(({ ganador }) => ganador))
    this.vivos = this.vivos.filter(id => id === this.actual.pase || ganadores.has(id))
    if (this.vivos.length > 1) return this.iniciarRonda(ahora)
    this.campeon = this.vivos[0]
    this.finalista = this.actual.duelos[0].ids.find(id => id !== this.campeon)
    for (const id of this.orden) this.ctx.sumarPuntos(id, PODIO[this.puesto(id) - 1], 'Podio de Quién es quién')
    this.finalizar()
  }

  puesto(id) {
    if (!this.campeon || id === this.campeon) return 1
    return id === this.finalista ? 2 : 3
  }

  resultados() {
    if (!this.torneo) return super.resultados()
    const tabla = this.orden.map(id => ({
      jugadorId: id, puesto: this.puesto(id),
      puntos: (this.campeon ? PODIO[this.puesto(id) - 1] : 0) + (this.premios.get(id) ?? 0),
    }))
    return tabla.sort((a, b) => a.puesto - b.puesto)
  }

  tick(ahora) {
    if (!this.torneo) return super.tick(ahora)
    if (this.terminado) return
    if (this.etapa === 'cuadro') {
      if (ahora >= this.hasta) return this.empezarDuelos()
      const segundos = Math.ceil((this.hasta - ahora) / 1000)
      if (segundos === this.segundos) return
      this.segundos = segundos
      return this.ctx.actualizar()
    }
    for (const partida of this.actual.duelos) {
      if (!partida.cerrado) partida.duelo.tick(ahora)
      this.anotar(partida)
    }
    if (this.apuestasAbiertas && ahora >= this.cierreApuestas) {
      this.apuestasAbiertas = false
      this.ctx.actualizar()
    }
    if (this.actual.duelos.every(({ cerrado }) => cerrado)) this.cerrarRonda(ahora)
  }

  // El duelo que está jugando ahora este jugador, si lo hay.
  partidaDe(id) {
    if (this.etapa !== 'duelos') return undefined
    return this.actual.duelos.find(({ ids, cerrado }) => !cerrado && ids.includes(id))
  }

  juegaEstaRonda(id) { return this.actual.duelos.some(({ ids }) => ids.includes(id)) }

  // Apuestan los que miran: el del pase directo y los eliminados. Una apuesta por ronda.
  puedeApostar(id) {
    if (!this.apuestasAbiertas || this.apuestas.has(id) || this.juegaEstaRonda(id)) return false
    return this.ctx.jugadores().some(jugador => jugador.id === id && jugador.conectado && !jugador.cpu)
  }

  onPlayerInput(id, input, t) {
    if (!this.torneo) return super.onPlayerInput(id, input, t)
    if (this.terminado) return
    const partida = this.partidaDe(id)
    if (partida) {
      partida.duelo?.onPlayerInput(id, input, t)
      return this.anotar(partida)
    }
    const { tipo, valor } = input ?? {}
    if (tipo !== INPUT.VOTO || typeof valor !== 'string' || valor.length > 64 || !this.puedeApostar(id)) return
    const [accion, elegido, extra] = valor.split(':')
    if (accion !== 'apuesta' || extra !== undefined || !this.juegaEstaRonda(elegido)) return
    this.apuestas.set(id, elegido)
    this.ctx.actualizar()
  }

  turnoCpu(id, dificultad) {
    if (!this.torneo) return super.turnoCpu(id, dificultad)
    return this.partidaDe(id)?.duelo?.turnoCpu(id, dificultad) ?? null
  }

  fotosFamilia(id) {
    if (!this.torneo) return super.fotosFamilia()
    return this.partidaDe(id)?.duelo?.fotosFamilia() ?? []
  }

  nombre(id) { return this.nombres.get(id) ?? null }

  getHostState() {
    if (!this.torneo) return super.getHostState()
    const { nombre, final, pase, duelos } = this.actual
    return { fase: this.fase, juego: { id: this.ctx.meta?.id ?? 'quien-es-quien', meta: this.ctx.meta, numero: 1, total: 1, estado: {
      torneo: true, etapa: this.etapa, ronda: nombre, final, segundos: this.segundos, pase: this.nombre(pase),
      cuadro: this.rondas.map(ronda => ({
        nombre: ronda.nombre, pase: this.nombre(ronda.pase),
        duelos: ronda.duelos.map(({ ids, ganador }) => ({ jugadores: ids.map(id => this.nombre(id)), ganador: this.nombre(ganador) })),
      })),
      duelos: this.etapa === 'duelos' ? duelos.map(({ duelo }) => duelo?.getHostState().juego?.estado).filter(Boolean) : [],
      apuestas: [...this.apuestas].map(([id, elegido]) => ({ jugador: this.nombre(id), por: this.nombre(elegido) })),
      apuestasAbiertas: this.apuestasAbiertas,
    } } }
  }

  getPlayerState(id) {
    if (!this.torneo) return super.getPlayerState(id)
    if (!this.orden.includes(id)) return { mando: { modo: MANDO.ESPERA, texto: 'Mira la partida en la tele.' } }
    const vista = this.partidaDe(id)?.duelo?.getPlayerState(id)
    if (vista?.estado) return vista
    return { fase: this.fase, mando: this.mandoDeEspera(id), estado: { torneo: true, ronda: this.actual.nombre } }
  }

  // Quien no está jugando un duelo: se prepara, apuesta o mira (con las reacciones del mando).
  mandoDeEspera(id) {
    const { nombre, pase, duelos } = this.actual
    const propio = duelos.find(({ ids }) => ids.includes(id))
    if (propio && !propio.ganador) {
      const rival = this.nombre(propio.ids.find(otro => otro !== id))
      return { modo: MANDO.ESPERA, texto: nombre + ': juegas contra ' + rival + '. ¡Prepárate!' }
    }
    if (propio) {
      const gano = propio.ganador === id
      return { modo: MANDO.ESPERA, texto: gano ? '¡Has ganado tu duelo! Espera a la siguiente ronda.' : 'Mira los duelos en la tele y anima con los emojis.' }
    }
    if (this.puedeApostar(id)) {
      const opciones = duelos.flatMap(({ ids }) => ids.map((jugador, i) =>
        cartel('apuesta:' + jugador, this.nombre(jugador) + ' gana a ' + this.nombre(ids[1 - i]))))
      return {
        modo: MANDO.VOTAR, titulo: id === pase ? 'Pasas directo' : 'Apuesta',
        texto: '¿Quién va a ganar? Si aciertas, +' + PUNTOS_APUESTA + ' puntos.', opciones,
      }
    }
    const elegido = this.nombre(this.apuestas.get(id))
    if (elegido) return { modo: MANDO.ESPERA, texto: 'Has apostado por ' + elegido + '. Mira la tele y anima con los emojis.' }
    if (id === pase) return { modo: MANDO.ESPERA, texto: 'Pasas directo. Mira la tele y anima con los emojis.' }
    return { modo: MANDO.ESPERA, texto: 'Mira los duelos en la tele y anima con los emojis.' }
  }
}
