import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO, NIVEL } from '../../../../core/compartido/eventos.js'

const COLECCION = 'preguntas'
const TOTAL = 3
const PRECISION = 100
const MAX_TEXTO = 9
const ESTIMAR_MS = 18000
const REVELAR_MS = 6000
// Quien se queda a un 10 % de la cifra hace diana: nadie sabe el número exacto y el mando sencillo
// solo ofrece tres botones, así que acercarse mucho vale lo mismo que clavarlo casi.
const TOLERANCIA = 0.1
const ERROR_CPU = { facil: 0.55, normal: 0.33, dificil: 0.18 }

function leerNumero(valor) {
  if (typeof valor !== 'string') return null
  const texto = valor.trim()
  if (!/^(?:\d{1,6}(?:[,.]\d{1,2})?|[,.]\d{1,2})$/u.test(texto)) return null
  const [unidades, decimales = ''] = texto.split(/[,.]/u)
  // Las distancias se comparan como enteros para que dos decimales equidistantes empaten.
  return Number(unidades) * PRECISION + Number(decimales.padEnd(2, '0'))
}

function sugerir({ minimo, maximo }, azar) {
  // Los botones salen del intervalo público, no de la respuesta que guarda el servidor.
  const cantidad = maximo - minimo + 1
  const tramos = Math.min(3, cantidad)
  const opciones = []
  for (let tramo = 0; tramo < tramos; tramo++) {
    const inicio = minimo + Math.floor(cantidad * tramo / tramos)
    const fin = minimo + Math.floor(cantidad * (tramo + 1) / tramos) - 1
    opciones.push(String(inicio + Math.floor(azar() * (fin - inicio + 1))))
  }
  for (let i = opciones.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1))
    const valor = opciones[i]
    opciones[i] = opciones[j]
    opciones[j] = valor
  }
  return opciones
}

export default class SeAcercaMas extends JuegoBase {
  static elementosPorPartida = TOTAL

  init() {
    const jugadores = this.ctx.jugadores()
    this.participantes = new Map(jugadores.map(jugador => [jugador.id, jugador]))
    this.protagonistas = jugadores.filter(({ cpu }) => !cpu).map(({ id }) => id)
    this.nivel = jugadores.some(({ nivel, control, cpu }) => !cpu && (nivel === NIVEL.NINO || control === 'sencillo'))
      ? 'facil' : 'normal'
    this.ronda = 0
    this.total = this.ctx.opciones.prueba ? 1 : TOTAL
    this.terminado = false
    this.nuevaPregunta(this.ctx.ahora())
  }

  nuevaPregunta(ahora) {
    const banco = this.ctx.contenido
    if (!banco) return this.finalizar()
    const dato = this.ctx.opciones.prueba ? banco.elegir(COLECCION, 1)[0] : this.elegirPregunta(banco)
    if (!dato) return this.finalizar()
    this.dato = dato
    this.ronda++
    this.envios = new Map()
    this.invalidos = new Set()
    this.resultados = []
    this.turnosCpu = new Map()
    this.sugerencias = sugerir(dato, this.ctx.aleatorio)
    if (!this.ctx.opciones.prueba) banco.mostrado(COLECCION, dato.id)
    this.cambiarFase('estimar', ahora, ESTIMAR_MS)
  }

  elegirPregunta(banco) {
    const [acorde] = banco.elegir(COLECCION, 1, { nivel: this.nivel })
    if (acorde) return acorde
    // Un nivel agotado no impide usar preguntas nuevas del otro.
    return banco.elegir(COLECCION, 1)[0]
  }

  cambiarFase(fase, ahora, duracion) {
    this.fase = fase
    this.desde = ahora
    this.hasta = ahora + duracion
    this.segundos = duracion / 1000
    this.ctx.actualizar()
  }

  finalizar() {
    if (this.terminado) return
    this.terminado = true
    this.ctx.terminar()
  }

  tick(ahora) {
    if (this.terminado) return
    if (ahora >= this.hasta) {
      if (this.fase === 'estimar') return this.revelar(ahora)
      if (this.ronda >= this.total) return this.finalizar()
      return this.nuevaPregunta(ahora)
    }
    const segundos = Math.ceil((this.hasta - ahora) / 1000)
    if (segundos === this.segundos) return
    this.segundos = segundos
    this.ctx.actualizar()
  }

  puedeEstimar(t) {
    return !this.terminado && this.fase === 'estimar' && Number.isFinite(t) && t >= this.desde && t < this.hasta
  }

  activos() {
    return this.ctx.jugadores().filter(({ conectado, id }) => conectado && this.participantes.has(id))
  }

  onPlayerInput(id, input, t) {
    if (!this.puedeEstimar(t) || input?.tipo !== INPUT.TEXTO || this.envios.has(id)) return
    const activos = this.activos()
    if (!activos.some(jugador => jugador.id === id)) return
    const numero = leerNumero(input.valor)
    if (numero === null) {
      if (!this.invalidos.has(id)) {
        this.invalidos.add(id)
        this.ctx.actualizar()
      }
      return
    }
    this.invalidos.delete(id)
    this.envios.set(id, numero)
    if (activos.every(jugador => this.envios.has(jugador.id))) return this.revelar(t)
    this.ctx.actualizar()
  }

  revelar(ahora) {
    const referencia = this.dato.respuesta * PRECISION
    const margen = Math.round(referencia * TOLERANCIA)
    const enviados = [...this.envios].map(([id, estimacion]) => {
      const distancia = Math.abs(estimacion - referencia)
      // Dentro del margen todos empatan en el primer puesto; la tele sigue enseñando la distancia real.
      return { id, estimacion, distancia, orden: distancia <= margen ? 0 : distancia }
    }).sort((a, b) => a.orden - b.orden || a.distancia - b.distancia)
    let puesto = 0
    this.resultados = enviados.map(({ id, estimacion, distancia, orden }, indice) => {
      if (indice === 0 || orden !== enviados[indice - 1].orden) puesto = indice + 1
      const puntos = puesto === 1 ? 100 + (distancia === 0 ? 50 : 0) : 0
      if (puntos && !this.ctx.opciones.prueba) {
        this.ctx.sumarPuntos(id, puntos, distancia === 0 ? 'Estimación exacta' : 'Estimación más cercana')
      }
      return { id, estimacion: estimacion / PRECISION, distancia: distancia / PRECISION, puesto, puntos }
    })
    this.cambiarFase('revelar', ahora, REVELAR_MS)
  }

  turnoCpu(id, dificultad) {
    const ahora = this.ctx.ahora()
    if (!this.puedeEstimar(ahora) || this.envios.has(id) ||
        !this.activos().some(jugador => jugador.id === id && jugador.cpu)) return null
    const azar = this.ctx.aleatorio
    if (!this.turnosCpu.has(id)) this.turnosCpu.set(id, this.desde + 1300 + 3000 * azar())
    if (ahora < this.turnosCpu.get(id)) return null
    const { minimo, maximo, respuesta } = this.dato
    const margen = (maximo - minimo) * (ERROR_CPU[dificultad] ?? ERROR_CPU.normal)
    const intento = Math.round(respuesta + (azar() * 2 - 1) * margen)
    return { tipo: INPUT.TEXTO, valor: String(Math.max(minimo, Math.min(maximo, intento))) }
  }

  getHostState() {
    const dato = this.dato
    if (!dato) return {}
    return {
      fase: this.fase, ronda: this.ronda, total: this.total, segundos: this.segundos,
      protagonistaId: this.protagonistas[(this.ronda - 1) % this.protagonistas.length],
      pregunta: dato.pregunta, unidad: dato.unidad, minimo: dato.minimo, maximo: dato.maximo, escena: dato.escena,
      participantes: [...this.participantes.values()].map(({ id, nombre, avatar }) => ({
        id, nombre, avatar, listo: this.envios.has(id),
      })),
      ...(this.fase === 'revelar' ? {
        respuesta: dato.respuesta, nota: dato.nota, resultados: this.resultados.map(resultado => ({ ...resultado })),
      } : {}),
    }
  }

  getPlayerState(id) {
    if (this.puedeEstimar(this.ctx.ahora()) && this.participantes.has(id)) {
      const texto = this.invalidos.has(id) ? 'Escribe solo un número, con hasta dos decimales.' : this.dato.pregunta
      return { mando: {
        modo: MANDO.ESCRIBIR, titulo: 'Tu estimación · ' + this.dato.unidad, texto,
        hecho: this.envios.has(id), sugerencias: [...this.sugerencias], maxLength: MAX_TEXTO,
      } }
    }
    return { mando: { modo: MANDO.ESPERA, texto: 'Mira la distancia en la tele.' } }
  }
}
