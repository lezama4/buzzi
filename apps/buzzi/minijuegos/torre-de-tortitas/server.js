import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { VENTAJA } from '../../ventaja.js'

export const TORTITAS = 10
const TORTITAS_PRUEBA = 3
const PREPARACION_MS = 2500
const FINAL_MS = 5000
const PAUSA_MS = 900 // entre que cae una tortita y sale la siguiente
const SIN_SOLTAR_MS = 7000 // si nadie la suelta, cae sola donde esté: nadie se queda colgado
const SIN_SOLTAR_DESCONECTADO_MS = 1500 // a quien se ha ido no se le espera
// La tortita va de -1 a 1 y vuelve. Tarda esto en ir y volver: la primera y la última.
const VAIVEN_MS = [3200, 2000]
export const ANCHO = 0.6 // a más distancia de la cima de la torre, cae al suelo
export const PERFECTA = 0.1
const PUNTOS_PERFECTA = 15
const PUNTOS_MINIMOS = 3
const PUNTOS_CENTRADA = 12
// La tele pinta la tortita un poco por detrás de donde la tiene el servidor (red e interpolación)
// y el toque tarda en llegar: se mira dónde estaba hace este rato, que es lo que vio el jugador.
// ponytail: retraso fijo para todos; si en casa se nota desajuste, medirlo por mando con la latencia.
export const RETRASO_MS = 150
// A qué distancia de la cima suelta cada CPU (se sortea para cada tortita entre la mitad y vez y media).
const CPU = { facil: 0.5, normal: 0.32, dificil: 0.18 }

const redondear = valor => Math.round(valor * 1000) / 1000

// Posición (-1..1) de una tortita que salió en `desde` por el lado `lado` (-1 o 1) y va y vuelve.
export function posicion(t, desde, vaiven, lado) {
  const vuelta = Math.max(0, t - desde) / vaiven % 1
  const ida = vuelta < 0.5 ? -1 + 4 * vuelta : 3 - 4 * vuelta
  return ida * -lado
}

export default class TorreDeTortitas extends JuegoBase {
  init() {
    const ahora = this.ctx.ahora()
    this.tortitas = this.ctx.opciones.prueba ? TORTITAS_PRUEBA : TORTITAS
    this.multiplicador = this.ctx.opciones.rondaFinal ? 2 : 1
    this.fase = 'preparacion'
    this.hasta = ahora + PREPARACION_MS
    this.finalizada = false
    this.ultimoTick = ahora
    this.jugadores = new Map(this.ctx.jugadores().map(({ id, asistido }, i) => [id, {
      lentitud: asistido ? VENTAJA.VAIVEN : 1,
      torre: [], caidas: 0, sueltas: 0, desde: 0, lado: i % 2 ? 1 : -1, ultima: null, total: 0, perfectas: 0, margenCpu: 0,
    }]))
  }

  vaiven(jugador) {
    const avance = this.tortitas > 1 ? jugador.sueltas / (this.tortitas - 1) : 0
    return (VAIVEN_MS[0] + (VAIVEN_MS[1] - VAIVEN_MS[0]) * avance) * jugador.lentitud
  }

  // Dónde está la tortita de ese jugador, o null si no tiene ninguna en el aire.
  enElAire(jugador, t) {
    if (this.fase !== 'jugando' || jugador.sueltas >= this.tortitas || t < jugador.desde) return null
    return posicion(t, jugador.desde, this.vaiven(jugador), jugador.lado)
  }

  sacarTortita(id, jugador, desde) {
    jugador.desde = desde
    jugador.lado = -jugador.lado
    const cpu = this.ctx.jugadores().find(candidato => candidato.id === id && candidato.cpu)
    if (cpu) jugador.margenCpu = (CPU[cpu.dificultad] ?? CPU.normal) * (0.5 + this.ctx.aleatorio())
  }

  soltar(id, jugador, x, ahora) {
    const cima = jugador.torre.at(-1) ?? 0
    const distancia = Math.abs(x - cima)
    let base = 0
    let resultado = 'caida'
    if (distancia <= ANCHO) {
      resultado = distancia <= PERFECTA ? 'perfecta' : 'bien'
      base = resultado === 'perfecta' ? PUNTOS_PERFECTA
        : Math.round(PUNTOS_MINIMOS + (PUNTOS_CENTRADA - PUNTOS_MINIMOS) * (1 - distancia / ANCHO))
      jugador.torre.push(redondear(x))
      if (resultado === 'perfecta') jugador.perfectas++
      this.ctx.sumarPuntos(id, base, resultado === 'perfecta' ? 'Tortita perfecta' : 'Tortita en la torre')
    } else {
      jugador.caidas++
    }
    jugador.sueltas++
    const puntos = this.ctx.opciones.prueba ? 0 : base * this.multiplicador
    jugador.total += puntos
    jugador.ultima = { resultado, puntos, x: redondear(x), numero: jugador.sueltas }
    this.ctx.eventoHost('sonido', { nombre: resultado === 'caida' ? 'fallo' : resultado === 'perfecta' ? 'acierto' : 'pulsar' })
    if (jugador.sueltas < this.tortitas) this.sacarTortita(id, jugador, ahora + PAUSA_MS)
  }

  onPlayerInput(jugadorId, input, t) {
    const jugador = this.jugadores.get(jugadorId)
    if (!jugador || this.finalizada || input?.tipo !== INPUT.PULSAR || !Number.isFinite(t)) return
    // El primer cuarto de segundo de cada tortita no cuenta: evita soltarla sin querer con el toque anterior.
    if (this.enElAire(jugador, t - RETRASO_MS) === null || t < jugador.desde + 250) return
    this.soltar(jugadorId, jugador, this.enElAire(jugador, t - RETRASO_MS), t)
    this.ctx.actualizar()
  }

  tick(ahora) {
    if (this.finalizada) return
    this.ultimoTick = ahora
    if (this.fase === 'preparacion' && ahora >= this.hasta) {
      this.fase = 'jugando'
      for (const [id, jugador] of this.jugadores) this.sacarTortita(id, jugador, ahora)
    } else if (this.fase === 'jugando') {
      const conectados = new Set(this.ctx.jugadores().filter(({ conectado }) => conectado).map(({ id }) => id))
      for (const [id, jugador] of this.jugadores) {
        const plazo = conectados.has(id) ? SIN_SOLTAR_MS : SIN_SOLTAR_DESCONECTADO_MS
        if (jugador.sueltas < this.tortitas && ahora >= jugador.desde + plazo) {
          this.soltar(id, jugador, this.enElAire(jugador, ahora), ahora)
        }
      }
      if ([...this.jugadores.values()].every(({ sueltas }) => sueltas >= this.tortitas)) this.cerrar(ahora)
    } else if (this.fase === 'final' && ahora >= this.hasta) {
      this.finalizada = true
      this.ctx.terminar()
      return
    }
    // La tortita se mueve: como en los demás juegos en tiempo real, la tele recibe cada tick.
    this.ctx.actualizar()
  }

  cerrar(ahora) {
    this.fase = 'final'
    this.hasta = ahora + FINAL_MS
    const orden = [...this.jugadores].sort(([, a], [, b]) => b.total - a.total)
    const [[mejorId, mejor], [, segundo]] = orden
    if (mejor.total > segundo.total) this.ctx.presentador?.('acierto-espectacular', { jugadorId: mejorId })
    else this.ctx.presentador?.('empate')
  }

  // La CPU suelta cuando la tortita pasa a menos de su margen de la cima.
  turnoCpu(id) {
    const jugador = this.jugadores.get(id)
    if (!jugador) return null
    const x = this.enElAire(jugador, this.ultimoTick - RETRASO_MS)
    if (x === null || this.ultimoTick < jugador.desde + 250) return null
    return Math.abs(x - (jugador.torre.at(-1) ?? 0)) <= jugador.margenCpu ? { tipo: INPUT.PULSAR } : null
  }

  getHostState() {
    return {
      fase: this.fase,
      tortitas: this.tortitas,
      ancho: ANCHO,
      restante: Math.max(0, Math.ceil((this.hasta - this.ultimoTick) / 1000)),
      jugadores: this.ctx.jugadores().map(({ id, nombre, avatar, color }) => {
        const jugador = this.jugadores.get(id)
        const x = this.enElAire(jugador, this.ultimoTick)
        const { torre, caidas, sueltas, ultima, total } = jugador
        return { jugadorId: id, nombre, avatar, color, x: x === null ? null : redondear(x), torre, caidas, sueltas, ultima, total }
      }),
    }
  }

  getPlayerState(jugadorId) {
    const jugador = this.jugadores.get(jugadorId)
    if (!jugador || this.fase === 'final') return { mando: { modo: MANDO.ESPERA, texto: 'Mira las torres en la tele' } }
    if (this.fase === 'preparacion') return { mando: { modo: MANDO.ESPERA, texto: 'Busca tu plato en la tele…' } }
    if (jugador.sueltas >= this.tortitas) {
      const texto = 'Torre terminada: ' + jugador.torre.length + (jugador.torre.length === 1 ? ' tortita' : ' tortitas')
      return { mando: { modo: MANDO.ESPERA, texto } }
    }
    // Siempre el mismo botón: cambiar de mando entre tortita y tortita lo haría parpadear.
    return { mando: { modo: MANDO.PULSADOR, titulo: 'Tortita ' + (jugador.sueltas + 1) + ' de ' + this.tortitas, texto: '🥞 ¡Suelta!' } }
  }
}
