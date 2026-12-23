import JuegoBase from '../../core/compartido/JuegoBase.js'
import { FASE, FASE_CARGA, INPUT, MANDO } from '../../core/compartido/eventos.js'

// Plantilla pública del Athletic Club 2026/27 consultada el 22-12-2026.
// La elección es visual y no modifica las capacidades ni el perfil familiar.
const PLANTILLA = Object.freeze([
  ['Unai Simón', 1], ['Padilla', 13], ['Vivian', 3], ['Paredes', 4], ['Yeray', 5],
  ['Areso', 12], ['Laporte', 14], ['H. Rincón', 15], ['Yuri', 17], ['Johaneko', 31], ['Egiluz', null],
  ['Prados', 6], ['O. Sancet', 8], ['R. de Galarreta', 16], ['Jauregizar', 18], ['Rego', 20],
  ['Gerenabarrena', 24], ['Canales', 28], ['Selton', 44], ['Berenguer', 7], ['Iñaki Williams', 9],
  ['Nico Williams', 10], ['Guruzeta', 11], ['Maroan', 21], ['Nico Serrano', 22], ['Navarro', 23],
  ['Djaló', 25], ['Imga', 33], ['Vizcay', 34], ['Conde', 35],
].map(([nombre, dorsal], indice) => Object.freeze({ id: `athletic-${indice}`, nombre, dorsal })))
const SELECCION_MS = 20000
const LIMITE_MS = 20000
const AUSENTE_MS = 6000
const RESULTADO_MS = 2500
// Lo que tarda el balón en llegar en la tele: antes de eso, ni el sonido ni el presentador dicen qué pasa.
const LLEGADA_MS = 1110
const MAX_CARGA_MS = 1600
const TIEMPO_COMPOSTURA_MS = 700
const ANCHO_MARCO = 0.025
const MAX_EFECTO = 0.12
const ALTURA_PICADO = 0.22
const FACTOR_ALCANCE_PICADO = 1.15
const PUNTOS_REBOTE = 5
const TIROS_TANDA = 5
// Desempate: el portero llega más lejos en cada ronda, igual para los dos. Con un tope: si parase siempre,
// tampoco acabaría. Simulado, se resuelve en 2 o 3 rondas de media.
const ALCANCE_DESEMPATE = [1, 1.35, 1.7, 2]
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
    this.tanda = TIROS_TANDA
    // El ganador se queda (Koldo, 2026-12-22): siempre 1 contra 1; quien gana espera al siguiente de la cola.
    this.cola = this.ordenDeEntrada()
    this.enPie = this.cola.shift()
    this.pareja = []
    this.totalEncuentros = this.cola.length
    this.clasificacion = this.jugadores.map(() => ({ victorias: 0, favor: 0, contra: 0 }))
    this.encuentro = -1
    this.ronda = 0
    this.finalizada = false
    this.futbolistas = new Map()
    this.listosSeleccion = new Set(this.jugadores.filter(jugador => jugador.cpu).map(jugador => jugador.id))
    if (!this.totalEncuentros) {
      this.fase = 'esperando-rival'
      this.ctx.actualizar()
      return
    }
    this.siguienteEncuentro()
    this.fase = 'seleccion'
    this.inicioSeleccion = this.ctx.ahora()
    this.hasta = this.inicioSeleccion + SELECCION_MS
    this.ctx.actualizar()
  }

  // Entrar el último es una ventaja (menos duelos): con tres o más, el orden se sortea.
  ordenDeEntrada() {
    const orden = this.jugadores.map((_, indice) => indice)
    if (orden.length < 3) return orden
    for (let i = orden.length - 1; i > 0; i--) {
      const j = Math.floor(this.ctx.aleatorio() * (i + 1))
      ;[orden[i], orden[j]] = [orden[j], orden[i]]
    }
    return orden
  }

  siguienteEncuentro() {
    this.encuentro++
    if (!this.cola.length) return this.finalizar()
    // Quien se ha quedado sin móvil cede el turno: así tiene tiempo de volver.
    const presente = this.cola.findIndex(indice => this.presente(indice))
    const [retador] = this.cola.splice(Math.max(0, presente), 1)
    this.pareja = [this.enPie, retador]
    this.sinTirar = 0
    this.goles = [0, 0]
    this.tiros = [0, 0]
    this.historial = [[], []]
    this.siguienteTiro(0)
  }

  siguienteTiro(lado) {
    this.ronda++
    this.lado = lado
    this.tirador = this.pareja[lado]
    this.portero = this.pareja[1 - lado]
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
    if (this.finalizada || !Number.isFinite(t)) return
    if (this.fase === 'seleccion') {
      if (t < this.inicioSeleccion || t >= this.hasta || this.listosSeleccion.has(id) ||
          !this.ctx.jugadores().some(j => j.id === id && j.conectado && !j.cpu)) return
      if (input?.tipo === INPUT.CONFIRMAR) {
        this.listosSeleccion.add(id)
        if (this.jugadores.every(jugador => this.listosSeleccion.has(jugador.id))) this.siguienteTiro(0)
        else this.ctx.actualizar()
        return
      }
      if (input?.tipo !== INPUT.ELEGIR) return
      if (input.valor === 'perfil') this.futbolistas.delete(id)
      else {
        const elegido = PLANTILLA.find(futbolista => futbolista.id === input.valor)
        if (!elegido) return
        this.futbolistas.set(id, elegido)
      }
      this.ctx.actualizar()
      return
    }
    if (this.fase !== 'preparar' || t < this.inicio || t >= this.hasta) return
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
        // En el desempate no se penaliza al portero que se decide tarde.
        tiempoParada: this.tiros[this.lado] >= this.tanda ? 1200 : Math.max(0, ahora - (this.parada.momento ?? ahora)), azar: this.ctx.aleatorio, fisica: this.fisicaDelTiro() })
    this.tiros[this.lado]++
    this.sinTirar = agotado ? this.sinTirar + 1 : 0
    const gol = tiro.resultado === 'gol'
    if (gol) this.goles[this.lado]++
    this.historial[this.lado].push(gol)
    this.ultimo = { ...tiro, tiradorId: this.jugadores[this.tirador].id, porteroId: this.jugadores[this.portero].id,
      objetivo: { ...this.tiro.objetivo }, parada: { ...this.parada.objetivo } }
    this.fase = 'resultado'
    this.hasta = ahora + RESULTADO_MS
    this.reaccion = { cuando: agotado ? ahora : ahora + LLEGADA_MS, gol, jugadorId: this.jugadores[this.tirador].id }
    this.reaccionar(ahora)
    this.ctx.actualizar()
  }

  reaccionar(ahora) {
    if (!this.reaccion || ahora < this.reaccion.cuando) return
    const { gol, jugadorId } = this.reaccion
    this.reaccion = null
    this.ctx.eventoHost('sonido', { nombre: gol ? 'acierto' : 'fallo' })
    this.ctx.presentador?.(gol ? 'acierto-espectacular' : 'fallo-tonto', { jugadorId })
  }

  encuentroTerminado() {
    // Empatados hay desempate, tiro a tiro. Solo se corta si ya no tira nadie: los dos han dejado los móviles.
    return this.tiros[0] >= this.tanda && this.tiros[0] === this.tiros[1] &&
      (this.goles[0] !== this.goles[1] || this.sinTirar >= 2)
  }

  fisicaDelTiro() {
    // tiros[lado] aún no cuenta este: los dos tiros de una misma ronda tienen la misma dificultad.
    const rondas = Math.max(0, this.tiros[this.lado] - this.tanda + 1)
    if (!rondas) return this.fisica
    return { ...this.fisica, alcanceMaximo: this.fisica.alcanceMaximo * ALCANCE_DESEMPATE[Math.min(rondas, 3)] }
  }

  enDesempate() {
    if (!this.tiros) return false
    const [a, b] = this.tiros
    return Math.max(a, b) > this.tanda || (this.fase === 'preparar' && a >= this.tanda && b >= this.tanda)
  }

  cerrarEncuentro() {
    const [a, b] = this.pareja
    this.clasificacion[a].favor += this.goles[0]
    this.clasificacion[a].contra += this.goles[1]
    this.clasificacion[b].favor += this.goles[1]
    this.clasificacion[b].contra += this.goles[0]
    this.enPie = this.goles[1] > this.goles[0] ? b : a
    this.clasificacion[this.enPie].victorias++
    this.siguienteEncuentro()
  }

  // ¿Sigue este jugador en la sala? Las CPU siempre están.
  presente(indice) {
    const id = this.jugadores[indice].id
    return this.ctx.jugadores().some(jugador => jugador.id === id && (jugador.conectado || jugador.cpu))
  }

  tick(ahora) {
    if (this.finalizada || this.fase === 'esperando-rival') return
    this.reaccionar(ahora)
    if (this.fase === 'seleccion') {
      if (ahora >= this.hasta) this.siguienteTiro(0)
      return
    }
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
    for (const resultado of resultados) this.ctx.sumarPuntos(resultado.jugadorId, resultado.puntos, 'Duelo de penaltis')
    this.ctx.terminar(resultados)
  }

  // Primero, quien sigue en pie; después, por duelos ganados y goles. Los puntos son los de las carreras.
  resultados() {
    const enPie = this.encuentro > 0 ? this.enPie : null
    const orden = this.jugadores.map((jugador, i) => ({ jugadorId: jugador.id, enPie: i === enPie, ...this.clasificacion[i] }))
      .sort((a, b) => b.enPie - a.enPie || b.victorias - a.victorias ||
        (b.favor - b.contra) - (a.favor - a.contra) || b.favor - a.favor)
    let puesto = 0
    return orden.map((resultado, indice) => {
      const anterior = orden[indice - 1]
      const empate = anterior && !anterior.enPie && anterior.victorias === resultado.victorias &&
        anterior.favor - anterior.contra === resultado.favor - resultado.contra && anterior.favor === resultado.favor
      if (!empate) puesto = indice + 1
      return { ...resultado, puesto, puntos: Math.max(20, 120 - puesto * 20) }
    })
  }

  // Lo que la tele cuenta de cada uno mientras se juega.
  situacion(id) {
    const indice = this.jugadores.findIndex(jugador => jugador.id === id)
    if (this.pareja.includes(indice)) return 'juega'
    return this.cola.includes(indice) ? 'espera' : 'fuera'
  }

  getHostState() {
    const pareja = this.pareja
    // resultados() lee el acumulado, que solo cambia al cerrar un encuentro.
    const clasificacion = this.jugadores.length >= 3
      ? this.resultados().map(({ jugadorId, puesto, victorias, favor, contra, enPie }) => ({
        jugadorId, nombre: this.jugadores.find(({ id }) => id === jugadorId).nombre,
        puesto, victorias, favor, contra, enPie, situacion: this.situacion(jugadorId),
      }))
      : null
    return { fase: FASE.JUGANDO, juego: { id: 'penaltis', meta: this.ctx.meta, estado: {
      fase: this.fase, ronda: this.ronda, encuentro: this.encuentro + 1, totalEncuentros: this.totalEncuentros,
      plazas: this.jugadores.filter(jugador => !jugador.cpu).map(({ id, nombre }) => ({ id, nombre })),
      jugadores: pareja.map(i => ({ id: this.jugadores[i].id, nombre: this.jugadores[i].nombre, color: this.jugadores[i].color,
        futbolista: this.futbolistas.get(this.jugadores[i].id) ?? null })),
      tiradorId: this.jugadores[this.tirador]?.id ?? null, porteroId: this.jugadores[this.portero]?.id ?? null,
      goles: [...(this.goles ?? [])], tiros: [...(this.tiros ?? [])], historial: (this.historial ?? []).map(lista => [...lista]),
      muerteSubita: this.enDesempate(),
      ultimo: this.fase === 'resultado' ? this.ultimo : null,
      ...(clasificacion ? { clasificacion } : {}),
    } } }
  }

  getPlayerState(id) {
    if (this.fase === 'seleccion') return { fase: FASE.JUGANDO, mando: { modo: MANDO.APUNTAR, rol: 'seleccion',
      futbolistas: PLANTILLA, elegido: this.futbolistas.get(id)?.id ?? 'perfil', hecho: this.listosSeleccion.has(id),
      segundos: Math.max(0, Math.ceil((this.hasta - this.ctx.ahora()) / 1000)) } }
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
