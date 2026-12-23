import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { POSTURAS } from '../../../../core/compartido/calibracion.js'
import { esAsistido, VENTAJA } from '../../ventaja.js'

// Posturas del móvil. El índice es el valor que viaja en el estado; el mando las detecta con el
// sensor de gravedad (o con un botón por postura) y solo avisa cuando cambia.
export { POSTURAS }

const RONDAS = 8
const ESPERA_MS = [1500, 3000] // rato de "atentos" antes de cada postura
const POSTURA_MS = 5000
const MANTENER_MS = 500 // hay que dejarlo quieto: pasar por la postura de camino a otra no cuenta
const RESULTADO_MS = 1800
const FINAL_MS = 5000
const PUNTOS_PUESTO = [15, 12, 10, 8, 6]
const VIBRACION_MS = 30
// Cuánto tarda cada CPU en colocar el móvil (ms).
const CPU = { facil: [1700, 3900], normal: [1100, 2700], dificil: [700, 1700] }

const entre = (aleatorio, [minimo, maximo]) => minimo + aleatorio() * (maximo - minimo)

export default class PonloAsi extends JuegoBase {
  init() {
    const ahora = this.ctx.ahora()
    this.rondas = this.ctx.opciones.prueba ? 2 : RONDAS
    this.multiplicador = this.ctx.opciones.rondaFinal ? 2 : 1
    this.numero = 0
    this.objetivo = null
    this.finalizada = false
    this.ultimoTick = ahora
    // Qué postura lleva cada botón de color: se baraja una vez por partida.
    this.orden = [0, 1, 2, 3]
    for (let i = this.orden.length - 1; i > 0; i--) {
      const j = Math.floor(this.ctx.aleatorio() * (i + 1))
      const guardado = this.orden[i]
      this.orden[i] = this.orden[j]
      this.orden[j] = guardado
    }
    this.jugadores = new Map(this.ctx.jugadores().map(({ id }) =>
      [id, { postura: null, desde: 0, puesto: 0, puntosRonda: 0, total: 0, primeros: 0, reaccion: 0 }]))
    this.empezarRonda(ahora)
  }

  empezarRonda(ahora) {
    this.numero++
    this.fase = 'espera'
    this.hasta = ahora + entre(this.ctx.aleatorio, ESPERA_MS)
    // Nunca dos veces seguidas la misma postura.
    const candidatas = [0, 1, 2, 3].filter(postura => postura !== this.objetivo)
    this.siguiente = candidatas[Math.floor(this.ctx.aleatorio() * candidatas.length)]
    this.objetivo = null
    this.llegados = 0
    for (const jugador of this.jugadores.values()) {
      jugador.puesto = 0
      jugador.puntosRonda = 0
    }
  }

  onPlayerInput(jugadorId, input, t) {
    const jugador = this.jugadores.get(jugadorId)
    if (!jugador || this.finalizada || input?.tipo !== INPUT.COLOR) return
    const postura = this.orden[input.valor]
    // Repetir la misma postura no reinicia el tiempo que lleva quieto.
    if (postura === undefined || postura === jugador.postura) return
    jugador.postura = postura
    jugador.desde = t
    this.ctx.actualizar()
  }

  tick(ahora) {
    if (this.finalizada) return
    const segundoAntes = Math.ceil((this.hasta - this.ultimoTick) / 1000)
    this.ultimoTick = ahora
    let cambio = Math.ceil((this.hasta - ahora) / 1000) !== segundoAntes
    if (this.fase === 'espera' && ahora >= this.hasta) {
      this.fase = 'postura'
      this.objetivo = this.siguiente
      this.revelado = ahora
      this.hasta = ahora + POSTURA_MS
      for (const [id, jugador] of this.jugadores) jugador.reaccion = this.reaccionCpu(id)
      this.ctx.eventoHost('sonido', { nombre: 'tic' })
      cambio = true
    } else if (this.fase === 'postura') {
      cambio = this.comprobar(ahora) || cambio
      const conectados = new Set(this.ctx.jugadores().filter(({ conectado }) => conectado).map(({ id }) => id))
      const todos = [...this.jugadores].every(([id, { puesto }]) => puesto > 0 || !conectados.has(id))
      if (todos || ahora >= this.hasta) {
        this.fase = 'resultado'
        this.hasta = ahora + RESULTADO_MS
        if (!this.llegados) this.ctx.presentador?.('fallo-tonto')
        cambio = true
      }
    } else if (this.fase === 'resultado' && ahora >= this.hasta) {
      if (this.numero >= this.rondas) this.cerrar(ahora)
      else this.empezarRonda(ahora)
      cambio = true
    } else if (this.fase === 'final' && ahora >= this.hasta) {
      this.finalizada = true
      this.ctx.terminar()
      return
    }
    if (cambio) this.ctx.actualizar()
  }

  // Da por buena la postura de quien lleva MANTENER_MS quieto en ella, por orden de llegada.
  comprobar(ahora) {
    const nuevos = []
    for (const [id, jugador] of this.jugadores) {
      if (jugador.puesto || jugador.postura !== this.objetivo) continue
      // Quien ya estaba así al salir la postura cuenta desde que salió.
      const llegada = Math.max(jugador.desde, this.revelado) + (esAsistido(this.ctx, id) ? VENTAJA.QUIETO_MS : MANTENER_MS)
      if (ahora >= llegada) nuevos.push({ id, jugador, llegada })
    }
    nuevos.sort((a, b) => a.llegada - b.llegada)
    for (const { id, jugador } of nuevos) {
      jugador.puesto = ++this.llegados
      if (jugador.puesto === 1) jugador.primeros++
      const base = PUNTOS_PUESTO[jugador.puesto - 1] ?? PUNTOS_PUESTO.at(-1)
      this.ctx.sumarPuntos(id, base, 'Puso el móvil como la tele')
      jugador.puntosRonda = this.ctx.opciones.prueba ? 0 : base * this.multiplicador
      jugador.total += jugador.puntosRonda
      this.ctx.eventoJugador(id, 'vibrar', { ms: VIBRACION_MS })
      this.ctx.eventoHost('atril', { jugadorId: id, efecto: 'saltar' })
    }
    if (nuevos.length) this.ctx.eventoHost('sonido', { nombre: 'acierto' })
    return nuevos.length > 0
  }

  cerrar(ahora) {
    this.fase = 'final'
    this.hasta = ahora + FINAL_MS
    const orden = [...this.jugadores].sort(([, a], [, b]) => b.total - a.total)
    const [[mejorId, mejor], [, segundo]] = orden
    if (mejor.total > segundo.total) this.ctx.presentador?.('acierto-espectacular', { jugadorId: mejorId })
    else this.ctx.presentador?.('empate')
  }

  reaccionCpu(id) {
    const cpu = this.ctx.jugadores().find(jugador => jugador.id === id && jugador.cpu)
    return cpu ? entre(this.ctx.aleatorio, CPU[cpu.dificultad] ?? CPU.normal) : 0
  }

  turnoCpu(id) {
    const jugador = this.jugadores.get(id)
    if (!jugador || this.fase !== 'postura' || jugador.postura === this.objetivo) return null
    if (this.ultimoTick < this.revelado + jugador.reaccion) return null
    return { tipo: INPUT.COLOR, valor: this.orden.indexOf(this.objetivo) }
  }

  getHostState() {
    return {
      fase: this.fase,
      ronda: this.numero,
      rondas: this.rondas,
      objetivo: this.objetivo,
      posturas: POSTURAS,
      restante: Math.max(0, Math.ceil((this.hasta - this.ultimoTick) / 1000)),
      jugadores: this.ctx.jugadores().map(({ id, nombre, avatar, color }) => {
        const { postura, puesto, puntosRonda, total } = this.jugadores.get(id)
        return { jugadorId: id, nombre, avatar, color, postura, puesto, puntosRonda, total }
      }),
    }
  }

  getPlayerState(jugadorId) {
    const jugador = this.jugadores.get(jugadorId)
    if (!jugador || this.fase === 'final') return { mando: { modo: MANDO.ESPERA, texto: 'Mira los resultados en la tele' } }
    // `orden` dice qué postura es cada color: el mando con sensores la usa para avisar de la suya.
    const comun = { orden: this.orden, postura: jugador.postura }
    if (jugador.puesto) {
      const texto = '¡Bien colocado! Puesto ' + jugador.puesto
      return { mando: { ...comun, modo: MANDO.ESPERA, texto, hecho: true } }
    }
    if (this.fase !== 'postura') return { mando: { ...comun, modo: MANDO.ESPERA, texto: 'Atento a la tele…' } }
    return { mando: { ...comun, modo: MANDO.COLORES, etiquetas: this.orden.map(postura => POSTURAS[postura]),
      texto: 'Pon el móvil como el de la tele: ' + POSTURAS[this.objetivo] } }
  }
}
