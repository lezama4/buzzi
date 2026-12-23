import JuegoBase from '../../core/compartido/JuegoBase.js'
import { ACCION, FASE, INPUT, MANDO } from '../../core/compartido/eventos.js'
import { registro } from './registro.js'

const ID = 'barracas'
const MOSTRAR_TICKETS_MS = 7000
const TOMBOLA_MS = 25000
const CELEBRAR_MS = 9000
const PREMIOS_OFRECIDOS = 6
const COSTE_BARATO = 10
const BANCO_PREMIOS = 'barracas/premios'
const QUEDAR = 'quedar'
const atracciones = [...registro.values()].map(({ id, nombre, icono }) => ({ id, nombre, icono }))
const TOMBOLA = { id: 'tombola', nombre: 'La tómbola', icono: '🎟️' }

export default class Barracas extends JuegoBase {
  init() {
    this.fase = FASE.JUGANDO
    this.ronda = 1
    this.etapa = 'feria'
    this.indice = 0
    this.terminado = false
    this.tabla = []
    // Tickets ganados en toda la visita, por jugador.
    this.total = new Map()
    this.visitas = 0
    this.tombola = null
    this.ctx.presentador?.('feria', { prioridad: 'alta' })
    this.ctx.actualizar()
  }

  // La tómbola solo se ofrece cuando ya hay tickets que canjear.
  menu() {
    return this.visitas ? [...atracciones, TOMBOLA] : atracciones
  }

  tickets(id) {
    return this.total.get(id) ?? 0
  }

  volverAFeria() {
    this.etapa = 'feria'
    this.juego = null
    this.atraccion = null
    this.indice = 0
    this.ronda++
    this.ctx.presentador?.('feria')
    this.ctx.actualizar()
  }

  abrirTombola() {
    if (this.etapa !== 'feria' || !this.visitas) return
    const contenido = this.ctx.contenido
    if (contenido.restante(BANCO_PREMIOS) < PREMIOS_OFRECIDOS) contenido.reiniciar?.(BANCO_PREMIOS)
    const premios = contenido.elegir(BANCO_PREMIOS, PREMIOS_OFRECIDOS)
    // Siempre hay alguno barato para quien ha jugado poco.
    if (premios.length && !premios.some(({ coste }) => coste <= COSTE_BARATO)) {
      const barato = contenido.elegir(BANCO_PREMIOS, 1, { filtro: ({ coste }) => coste <= COSTE_BARATO })[0]
      if (barato) premios[premios.length - 1] = barato
    }
    for (const { id } of premios) contenido.mostrado(BANCO_PREMIOS, id)
    this.tombola = { premios, elecciones: new Map(), hasta: this.ctx.ahora() + TOMBOLA_MS }
    this.etapa = 'tombola'
    this.ronda++
    this.ctx.presentador?.('feria-tombola', { prioridad: 'alta' })
    this.ctx.actualizar()
  }

  asistentes() {
    return this.ctx.jugadores().filter(({ conectado }) => conectado)
  }

  asequibles(id) {
    return this.tombola.premios.filter(({ coste }) => coste <= this.tickets(id))
  }

  elegirPremio(id, valor) {
    const { premios, elecciones } = this.tombola
    if (elecciones.has(id)) return
    if (valor !== QUEDAR && !this.asequibles(id).some(premio => premio.id === valor)) return
    elecciones.set(id, premios.find(premio => premio.id === valor) ?? null)
    if (this.asistentes().every(({ id: otro }) => elecciones.has(otro))) this.celebrar()
    else this.ctx.actualizar()
  }

  // La tele entrega los premios; quien no eligió se queda con sus tickets.
  celebrar() {
    this.etapa = 'celebracion'
    this.ronda++
    this.hastaCelebrar = this.ctx.ahora() + CELEBRAR_MS
    const comprador = [...this.tombola.elecciones].find(([, premio]) => premio)?.[0]
    this.ctx.presentador?.('feria-premio', { jugadorId: comprador, prioridad: 'alta' })
    this.ctx.actualizar()
  }

  ranking() {
    const filas = this.ctx.jugadores().map(({ id }) => ({ id, tickets: this.tickets(id) }))
      .sort((a, b) => b.tickets - a.tickets)
    let puesto = 0
    return filas.map(({ id, tickets }, indice) => {
      if (indice === 0 || filas[indice - 1].tickets !== tickets) puesto = indice + 1
      const premio = this.tombola?.elecciones.get(id)
      // Con una sola atracción conserva si hubo victoria en la carrera de camellos.
      const carrera = this.visitas === 1 ? this.tabla.find(({ jugadorId }) => jugadorId === id)?.victoriaCarrera : undefined
      return { jugadorId: id, puesto, puntos: tickets, tickets,
        ...(carrera === undefined ? {} : { victoriaCarrera: carrera }), ...(premio ? { premio: premio.nombre, premioIcono: premio.icono } : {}) }
    })
  }

  director() {
    const humanos = this.ctx.jugadores().filter(({ conectado, cpu }) => conectado && !cpu)
    const anfitrion = this.ctx.anfitrionId?.()
    return humanos.find(({ id }) => id === anfitrion)?.id ?? humanos[0]?.id
  }

  abrir(id, ahora) {
    const atraccion = registro.get(id)
    if (id === TOMBOLA.id) return this.abrirTombola()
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
        const lista = this.menu()
        this.indice = (this.indice + paso + lista.length) % lista.length
        this.ctx.actualizar()
      } else if (accion === ACCION.MENU_OK || accion === ACCION.SIGUIENTE) this.abrir(this.menu()[this.indice].id, ahora)
    } else if (this.etapa === 'tickets' && accion === ACCION.SIGUIENTE) this.volverAFeria()
    else if (this.etapa === 'celebracion' && accion === ACCION.SIGUIENTE) this.finalizar()
  }

  onPlayerInput(id, input, t) {
    if (this.terminado || !Number.isFinite(t) || t > this.ctx.ahora() ||
        !this.ctx.jugadores().some(jugador => jugador.id === id && jugador.conectado)) return
    if (input?.tipo === INPUT.VOTO && this.etapa === 'tombola') return this.elegirPremio(id, input.valor)
    if (input?.tipo === INPUT.VOTO && id === this.director()) {
      if (input.valor === 'terminar') return this.finalizar()
      if (this.etapa === 'feria') return this.abrir(input.valor, t)
    }
    if (!this.juego || this.etapa !== this.atraccion?.tipo) return
    if (this.juego.entrada(id, input, t)) this.comprobar(t, true)
  }

  tick(ahora) {
    if (this.terminado) return
    if (this.etapa === 'tickets') {
      if (ahora >= this.hastaTickets) this.volverAFeria()
    } else if (this.etapa === 'tombola') {
      if (ahora >= this.tombola.hasta) this.celebrar()
    } else if (this.etapa === 'celebracion') {
      if (ahora >= this.hastaCelebrar) this.finalizar()
    } else if (this.juego) this.comprobar(ahora, this.juego.tick(ahora))
  }

  cambioJugadores() {
    const conectados = new Set(this.ctx.jugadores().filter(({ conectado }) => conectado).map(({ id }) => id))
    this.juego?.cambioJugadores?.(conectados)
    if (this.etapa === 'tombola' && this.asistentes().every(({ id }) => this.tombola.elecciones.has(id))) this.celebrar()
    this.ctx.actualizar()
  }

  comprobar(ahora, cambio) {
    if (this.juego.finalizada) {
      const ganadoresCarrera = this.etapa === 'camellos' ? this.juego.ganadores : null
      this.etapa = 'tickets'
      this.visitas++
      this.ronda++
      this.hastaTickets = ahora + MOSTRAR_TICKETS_MS
      const orden = this.juego.tickets().sort((a, b) => b.tickets - a.tickets)
      let puesto = 0
      this.tabla = orden.map(({ id, tickets }, indice) => {
        if (indice === 0 || orden[indice - 1].tickets !== tickets) puesto = indice + 1
        if (tickets) this.ctx.sumarPuntos(id, tickets, 'Tickets de feria')
        this.total.set(id, this.tickets(id) + tickets)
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
    // Gana la noche quien reunió más tickets en toda la visita.
    this.ctx.terminar(this.ranking())
  }

  turnoCpu(id, dificultad) {
    if (this.terminado) return null
    if (this.etapa === 'tombola') {
      if (this.tombola.elecciones.has(id)) return null
      const opciones = this.asequibles(id)
      // Las CPU gastan casi siempre; a veces ahorran.
      const premio = opciones[Math.floor(this.ctx.aleatorio() * opciones.length)]
      return { tipo: INPUT.VOTO, valor: premio && this.ctx.aleatorio() > .15 ? premio.id : QUEDAR }
    }
    if (!this.juego || this.etapa === 'tickets') return null
    return this.juego.turnoCpu(id, dificultad, this.ctx.ahora())
  }

  visitantes() {
    return this.ctx.jugadores().map(({ id, nombre, avatar }) => ({ id, nombre, avatar, tickets: this.tickets(id) }))
  }

  getHostState() {
    const etapa = this.etapa
    const sinJuego = ['feria', 'tombola', 'celebracion'].includes(etapa)
    const lista = this.menu()
    return { fase: this.fase, juego: { id: ID, meta: this.ctx.meta, numero: 1, total: 1, estado: {
      etapa, seleccion: lista[this.indice]?.id ?? lista[0].id,
      atraccion: this.atraccion?.id, nombreAtraccion: this.atraccion?.nombre,
      ...(sinJuego || etapa === 'tickets' ? { visitantes: this.visitantes(), visitas: this.visitas } : {}),
      ...(etapa === 'feria' ? { atracciones: lista.map(opcion => ({ ...opcion })) } : {}),
      ...(etapa === 'tombola' ? { premios: this.tombola.premios, decididos: [...this.tombola.elecciones.keys()],
        segundos: Math.max(0, Math.ceil((this.tombola.hasta - this.ctx.ahora()) / 1000)) } : {}),
      ...(etapa === 'celebracion' ? { entregas: this.ranking() } : {}),
      ...(!sinJuego && this.juego ? this.juego.estadoHost(this.ctx.ahora()) : {}),
      ...(etapa === 'tickets' ? { tickets: this.tabla.map(entrada => ({ ...entrada })) } : {}),
    } } }
  }

  getPlayerState(id) {
    const dirige = id === this.director()
    const estado = { etapa: this.etapa, atraccion: this.atraccion?.id, dirige, visitas: this.visitas,
      total: this.tickets(id) }
    if (this.etapa === 'tombola') {
      const elegido = this.tombola.elecciones.get(id)
      if (this.tombola.elecciones.has(id)) {
        const texto = elegido ? 'Has elegido: ' + elegido.nombre : 'Te quedas con tus tickets'
        return { estado, mando: { modo: MANDO.ESPERA, texto: texto + '. Esperando a los demás.' } }
      }
      const elecciones = [...this.asequibles(id).map(({ id: valor, nombre, icono, coste }) => ({
        valor, etiqueta: icono + ' ' + nombre + ' · ' + coste + ' tickets',
      })), { valor: QUEDAR, etiqueta: 'Guardar mis tickets' }]
      return { estado, mando: { modo: MANDO.VOTAR, titulo: 'Tómbola: elige tu premio',
        texto: 'Tienes ' + this.tickets(id) + ' tickets.', opciones: elecciones } }
    }
    if (this.etapa === 'celebracion') {
      return { estado, mando: { modo: MANDO.ESPERA, texto: 'Mira la tele: ¡se entregan los premios!' } }
    }
    if (this.etapa === 'feria' || this.etapa === 'tickets') {
      const titulo = this.etapa === 'feria' ? 'Elige una atracción' : 'Tickets ganados'
      const sinVictoria = this.etapa === 'tickets' && this.atraccion.id === 'camellos' && !this.juego.ganadores.length
      const texto = sinVictoria ? 'Sin victoria: nadie llegó a la meta'
        : this.etapa === 'feria' ? 'Llevas ' + this.tickets(id) + ' tickets. Esperando a quien dirige.'
          : 'Mira el resultado en la tele.'
      const elecciones = this.etapa === 'feria' ? this.menu().map(({ id, nombre }) => ({ valor: id, etiqueta: nombre })) : []
      elecciones.push({ valor: 'terminar', etiqueta: 'Salir de la feria' })
      return { estado: { ...estado, tickets: this.tabla.find(({ jugadorId }) => jugadorId === id)?.tickets },
        mando: dirige ? { modo: MANDO.VOTAR, titulo, opciones: elecciones,
          ...(this.etapa === 'feria' ? { texto: 'Llevas ' + this.tickets(id) + ' tickets.' } : sinVictoria ? { texto } : {}) }
          : { modo: MANDO.ESPERA, texto } }
    }
    const partida = this.juego.estadoMando(id, this.ctx.ahora())
    return { estado: { ...estado, ...partida.estado }, mando: partida.mando }
  }
}
