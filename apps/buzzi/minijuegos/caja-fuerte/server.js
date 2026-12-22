import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { esAsistido, VENTAJA } from '../../ventaja.js'

const CAJAS = 3
const TIEMPO_CAJA_MS = 20000
const REVELA_MS = 3500
const NUMEROS = 100
const VELOCIDAD_RUEDA = 25 // números por segundo con el giro máximo (±15° de muñeca)
const PASO_S = 0.04 // pasos pequeños para no saltarse el número secreto sin notarlo
const TOLERANCIA = 1 // abre si la rueda está a 1 número o menos
const BLOQUEO_FALLO_MS = 1500 // un intento fallido bloquea el botón un momento: no vale probar a ciegas
const VIBRACION_MS = 30
const PUNTOS_PUESTO = [100, 70, 50, 30]
// Retraso inicial, ganancia del giro y pausa antes de pulsar Abrir de la CPU.
const CPU = { facil: [3500, 0.5, 900], normal: [2200, 0.8, 500], dificil: [1200, 1.1, 250] }
const NOMBRES_CALOR = ['Helado 🧊', 'Frío', 'Tibio', '¡Caliente! 🔥', '¡Aquí está! Pulsa Abrir']

const recortar = (valor, minimo, maximo) => Math.min(maximo, Math.max(minimo, valor))
const entero = valor => Math.round(valor) % NUMEROS

// Diferencia con signo de a hasta b en la rueda circular: de -50 a 50.
export function diferencia(desde, hasta) {
  const resto = (((hasta - desde) % NUMEROS) + NUMEROS + NUMEROS / 2) % NUMEROS
  return resto - NUMEROS / 2
}

// 0 helado ... 4 justo encima.
export function calor(distancia) {
  if (distancia <= TOLERANCIA) return 4
  if (distancia <= 4) return 3
  if (distancia <= 10) return 2
  return distancia <= 25 ? 1 : 0
}

export default class CajaFuerte extends JuegoBase {
  init() {
    this.totalCajas = this.ctx.opciones.prueba ? 1 : CAJAS
    this.multiplicador = this.ctx.opciones.rondaFinal ? 2 : 1
    this.caja = 0
    this.finalizada = false
    this.ultimoTick = this.ctx.ahora()
    this.nuevaCaja(this.ultimoTick)
  }

  nuevaCaja(ahora) {
    this.caja++
    this.fase = 'jugando'
    this.desde = ahora
    this.hasta = ahora + TIEMPO_CAJA_MS
    this.abiertas = 0
    this.cerraduras = new Map()
    for (const { id } of this.ctx.jugadores()) {
      const secreto = Math.floor(this.ctx.aleatorio() * NUMEROS)
      // La rueda empieza lejos del secreto para que haya algo que buscar.
      const rueda = (secreto + 30 + Math.floor(this.ctx.aleatorio() * 40)) % NUMEROS
      this.cerraduras.set(id, { margen: esAsistido(this.ctx, id) ? VENTAJA.CAJA : 0, secreto, rueda, giro: 0, abierta: false, puesto: 0, bloqueadoHasta: 0, cerca: false, cpu: null })
    }
  }

  distancia(cerradura) {
    return Math.max(0, Math.abs(diferencia(cerradura.rueda, cerradura.secreto)) - cerradura.margen)
  }

  onPlayerInput(jugadorId, input, t) {
    const cerradura = this.cerraduras.get(jugadorId)
    if (!cerradura || this.finalizada || this.fase !== 'jugando' || cerradura.abierta) return
    if (input?.tipo === INPUT.GIRAR && Number.isFinite(input.valor)) {
      cerradura.giro = recortar(input.valor, -1, 1)
    } else if (input?.tipo === INPUT.ACCION) {
      this.intentarAbrir(jugadorId, cerradura, this.ctx.ahora())
    }
  }

  intentarAbrir(jugadorId, cerradura, ahora) {
    if (ahora < cerradura.bloqueadoHasta) return
    if (this.distancia(cerradura) > TOLERANCIA) {
      cerradura.bloqueadoHasta = ahora + BLOQUEO_FALLO_MS
      this.ctx.eventoHost('sonido', { nombre: 'fallo' })
      this.ctx.actualizar()
      return
    }
    cerradura.abierta = true
    cerradura.giro = 0
    cerradura.puesto = ++this.abiertas
    const base = PUNTOS_PUESTO[cerradura.puesto - 1] ?? PUNTOS_PUESTO.at(-1)
    cerradura.puntos = this.ctx.opciones.prueba ? 0 : base * this.multiplicador
    this.ctx.sumarPuntos(jugadorId, base, 'Abrió la caja fuerte')
    this.ctx.eventoHost('sonido', { nombre: 'acierto' })
    this.ctx.eventoHost('atril', { jugadorId, efecto: 'saltar' })
    if (cerradura.puesto === 1) this.ctx.eventoHost('presentador', { animacion: 'celebrar' })
    this.ctx.actualizar()
  }

  conectados() {
    return new Set(this.ctx.jugadores().filter(({ conectado }) => conectado).map(({ id }) => id))
  }

  tick(ahora) {
    if (this.finalizada) return
    const dt = Math.min((ahora - this.ultimoTick) / 1000, 0.25)
    this.ultimoTick = ahora
    if (this.fase === 'jugando') {
      this.girarRuedas(dt)
      const conectados = this.conectados()
      const todas = [...this.cerraduras].every(([id, { abierta }]) => abierta || !conectados.has(id))
      if (todas || ahora >= this.hasta) {
        this.fase = 'revela'
        this.hasta = ahora + REVELA_MS
      }
    } else if (ahora >= this.hasta) {
      if (this.caja >= this.totalCajas) {
        this.finalizada = true
        this.ctx.terminar()
        return
      }
      this.nuevaCaja(ahora)
    }
    this.ctx.actualizar()
  }

  girarRuedas(dt) {
    const humanos = new Set(this.ctx.jugadores().filter(({ cpu }) => !cpu).map(({ id }) => id))
    for (const [id, cerradura] of this.cerraduras) {
      if (cerradura.abierta || cerradura.giro === 0) continue
      for (let restante = dt; restante > 1e-9; restante -= PASO_S) {
        const paso = Math.min(PASO_S, restante)
        cerradura.rueda = (cerradura.rueda + cerradura.giro * VELOCIDAD_RUEDA * paso + NUMEROS) % NUMEROS
        const cerca = this.distancia(cerradura) <= TOLERANCIA
        // Vibración corta solo al pasar por el número bueno.
        if (cerca && !cerradura.cerca && humanos.has(id)) this.ctx.eventoJugador(id, 'vibrar', { ms: VIBRACION_MS })
        cerradura.cerca = cerca
      }
    }
  }

  // La CPU espera un rato, gira hacia el número con la ganancia de su nivel y pulsa Abrir.
  turnoCpu(id, dificultad) {
    const cerradura = this.cerraduras.get(id)
    if (!cerradura || this.fase !== 'jugando' || cerradura.abierta) return null
    const [demora, ganancia, pausa] = CPU[dificultad] ?? CPU.normal
    const ahora = this.ctx.ahora()
    cerradura.cpu ??= { arranque: this.desde + demora + 1000 * this.ctx.aleatorio(), llegada: null }
    if (ahora < cerradura.cpu.arranque) return null
    const falta = diferencia(cerradura.rueda, cerradura.secreto)
    if (Math.abs(falta) <= TOLERANCIA) {
      cerradura.cpu.llegada ??= ahora
      return ahora - cerradura.cpu.llegada >= pausa ? { tipo: INPUT.ACCION } : { tipo: INPUT.GIRAR, valor: 0 }
    }
    cerradura.cpu.llegada = null
    return { tipo: INPUT.GIRAR, valor: recortar((falta / 8) * ganancia, -1, 1) }
  }

  getHostState() {
    const nombres = new Map(this.ctx.jugadores().map(({ id, nombre, avatar, color }) => [id, { nombre, avatar, color }]))
    const revela = this.fase === 'revela'
    return {
      caja: this.caja,
      totalCajas: this.totalCajas,
      fase: this.fase,
      restante: Math.max(0, Math.ceil((this.hasta - this.ultimoTick) / 1000)),
      jugadores: [...this.cerraduras].map(([jugadorId, cerradura]) => ({
        jugadorId, ...nombres.get(jugadorId),
        rueda: entero(cerradura.rueda),
        calor: cerradura.abierta ? 4 : calor(this.distancia(cerradura)),
        abierta: cerradura.abierta,
        puesto: cerradura.puesto,
        puntos: cerradura.puntos ?? 0,
        bloqueado: this.ctx.ahora() < cerradura.bloqueadoHasta,
        ...(revela ? { secreto: cerradura.secreto } : {}),
      })),
    }
  }

  getPlayerState(jugadorId) {
    const cerradura = this.cerraduras.get(jugadorId)
    if (!cerradura) return { mando: { modo: MANDO.ESPERA, texto: 'Sigue la partida en la tele' } }
    if (cerradura.abierta) {
      const texto = '¡Abierta! Puesto ' + cerradura.puesto
      return { mando: { modo: MANDO.ESPERA, texto, titulo: texto, hecho: true } }
    }
    if (this.fase === 'revela') return { mando: { modo: MANDO.ESPERA, texto: 'No se abrió a tiempo. ¡Mira la tele!' } }
    const bloqueada = this.ctx.ahora() < cerradura.bloqueadoHasta
    const texto = bloqueada ? '¡No era ese! Un momento…' : NOMBRES_CALOR[calor(this.distancia(cerradura))]
    return { mando: { modo: MANDO.INCLINAR, eje: 'girar', boton: '¡Abrir!', texto } }
  }
}
