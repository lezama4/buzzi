import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'

// Colores que se piden: el tono es el ángulo (0..360) en la rueda de color.
export const COLORES = [
  { nombre: 'rojo', tono: 0 },
  { nombre: 'naranja', tono: 28 },
  { nombre: 'amarillo', tono: 55 },
  { nombre: 'verde', tono: 120 },
  { nombre: 'azul', tono: 220 },
  { nombre: 'morado', tono: 275 },
  { nombre: 'rosa', tono: 325 },
]
const RONDAS = 3
const BUSCAR_MS = 28000 // abrir la cámara del móvil y hacer la foto lleva su rato
const RESULTADO_MS = 6000
const FINAL_MS = 4000
// Parecido: cuenta sobre todo el tono; un color apagado o muy oscuro vale menos.
const TOLERANCIA_TONO = 60 // a 60° de distancia en la rueda el parecido ya es 0
const VIVEZA_PLENA = 0.45
const BRILLO_PLENO = 0.35
// Tonos para quien juega sin cámara: desviaciones (grados) respecto al color pedido. El mejor se
// queda en un 75 %: con una buena foto se puede sacar más.
const DESVIOS = [15, 27, 39, 51]
const LETRAS = ['A', 'B', 'C', 'D']
const PUNTOS_PARECIDO = 0.3 // 100 % de parecido = 30 puntos
const PUNTOS_MEJOR = 10
const MAX_COLOR = 0xffffff
// Error de tono (grados) y espera (ms) de cada CPU.
const CPU = { facil: 55, normal: 38, dificil: 22 }
const ESPERA_CPU_MS = [3000, 9000]

// Tono (0..360), viveza (0..1) y brillo (0..1) -> color como entero 0xRRGGBB.
export function colorDesdeTono(tono, viveza = 0.85, brillo = 0.95) {
  const canal = n => {
    const k = (n + ((tono % 360) + 360) % 360 / 60) % 6
    return Math.round(255 * (brillo - brillo * viveza * Math.max(0, Math.min(k, 4 - k, 1))))
  }
  return canal(5) << 16 | canal(3) << 8 | canal(1)
}

export function tonoDeColor(color) {
  const [r, g, b] = [color >> 16 & 255, color >> 8 & 255, color & 255].map(canal => canal / 255)
  const maximo = Math.max(r, g, b)
  const rango = maximo - Math.min(r, g, b)
  let tono = 0
  if (rango > 0) {
    if (maximo === r) tono = ((g - b) / rango + 6) % 6
    else if (maximo === g) tono = (b - r) / rango + 2
    else tono = (r - g) / rango + 4
  }
  return { tono: tono * 60, viveza: maximo ? rango / maximo : 0, brillo: maximo }
}

// Parecido (0..100) entre un color 0xRRGGBB y el tono pedido.
export function parecido(color, tonoPedido) {
  const { tono, viveza, brillo } = tonoDeColor(color)
  const distancia = Math.abs(tono - tonoPedido)
  const cerca = Math.max(0, 1 - Math.min(distancia, 360 - distancia) / TOLERANCIA_TONO)
  return Math.round(100 * cerca * Math.min(1, viveza / VIVEZA_PLENA) * Math.min(1, brillo / BRILLO_PLENO))
}

const css = color => '#' + color.toString(16).padStart(6, '0')

function barajar(lista, aleatorio) {
  for (let i = lista.length - 1; i > 0; i--) {
    const j = Math.floor(aleatorio() * (i + 1))
    const guardado = lista[i]
    lista[i] = lista[j]
    lista[j] = guardado
  }
  return lista
}

export default class CazaElColor extends JuegoBase {
  init() {
    const ahora = this.ctx.ahora()
    this.rondas = this.ctx.opciones.prueba ? 1 : RONDAS
    this.multiplicador = this.ctx.opciones.rondaFinal ? 2 : 1
    // Colores de la partida: distintos entre sí, elegidos con el azar del servidor.
    this.pedidos = barajar([...COLORES], this.ctx.aleatorio).slice(0, this.rondas)
    this.numero = 0
    this.finalizada = false
    this.ultimoTick = ahora
    this.totales = new Map(this.ctx.jugadores().map(({ id }) => [id, 0]))
    this.empezarRonda(ahora)
  }

  empezarRonda(ahora) {
    this.color = this.pedidos[this.numero]
    this.numero++
    this.fase = 'buscar'
    this.inicio = ahora
    this.hasta = ahora + BUSCAR_MS
    this.resultados = []
    const azar = this.ctx.aleatorio
    this.tonos = barajar(DESVIOS.map(desvio => colorDesdeTono(this.color.tono + (azar() < 0.5 ? -desvio : desvio), 0.8, 0.9)), azar)
    this.respuestas = new Map()
    this.esperasCpu = new Map(this.ctx.jugadores().filter(({ cpu }) => cpu).map(({ id }) =>
      [id, ESPERA_CPU_MS[0] + azar() * (ESPERA_CPU_MS[1] - ESPERA_CPU_MS[0])]))
  }

  onPlayerInput(jugadorId, input) {
    if (this.fase !== 'buscar' || !this.totales.has(jugadorId) || this.respuestas.has(jugadorId)) return
    const valor = input?.valor
    if (!Number.isInteger(valor) || valor < 0) return
    // Sin cámara: uno de los cuatro tonos de la tele. Con cámara: el color medio que calculó el móvil.
    if (input.tipo === INPUT.VOTO && valor < this.tonos.length) this.respuestas.set(jugadorId, { color: this.tonos[valor], foto: false })
    else if (input.tipo === INPUT.ELEGIR && valor <= MAX_COLOR) this.respuestas.set(jugadorId, { color: valor, foto: true })
    else return
    this.ctx.eventoHost('atril', { jugadorId, efecto: 'saltar' })
    this.ctx.actualizar()
  }

  tick(ahora) {
    if (this.finalizada) return
    const segundoAntes = Math.ceil((this.hasta - this.ultimoTick) / 1000)
    this.ultimoTick = ahora
    let cambio = Math.ceil((this.hasta - ahora) / 1000) !== segundoAntes
    if (this.fase === 'buscar') {
      const conectados = this.ctx.jugadores().filter(({ conectado }) => conectado)
      if (ahora >= this.hasta || conectados.every(({ id }) => this.respuestas.has(id))) {
        this.cerrarRonda(ahora)
        cambio = true
      }
    } else if (this.fase === 'resultado' && ahora >= this.hasta) {
      if (this.numero >= this.rondas) {
        this.fase = 'final'
        this.hasta = ahora + FINAL_MS
      } else this.empezarRonda(ahora)
      cambio = true
    } else if (this.fase === 'final' && ahora >= this.hasta) {
      this.finalizada = true
      this.ctx.terminar()
      return
    }
    if (cambio) this.ctx.actualizar()
  }

  cerrarRonda(ahora) {
    this.fase = 'resultado'
    this.hasta = ahora + RESULTADO_MS
    const parecidos = new Map([...this.respuestas].map(([id, { color }]) => [id, parecido(color, this.color.tono)]))
    const maximo = Math.max(0, ...parecidos.values())
    this.resultados = this.nombres().map(({ jugadorId, ...resto }) => {
      const respuesta = this.respuestas.get(jugadorId)
      const pct = parecidos.get(jugadorId) ?? 0
      const mejor = pct > 0 && pct === maximo
      const base = Math.round(pct * PUNTOS_PARECIDO) + (mejor ? PUNTOS_MEJOR : 0)
      if (base) this.ctx.sumarPuntos(jugadorId, base, 'Color parecido')
      const puntos = this.ctx.opciones.prueba ? 0 : base * this.multiplicador
      this.totales.set(jugadorId, this.totales.get(jugadorId) + puntos)
      return { jugadorId, ...resto, color: respuesta ? css(respuesta.color) : null, foto: respuesta?.foto ?? false,
        pct, mejor, puntos, total: this.totales.get(jugadorId) }
    }).sort((a, b) => b.pct - a.pct)
    this.ctx.eventoHost('sonido', { nombre: maximo ? 'acierto' : 'fallo' })
    if (maximo >= 85) this.ctx.presentador?.('acierto-espectacular', { jugadorId: this.resultados[0].jugadorId })
    else if (!maximo) this.ctx.presentador?.('fallo-tonto')
  }

  nombres() {
    return this.ctx.jugadores().map(({ id, nombre, avatar, color }) => ({ jugadorId: id, nombre, avatar, color }))
  }

  // La CPU "hace su foto" pasado un rato: un color vivo con el error de tono de su nivel.
  turnoCpu(id, dificultad) {
    if (this.fase !== 'buscar' || this.respuestas.has(id) || !this.esperasCpu.has(id)) return null
    if (this.ultimoTick < this.inicio + this.esperasCpu.get(id)) return null
    const azar = this.ctx.aleatorio
    const error = (azar() * 2 - 1) * (CPU[dificultad] ?? CPU.normal)
    return { tipo: INPUT.ELEGIR, valor: colorDesdeTono(this.color.tono + error, 0.5 + azar() * 0.4, 0.6 + azar() * 0.3) }
  }

  getHostState() {
    return {
      fase: this.fase,
      ronda: this.numero,
      rondas: this.rondas,
      restante: Math.max(0, Math.ceil((this.hasta - this.ultimoTick) / 1000)),
      pedido: { nombre: this.color.nombre, color: css(colorDesdeTono(this.color.tono)) },
      tonos: this.tonos.map((color, i) => ({ letra: LETRAS[i], color: css(color) })),
      // Mientras se busca solo se ve quién ha contestado ya, no su color.
      jugadores: this.nombres().map(jugador => ({ ...jugador, listo: this.respuestas.has(jugador.jugadorId), total: this.totales.get(jugador.jugadorId) })),
      resultados: this.resultados,
    }
  }

  getPlayerState(jugadorId) {
    if (!this.totales.has(jugadorId) || this.fase !== 'buscar') return { mando: { modo: MANDO.ESPERA, texto: 'Mira los colores en la tele' } }
    if (this.respuestas.has(jugadorId)) {
      const texto = '¡Color enviado!'
      return { mando: { modo: MANDO.ESPERA, texto, titulo: texto, hecho: true } }
    }
    // `camara` avisa al mando de este juego de que puede ofrecer la foto; los tonos valen siempre.
    return { mando: { modo: MANDO.VOTAR, camara: true, clave: this.numero, titulo: 'Busca algo de color ' + this.color.nombre.toUpperCase(),
      texto: 'Elige el tono de la tele que más se parece', opciones: LETRAS.map((letra, valor) => ({ valor, etiqueta: 'Tono ' + letra })) } }
  }
}
