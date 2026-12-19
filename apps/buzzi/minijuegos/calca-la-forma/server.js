import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { MANDO, NIVEL } from '../../../../core/compartido/eventos.js'
import { acumularTrazos } from '../../../../core/entrada/dibujo.js'
import { muestrear, puntuarCalco, TOLERANCIA } from './precision.js'

const RONDAS = 3
const CALCO_MS = 15000
const RESULTADO_MS = 7000
// La silueta gasta puntos del lienzo (256): con este paso el dedo puede repasar un contorno de casi 3 de largo.
const PASO = 0.014
// Con control sencillo (trazo grueso) o perfil de niño se perdona un poco más el pulso.
const TOLERANCIA_FACIL = 0.14
const NOTA_ESPECTACULAR = 85
// Temblor del calco de la CPU según su dificultad, en coordenadas del lienzo.
const RUIDO_CPU = { facil: 0.05, normal: 0.03, dificil: 0.015 }
// Los trazos de la silueta llevan ids "g0", "g1"...: el mando y la tele los pintan en rosa.
// Los ids de los mandos son hexadecimales, así que ninguno puede empezar por "g".
const esDeLaSilueta = trazo => trazo.id.startsWith('g')

// Calco de la CPU: recorre la silueta con un temblor suave y se deja sin repasar el final.
export function calcoCpu(silueta, ruido, azar) {
  const limitar = valor => Math.max(0, Math.min(1, valor))
  return silueta.map((trazo, indice) => {
    const puntos = muestrear([trazo], 0.04)
    const hasta = Math.max(2, Math.ceil(puntos.length * (1 - ruido * 3 * azar())))
    return { id: 'cpu-' + indice, puntos: puntos.slice(0, hasta).map(({ x, y }) => ({
      x: limitar(x + (azar() * 2 - 1) * ruido), y: limitar(y + (azar() * 2 - 1) * ruido),
    })) }
  })
}

export default class CalcaLaForma extends JuegoBase {
  init() {
    this.terminado = false
    this.participantes = this.ctx.jugadores().map(({ id }) => id)
    const total = this.ctx.opciones.prueba ? 1 : RONDAS
    // Una forma por ronda, de fácil a difícil.
    this.formas = []
    for (let dificultad = 1; dificultad <= total; dificultad++) {
      const forma = this.elegirForma(dificultad)
      if (forma) this.formas.push(forma)
    }
    this.ronda = 0
    if (this.participantes.length < 2 || !this.formas.length) return this.finalizar()
    this.empezarRonda(this.ctx.ahora())
  }

  elegirForma(dificultad) {
    const valida = ({ trazos }) => Array.isArray(trazos)
    const yaElegida = forma => this.formas.some(({ id }) => id === forma.id)
    const elegir = filtro => this.ctx.contenido?.elegir('formas', { n: 1, filtro: forma => valida(forma) && !yaElegida(forma) && filtro(forma) })[0]
    // Si se han gastado las de esta dificultad, vale cualquier otra antes que quedarse sin ronda.
    const forma = elegir(candidata => candidata.dificultad === dificultad) ?? elegir(() => true)
    if (forma && !this.ctx.opciones.prueba) this.ctx.contenido.mostrado('formas', forma.id)
    return forma
  }

  empezarRonda(ahora) {
    this.forma = this.formas[this.ronda]
    this.ronda++
    this.base = this.forma.trazos.map((puntos, indice) => ({ id: 'g' + indice, puntos }))
    this.dibujos = new Map(this.participantes.map(id => [id, acumularTrazos(this.base)]))
    this.notas = new Map()
    this.listos = 0
    this.fase = 'calcando'
    this.inicio = ahora
    this.hasta = ahora + CALCO_MS
    this.segundos = Math.ceil(CALCO_MS / 1000)
    this.ctx.actualizar()
  }

  jugador(id) {
    return this.ctx.jugadores().find(jugador => jugador.id === id)
  }

  // Jugadores reales presentes: la CPU nunca espera ni recibe mensajes.
  humanos() {
    return this.ctx.jugadores().filter(({ id, conectado, cpu }) => conectado && !cpu && this.participantes.includes(id))
  }

  // Lo que ha dibujado el jugador, sin contar la silueta.
  calco(id) {
    return this.dibujos.get(id).filter(trazo => !esDeLaSilueta(trazo) && trazo.puntos.length)
  }

  trazos(id, trazos, t) {
    if (this.fase !== 'calcando' || !Number.isFinite(t) || t < this.inicio || t >= this.hasta || !Array.isArray(trazos) ||
        !this.humanos().some(jugador => jugador.id === id)) return
    // La silueta no se puede modificar desde el mando.
    const libres = trazos.filter(trazo => typeof trazo?.id === 'string' && !esDeLaSilueta(trazo))
    this.dibujos.set(id, acumularTrazos(this.dibujos.get(id), libres))
  }

  tick(ahora) {
    if (this.terminado) return
    if (ahora >= this.hasta) {
      if (this.fase === 'calcando') this.cerrarRonda(ahora)
      else if (this.ronda < this.formas.length) this.empezarRonda(ahora)
      else this.finalizar()
      return
    }
    if (this.fase !== 'calcando') return
    const segundos = Math.ceil((this.hasta - ahora) / 1000)
    const listos = this.humanos().filter(({ id }) => this.calco(id).length).length
    if (segundos === this.segundos && listos === this.listos) return
    this.segundos = segundos
    this.listos = listos
    this.ctx.actualizar()
  }

  cerrarRonda(ahora) {
    const silueta = this.forma.trazos
    for (const id of this.participantes) {
      const jugador = this.jugador(id)
      if (jugador?.cpu) {
        // Cada ronda es más difícil también para la CPU: le tiembla un poco más el pulso.
        const ruido = (RUIDO_CPU[jugador.dificultad] ?? RUIDO_CPU.normal) * (1 + (this.ronda - 1) * 0.25)
        this.dibujos.set(id, acumularTrazos(this.base, calcoCpu(silueta, ruido, this.ctx.aleatorio)))
      }
      const facil = jugador?.control === 'sencillo' || jugador?.nivel === NIVEL.NINO
      const { porcentaje } = puntuarCalco(silueta, this.calco(id).map(({ puntos }) => puntos), facil ? TOLERANCIA_FACIL : TOLERANCIA)
      this.notas.set(id, porcentaje)
      if (porcentaje) this.ctx.sumarPuntos(id, porcentaje, `Calcó ${this.forma.nombre} al ${porcentaje} %`)
    }
    const mejor = Math.max(...this.notas.values())
    const mejores = [...this.notas].filter(([, nota]) => nota === mejor)
    if (mejor >= NOTA_ESPECTACULAR && mejores.length === 1) this.ctx.presentador?.('acierto-espectacular', { jugadorId: mejores[0][0] })
    this.fase = 'resultado'
    this.hasta = ahora + RESULTADO_MS
    this.ctx.actualizar()
  }

  finalizar() {
    if (this.terminado) return
    this.terminado = true
    this.fase = 'fin'
    this.ctx.terminar()
  }

  getHostState() {
    const comun = { fase: this.fase, ronda: this.ronda, rondas: this.formas?.length, nombre: this.forma?.nombre }
    if (this.fase === 'calcando') {
      return { ...comun, segundos: this.segundos, silueta: this.base, listos: this.listos, total: this.humanos().length }
    }
    if (this.fase !== 'resultado') return { fase: this.fase ?? 'fin' }
    const mejor = Math.max(...this.notas.values())
    return { ...comun, calcos: this.participantes.map(id => {
      const jugador = this.jugador(id)
      const porcentaje = this.notas.get(id)
      return { id, nombre: jugador?.nombre ?? 'Jugador', avatar: jugador?.avatar ?? '', dibujo: this.dibujos.get(id),
        porcentaje, ganador: porcentaje > 0 && porcentaje === mejor }
    }) }
  }

  getPlayerState(id) {
    const espera = texto => ({ mando: { modo: MANDO.ESPERA, texto } })
    if (!this.participantes?.includes(id)) return espera('Mira la tele.')
    if (this.fase === 'calcando') {
      // `clave` cambia en cada ronda: el mando estrena lienzo aunque no pase por la espera.
      return { mando: { modo: MANDO.DIBUJAR, titulo: `Forma ${this.ronda} de ${this.formas.length}`,
        texto: `Repasa ${this.forma.nombre} con el dedo.`, dibujo: this.dibujos.get(id), paso: PASO, clave: this.ronda } }
    }
    if (this.fase === 'resultado') return espera(`¡Tu calco: ${this.notas.get(id) ?? 0} %! Míralo en la tele.`)
    return espera('Mira la tele.')
  }
}
