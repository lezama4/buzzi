import JuegoBase from '../../core/compartido/JuegoBase.js'
import { FASE, FASE_CARGA, INPUT, MANDO } from '../../core/compartido/eventos.js'

const LIMITE_MS = 20000
const AUSENTE_MS = 6000
const RESULTADO_MS = 2500
const MAX_CARGA_MS = 1600
const TIEMPO_COMPOSTURA_MS = 700
const ANCHO_MARCO = 0.025
const MAX_EFECTO = 0.12
const ALTURA_PICADO = 0.22
const FACTOR_ALCANCE_PICADO = 1.15
const PUNTOS_REBOTE = 5
const TIROS_TANDA = 5
// Con 4 o 5 participantes la liguilla tiene 6 o 10 cruces: tandas más cortas y, si acaban igualadas,
// empate (1 punto cada uno) en vez de muerte súbita, para que dure ≤ 4 min.
const TIROS_TANDA_4 = 3
const TIROS_TANDA_5 = 2
export const FISICA_PREDETERMINADA = Object.freeze({ dispersionBase: 0.015, dispersionError: 0.12,
  dispersionPotencia: 0.06, alcanceMaximo: 0.22 })
const recortar = (valor, min, max) => Math.min(max, Math.max(min, valor))

function calcularRebote(resultado, contacto, parada, potencia) {
  let dx
  let dy
  if (resultado === 'poste') {
    dx = (contacto.x === 0 ? 1 : -1) * (.18 + .09 * potencia)
    dy = .14 + .07 * potencia
  } else if (resultado === 'larguero') {
    dx = (.5 - contacto.x) * .18
    dy = .22 + .12 * potencia
  } else {
    dx = recortar((contacto.x - parada.x) * 1.15, -.23, .23)
    dy = .19 + .08 * potencia
  }
  let x = recortar(contacto.x + dx, 0, 1)
  const y = recortar(contacto.y + dy, 0, 1)
  // En el borde inferior aún puede verse un desvío lateral corto.
  if (Math.hypot(x - contacto.x, y - contacto.y) < .08) {
    x = recortar(contacto.x + (contacto.x <= .5 ? .14 : -.14), 0, 1)
  }
  return Array.from({ length: PUNTOS_REBOTE }, (_, indice) => {
    const s = indice / (PUNTOS_REBOTE - 1)
    const avance = s * (2 - s)
    return { x: contacto.x + (x - contacto.x) * avance, y: contacto.y + (y - contacto.y) * avance }
  })
}

// La misma función resuelve los tiros de humanos y CPU usando solo datos del servidor.
export function resolverTiro({ objetivo, parada, cargaMs, tiempoParada, azar, efecto = 0, tipoTiro = 'normal', fisica = FISICA_PREDETERMINADA }) {
  const potencia = recortar(cargaMs / MAX_CARGA_MS, 0, 1)
  const compostura = 1 - recortar(Math.abs(cargaMs - TIEMPO_COMPOSTURA_MS) / TIEMPO_COMPOSTURA_MS, 0, 1)
  const dispersion = fisica.dispersionBase + fisica.dispersionError * (1 - compostura) + fisica.dispersionPotencia * potencia
  const curva = recortar(Number.isFinite(efecto) ? efecto : 0, -1, 1)
  const x = objetivo.x + curva * MAX_EFECTO * potencia + (azar() * 2 - 1) * dispersion
  const y = objetivo.y + (azar() * 2 - 1) * dispersion
  const larguero = x >= -ANCHO_MARCO && x <= 1 + ANCHO_MARCO && Math.abs(y) <= ANCHO_MARCO
  const poste = y >= -ANCHO_MARCO && y <= 1 && (Math.abs(x) <= ANCHO_MARCO || Math.abs(x - 1) <= ANCHO_MARCO)
  const fuera = x < 0 || x > 1 || y < 0 || y > 1
  const picado = tipoTiro === 'picado'
  const alcance = fisica.alcanceMaximo * recortar(tiempoParada / 1200, 0.35, 1) *
    (1 - potencia * 0.25) * (picado ? FACTOR_ALCANCE_PICADO : 1)
  const detenido = !fuera && !poste && !larguero && Math.hypot(x - parada.x, y - parada.y) <= alcance
  const resultado = larguero ? 'larguero' : poste ? 'poste' : fuera ? 'fuera' : detenido ? 'parada' : 'gol'
  const llegada = { x: recortar(x, 0, 1), y: recortar(y, 0, 1) }
  // El contacto es visual: x/y y la adjudicación conservan la resolución anterior.
  const contacto = resultado === 'poste' ? { x: x < .5 ? 0 : 1, y: llegada.y }
    : resultado === 'larguero' ? { x: llegada.x, y: 0 }
      : resultado === 'parada' ? llegada : null
  const trayectoria = Array.from({ length: 9 }, (_, indice) => {
    if (indice === 8 && contacto) return { ...contacto }
    const avance = indice / 8
    return { x: recortar(0.5 + ((contacto?.x ?? x) - 0.5) * avance + curva * 0.08 * 4 * avance * (1 - avance), 0, 1),
      y: recortar(1 + ((contacto?.y ?? y) - 1) * avance - (picado ? ALTURA_PICADO * 4 * avance * (1 - avance) : 0), 0, 1) }
  })
  return { resultado, ...llegada, potencia, compostura, efecto: curva,
    tipoTiro: picado ? 'picado' : 'normal', trayectoria,
    ...(contacto ? { rebote: calcularRebote(resultado, contacto, parada, potencia) } : {}),
  }
}

export default class Penaltis extends JuegoBase {
  init() {
    this.jugadores = this.ctx.jugadores()
    this.fisica = Object.fromEntries(Object.entries(FISICA_PREDETERMINADA).map(([clave, valor]) => {
      const configurado = this.ctx.opciones.fisica?.[clave]
      return [clave, Number.isFinite(configurado) ? recortar(configurado, 0, 0.5) : valor]
    }))
    this.empatePermitido = this.jugadores.length >= 4
    this.tanda = this.jugadores.length >= 5 ? TIROS_TANDA_5 : this.jugadores.length === 4 ? TIROS_TANDA_4 : TIROS_TANDA
    this.parejas = []
    for (let a = 0; a < this.jugadores.length; a++) {
      for (let b = a + 1; b < this.jugadores.length; b++) this.parejas.push([a, b])
    }
    this.clasificacion = this.jugadores.map(() => ({ puntos: 0, favor: 0, contra: 0, victorias: 0 }))
    this.encuentro = -1
    this.ronda = 0
    this.finalizada = false
    if (!this.parejas.length) {
      this.fase = 'esperando-rival'
      this.ctx.actualizar()
      return
    }
    this.siguienteEncuentro()
  }

  siguienteEncuentro() {
    this.encuentro++
    if (this.encuentro >= this.parejas.length) return this.finalizar()
    this.goles = [0, 0]
    this.tiros = [0, 0]
    this.historial = [[], []]
    this.siguienteTiro(0)
  }

  siguienteTiro(lado) {
    this.ronda++
    this.lado = lado
    this.tirador = this.parejas[this.encuentro][lado]
    this.portero = this.parejas[this.encuentro][1 - lado]
    this.fase = 'preparar'
    this.inicio = this.ctx.ahora()
    this.hasta = this.inicio + LIMITE_MS
    this.tiro = { objetivo: { x: 0.5, y: 0.5 }, efecto: 0, tipoTiro: 'normal', cargaInicio: null, cargaMs: null, bloqueado: false }
    this.parada = { objetivo: { x: 0.5, y: 0.5 }, confirmado: false, momento: null }
    this.planesCpu = new Map()
    this.ultimoApunte = new Map()
    this.apoyos = new Set()
    this.ultimo = null
    this.ctx.actualizar()
  }

  onPlayerInput(id, input, t) {
    if (this.finalizada || this.fase !== 'preparar' || !Number.isFinite(t) || t < this.inicio || t >= this.hasta) return
    const tirador = this.jugadores[this.tirador]
    const portero = this.jugadores[this.portero]
    if (!this.ctx.jugadores().some(j => j.id === id && (j.conectado || j.cpu))) return
    if (id !== tirador.id && id !== portero.id) {
      if (input?.tipo === INPUT.CONFIRMAR && !this.apoyos.has(id)) {
        this.apoyos.add(id)
        this.ctx.eventoHost('atril', { jugadorId: id, efecto: 'iluminar' })
        this.ctx.actualizar()
      }
      return
    }
    const esTirador = id === tirador.id
    if (input?.tipo === INPUT.APUNTAR && Number.isFinite(input.x) && Number.isFinite(input.y)) {
      if ((esTirador && this.tiro.bloqueado) || (!esTirador && this.parada.confirmado) ||
          t - (this.ultimoApunte.get(id) ?? -Infinity) < 100) return
      this.ultimoApunte.set(id, t)
      const objetivo = { x: recortar(input.x, 0, 1), y: recortar(input.y, 0, 1) }
      if (esTirador) this.tiro.objetivo = objetivo
      else this.parada.objetivo = objetivo
    } else if (esTirador && input?.tipo === INPUT.ELEGIR && ['picado', 'normal'].includes(input.valor) &&
        !this.tiro.bloqueado && this.tiro.cargaInicio === null) {
      this.tiro.tipoTiro = input.valor
    } else if (esTirador && input?.tipo === INPUT.GIRAR && Number.isFinite(input.valor) && !this.tiro.bloqueado) {
      this.tiro.efecto = recortar(input.valor, -1, 1)
    } else if (esTirador && input?.tipo === INPUT.SECUNDARIA && !this.tiro.bloqueado && this.tiro.cargaInicio !== null) {
      this.tiro.cargaInicio = null
      this.tiro.cargaMs = null
    } else if (esTirador && input?.tipo === INPUT.CARGAR && !this.tiro.bloqueado) {
      if (input.fase === FASE_CARGA.INICIO && this.tiro.cargaInicio === null) this.tiro.cargaInicio = t
      else if (input.fase === FASE_CARGA.FIN && this.tiro.cargaInicio !== null) {
        this.tiro.cargaMs = recortar(t - this.tiro.cargaInicio, 0, MAX_CARGA_MS)
        this.tiro.bloqueado = true
      } else return
    } else if (!esTirador && input?.tipo === INPUT.CONFIRMAR && !this.parada.confirmado) {
      this.parada.confirmado = true
      this.parada.momento = t
    } else return
    if (this.tiro.bloqueado && this.parada.confirmado) this.resolver(t)
    else this.ctx.actualizar()
  }

  resolver(ahora, agotado = false) {
    if (this.fase !== 'preparar') return
    const tiro = agotado ? { resultado: 'tiempo', x: null, y: null, potencia: null, compostura: null, efecto: 0, trayectoria: [] }
      : resolverTiro({ objetivo: this.tiro.objetivo, parada: this.parada.objetivo,
        cargaMs: this.tiro.cargaMs, efecto: this.tiro.efecto, tipoTiro: this.tiro.tipoTiro,
        tiempoParada: Math.max(0, ahora - (this.parada.momento ?? ahora)), azar: this.ctx.aleatorio, fisica: this.fisica })
    this.tiros[this.lado]++
    const gol = tiro.resultado === 'gol'
    if (gol) this.goles[this.lado]++
    this.historial[this.lado].push(gol)
    this.ultimo = { ...tiro, tiradorId: this.jugadores[this.tirador].id, porteroId: this.jugadores[this.portero].id,
      objetivo: { ...this.tiro.objetivo }, parada: { ...this.parada.objetivo } }
    this.fase = 'resultado'
    this.hasta = ahora + RESULTADO_MS
    this.ctx.eventoHost('sonido', { nombre: gol ? 'acierto' : 'fallo' })
    this.ctx.presentador?.(gol ? 'acierto-espectacular' : 'fallo-tonto', { jugadorId: this.jugadores[this.tirador].id })
    this.ctx.actualizar()
  }

  encuentroTerminado() {
    return this.tiros[0] >= this.tanda && this.tiros[0] === this.tiros[1] &&
      (this.empatePermitido || this.goles[0] !== this.goles[1])
  }

  cerrarEncuentro() {
    const [a, b] = this.parejas[this.encuentro]
    this.clasificacion[a].favor += this.goles[0]
    this.clasificacion[a].contra += this.goles[1]
    this.clasificacion[b].favor += this.goles[1]
    this.clasificacion[b].contra += this.goles[0]
    if (this.goles[0] === this.goles[1]) {
      this.clasificacion[a].puntos++
      this.clasificacion[b].puntos++
      return this.siguienteEncuentro()
    }
    const ganador = this.goles[0] > this.goles[1] ? a : b
    this.clasificacion[ganador].puntos += 3
    this.clasificacion[ganador].victorias++
    this.siguienteEncuentro()
  }

  // ¿Sigue este jugador en la sala? Las CPU siempre están.
  presente(indice) {
    const id = this.jugadores[indice].id
    return this.ctx.jugadores().some(jugador => jugador.id === id && (jugador.conectado || jugador.cpu))
  }

  tick(ahora) {
    if (this.finalizada || this.fase === 'esperando-rival') return
    if (ahora < this.hasta) {
      // Un mando sin batería no puede tener a todos esperando 20 s en cada tiro: pasado un margen
      // para volver, el portero ausente se queda en el centro y el turno del tirador ausente se agota.
      if (this.fase !== 'preparar' || ahora < this.inicio + AUSENTE_MS) return
      if (!this.parada.confirmado && !this.presente(this.portero)) {
        this.parada.confirmado = true
        this.parada.momento = ahora
        if (this.tiro.bloqueado) return this.resolver(ahora)
        this.ctx.actualizar()
      }
      if (this.tiro.bloqueado || this.presente(this.tirador)) return
    }
    if (this.fase === 'resultado') {
      if (this.encuentroTerminado()) this.cerrarEncuentro()
      else this.siguienteTiro(1 - this.lado)
      return
    }
    const agotado = !this.tiro.bloqueado
    if (!this.parada.confirmado) {
      this.parada.confirmado = true
      this.parada.momento = ahora
    }
    this.resolver(ahora, agotado)
  }

  turnoCpu(id, dificultad) {
    if (this.finalizada || this.fase !== 'preparar') return null
    const jugador = this.jugadores.find(j => j.id === id && j.cpu)
    if (!jugador || ![this.jugadores[this.tirador].id, this.jugadores[this.portero].id].includes(id)) return null
    const esTirador = id === this.jugadores[this.tirador].id
    const ahora = this.ctx.ahora()
    if (!this.planesCpu.has(id)) {
      const espera = dificultad === 'dificil' ? 1000 : dificultad === 'facil' ? 1900 : 1400
      const variacion = dificultad === 'dificil' ? 120 : dificultad === 'facil' ? 600 : 300
      this.planesCpu.set(id, { cuando: this.inicio + espera, paso: 0,
        x: 0.12 + this.ctx.aleatorio() * 0.76, y: 0.15 + this.ctx.aleatorio() * 0.7,
        carga: TIEMPO_COMPOSTURA_MS + (this.ctx.aleatorio() * 2 - 1) * variacion,
        efecto: (this.ctx.aleatorio() * 2 - 1) * (dificultad === 'dificil' ? 0.35 : 0.7),
        tipoTiro: this.ctx.aleatorio() < 0.2 ? 'picado' : 'normal' })
    }
    const plan = this.planesCpu.get(id)
    if (ahora < plan.cuando) return null
    if (plan.paso === 0) {
      plan.paso = 1
      plan.cuando = ahora + 300
      return { tipo: INPUT.APUNTAR, x: plan.x, y: plan.y }
    }
    if (!esTirador && plan.paso === 1) {
      plan.paso = 3
      return { tipo: INPUT.CONFIRMAR }
    }
    if (esTirador && plan.paso === 1) {
      plan.paso = 2
      plan.cuando = ahora + 100
      return { tipo: INPUT.GIRAR, valor: plan.efecto }
    }
    if (esTirador && plan.paso === 2) {
      plan.paso = 3
      plan.cuando = ahora + 100
      return { tipo: INPUT.ELEGIR, valor: plan.tipoTiro }
    }
    if (esTirador && plan.paso === 3) {
      plan.paso = 4
      plan.cuando = ahora + plan.carga
      return { tipo: INPUT.CARGAR, fase: FASE_CARGA.INICIO }
    }
    if (esTirador && plan.paso === 4) {
      plan.paso = 5
      return { tipo: INPUT.CARGAR, fase: FASE_CARGA.FIN }
    }
    return null
  }

  finalizar() {
    if (this.finalizada) return
    this.finalizada = true
    const resultados = this.resultados()
    for (const resultado of resultados) if (resultado.puntos) this.ctx.sumarPuntos(resultado.jugadorId, resultado.puntos, 'Liguilla de penaltis')
    this.ctx.terminar(resultados)
  }

  resultados() {
    const orden = this.jugadores.map((jugador, i) => ({ jugadorId: jugador.id, ...this.clasificacion[i] }))
      .sort((a, b) => b.puntos - a.puntos || (b.favor - b.contra) - (a.favor - a.contra) || b.favor - a.favor)
    let puesto = 0
    return orden.map((resultado, indice) => {
      const anterior = orden[indice - 1]
      const empate = anterior && anterior.puntos === resultado.puntos &&
        anterior.favor - anterior.contra === resultado.favor - resultado.contra && anterior.favor === resultado.favor
      if (!empate) puesto = indice + 1
      return { ...resultado, puesto }
    })
  }

  getHostState() {
    const pareja = this.parejas[this.encuentro] ?? []
    // resultados() lee el acumulado, que solo cambia al cerrar un encuentro.
    const clasificacion = this.jugadores.length >= 3
      ? this.resultados().map(({ jugadorId, puesto, puntos, favor, contra }) => ({
        jugadorId, nombre: this.jugadores.find(({ id }) => id === jugadorId).nombre,
        puesto, puntos, favor, contra,
      }))
      : null
    return { fase: FASE.JUGANDO, juego: { id: 'penaltis', meta: this.ctx.meta, estado: {
      fase: this.fase, ronda: this.ronda, encuentro: this.encuentro + 1, totalEncuentros: this.parejas.length,
      jugadores: pareja.map(i => ({ id: this.jugadores[i].id, nombre: this.jugadores[i].nombre, color: this.jugadores[i].color })),
      tiradorId: this.jugadores[this.tirador]?.id ?? null, porteroId: this.jugadores[this.portero]?.id ?? null,
      goles: [...(this.goles ?? [])], tiros: [...(this.tiros ?? [])], historial: (this.historial ?? []).map(lista => [...lista]),
      muerteSubita: Boolean(!this.empatePermitido && this.tiros && this.tiros[0] >= this.tanda && this.tiros[1] >= this.tanda),
      ultimo: this.fase === 'resultado' ? this.ultimo : null,
      ...(clasificacion ? { clasificacion } : {}),
    } } }
  }

  getPlayerState(id) {
    if (this.fase !== 'preparar') return { fase: FASE.JUGANDO, mando: { modo: MANDO.ESPERA, texto: 'Mira el resultado en la tele' } }
    const esTirador = this.jugadores[this.tirador].id === id
    const esPortero = this.jugadores[this.portero].id === id
    if (!esTirador && !esPortero) return { fase: FASE.JUGANDO, mando: { modo: MANDO.APUNTAR, rol: 'espectador',
      texto: '¡Anima al equipo!', hecho: this.apoyos.has(id) } }
    const propio = esTirador ? this.tiro : this.parada
    return { fase: FASE.JUGANDO, mando: { modo: MANDO.APUNTAR, rol: esTirador ? 'tirador' : 'portero',
      objetivo: { ...propio.objetivo }, efecto: esTirador ? this.tiro.efecto : undefined,
      ...(esTirador ? { tipoTiro: this.tiro.tipoTiro } : {}),
      cargaTranscurridaMs: esTirador && this.tiro.cargaInicio !== null ? Math.max(0, this.ctx.ahora() - this.tiro.cargaInicio) : 0,
      cargando: esTirador && this.tiro.cargaInicio !== null && !this.tiro.bloqueado,
      hecho: esTirador ? this.tiro.bloqueado : this.parada.confirmado } }
  }
}
