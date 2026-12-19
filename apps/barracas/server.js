import JuegoBase from '../../core/compartido/JuegoBase.js'
import { ACCION, FASE, INPUT, MANDO } from '../../core/compartido/eventos.js'
import { registro } from './registro.js'

const ID = 'barracas'
const MOSTRAR_TICKETS_MS = 7000
const opciones = [...registro.values()].map(({ id, nombre, icono }) => ({ id, nombre, icono }))

export default class Barracas extends JuegoBase {
  init() {
    this.fase = FASE.JUGANDO
    this.ronda = 1
    this.etapa = 'feria'
    this.indice = 0
    this.terminado = false
    this.tabla = []
    this.ctx.actualizar()
  }

  director() {
    const humanos = this.ctx.jugadores().filter(({ conectado, cpu }) => conectado && !cpu)
    const anfitrion = this.ctx.anfitrionId?.()
    return humanos.find(({ id }) => id === anfitrion)?.id ?? humanos[0]?.id
  }

  abrir(id, ahora) {
    const atraccion = registro.get(id)
    if (!atraccion || this.etapa !== 'feria') return
    const crear = () => atraccion.crear(this.ctx.aleatorio)
    const disposicion = this.ctx.recorrido?.(crear) ?? crear()
    this.atraccion = atraccion
    this.juego = new atraccion.Clase({
      jugadores: this.ctx.jugadores(), disposicion, ahora, aleatorio: this.ctx.aleatorio,
    })
    this.etapa = atraccion.tipo
    this.ronda++
    this.ctx.actualizar()
  }

  accion(accion, datos) {
    if (this.terminado) return
    const ahora = this.ctx.ahora()
    if (accion === ACCION.TERMINAR) return this.finalizar()
    if (this.etapa === 'feria') {
      if (accion === ACCION.MENU_MOVER) {
        const paso = Math.sign(datos?.dx || datos?.dy || 0)
        this.indice = (this.indice + paso + opciones.length) % opciones.length
        this.ctx.actualizar()
      } else if (accion === ACCION.MENU_OK || accion === ACCION.SIGUIENTE) this.abrir(opciones[this.indice].id, ahora)
    } else if (this.etapa === 'tickets' && accion === ACCION.SIGUIENTE) this.finalizar()
  }

  onPlayerInput(id, input, t) {
    if (this.terminado || !Number.isFinite(t) || t > this.ctx.ahora() ||
        !this.ctx.jugadores().some(jugador => jugador.id === id && jugador.conectado)) return
    if (input?.tipo === INPUT.VOTO && id === this.director()) {
      if (input.valor === 'terminar') return this.finalizar()
      if (this.etapa === 'feria') return this.abrir(input.valor, t)
    }
    if (!this.juego || this.etapa === 'tickets') return
    if (this.juego.entrada(id, input, t)) this.comprobar(t, true)
  }

  tick(ahora) {
    if (this.terminado) return
    if (this.etapa === 'tickets') {
      if (ahora >= this.hastaTickets) this.finalizar()
    } else if (this.juego) this.comprobar(ahora, this.juego.tick(ahora))
  }

  cambioJugadores() {
    const conectados = new Set(this.ctx.jugadores().filter(({ conectado }) => conectado).map(({ id }) => id))
    this.juego?.cambioJugadores?.(conectados)
    this.ctx.actualizar()
  }

  comprobar(ahora, cambio) {
    if (this.juego.finalizada) {
      const ganadoresCarrera = this.etapa === 'camellos' ? this.juego.ganadores : null
      this.etapa = 'tickets'
      this.ronda++
      this.hastaTickets = ahora + MOSTRAR_TICKETS_MS
      const orden = this.juego.tickets().sort((a, b) => b.tickets - a.tickets)
      let puesto = 0
      this.tabla = orden.map(({ id, tickets }, indice) => {
        if (indice === 0 || orden[indice - 1].tickets !== tickets) puesto = indice + 1
        if (tickets) this.ctx.sumarPuntos(id, tickets, 'Tickets de feria')
        return { jugadorId: id, puesto, puntos: tickets, tickets,
          ...(ganadoresCarrera ? { victoriaCarrera: ganadoresCarrera.includes(id) } : {}),
        }
      })
      this.ctx.actualizar()
    } else if (cambio) this.ctx.actualizar()
  }

  finalizar() {
    if (this.terminado) return
    this.terminado = true
    const tabla = this.tabla.length ? this.tabla : this.ctx.jugadores().map(({ id }) => ({
      jugadorId: id, puesto: 1, puntos: 0, tickets: 0,
    }))
    this.ctx.terminar(tabla)
  }

  turnoCpu(id, dificultad) {
    if (!this.juego || this.etapa === 'tickets' || this.terminado) return null
    return this.juego.turnoCpu(id, dificultad, this.ctx.ahora())
  }

  getHostState() {
    const etapa = this.etapa
    return { fase: this.fase, juego: { id: ID, meta: this.ctx.meta, numero: 1, total: 1, estado: {
      etapa, seleccion: opciones[this.indice].id,
      atraccion: this.atraccion?.id, nombreAtraccion: this.atraccion?.nombre,
      ...(etapa === 'feria' ? { atracciones: opciones.map(opcion => ({ ...opcion })) } : {}),
      ...(this.juego ? this.juego.estadoHost(this.ctx.ahora()) : {}),
      ...(etapa === 'tickets' ? { tickets: this.tabla.map(entrada => ({ ...entrada })) } : {}),
    } } }
  }

  getPlayerState(id) {
    const dirige = id === this.director()
    const estado = { etapa: this.etapa, atraccion: this.atraccion?.id, dirige }
    if (this.etapa === 'feria' || this.etapa === 'tickets') {
      const titulo = this.etapa === 'feria' ? 'Elige una atracción' : 'Tickets ganados'
      const sinVictoria = this.etapa === 'tickets' && this.atraccion.id === 'camellos' && !this.juego.ganadores.length
      const texto = sinVictoria ? 'Sin victoria: nadie llegó a la meta'
        : this.etapa === 'feria' ? 'Esperando a quien dirige.' : 'Mira el resultado en la tele.'
      const elecciones = this.etapa === 'feria' ? opciones.map(({ id, nombre }) => ({ valor: id, etiqueta: nombre })) : []
      elecciones.push({ valor: 'terminar', etiqueta: 'Salir de la feria' })
      return { estado: { ...estado, tickets: this.tabla.find(({ jugadorId }) => jugadorId === id)?.tickets },
        mando: dirige ? { modo: MANDO.VOTAR, titulo, opciones: elecciones, ...(sinVictoria ? { texto } : {}) }
          : { modo: MANDO.ESPERA, texto } }
    }
    const partida = this.juego.estadoMando(id, this.ctx.ahora())
    return { estado: { ...estado, ...partida.estado }, mando: partida.mando }
  }
}
