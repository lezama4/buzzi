import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { esAsistido, VENTAJA } from '../../ventaja.js'

const RONDAS = 3
const PREPARACION_MS = 3000
const INFLAR_MS = 12000
const RESULTADO_MS = 5000
// Cada globo aguanta una cantidad de aire secreta y distinta.
const AGUANTE_MINIMO = 55
const AGUANTE_MAXIMO = 100
const AIRE_TOQUE = 2 // aire de un toque del botón
const ENTRE_TOQUES_MS = 150 // tocar más deprisa no infla más: iguala el botón con el micro
const AIRE_SOPLO = 12 // aire por segundo soplando al máximo
const SOPLO_CADUCA_MS = 500 // sin noticias del micro, el soplo se da por terminado
export const AVISO = 0.8 // a partir del 80 % de su aguante el globo tiembla
const PUNTOS_AVISO = 16 // puntos de un globo que para justo cuando tiembla
const PUNTOS_LLENO = 40 // puntos de un globo a punto de explotar
const VIBRACION_MS = 30
// Hasta dónde se atreve cada CPU (fracción del aguante): la fácil a veces se pasa.
const CPU = { facil: [0.6, 1.15], normal: [0.72, 1.05], dificil: [0.8, 0.98] }

const redondear = valor => Math.round(valor * 10) / 10

// Puntos de un globo sin explotar: suben despacio hasta el aviso y deprisa después (arriesgar tiene premio).
export function puntosGlobo(aire, aguante) {
  const lleno = Math.min(aire / aguante, 1)
  if (lleno <= AVISO) return Math.round(lleno / AVISO * PUNTOS_AVISO)
  return Math.round(PUNTOS_AVISO + (lleno - AVISO) / (1 - AVISO) * (PUNTOS_LLENO - PUNTOS_AVISO))
}

export default class InflaElGlobo extends JuegoBase {
  init() {
    this.rondas = this.ctx.opciones.prueba ? 1 : RONDAS
    this.multiplicador = this.ctx.opciones.rondaFinal ? 2 : 1
    this.numero = 0
    this.finalizada = false
    this.ultimoTick = this.ctx.ahora()
    this.totales = new Map(this.ctx.jugadores().map(({ id }) => [id, 0]))
    this.empezarRonda(this.ultimoTick)
  }

  empezarRonda(ahora) {
    this.numero++
    this.fase = 'preparacion'
    this.hasta = ahora + PREPARACION_MS
    this.resultados = []
    this.globos = new Map()
    for (const { id, cpu, dificultad } of this.ctx.jugadores()) {
      const aguante = AGUANTE_MINIMO + this.ctx.aleatorio() * (AGUANTE_MAXIMO - AGUANTE_MINIMO)
      const [minimo, maximo] = CPU[dificultad] ?? CPU.normal
      // La CPU decide de antemano hasta dónde va a inflar este globo.
      const meta = cpu ? aguante * (minimo + this.ctx.aleatorio() * (maximo - minimo)) : 0
      this.globos.set(id, { aire: 0, aguante, explotado: false, avisado: false, soplo: 0, soploHasta: 0, ultimoToque: -Infinity, meta })
    }
  }

  onPlayerInput(jugadorId, input, t) {
    const globo = this.globos.get(jugadorId)
    if (!globo || this.fase !== 'inflando' || globo.explotado) return
    if (input?.tipo === INPUT.PULSAR) {
      if (t - globo.ultimoToque < ENTRE_TOQUES_MS) return
      globo.ultimoToque = t
      this.inflar(jugadorId, globo, AIRE_TOQUE * (esAsistido(this.ctx, jugadorId) ? VENTAJA.AIRE : 1))
      this.ctx.actualizar()
    } else if (input?.tipo === INPUT.LANZAR && Number.isFinite(input.intensidad)) {
      // El móvil solo envía cuánto se sopla (0..1): el audio nunca sale de él.
      globo.soplo = Math.min(1, Math.max(0, input.intensidad))
      globo.soploHasta = t + SOPLO_CADUCA_MS
    }
  }

  inflar(id, globo, aire) {
    globo.aire += aire
    if (globo.aire > globo.aguante) {
      globo.explotado = true
      globo.soplo = 0
      this.ctx.eventoHost('sonido', { nombre: 'fallo' })
      this.ctx.eventoJugador(id, 'vibrar', { ms: VIBRACION_MS })
    } else if (!globo.avisado && globo.aire >= globo.aguante * AVISO) {
      globo.avisado = true
      this.ctx.eventoJugador(id, 'vibrar', { ms: VIBRACION_MS })
    }
  }

  tick(ahora) {
    if (this.finalizada) return
    const dt = Math.min((ahora - this.ultimoTick) / 1000, 0.25)
    this.ultimoTick = ahora
    if (this.fase === 'preparacion' && ahora >= this.hasta) {
      this.fase = 'inflando'
      this.hasta = ahora + INFLAR_MS
    } else if (this.fase === 'inflando') {
      for (const [id, globo] of this.globos) {
        if (globo.explotado || globo.soplo <= 0) continue
        if (ahora > globo.soploHasta) globo.soplo = 0
        else this.inflar(id, globo, globo.soplo * AIRE_SOPLO * dt)
      }
      const todosExplotados = [...this.globos.values()].every(({ explotado }) => explotado)
      if (ahora >= this.hasta || todosExplotados) this.cerrarRonda(ahora)
    } else if (this.fase === 'resultado' && ahora >= this.hasta) {
      if (this.numero >= this.rondas) {
        this.finalizada = true
        this.ctx.terminar()
        return
      }
      this.empezarRonda(ahora)
    }
    this.ctx.actualizar()
  }

  cerrarRonda(ahora) {
    this.fase = 'resultado'
    this.hasta = ahora + RESULTADO_MS
    this.resultados = this.nombres().map(({ jugadorId, ...resto }) => {
      const { aire, aguante, explotado } = this.globos.get(jugadorId)
      const base = explotado ? 0 : puntosGlobo(aire, aguante)
      if (base) this.ctx.sumarPuntos(jugadorId, base, 'Globo sin explotar')
      const puntos = this.ctx.opciones.prueba ? 0 : base * this.multiplicador
      this.totales.set(jugadorId, this.totales.get(jugadorId) + puntos)
      const lleno = explotado ? 0 : Math.round(aire / aguante * 100)
      return { jugadorId, ...resto, explotado, lleno, puntos, total: this.totales.get(jugadorId) }
    }).sort((a, b) => b.puntos - a.puntos)
    const [mejor] = this.resultados
    this.ctx.eventoHost('sonido', { nombre: mejor.puntos ? 'acierto' : 'fallo' })
    if (mejor.lleno >= 95) this.ctx.presentador?.('acierto-espectacular', { jugadorId: mejor.jugadorId })
    else if (!mejor.puntos) this.ctx.presentador?.('fallo-tonto')
  }

  nombres() {
    return this.ctx.jugadores().map(({ id, nombre, avatar, color }) => ({ jugadorId: id, nombre, avatar, color }))
  }

  // La CPU da toques hasta llegar a la cantidad que decidió al empezar el globo.
  turnoCpu(id) {
    const globo = this.globos.get(id)
    if (!globo || this.fase !== 'inflando' || globo.explotado || globo.aire >= globo.meta) return null
    return { tipo: INPUT.PULSAR }
  }

  getHostState() {
    return {
      fase: this.fase,
      ronda: this.numero,
      rondas: this.rondas,
      restante: Math.max(0, Math.ceil((this.hasta - this.ultimoTick) / 1000)),
      // La tele nunca recibe el aguante: solo el aire y si el globo tiembla.
      globos: this.nombres().map(({ jugadorId, ...resto }) => {
        const { aire, aguante, explotado } = this.globos.get(jugadorId)
        return { jugadorId, ...resto, aire: redondear(aire), tiembla: !explotado && aire >= aguante * AVISO, explotado }
      }),
      resultados: this.resultados,
    }
  }

  getPlayerState(jugadorId) {
    const globo = this.globos.get(jugadorId)
    if (!globo || this.fase === 'resultado') return { mando: { modo: MANDO.ESPERA, texto: 'Mira los globos en la tele' } }
    if (this.fase === 'preparacion') return { mando: { modo: MANDO.ESPERA, texto: 'Coge aire… ¡Globo ' + this.numero + '!' } }
    if (globo.explotado) return { mando: { modo: MANDO.ESPERA, texto: '¡PUM! Tu globo ha explotado 💥' } }
    // `soplar` avisa al mando de este juego de que puede encender el micro; el botón vale siempre.
    return { mando: { modo: MANDO.PULSADOR, soplar: true, texto: globo.avisado ? '¡Cuidado, tiembla!' : '💨 ¡Infla!' } }
  }
}
