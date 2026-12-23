import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { VOCES } from './voces.js'

const COLECCION = 'frases'
const RONDAS = 2
const MAX_SEGUNDOS = 6
const SIN_MICRO = 'sin-micro'
// Un clip dura 6 s como mucho: medio segundo de respiro basta antes del siguiente.
const CLIP_MS = 6500
// Cuando el primero termina de grabar, a los demás les quedan como mucho 15 s:
// quien graba pronto no espera el plazo entero (regla de la casa: nadie más de 30 s parado).
const APREMIO_MS = 15000
const TIEMPOS = { grabar: 28000, votar: 14000, revelar: 7500, saltado: 3500 }
const PUNTOS_VOTO = 100
const PUNTOS_PARTICIPAR = 50
const LETRAS = 'ABCDE'

function mezclar(lista, azar) {
  const copia = [...lista]
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1))
    const anterior = copia[i]
    copia[i] = copia[j]
    copia[j] = anterior
  }
  return copia
}

export default class VocesLocas extends JuegoBase {
  static elementosPorPartida = RONDAS

  init() {
    const jugadores = this.ctx.jugadores()
    this.participantes = new Map(jugadores.map(jugador => [jugador.id, jugador]))
    this.humanos = jugadores.filter(({ cpu }) => !cpu).map(({ id }) => id)
    this.total = this.ctx.opciones.prueba ? 1 : RONDAS
    this.ronda = 0
    this.terminado = false
    this.turnosCpu = new Map()
    if (!this.humanos.length) return this.finalizar()
    this.nuevaRonda(this.ctx.ahora())
  }

  nuevaRonda(ahora) {
    const banco = this.ctx.contenido
    const frase = banco?.elegir(COLECCION, 1)[0]
    if (!frase) return this.finalizar()
    this.ctx.audio?.limpiar()
    this.ronda++
    this.frase = frase
    if (!this.ctx.opciones.prueba) banco.mostrado(COLECCION, frase.id)
    // Cada persona recibe una voz distinta (hay más voces que jugadores).
    const voces = mezclar(VOCES, this.ctx.aleatorio)
    this.voces = new Map(this.humanos.map((id, i) => [id, voces[i % voces.length]]))
    this.clips = new Map()
    this.sinMicro = new Set()
    this.letras = []
    this.votos = new Map()
    this.resultados = []
    this.turnosCpu.clear()
    this.cambiarFase('grabar', ahora)
  }

  cambiarFase(fase, ahora, duracion = TIEMPOS[fase]) {
    this.fase = fase
    this.desde = ahora
    this.hasta = ahora + duracion
    this.segundos = Math.ceil(duracion / 1000)
    this.ctx.actualizar()
  }

  finalizar() {
    if (this.terminado) return
    this.terminado = true
    this.ctx.terminar()
  }

  end() {
    this.ctx.audio?.limpiar()
  }

  activos() {
    return this.ctx.jugadores().filter(({ id, conectado, cpu }) => this.participantes.has(id) && (cpu || conectado))
  }

  // ---- Grabación ----
  aceptaAudio(id) {
    return !this.terminado && this.fase === 'grabar' && this.voces.has(id) && !this.sinMicro.has(id)
  }

  onAudio(id, clip) {
    if (!this.aceptaAudio(id)) return
    this.clips.set(id, clip)
    this.comprobarGrabacion()
  }

  comprobarGrabacion() {
    const pendientes = this.activos().filter(({ id }) => this.voces.has(id) && !this.clips.has(id) && !this.sinMicro.has(id))
    const ahora = this.ctx.ahora()
    if (!pendientes.length) return this.escuchar(ahora)
    // El apremio solo acorta el plazo, nunca lo alarga.
    this.hasta = Math.min(this.hasta, ahora + APREMIO_MS)
    this.ctx.actualizar()
  }

  escuchar(ahora) {
    const ordenados = mezclar([...this.clips.keys()], this.ctx.aleatorio)
    this.letras = ordenados.map((id, i) => ({ letra: LETRAS[i], id }))
    if (!this.letras.length) {
      this.ctx.presentador?.('sin-micro', { jugadorId: this.humanos[0] })
      return this.cambiarFase('saltado', ahora)
    }
    this.cambiarFase('escuchar', ahora, this.letras.length * CLIP_MS)
  }

  get actual() {
    if (this.fase !== 'escuchar') return -1
    return Math.min(this.letras.length - 1, Math.floor((this.ctx.ahora() - this.desde) / CLIP_MS))
  }

  // ---- Votación ----
  opcionesDe(id) {
    return this.letras.filter(opcion => opcion.id !== id)
  }

  votantes() {
    return this.activos().filter(({ id }) => this.opcionesDe(id).length)
  }

  onPlayerInput(id, input, t) {
    if (this.terminado) return
    if (this.fase === 'grabar' && this.voces.has(id) && input?.tipo === INPUT.VOTO && input.valor === SIN_MICRO) {
      if (this.clips.has(id)) return
      this.sinMicro.add(id)
      return this.comprobarGrabacion()
    }
    if (this.fase !== 'votar' || input?.tipo !== INPUT.VOTO || this.votos.has(id)) return
    if (!this.votantes().some(jugador => jugador.id === id)) return
    if (!this.opcionesDe(id).some(({ letra }) => letra === input.valor)) return
    this.votos.set(id, input.valor)
    if (this.votantes().every(jugador => this.votos.has(jugador.id))) return this.revelar(t)
    this.ctx.actualizar()
  }

  revelar(ahora) {
    this.resultados = this.letras.map(({ letra, id }) => {
      const votos = [...this.votos.values()].filter(voto => voto === letra).length
      const puntos = votos * PUNTOS_VOTO + PUNTOS_PARTICIPAR
      this.ctx.sumarPuntos(id, puntos, votos ? 'Voz votada' : 'Participación')
      return { letra, id, votos, puntos, vozId: this.voces.get(id).id }
    }).sort((a, b) => b.votos - a.votos)
    const [primero, segundo] = this.resultados
    if (primero && primero.votos && primero.votos === segundo?.votos) this.ctx.presentador?.('empate', {})
    this.cambiarFase('revelar', ahora)
  }

  tick(ahora) {
    if (this.terminado) return
    if (ahora >= this.hasta) {
      if (this.fase === 'grabar') return this.escuchar(ahora)
      if (this.fase === 'escuchar') return this.empezarVotar(ahora)
      if (this.fase === 'votar') return this.revelar(ahora)
      if (this.ronda >= this.total) return this.finalizar()
      return this.nuevaRonda(ahora)
    }
    const segundos = Math.ceil((this.hasta - ahora) / 1000)
    const indice = this.actual
    if (segundos === this.segundos && indice === this.indiceVisto) return
    this.segundos = segundos
    this.indiceVisto = indice
    this.ctx.actualizar()
  }

  empezarVotar(ahora) {
    // Si solo hay un clip, su autor no tiene a quién votar y el resto sí.
    if (!this.votantes().length) return this.revelar(ahora)
    this.cambiarFase('votar', ahora)
  }

  turnoCpu(id) {
    const ahora = this.ctx.ahora()
    if (this.terminado || this.fase !== 'votar' || this.votos.has(id)) return null
    if (!this.votantes().some(jugador => jugador.id === id && jugador.cpu)) return null
    if (!this.turnosCpu.has(id)) this.turnosCpu.set(id, this.desde + 2000 + 5000 * this.ctx.aleatorio())
    if (ahora < this.turnosCpu.get(id)) return null
    const opciones = this.opcionesDe(id)
    return { tipo: INPUT.VOTO, valor: opciones[Math.floor(this.ctx.aleatorio() * opciones.length)].letra }
  }

  getHostState() {
    if (!this.frase) return {}
    const fase = this.fase
    const actual = this.actual
    const url = id => '/api/audio/' + this.clips.get(id).id
    return {
      fase, ronda: this.ronda, total: this.total, segundos: this.segundos, frase: this.frase.texto,
      maxSegundos: MAX_SEGUNDOS,
      participantes: [...this.participantes.values()].map(({ id, nombre, avatar, cpu }) => ({
        id, nombre, avatar, cpu: Boolean(cpu),
        listo: fase === 'votar' ? this.votos.has(id) : this.clips.has(id) || this.sinMicro.has(id),
        sinMicro: this.sinMicro.has(id),
      })),
      ...(['escuchar', 'votar', 'revelar'].includes(fase) ? { letras: this.letras.map(({ letra }) => letra) } : {}),
      ...(fase === 'escuchar' ? { actual, audio: url(this.letras[actual].id) } : {}),
      // Se precarga el clip siguiente para que no haya hueco entre voces.
      ...(fase === 'escuchar' && this.letras[actual + 1] ? { siguiente: url(this.letras[actual + 1].id) } : {}),
      ...(fase === 'revelar' ? {
        resultados: this.resultados.map(({ id, vozId, ...resto }) => {
          const voz = VOCES.find(({ id: vozActual }) => vozActual === vozId)
          return { ...resto, jugadorId: id, voz: { nombre: voz.nombre, icono: voz.icono } }
        }),
      } : {}),
    }
  }

  getPlayerState(id) {
    const espera = texto => ({ mando: { modo: MANDO.ESPERA, texto } })
    if (!this.frase || !this.participantes.has(id)) return espera('Mira la tele.')
    switch (this.fase) {
      case 'grabar': {
        const voz = this.voces.get(id)
        if (!voz) return espera('La CPU no graba: se ha quedado sin voz. ¡Vota cuando toque!')
        return { mando: {
          modo: MANDO.GRABAR, titulo: voz.icono + ' ' + voz.nombre,
          texto: '«' + this.frase.texto + '» · ' + voz.consejo,
          maxSegundos: MAX_SEGUNDOS, clave: 'voces-' + this.ronda, sinMicro: SIN_MICRO,
          hecho: this.clips.has(id) || this.sinMicro.has(id),
        } }
      }
      case 'escuchar':
        // Mientras suenan los clips nadie juega: el mando ofrece las reacciones para la tele.
        return { mando: { modo: MANDO.REACCIONES, 
          texto: 'Suena la voz ' + this.letras[this.actual].letra + ': «' + this.frase.texto + '»' } }
      case 'votar': {
        const opciones = this.opcionesDe(id)
        if (!opciones.length) return espera('Solo hay tu voz. ¡Mira cómo votan!')
        return { mando: {
          modo: MANDO.VOTAR, titulo: '¿Cuál ha sido más graciosa?', texto: 'No puedes votar la tuya.',
          opciones: opciones.map(({ letra }) => ({ valor: letra, etiqueta: 'Voz ' + letra })),
          hecho: this.votos.has(id),
        } }
      }
      case 'saltado':
        return espera('Nadie ha grabado. ¡La próxima ronda más!')
      default: {
        const mia = this.resultados.find(resultado => resultado.id === id)
        return espera(mia ? 'Tu voz ha ganado ' + mia.puntos + ' puntos.' : 'Mira los resultados.')
      }
    }
  }
}
