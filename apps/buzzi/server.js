import { ACCION, FASE, INPUT, MANDO } from '../../core/compartido/eventos.js'
import JuegoBase from '../../core/compartido/JuegoBase.js'
import { normalizarAccion } from '../../core/entrada/acciones.js'
import { acumularTrazos } from '../../core/entrada/dibujo.js'
import { repartirEquipos } from './equipos.js'
import { vecesDe } from '../../core/compartido/veces.js'

const CORTINILLA_MS = 2500
const RULETA_MS = 6000
const DIBUJO_EQUIPOS = 'pictionary-equipos'
// Premio de La bomba: pequeño, para que nadie se hunda ni se escape de golpe.
const PUNTOS_BOMBA = 15
const modoDeJuego = cantidad => cantidad === 1 ? 'reto' : cantidad === 2 ? 'duelo' : 'normal'
// La rápida juega unos pocos minijuegos distintos, al azar.
export const MINIJUEGOS_RAPIDA = 10

// Elige al azar los de la rápida. `jugados` son los ids ya jugados, del más antiguo al más reciente, también
// de otras noches: primero salen los que no se han jugado y no vuelve ninguno hasta dar la vuelta a todos.
// Son diez juegos distintos y cada uno se juega las veces que se haya puesto, sin recortar (decisión de Koldo).
export function sortearRapida(juegos, aleatorio, jugados = [], veces = () => 1) {
  const barajar = lista => {
    const copia = [...lista]
    for (let i = copia.length - 1; i > 0; i--) {
      const j = Math.floor(aleatorio() * (i + 1))
      const cambio = copia[i]
      copia[i] = copia[j]
      copia[j] = cambio
    }
    return copia
  }
  const orden = ({ meta }) => jugados.indexOf(meta.id)
  const nuevos = barajar(juegos.filter(juego => orden(juego) < 0))
  const vistos = juegos.filter(juego => orden(juego) >= 0).sort((a, b) => orden(a) - orden(b))
  // Los que falten se sortean entre los más antiguos, dejando fuera las dos últimas partidas si se puede.
  const faltan = Math.max(0, MINIJUEGOS_RAPIDA - nuevos.length)
  const antiguos = barajar(vistos.slice(0, Math.max(faltan, vistos.length - 2 * MINIJUEGOS_RAPIDA)))
  const elegidos = [...nuevos, ...antiguos].slice(0, MINIJUEGOS_RAPIDA)
  // Se juegan en el orden de la lista de la rápida, para que el ritmo de la noche no cambie.
  return juegos.filter(juego => elegidos.includes(juego)).flatMap(juego => Array(veces(juego.meta.id)).fill(juego))
}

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
    this.repeticiones = []
    // Minijuegos ya explicados esta noche: en la memoria de la sesión, que sobrevive a la partida y al reinicio.
    const memoria = ctx.memoria ?? new Map()
    if (!memoria.has('minijuegos')) memoria.set('minijuegos', new Set())
    this.jugados = memoria.get('minijuegos')
    this.entendidos = new Set()
    this.narrando = false
    this.puntosAntes = new Map()
    this.ronda = null
    this.bomba = null
    this.puntosDobles = true
    this.usarBomba = false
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
  get repeticion() { return this.repeticiones[this.indice] ?? null }
  get final() { return this.indice === this.secuencia.length - 1 }

  // Por dónde va la partida, para el comentarista del núcleo. Con el último marcador ya no queda nada por jugar.
  progreso() {
    if (this.indice < 0 || (this.final && this.fase === FASE.MARCADOR)) return null
    return { ronda: this.indice + 1, rondas: this.secuencia.length }
  }
  // La última ronda vale el doble si la opción está activa (por defecto, sí).
  get dobles() { return this.final && this.puntosDobles }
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
      ? this.sala.jugadores.map(({ id, puntos, nombre }) => ({
        jugadorId: id, puntos, puntosAntes: this.puntosAntes.get(id) ?? puntos,
        ...(this.dobles ? { doble: true } : {}),
        ...(this.bomba?.jugadorId === id ? { bomba: this.bomba.puntos, bombaNombre: nombre } : {}),
      })).sort((a, b) => b.puntos - a.puntos)
      : []
    return {
      fase: this.fase, marcador,
      juego: this.actual ? {
        id: this.actual.meta.id, meta: this.actual.meta, numero: this.indice + 1,
        sorteo: this.sorteo, cooperativo: this.cooperativo, equipos: this.clasificacionEquipos(),
        total: this.secuencia.length, rondaFinal: this.dobles, bomba: this.bomba,
        repeticion: this.repeticion,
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
    this.avisoFinal(mando, yo)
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

  // Textos del mando para los finales con suerte (solo cuando el mando espera).
  avisoFinal(mando, yo) {
    if (mando.modo !== MANDO.ESPERA || mando.titulo) return
    if (this.fase === FASE.CORTINILLA && this.dobles) {
      mando.titulo = '✨ Puntos dobles'
      mando.texto = 'Esta última ronda vale el doble.'
    }
    if (this.fase === FASE.MARCADOR && this.bomba) {
      const toca = this.bomba.jugadorId === yo.id
      const elegido = this.sala.jugadores.find(j => j.id === this.bomba.jugadorId)
      mando.titulo = '💣 La bomba'
      mando.texto = toca
        ? `¡Ha estallado sobre ti en confeti! +${this.bomba.puntos} puntos.`
        : `Ha estallado sobre ${elegido?.nombre ?? 'alguien'}: +${this.bomba.puntos} puntos.`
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

    if (accion === ACCION.NARRANDO && this.fase === FASE.EXPLICACION) return this.narrar(datos.activo)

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

  // `guardadas`: cuántas partidas se juegan de cada minijuego ({ id: n }).
  static planificar(registro, partidaRapida, cantidad, datos, numCpu, contenido, guardadas) {
    const compatibles = this.elegirMinijuegos(registro, partidaRapida, cantidad, datos, numCpu)
    const avisos = []
    const juegos = compatibles.filter(({ meta, Clase }) => {
      if (meta.usa_contenido === false) return true
      // Con banco propio nunca se queda sin nada: si se acaba lo nuevo, vuelve lo más antiguo (jugar()).
      if (contenido?.renovable?.(meta.id)) return true
      const restante = contenido?.restanteMinijuego?.(meta.id) ?? (meta.usa_contenido ? 0 : null)
      if (restante === null || restante >= 2 * (Clase?.elementosPorPartida ?? 1)) return true
      const motivo = contenido?.motivoMinijuego?.(meta.id) ?? undefined
      avisos.push({ id: meta.id, nombre: meta.nombre, restante, ...(motivo ? { motivo } : {}) })
      return restante > 0
    })
    const agotados = avisos.filter(({ restante }) => restante === 0)
    // La rápida puede omitir agotados; una selección explícita no se cambia a escondidas.
    const error = agotados.length && (datos?.modo === 'manual' || !juegos.length)
      ? agotados.find(({ motivo }) => motivo)?.motivo ??
        'Ya no quedan cosas nuevas en: ' + agotados.map(({ nombre }) => nombre).join(', ') + '. Elige otro minijuego.'
      : null
    const veces = Object.fromEntries(juegos.map(({ meta }) => [meta.id, vecesDe(guardadas, meta.id)]))
    return { modo: modoDeJuego(cantidad), juegos: error ? [] : juegos, avisos, error, veces }
  }

  empezar(datos) {
    const conectados = this.sala.jugadores.filter(({ conectado }) => conectado)
    const numCpu = conectados.filter(j => j.cpu).length
    const plan = Partida.planificar(this.registro, this.partidaRapida, conectados.length, datos, numCpu, this.ctx.contenido,
      this.ctx.recuerdos?.leer('vecesMinijuegos'))
    if (!plan.juegos.length) return
    const veces = id => plan.veces[id] ?? 1
    this.secuencia = plan.juegos.flatMap(juego => Array(veces(juego.meta.id)).fill(juego))
    if (datos?.modo === 'rapida') {
      this.secuencia = sortearRapida(plan.juegos, this.aleatorio ?? (() => 0), this.leerJugados(), veces)
    }
    // Qué partida es de las seguidas del mismo juego. Una lista que trae el juego escrito dos veces no cuenta.
    this.repeticiones = this.secuencia.map(({ meta }, indice) => {
      const primera = this.secuencia.findIndex(otro => otro.meta.id === meta.id)
      const total = this.secuencia.filter(otro => otro.meta.id === meta.id).length
      return veces(meta.id) > 1 && total > 1 ? { vez: indice - primera + 1, de: total } : null
    })
    this.modo = plan.modo
    this.numJugadores = conectados.length
    this.porEquipos = datos.porEquipos === true
    this.puntosDobles = this.opcionFinal('puntosDobles', datos, true)
    this.usarBomba = this.opcionFinal('bomba', datos, false)
    this.bomba = null
    this.equipos = null
    this.cortinilla()
  }

  // Orden: lo que pide la partida, las opciones de la sala, el manifest y, al final, el valor por defecto.
  opcionFinal(nombre, datos, porDefecto) {
    const fuentes = [datos, this.ctx.opciones, this.ctx.meta?.finales]
    const valor = fuentes.map(fuente => fuente?.[nombre]).find(v => typeof v === 'boolean')
    return valor ?? porDefecto
  }

  // La bomba cae sobre alguien al azar (decide el servidor) y estalla en puntos.
  soltarBomba() {
    const candidatos = this.sala.jugadores
    if (!this.usarBomba || this.bomba || candidatos.length < 2) return
    const sorteado = candidatos[Math.floor((this.aleatorio?.() ?? 0) * candidatos.length)]
    sorteado.puntos += PUNTOS_BOMBA
    this.bomba = { jugadorId: sorteado.id, puntos: PUNTOS_BOMBA }
    this.ctx.presentador?.('bomba', { jugadorId: sorteado.id, prioridad: 'alta' })
    this.eventoHost('sonido', { nombre: 'fanfarria' })
  }

  cambiarFase(fase) {
    this.sala.fase = fase
    if (fase === FASE.PODIO && this.ctx.terminar) return this.ctx.terminar(this.resultados())
    this.notificar()
  }

  leerJugados() {
    const jugados = this.ctx.recuerdos?.leer('ultimaRapida')
    return Array.isArray(jugados) ? jugados : []
  }

  // Se apunta cada juego al salir (también los elegidos a mano), no la partida entera: si se deja a medias,
  // los que no llegaron a salir siguen contando como nuevos.
  apuntarJugado(id) {
    this.ctx.recuerdos?.guardar('ultimaRapida', [...this.leerJugados().filter(otro => otro !== id), id])
  }

  cortinilla() {
    this.indice++
    this.apuntarJugado(this.actual.meta.id)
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
    this.narrando = false
    // Se anuncia una sola vez, ya con la cortinilla pasada (así no tapa el saludo inicial).
    if (this.dobles && !this.anunciadoDobles) this.ctx.presentador?.('puntos-dobles', { prioridad: 'alta' })
    if (this.dobles) this.anunciadoDobles = true
    // Repetir el juego que se acaba de jugar no necesita otra explicación: directos a por la revancha.
    if (this.repeticion?.vez > 1) return this.jugar()
    this.cambiarFase(FASE.EXPLICACION)
  }

  // La tele avisa de que el presentador está leyendo la explicación: aunque todos digan «¡Entendido!»,
  // se espera a que acabe. Sin tele, sin voz o en silencio nunca avisa y no se espera a nadie.
  narrar(activo) {
    this.narrando = activo
    if (!activo) this.cambioJugadores()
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
      if (!this.narrando && conectados.length && conectados.every(jugador => this.entendidos.has(jugador.id))) return this.jugar()
    }
    this.notificar()
  }

  jugar(prueba = false) {
    const { meta, Clase } = this.actual
    // Antes de cada partida se asegura contenido: primero lo que no ha salido y, si no llega, lo más antiguo.
    if (!prueba) this.ctx.contenido?.renovarMinijuego?.(meta.id, Clase.elementosPorPartida ?? 1)
    const ronda = { prueba }
    const rondaFinal = this.dobles
    // El ctx solo puede modificar la partida entre la construcción y el cierre.
    const vigente = () => this.ronda === ronda && ronda.juego
    const ctx = {
      id: meta.id, meta, opciones: {
        prueba, rondaFinal, modo: this.modo, numJugadores: this.numJugadores,
        equipos: this.equiposActuales, cooperativo: this.cooperativo,
      },
      jugadores: () => this.jugadores(),
      contenido: this.ctx.contenido?.paraMinijuego(meta.id, prueba),
      // Juegos que generan su contenido (ritmos, tiempos): la firma queda en el historial y no se repite.
      // En la ronda de prueba no se gasta ninguna firma.
      recorrido: crear => prueba ? crear() : this.ctx.contenido?.recorrido?.(meta.id, crear) ?? crear(),
      audio: this.ctx.audio,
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
      // El presentador recibe además qué minijuego es y por qué ronda va, para sus frases con contexto.
      presentador: (tipo, opciones) => {
        if (!vigente()) return
        const partida = { juego: meta?.nombre, ronda: this.indice + 1, rondas: this.secuencia.length }
        this.ctx.presentador?.(tipo, { ...opciones, datos: { ...partida, ...opciones?.datos } })
      },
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
    // Los clips de voz no sobreviven al minijuego que los pidió.
    this.ctx.audio?.limpiar()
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
    // La bomba se suelta con el último marcador: la animación suma ronda y bomba juntas.
    if (this.final) this.soltarBomba()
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

  aceptaAudio(jugadorId) {
    return this.fase === FASE.JUGANDO && this.ronda?.juego?.aceptaAudio?.(jugadorId) === true
  }

  audio(jugadorId, clip) {
    if (this.fase === FASE.JUGANDO) this.ronda?.juego?.onAudio?.(jugadorId, clip)
  }

  trazos(jugadorId, trazos, t) {
    const ronda = this.ronda
    if (this.fase !== FASE.JUGANDO || !ronda?.juego) return
    this.llamarJuego('trazos', () => ronda.juego.trazos?.(jugadorId, trazos, t))
  }
}
