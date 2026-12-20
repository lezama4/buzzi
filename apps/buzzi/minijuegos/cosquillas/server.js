import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { VIBRACION } from '../../../../core/compartido/calibracion.js'

// Cada ronda: cuántas cosquillas puede haber y cuánto se espera entre una y otra (ms).
// Empieza despacio y con pocas; acaba con más y a ritmo irregular.
export const RONDAS = [
  { cuantas: [1, 3], pausa: [700, 900] },
  { cuantas: [2, 4], pausa: [500, 800] },
  { cuantas: [3, 5], pausa: [400, 700] },
  { cuantas: [3, 6], pausa: [VIBRACION.PAUSA_MINIMA_MS, 600] },
  { cuantas: [4, 6], pausa: [VIBRACION.PAUSA_MINIMA_MS, 700] },
]
export const MAXIMO = 6 // el mando ofrece del 1 al 6
export const SIN_VIBRACION = 'nada' // respuesta de quien no nota nada: pasa a verlas en pantalla
const AVISO_MS = 5000 // vibración de prueba antes de empezar
const PRUEBA_VIBRA_MS = 1000
const ANTES_MS = 1200 // silencio antes de la primera cosquilla
const DESPUES_MS = 800
const RESPONDER_MS = 10000
const RESULTADO_MS = 3500
const FINAL_MS = 5000
const DESTELLO_MS = 200 // lo que dura en pantalla cada cosquilla de quien no tiene vibración
const PUNTOS_EXACTO = 20
const PUNTOS_CASI = 8
// Probabilidad de que la CPU acierte y cuánto tarda en contestar (ms).
const CPU = { facil: [0.45, 2500, 5500], normal: [0.65, 2000, 4500], dificil: [0.85, 1500, 3500] }

const entre = (aleatorio, [minimo, maximo]) => minimo + aleatorio() * (maximo - minimo)
const entero = (aleatorio, [minimo, maximo]) => minimo + Math.floor(aleatorio() * (maximo - minimo + 1))

export default class Cosquillas extends JuegoBase {
  init() {
    const ahora = this.ctx.ahora()
    this.plan = this.ctx.opciones.prueba ? RONDAS.slice(0, 2) : RONDAS
    this.multiplicador = this.ctx.opciones.rondaFinal ? 2 : 1
    this.numero = 0
    this.finalizada = false
    this.ultimoTick = ahora
    this.jugadores = new Map(this.ctx.jugadores().map(({ id }) => [id, {
      visual: false, momentos: [], dadas: 0, destello: 0, respuesta: null, puntosRonda: 0, total: 0, exactas: 0,
      cpuRespuesta: null, cpuCuando: 0,
    }]))
    this.fase = 'aviso'
    this.hasta = ahora + AVISO_MS
    this.pruebaVibra = ahora + PRUEBA_VIBRA_MS
  }

  empezarRonda(ahora) {
    const { cuantas, pausa } = this.plan[this.numero]
    this.numero++
    this.fase = 'sentir'
    // Todos esperan lo mismo, tengan pocas o muchas: así nadie sabe cuántas le han tocado a otro.
    this.hasta = ahora + ANTES_MS + cuantas[1] * pausa[1] + DESPUES_MS
    for (const jugador of this.jugadores.values()) {
      const total = entero(this.ctx.aleatorio, cuantas)
      jugador.momentos = []
      let momento = ahora + ANTES_MS
      for (let i = 0; i < total; i++) {
        jugador.momentos.push(momento)
        momento += entre(this.ctx.aleatorio, pausa)
      }
      jugador.dadas = 0
      jugador.destello = 0
      jugador.respuesta = null
      jugador.puntosRonda = 0
    }
  }

  // Da las cosquillas que ya tocan: vibración corta, o destello en pantalla si el móvil no vibra.
  darCosquillas(ahora) {
    let cambio = false
    for (const [id, jugador] of this.jugadores) {
      if (jugador.destello && ahora >= jugador.destello) {
        jugador.destello = 0
        cambio = true
      }
      if (jugador.dadas >= jugador.momentos.length || ahora < jugador.momentos[jugador.dadas]) continue
      jugador.dadas++
      if (jugador.visual) {
        jugador.destello = ahora + DESTELLO_MS
        cambio = true
      } else {
        this.ctx.eventoJugador(id, 'vibrar', { ms: VIBRACION.PULSO_MS })
      }
    }
    return cambio
  }

  pedirRespuestas(ahora) {
    this.fase = 'responder'
    this.hasta = ahora + RESPONDER_MS
    for (const { id, cpu, dificultad } of this.ctx.jugadores()) {
      const jugador = this.jugadores.get(id)
      if (!cpu || !jugador) continue
      const [acierto, minimo, maximo] = CPU[dificultad] ?? CPU.normal
      const cuantas = jugador.momentos.length
      const desvio = this.ctx.aleatorio() < 0.5 ? -1 : 1
      const fallo = cuantas + desvio < 1 || cuantas + desvio > MAXIMO ? cuantas - desvio : cuantas + desvio
      jugador.cpuRespuesta = this.ctx.aleatorio() < acierto ? cuantas : fallo
      jugador.cpuCuando = ahora + entre(this.ctx.aleatorio, [minimo, maximo])
    }
  }

  onPlayerInput(jugadorId, input) {
    const jugador = this.jugadores.get(jugadorId)
    if (!jugador || this.finalizada) return
    if (this.fase === 'aviso' && input?.tipo === INPUT.PULSAR) {
      // No ha notado la vibración de prueba: sus cosquillas se verán en la pantalla.
      jugador.visual = true
      this.ctx.actualizar()
      return
    }
    if (this.fase !== 'responder' || input?.tipo !== INPUT.VOTO || jugador.respuesta !== null) return
    if (input.valor === SIN_VIBRACION) {
      jugador.visual = true
      jugador.respuesta = 0
    } else if (Number.isInteger(input.valor) && input.valor >= 1 && input.valor <= MAXIMO) {
      jugador.respuesta = input.valor
    } else {
      return
    }
    this.ctx.actualizar()
  }

  resolver(ahora) {
    this.fase = 'resultado'
    this.hasta = ahora + RESULTADO_MS
    const exactos = []
    for (const [id, jugador] of this.jugadores) {
      const distancia = jugador.respuesta ? Math.abs(jugador.respuesta - jugador.momentos.length) : Infinity
      const base = distancia === 0 ? PUNTOS_EXACTO : distancia === 1 ? PUNTOS_CASI : 0
      if (distancia === 0) {
        exactos.push(id)
        jugador.exactas++
      }
      if (base) this.ctx.sumarPuntos(id, base, distancia ? 'Casi cuenta bien las cosquillas' : 'Contó bien las cosquillas')
      jugador.puntosRonda = this.ctx.opciones.prueba ? 0 : base * this.multiplicador
      jugador.total += jugador.puntosRonda
    }
    this.ctx.eventoHost('sonido', { nombre: exactos.length ? 'acierto' : 'fallo' })
    if (!exactos.length) this.ctx.presentador?.('fallo-tonto')
    else if (exactos.length === 1 && this.jugadores.size > 2) this.ctx.presentador?.('acierto-espectacular', { jugadorId: exactos[0] })
  }

  cerrar(ahora) {
    this.fase = 'final'
    this.hasta = ahora + FINAL_MS
    const orden = [...this.jugadores].sort(([, a], [, b]) => b.total - a.total)
    const [[mejorId, mejor], [, segundo]] = orden
    if (mejor.total > segundo.total) this.ctx.presentador?.('acierto-espectacular', { jugadorId: mejorId })
    else this.ctx.presentador?.('empate')
  }

  tick(ahora) {
    if (this.finalizada) return
    const segundoAntes = Math.ceil((this.hasta - this.ultimoTick) / 1000)
    this.ultimoTick = ahora
    let cambio = Math.ceil((this.hasta - ahora) / 1000) !== segundoAntes
    if (this.fase === 'aviso') {
      if (this.pruebaVibra && ahora >= this.pruebaVibra) {
        this.pruebaVibra = 0
        for (const id of this.jugadores.keys()) this.ctx.eventoJugador(id, 'vibrar', { ms: VIBRACION.PULSO_MS })
      }
      if (ahora >= this.hasta) {
        this.empezarRonda(ahora)
        cambio = true
      }
    } else if (this.fase === 'sentir') {
      cambio = this.darCosquillas(ahora) || cambio
      if (ahora >= this.hasta) {
        this.pedirRespuestas(ahora)
        cambio = true
      }
    } else if (this.fase === 'responder') {
      const conectados = new Set(this.ctx.jugadores().filter(({ conectado }) => conectado).map(({ id }) => id))
      const todos = [...this.jugadores].every(([id, { respuesta }]) => respuesta !== null || !conectados.has(id))
      if (todos || ahora >= this.hasta) {
        this.resolver(ahora)
        cambio = true
      }
    } else if (this.fase === 'resultado' && ahora >= this.hasta) {
      if (this.numero >= this.plan.length) this.cerrar(ahora)
      else this.empezarRonda(ahora)
      cambio = true
    } else if (this.fase === 'final' && ahora >= this.hasta) {
      this.finalizada = true
      this.ctx.terminar()
      return
    }
    if (cambio) this.ctx.actualizar()
  }

  turnoCpu(id) {
    const jugador = this.jugadores.get(id)
    if (!jugador || this.fase !== 'responder' || jugador.respuesta !== null) return null
    if (this.ultimoTick < jugador.cpuCuando) return null
    return { tipo: INPUT.VOTO, valor: jugador.cpuRespuesta }
  }

  getHostState() {
    // Cuántas le tocaron a cada uno solo se enseña cuando ya han contestado todos.
    const descubierto = this.fase === 'resultado' || this.fase === 'final'
    return {
      fase: this.fase,
      ronda: this.numero,
      rondas: this.plan.length,
      restante: Math.max(0, Math.ceil((this.hasta - this.ultimoTick) / 1000)),
      jugadores: this.ctx.jugadores().map(({ id, nombre, avatar, color }) => {
        const { visual, momentos, respuesta, puntosRonda, total } = this.jugadores.get(id)
        return {
          jugadorId: id, nombre, avatar, color, visual, total, puntosRonda,
          respondido: respuesta !== null,
          cuantas: descubierto ? momentos.length : null,
          respuesta: descubierto ? respuesta : null,
        }
      }),
    }
  }

  getPlayerState(jugadorId) {
    const jugador = this.jugadores.get(jugadorId)
    if (!jugador || this.fase === 'final') return { mando: { modo: MANDO.ESPERA, texto: 'Mira los resultados en la tele' } }
    if (this.fase === 'aviso') {
      if (jugador.visual) return { mando: { modo: MANDO.ESPERA, texto: 'Vale: verás las cosquillas en esta pantalla 💥' } }
      return { mando: { modo: MANDO.PULSADOR, titulo: 'Tu móvil va a vibrar un poquito…', texto: '¿No vibra? Toca aquí' } }
    }
    if (this.fase === 'sentir') {
      if (!jugador.visual) return { mando: { modo: MANDO.ESPERA, texto: '🤫 Cuenta las cosquillas del móvil…' } }
      return { mando: { modo: MANDO.ESPERA, titulo: 'Cuenta los destellos', texto: jugador.destello ? '💥💥💥' : '·' } }
    }
    if (this.fase === 'responder') {
      if (jugador.respuesta !== null) {
        const texto = jugador.respuesta ? 'Has dicho ' + jugador.respuesta + '. ¡A ver!' : 'La próxima vez las verás en la pantalla'
        return { mando: { modo: MANDO.ESPERA, texto } }
      }
      const opciones = []
      for (let valor = 1; valor <= MAXIMO; valor++) opciones.push({ valor, etiqueta: String(valor) })
      // Quien ya las ve en pantalla no necesita el botón de «no vibra».
      if (!jugador.visual) opciones.push({ valor: SIN_VIBRACION, etiqueta: '📳 Mi móvil no vibra' })
      return { mando: { modo: MANDO.VOTAR, texto: '¿Cuántas cosquillas han sido?', opciones } }
    }
    const cuantas = jugador.momentos.length
    const texto = jugador.respuesta === cuantas ? '¡Clavado! Eran ' + cuantas : 'Eran ' + cuantas
    return { mando: { modo: MANDO.ESPERA, texto } }
  }
}
