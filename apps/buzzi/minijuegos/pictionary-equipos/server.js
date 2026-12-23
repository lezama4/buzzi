import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO, NIVEL } from '../../../../core/compartido/eventos.js'
import { acumularTrazos } from '../../../../core/entrada/dibujo.js'
import { repartirEquipos } from '../../equipos.js'

const DIBUJO_MS = 11000
const ROBO_MS = 4000
const RESULTADO_MS = 1200
const APOYO_MS = 7200
const RITMO_CPU = { facil: 2100, normal: 1500, dificil: 1100 }

function equiposValidos(equipos, jugadores) {
  if (!Array.isArray(equipos) || equipos.length !== 2 ||
      new Set(equipos.map(equipo => equipo?.id)).size !== 2 ||
      equipos.some(equipo => !['sol', 'luna'].includes(equipo?.id) ||
        typeof equipo.nombre !== 'string' || !Array.isArray(equipo.miembros))) return false
  const miembros = equipos.flatMap(({ miembros }) => miembros)
  return miembros.length === jugadores.length && new Set(miembros).size === miembros.length &&
    jugadores.every(({ id }) => miembros.includes(id)) &&
    Math.abs(equipos[0].miembros.length - equipos[1].miembros.length) <= 1 &&
    equipos.every(equipo => jugadores.some(({ id, cpu }) => !cpu && equipo.miembros.includes(id)))
}

function turnosEquilibrados(equipos, humanos, prueba) {
  const porEquipo = equipos.map(equipo => ({
    equipo, personas: equipo.miembros.filter(id => humanos.has(id)),
  }))
  const rondas = prueba ? 1 : Math.max(...porEquipo.map(({ personas }) => personas.length))
  const turnos = []
  for (let ronda = 0; ronda < rondas; ronda++) {
    for (const { equipo, personas } of porEquipo) {
      turnos.push({ equipo, dibujante: personas[ronda % personas.length] })
    }
  }
  return turnos
}

export default class DibujaEnEquipo extends JuegoBase {
  // En cinco plazas hay hasta seis turnos de cuatro palabras cada uno.
  static elementosPorPartida = 24

  init() {
    const jugadores = this.ctx.jugadores()
    this.humanos = new Set(jugadores.filter(({ cpu }) => !cpu).map(({ id }) => id))
    if (this.humanos.size < 2 || jugadores.length > 5) {
      this.fase = 'fin'
      this.ctx.terminar()
      return
    }
    this.cooperativo = jugadores.length === 2
    const configurados = this.ctx.opciones.equipos
    this.equipos = this.cooperativo ? [{ id: 'sol', nombre: 'Cooperativo', miembros: [...this.humanos] }]
      : equiposValidos(configurados, jugadores) ? configurados
        : repartirEquipos(jugadores, this.ctx.aleatorio)
    this.puntosIniciales = new Map(jugadores.map(({ id, puntos }) => [id, puntos ?? 0]))
    this.turnos = turnosEquilibrados(this.equipos, this.humanos, this.ctx.opciones.prueba)
    this.indice = -1
    this.ronda = 0
    this.iniciarTurno(this.ctx.ahora())
  }

  iniciarTurno(ahora) {
    const jugadores = this.ctx.jugadores()
    let turno
    let dibujante
    while (++this.indice < this.turnos.length) {
      turno = this.turnos[this.indice]
      dibujante = jugadores.find(jugador => jugador.id === turno.dibujante && jugador.conectado)
      if (dibujante) break
    }
    if (!dibujante) return this.terminar()

    this.equipoTurno = turno.equipo
    this.dibujante = dibujante.id
    this.dibujo = []
    this.mostradas = new Set()
    this.intentos = new Set()
    this.turnosCpu = new Map()
    this.cambioDibujo = false
    this.opciones = this.palabras(jugadores)
    if (this.opciones.length < 2) {
      this.agotado = true
      this.correcta = null
      this.resolver(ahora, 'sin-contenido', null)
      return
    }
    this.correcta = Math.floor(this.ctx.aleatorio() * this.opciones.length)
    this.cambiarFase('dibuja', ahora, DIBUJO_MS)
  }

  palabras(jugadores) {
    const contenido = this.ctx.contenido
    const facil = jugadores.some(j => !j.cpu && (j.nivel === NIVEL.NINO || j.control === 'sencillo'))
    const opciones = contenido?.elegir('palabras', { n: 4, nivel: facil ? 'facil' : 'normal' }) ?? []
    return opciones.length < 4 ? contenido?.elegir('palabras', { n: 4 }) ?? [] : opciones
  }

  cambiarFase(fase, ahora, duracion) {
    this.fase = fase
    this.ronda++
    this.desde = ahora
    this.hasta = ahora + duracion
    this.segundos = Math.ceil(duracion / 1000)
    this.ctx.actualizar()
  }

  equipoAdivina() {
    if (this.fase === 'dibuja') return this.equipoTurno
    if (this.fase === 'robo') return this.equipos.find(({ id }) => id !== this.equipoTurno.id)
    return null
  }

  candidatos() {
    const equipo = this.equipoAdivina()
    return this.ctx.jugadores().filter(({ id, conectado }) =>
      conectado && id !== this.dibujante && equipo?.miembros.includes(id))
  }

  tieneDibujo() {
    return this.dibujo.reduce((total, { puntos }) => total + puntos.length, 0) >= 2
  }

  trazos(id, trazos, t) {
    if (this.fase !== 'dibuja' || id !== this.dibujante || !this.aTiempo(t)) return
    if (!this.ctx.jugadores().some(jugador => jugador.id === id && !jugador.cpu && jugador.conectado)) return
    this.dibujo = acumularTrazos(this.dibujo, trazos)
    // Reúne varios lotes en una instantánea en vez de despertar a todos por cada lote.
    this.cambioDibujo = true
  }

  aTiempo(t) {
    return Number.isFinite(t) && t >= this.desde && t < this.hasta
  }

  onPlayerInput(id, input, t) {
    if (!this.equipoAdivina() || input?.tipo !== INPUT.COLOR || !Number.isInteger(input.valor) ||
        input.valor < 0 || input.valor >= this.opciones.length || !this.aTiempo(t) ||
        !this.tieneDibujo() || this.intentos.has(id) ||
        !this.candidatos().some(candidato => candidato.id === id)) return
    this.intentos.add(id)
    if (input.valor === this.correcta) {
      this.resolver(t, this.fase === 'robo' ? 'robo' : 'acierto', this.equipoAdivina())
      return
    }
    this.ctx.actualizar()
  }

  turnoCpu(id, dificultad) {
    if (!this.equipoAdivina() || !this.tieneDibujo() || this.intentos.has(id) ||
        !this.candidatos().some(jugador => jugador.id === id && jugador.cpu)) return null
    const ahora = this.ctx.ahora()
    if (!this.aTiempo(ahora)) return null
    const objetivo = this.turnosCpu.get(id)
    if (objetivo === undefined) {
      const demora = Object.hasOwn(RITMO_CPU, dificultad) ? RITMO_CPU[dificultad] : RITMO_CPU.normal
      this.turnosCpu.set(id, ahora + demora)
      return null
    }
    return ahora >= objetivo ? { tipo: INPUT.COLOR, valor: this.elegirColor() } : null
  }

  elegirColor() {
    // El apoyo de CPU elige entre las mismas opciones sin consultar la respuesta.
    return Math.floor(this.ctx.aleatorio() * this.opciones.length)
  }

  agotarIntentos(ahora) {
    if (!this.cooperativo && this.fase === 'dibuja' && this.tieneDibujo() &&
        this.equipos.some(equipo => equipo.id !== this.equipoTurno.id &&
          this.ctx.jugadores().some(({ id, conectado }) => conectado && equipo.miembros.includes(id)))) {
      this.intentos.clear()
      this.turnosCpu.clear()
      this.cambiarFase('robo', ahora, ROBO_MS)
      return
    }
    this.resolver(ahora, 'sin-acierto', null)
  }

  tick(ahora) {
    if (this.fase === 'fin') return
    if (this.fase === 'resultado') {
      if (ahora >= this.hasta) {
        if (this.agotado) this.terminar()
        else this.iniciarTurno(ahora)
      }
      return
    }
    const candidatos = this.candidatos()
    if (ahora >= this.hasta) return this.agotarIntentos(ahora)
    if (candidatos.length && candidatos.every(({ id }) => this.intentos.has(id))) return this.agotarIntentos(ahora)
    if (this.fase === 'dibuja' && !candidatos.length && !this.cooperativo && this.tieneDibujo() &&
        ahora - this.desde >= APOYO_MS) {
      if (this.elegirColor() === this.correcta) return this.resolver(ahora, 'apoyo', this.equipoTurno)
      return this.agotarIntentos(ahora)
    }
    const segundos = Math.ceil((this.hasta - ahora) / 1000)
    if (segundos !== this.segundos || this.cambioDibujo) {
      this.segundos = segundos
      this.cambioDibujo = false
      this.ctx.actualizar()
    }
  }

  marcar(palabra) {
    if (!palabra || this.ctx.opciones.prueba || this.mostradas.has(palabra.id)) return
    this.ctx.contenido.mostrado('palabras', palabra.id)
    this.mostradas.add(palabra.id)
  }

  resolver(ahora, motivo, equipo) {
    if (equipo) {
      const puntos = motivo === 'robo' ? 35 : 60
      for (const id of new Set(equipo.miembros)) this.ctx.sumarPuntos(id, puntos, 'Acierto colectivo')
    }
    const palabra = this.opciones[this.correcta]
    this.marcar(palabra)
    this.resultado = { motivo, equipo: equipo?.nombre, palabra: palabra?.palabra }
    this.cambiarFase('resultado', ahora, RESULTADO_MS)
  }

  terminar() {
    this.fase = 'fin'
    this.ctx.terminar()
  }

  getHostState() {
    const jugadores = this.ctx.jugadores()
    const equipos = this.equipos?.map(equipo => {
      const total = jugadores.filter(({ id }) => equipo.miembros.includes(id))
        .reduce((suma, { id, puntos }) => suma + (puntos ?? 0) - (this.puntosIniciales.get(id) ?? 0), 0)
      return { id: equipo.id, nombre: equipo.nombre, puntos: total / equipo.miembros.length }
    })
    return {
      fase: this.fase, cooperativo: this.cooperativo, equipos,
      turno: this.indice + 1, totalTurnos: this.turnos?.length, segundos: this.segundos,
      equipoTurno: this.equipoAdivina()?.nombre ?? this.equipoTurno?.nombre,
      dibujante: jugadores.find(({ id }) => id === this.dibujante)?.nombre,
      dibujo: this.dibujo,
      ...(this.fase === 'resultado' ? { resultado: this.resultado } : {}),
    }
  }

  getPlayerState(id) {
    if (this.fase === 'dibuja' && id === this.dibujante) {
      const palabra = this.opciones[this.correcta]
      this.marcar(palabra)
      return { mando: { modo: MANDO.DIBUJAR, titulo: 'Tu palabra', texto: palabra.palabra, dibujo: this.dibujo } }
    }
    if (this.equipoAdivina() && this.tieneDibujo() && this.candidatos().some(jugador => jugador.id === id)) {
      for (const palabra of this.opciones) this.marcar(palabra)
      return { mando: {
        modo: MANDO.COLORES, texto: this.fase === 'robo' ? '¡Roba el punto!' : '¿Qué está dibujando?',
        etiquetas: this.opciones.map(palabra => palabra.palabra), deshabilitados: [0, 1, 2, 3].slice(this.opciones.length),
        hecho: this.intentos.has(id),
      } }
    }
    return { mando: { modo: MANDO.ESPERA, texto: 'Mira el dibujo en la tele.' } }
  }
}
