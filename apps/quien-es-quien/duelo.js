import JuegoBase from '../../core/compartido/JuegoBase.js'
import { ACCION, FASE, INPUT, MANDO } from '../../core/compartido/eventos.js'
import { coincide, crearBancoPersonajes, nombrarPersonajes, PREGUNTAS, PREGUNTAS_FAMILIA } from './personajes.js'
import { MAX_CARAS_QUIEN } from '../../core/compartido/familia.js'

const ID = 'quien-es-quien'
// Se piensa sin prisa (Koldo, 2026-12-24): ni preguntar ni responder tienen tiempo. Solo lo tiene enseñar el final.
const LIMITES = { preguntar: Infinity, responder: Infinity, resolver: 4000 }
const MAX_TURNOS = 24
const CARAS = 24
// Margen para que vuelva un móvil que se ha quedado sin conexión antes de saltar el turno de su equipo.
// Si el equipo sigue sin aparecer en sus turnos siguientes, el margen es mínimo: nadie espera por un equipo vacío.
const AUSENTE_MS = 15000
const AUSENTE_REPETIDO_MS = 1000
const PUNTOS = 100
// Dos CPU se contestan en un segundo y medio: en la tele no daba tiempo a leer la pregunta. Si el duelo
// es solo de robots (torneo), cada uno espera este rato de más.
const CALMA_ROBOTS = 1400
const SI = 'respuesta:si'
const NO = 'respuesta:no'
const cartel = (valor, etiqueta) => ({ valor, etiqueta })

function comentarioPregunta(tablero, pregunta) {
  const si = tablero.filter(personaje => coincide(personaje, pregunta)).length
  const menor = Math.min(si, tablero.length - si)
  // El reparto se mide sobre el tablero completo: no revela la respuesta ni los descartes de un equipo.
  return menor * 3 >= tablero.length ? 'quien-pregunta-equilibrada' : 'quien-pregunta-desigual'
}

export function mezclar(lista, azar) {
  const copia = [...lista]
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1))
    const valor = copia[i]
    copia[i] = copia[j]
    copia[j] = valor
  }
  return copia
}

// Un duelo son dos lados de una persona. En el torneo el orden es el del sorteo; si no, primero los humanos.
function formarEquipos(jugadores, secretos, tablero, enOrden) {
  const humanos = jugadores.filter(({ cpu }) => !cpu)
  const cpu = jugadores.filter(jugador => jugador.cpu)
  const orden = enOrden ? jugadores : [...humanos, ...cpu]
  return orden.map(({ nombre }, i) => ({
    id: i ? 'faro' : 'lupa', nombre, miembros: [orden[i]],
    secreto: secretos[i], descartados: new Set(), posibles: [...tablero], usadas: new Set(),
  }))
}

// Un duelo de Quién es quién. Con 2 jugadores es la partida entera; con 3 a 5, server.js monta un torneo
// de duelos cortos y pasa sus reglas en ctx.duelo ({ caras, turnos }): tablero más pequeño, menos turnos,
// desempate si se acaban y derrota de quien se queda sin conexión.
export default class Duelo extends JuegoBase {
  init() {
    const jugadores = this.ctx.jugadores()
    this.fase = FASE.JUGANDO
    this.ronda = 0
    this.terminado = false
    if (jugadores.length !== 2) return this.finalizar()
    const azar = this.ctx.aleatorio
    this.corto = this.ctx.duelo ?? null
    this.caras = this.corto?.caras ?? CARAS
    this.maxTurnos = this.corto?.turnos ?? MAX_TURNOS
    this.coleccion = 'quien-es-quien/personajes'
    this.preguntas = PREGUNTAS
    if (this.ctx.opciones?.coleccion === 'familia') return this.iniciarFamilia(jugadores)
    const secretos = this.ctx.contenido?.elegir('quien-es-quien/personajes', 2) ?? []
    if (secretos.length < 2) return this.finalizar()
    const idsSecretos = new Set(secretos.map(personaje => personaje.id))
    const disponibles = mezclar(crearBancoPersonajes().filter(personaje => !idsSecretos.has(personaje.id)), azar)
    this.bolsaPendiente = this.ctx.recorrido ? disponibles : null
    this.montarTablero(mezclar([...secretos, ...disponibles.slice(0, this.caras - 2)], azar))
    const secretosEnTablero = secretos.map(personaje => this.porId.get(personaje.id))
    this.empezar(jugadores, secretosEnTablero)
  }

  // Colección «Familia»: el tablero son las fotos que ha subido el anfitrión (como mucho 24).
  // Son pocas y siempre las mismas: cuando ya han sido secreto todas, se vuelve a empezar.
  iniciarFamilia(jugadores) {
    const contenido = this.ctx.contenido
    this.coleccion = 'quien-es-quien/familia'
    this.familia = true
    const caras = contenido?.todos?.(this.coleccion) ?? []
    let secretos = contenido?.elegir(this.coleccion, 2) ?? []
    if (secretos.length < 2 && caras.length >= 2) {
      contenido.reiniciar(this.coleccion)
      secretos = contenido.elegir(this.coleccion, 2)
    }
    if (secretos.length < 2) return this.finalizar()
    const ids = new Set(secretos.map(({ id }) => id))
    const resto = mezclar(caras.filter(({ id }) => !ids.has(id)), this.ctx.aleatorio)
    this.bolsaPendiente = null
    this.montarTablero(mezclar([...secretos, ...resto.slice(0, Math.min(MAX_CARAS_QUIEN, this.caras) - 2)], this.ctx.aleatorio))
    // La CPU y la lista de preguntas necesitan los rasgos de todas las caras del tablero.
    const conRasgos = this.tablero.every(({ rasgos }) => Object.keys(rasgos).length)
    this.preguntas = conRasgos ? PREGUNTAS_FAMILIA : []
    this.empezar(jugadores, secretos.map(({ id }) => this.porId.get(id)))
  }

  // Ids de las fotos de familia que este tablero enseña (el núcleo solo sirve esas a los mandos).
  fotosFamilia() {
    return this.familia ? (this.tablero ?? []).map(({ id }) => id) : []
  }

  empezar(jugadores, secretos) {
    this.equipos = formarEquipos(jugadores, secretos, this.tablero, Boolean(this.corto))
    this.secretosMostrados = new Set()
    this.turno = 0
    this.primero = Math.floor(this.ctx.aleatorio() * 2)
    this.ultima = null
    this.iniciarTurno(this.ctx.ahora())
  }

  montarTablero(personajes) {
    // Las fotos de familia ya traen su nombre; los dibujos reciben uno gracioso.
    this.tablero = this.familia ? personajes.map(cara => ({ ...cara, rasgos: { ...cara.rasgos } })) : nombrarPersonajes(personajes)
    this.porId = new Map(this.tablero.map(personaje => [personaje.id, personaje]))
  }

  fijarTablero() {
    if (!this.bolsaPendiente) return
    const secretos = this.equipos.map(equipo => equipo.secreto)
    let intento = 0
    let propuesta
    // Cada reintento cambia solo distractores, incluso si el azar inyectado es constante.
    this.ctx.recorrido(() => {
      propuesta = [...secretos, ...this.bolsaPendiente.slice(intento, intento + this.caras - 2)]
      intento++
      // El historial recibe una firma del conjunto; no las posiciones ni los roles.
      return propuesta.map(personaje => personaje.id).sort()
    })
    this.bolsaPendiente = null
    if (intento === 1) return
    this.montarTablero(mezclar(propuesta, this.ctx.aleatorio))
    for (const equipo of this.equipos) {
      equipo.secreto = this.porId.get(equipo.secreto.id)
      equipo.posibles = [...this.tablero]
    }
  }

  iniciarTurno(ahora) {
    this.turno++
    this.enCurso = null
    this.aviso = null
    this.cambiarFase('preguntar', ahora)
  }

  cambiarFase(etapa, ahora) {
    this.etapa = etapa
    this.ronda++
    this.desde = ahora
    this.hasta = ahora + LIMITES[etapa]
    this.segundos = this.segundosHasta(ahora)
    this.cpuDesde = ahora + 1100 + Math.floor(this.ctx.aleatorio() * 700) + (this.soloRobots() ? CALMA_ROBOTS : 0)
    this.ctx.actualizar()
  }

  // null mientras no hay reloj: ni la tele ni el móvil pintan una cuenta atrás.
  segundosHasta(ahora) {
    return Number.isFinite(this.hasta) ? Math.ceil((this.hasta - ahora) / 1000) : null
  }

  soloRobots() {
    return Boolean(this.equipos?.every(({ miembros }) => miembros.every(jugador => jugador.cpu)))
  }

  get atacante() {
    return this.equipos[(this.primero + this.turno - 1) % 2]
  }

  get defensor() { return this.equipos.find(equipo => equipo !== this.atacante) }

  portavoz(equipo) {
    const activos = new Set(this.ctx.jugadores().filter(({ conectado }) => conectado).map(({ id }) => id))
    const base = Math.floor((this.turno - 1) / 2)
    for (let i = 0; i < equipo.miembros.length; i++) {
      const miembro = equipo.miembros[(base + i) % equipo.miembros.length]
      if (activos.has(miembro.id)) return miembro
    }
    return null
  }

  equipoDe(id) { return this.equipos?.find(equipo => equipo.miembros.some(jugador => jugador.id === id)) }

  admiteOral() {
    const rival = this.portavoz(this.defensor)
    return Boolean(rival && !rival.cpu)
  }

  tick(ahora) {
    if (this.terminado) return
    // El tablero se fija al publicar el primer mando, y a dos CPU no se les publica ninguno:
    // sin esto no preguntaban nunca y el duelo no avanzaba.
    if (this.bolsaPendiente && this.soloRobots()) this.fijarTablero()
    if (ahora >= this.hasta || this.equipoAusente(ahora)) {
      if (this.etapa === 'resolver') return this.finalizar()
      if (this.etapa === 'responder') {
        const respuesta = this.enCurso ? coincide(this.defensor.secreto, this.enCurso) : null
        return this.responder(respuesta, ahora)
      }
      return this.siguienteTurno(ahora)
    }
    const segundos = this.segundosHasta(ahora)
    if (segundos === this.segundos) return
    this.segundos = segundos
    this.ctx.actualizar()
  }

  // ¿Le toca a un equipo sin ningún móvil conectado y ya ha pasado su margen para volver?
  // Su pregunta se salta y su respuesta la da el servidor, que conoce el personaje.
  equipoAusente(ahora) {
    if (this.etapa === 'resolver') return false
    const equipo = this.etapa === 'responder' ? this.defensor : this.atacante
    if (this.portavoz(equipo)) return false
    if (ahora < this.desde + (equipo.ausente ? AUSENTE_REPETIDO_MS : AUSENTE_MS)) return false
    // En el torneo, quien falta por segunda vez seguida pierde el duelo: los demás no esperan por un móvil caído.
    if (this.corto && equipo.ausente) {
      const rival = this.equipos.find(otro => otro !== equipo)
      this.resolver(rival, 'ausente', ahora)
      return false
    }
    equipo.ausente = true
    return true
  }

  // Sin turnos y sin acierto: gana quien tiene menos caras en pie sin haber tumbado la del rival.
  // Si empatan, pasa el de mejor sorteo (el primer lado).
  desempate() {
    const [a, b] = this.equipos
    const enPie = (equipo, rival) => equipo.descartados.has(rival.secreto.id)
      ? Infinity : this.tablero.length - equipo.descartados.size
    const deA = enPie(a, b)
    const deB = enPie(b, a)
    if (deA === deB) return { ganador: a, motivo: 'sorteo' }
    return { ganador: deA < deB ? a : b, motivo: 'caras' }
  }

  siguienteTurno(ahora) {
    if (this.turno >= this.maxTurnos) {
      if (!this.corto) return this.resolver(null, 'tiempo', ahora)
      const { ganador, motivo } = this.desempate()
      return this.resolver(ganador, motivo, ahora)
    }
    this.iniciarTurno(ahora)
  }

  cambioJugadores() { this.ctx.actualizar() }

  onPlayerInput(id, input, t) {
    const { tipo, valor } = input ?? {}
    if (this.terminado || this.bolsaPendiente || this.etapa === 'resolver' || !Number.isFinite(t) || t < this.desde || t >= this.hasta ||
        tipo !== INPUT.VOTO || typeof valor !== 'string' || valor.length > 64 ||
        !this.ctx.jugadores().some(jugador => jugador.id === id && jugador.conectado)) return
    const equipo = this.equipoDe(id)
    if (!equipo) return
    // Quien vuelve a jugar recupera el margen completo si se le cae otra vez la conexión.
    equipo.ausente = false
    const [accion, clave, extra] = valor.split(':')
    if (extra !== undefined) return
    if ((accion === 'descartar' || accion === 'restaurar') && this.porId.has(clave)) {
      const cambio = accion === 'descartar' ? !equipo.descartados.has(clave) : equipo.descartados.has(clave)
      if (!cambio) return
      if (accion === 'descartar') equipo.descartados.add(clave)
      else equipo.descartados.delete(clave)
      return this.ctx.actualizar()
    }
    if (this.etapa === 'preguntar' && id === this.portavoz(this.atacante)?.id) {
      if (accion === 'adivinar' && this.porId.has(clave)) {
        const acierto = clave === this.defensor.secreto.id
        // El fallo tiene frases propias: las de «fallo-tonto» hablan de puntos y de seguir jugando, y aquí se acaba el duelo.
        this.ctx.presentador?.(acierto ? 'acierto-espectacular' : 'quien-fallo', { jugadorId: id, prioridad: 'alta' })
        return this.resolver(acierto ? this.atacante : this.defensor, acierto ? 'acierto' : 'fallo', t)
      }
      if (valor === 'oral' && this.admiteOral()) {
        return this.cambiarFase('responder', t)
      }
      const pregunta = accion === 'pregunta' && this.preguntas.find(entrada => entrada.id === clave)
      if (pregunta && !equipo.usadas.has(clave)) {
        this.enCurso = pregunta
        return this.cambiarFase('responder', t)
      }
    }
    if (this.etapa === 'responder' && id === this.portavoz(this.defensor)?.id && (valor === SI || valor === NO)) {
      const respuesta = valor === SI
      if (this.enCurso && coincide(this.defensor.secreto, this.enCurso) !== respuesta) {
        this.aviso = id
        return this.ctx.actualizar()
      }
      this.responder(respuesta, t)
    }
  }

  responder(respuesta, ahora) {
    const equipo = this.atacante
    let comentario
    let tumbadas = 0
    if (this.enCurso) {
      const pregunta = this.enCurso
      comentario = comentarioPregunta(this.tablero, pregunta)
      equipo.usadas.add(pregunta.id)
      equipo.posibles = equipo.posibles.filter(personaje => coincide(personaje, pregunta) === respuesta)
      tumbadas = this.tumbar(equipo, pregunta, respuesta)
    }
    this.ultima = { pregunta: this.enCurso?.etiqueta ?? 'Pregunta en voz alta', respuesta, ...(tumbadas ? { tumbadas } : {}) }
    this.siguienteTurno(ahora)
    if (comentario) this.ctx.presentador?.(comentario, { prioridad: 'baja' })
  }

  // Las caras que la respuesta descarta se tumban solas. Lo que el jugador tumbó a mano se queda como estaba,
  // y siempre puede levantarlas. Una pregunta en voz alta no se puede comprobar: ahí se tumban a mano.
  tumbar(equipo, pregunta, respuesta) {
    const antes = equipo.descartados.size
    for (const personaje of this.tablero) {
      if (coincide(personaje, pregunta) !== respuesta) equipo.descartados.add(personaje.id)
    }
    return equipo.descartados.size - antes
  }

  resolver(ganador, motivo, ahora) {
    this.ganador = ganador
    this.motivo = motivo
    for (const { id } of ganador?.miembros ?? []) this.ctx.sumarPuntos(id, PUNTOS, 'Ganó Quién es quién')
    this.cambiarFase('resolver', ahora)
  }

  resultados() {
    const tabla = (this.equipos ?? []).flatMap(equipo => equipo.miembros.map(({ id }) => ({
      jugadorId: id, puesto: !this.ganador || equipo === this.ganador ? 1 : this.ganador.miembros.length + 1,
      puntos: equipo === this.ganador ? PUNTOS : 0,
    })))
    return tabla.sort((a, b) => a.puesto - b.puesto)
  }

  finalizar() {
    if (this.terminado) return
    this.terminado = true
    this.ctx.terminar(this.resultados())
  }

  accion(accion) {
    if (accion === ACCION.TERMINAR) this.finalizar()
  }

  turnoCpu(id, dificultad) {
    const ahora = this.ctx.ahora()
    if (this.terminado || this.bolsaPendiente || ahora < this.cpuDesde || ahora >= this.hasta) return null
    const portavoz = this.portavoz(this.etapa === 'responder' ? this.defensor : this.atacante)
    if (portavoz?.id !== id || !portavoz.cpu) return null
    if (this.etapa === 'responder' && this.enCurso) {
      return { tipo: INPUT.VOTO, valor: coincide(this.defensor.secreto, this.enCurso) ? SI : NO }
    }
    if (this.etapa !== 'preguntar') return null
    const { posibles, usadas } = this.atacante
    const preguntas = this.preguntas.filter(pregunta => !usadas.has(pregunta.id)).map(pregunta => {
      const si = posibles.filter(personaje => coincide(personaje, pregunta)).length
      return { pregunta, divide: Math.min(si, posibles.length - si) }
    }).filter(({ divide }) => divide > 0).sort((a, b) => b.divide - a.divide)
    if (preguntas.length) {
      const opciones = dificultad === 'facil' ? preguntas.slice(0, 3) : preguntas.slice(0, 1)
      return { tipo: INPUT.VOTO, valor: 'pregunta:' + opciones[Math.floor(this.ctx.aleatorio() * opciones.length)].pregunta.id }
    }
    const candidato = posibles[Math.floor(this.ctx.aleatorio() * posibles.length)] ?? this.tablero[0]
    return { tipo: INPUT.VOTO, valor: 'adivinar:' + candidato.id }
  }

  getHostState() {
    if (!this.equipos) return { fase: this.fase, juego: null }
    const jugador = this.portavoz(this.etapa === 'responder' ? this.defensor : this.atacante)
    return { fase: this.fase, juego: { id: ID, meta: this.ctx.meta, numero: 1, total: 1, estado: {
      etapa: this.etapa, turno: this.turno, turnos: this.corto ? this.maxTurnos : null, segundos: this.segundos,
      jugador: jugador?.nombre ?? null,
      equipoActivo: (this.etapa === 'responder' ? this.defensor : this.atacante).id,
      pregunta: this.etapa === 'responder' ? this.enCurso?.etiqueta ?? 'Pregunta en voz alta' : null,
      ultima: this.ultima ? { ...this.ultima } : null,
      ganador: this.ganador?.id ?? null, motivo: this.motivo ?? null, total: this.tablero.length,
      equipos: this.equipos.map(({ id, nombre, miembros, descartados }) => ({
        id, nombre, jugadores: miembros.map(jugador => jugador.nombre), levantadas: this.tablero.length - descartados.size,
      })),
    } } }
  }

  getPlayerState(id) {
    const equipo = this.equipoDe(id)
    let mando = { modo: MANDO.ESPERA, texto: 'Mira la tele; puedes repasar tus caras tumbadas.' }
    if (!equipo) return { mando: { modo: MANDO.ESPERA, texto: 'Mira la partida en la tele.' } }
    // No se registra un tablero si la partida se cancela antes de publicar el primer mando.
    this.fijarTablero()
    // Solo se registra un secreto al enviarlo a su bando; el rival CPU ya participa en la partida.
    for (const mostrado of this.equipos.filter(entrada => entrada === equipo || entrada.miembros.every(jugador => jugador.cpu))) {
      if (this.secretosMostrados.has(mostrado.secreto.id)) continue
      this.ctx.contenido.mostrado(this.coleccion, mostrado.secreto.id)
      this.secretosMostrados.add(mostrado.secreto.id)
    }
    const pregunta = this.etapa === 'preguntar' && this.portavoz(this.atacante)?.id === id
    const responde = this.etapa === 'responder' && this.portavoz(this.defensor)?.id === id
    if (pregunta) {
      const opciones = this.preguntas.filter(({ id }) => !equipo.usadas.has(id))
        .map(({ id, etiqueta }) => cartel('pregunta:' + id, etiqueta))
      if (this.admiteOral()) opciones.unshift(cartel('oral', 'Ya hice mi pregunta en voz alta'))
      mando = { modo: MANDO.VOTAR, titulo: 'Tu turno', texto: 'Pregunta o intenta adivinar.', opciones }
    } else if (responde) {
      mando = {
        modo: MANDO.VOTAR, titulo: 'Responde sí o no',
        texto: this.aviso === id ? 'Revisa tu personaje y responde otra vez.' : this.enCurso?.etiqueta ?? 'Escucha al rival.',
        opciones: [cartel(SI, 'Sí'), cartel(NO, 'No')],
      }
    } else if (this.etapa === 'resolver') {
      mando = { modo: MANDO.ESPERA, texto: this.ganador === equipo ? '¡Ganaste!' : this.ganador ? 'Ganó el rival.' : '¡Empate!' }
    }
    return { fase: this.fase, mando, estado: {
      equipo: equipo.nombre, etapa: this.etapa, segundos: this.segundos, puedeAdivinar: pregunta,
      preguntaId: this.enCurso?.id ?? null, ultima: this.ultima ? { ...this.ultima } : null,
      secreto: equipo.secreto.id, tablero: this.tablero.map(personaje => ({
        ...personaje, rasgos: { ...personaje.rasgos }, descartado: equipo.descartados.has(personaje.id),
      })),
    } }
  }
}
