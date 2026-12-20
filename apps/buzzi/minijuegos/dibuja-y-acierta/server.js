import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO, NIVEL } from '../../../../core/compartido/eventos.js'
import { acumularTrazos } from '../../../../core/entrada/dibujo.js'

const TIEMPO_TURNO = 25000
// Si el dibujante no ha hecho ni un trazo en 12 s, nadie puede adivinar nada: se pasa el turno
// en vez de tener a todos mirando 25 s un lienzo vacío.
const TIEMPO_SIN_TRAZOS = 12000
// Cuando solo falta uno por contestar, le quedan como mucho 8 s: los demás no esperan el turno entero.
const APREMIO_ULTIMO = 8000
const TIEMPO_RESULTADO = 3000
const TIEMPO_GALERIA = 10000

function mezclar(lista, azar) {
  const copia = [...lista]
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1))
    ;[copia[i], copia[j]] = [copia[j], copia[i]]
  }
  return copia
}

export default class DibujaYAcierta extends JuegoBase {
  init() {
    this.ronda = 0
    this.finalizado = false
    this.galeria = []
    this.orden = this.ctx.jugadores().filter(j => j.conectado && !j.cpu).map(j => j.id)
    this.turno = -1
    this.siguiente(this.ctx.ahora())
  }

  siguiente(ahora) {
    this.turno++
    if (this.turno >= this.orden.length || (this.ctx.opciones.prueba && this.turno >= 1)) return this.mostrarGaleria(ahora)
    const dibujante = this.ctx.jugadores().find(j => j.id === this.orden[this.turno])
    const facil = dibujante?.nivel === NIVEL.NINO || dibujante?.control === 'sencillo'
    let candidatas = this.ctx.contenido.elegir('palabras', 4, { nivel: facil ? 'facil' : 'normal' })
    if (candidatas.length < 4) candidatas = this.ctx.contenido.elegir('palabras', 4)
    if (candidatas.length < 4) return this.mostrarGaleria(ahora)
    this.ronda++
    this.dibujante = this.orden[this.turno]
    // El servicio ya elige al azar; el orden del mando no debe delatar el objetivo.
    this.objetivo = candidatas[0]
    this.opciones = mezclar(candidatas, this.ctx.aleatorio).map(elemento => elemento.palabra)
    this.dibujo = []
    this.respuestas = new Map()
    this.fase = 'dibujando'
    this.inicio = ahora
    this.hasta = ahora + TIEMPO_TURNO
    this.segundos = Math.ceil(TIEMPO_TURNO / 1000)
    this.ctx.contenido.mostrado('palabras', this.objetivo.id)
    this.ctx.actualizar()
  }

  trazos(id, trazos, t) {
    if (this.fase !== 'dibujando' || id !== this.dibujante || !Number.isFinite(t) || t < this.inicio || t >= this.hasta ||
        !this.ctx.jugadores().some(j => j.id === id && j.conectado && !j.cpu)) return
    this.dibujo = acumularTrazos(this.dibujo, trazos)
    this.ctx.actualizar()
  }

  onPlayerInput(id, input, t) {
    if (this.fase !== 'dibujando' || !this.dibujo.some(trazo => trazo.puntos.length) || id === this.dibujante || !Number.isFinite(t) || t < this.inicio || t >= this.hasta ||
        input?.tipo !== INPUT.COLOR || !Number.isInteger(input.valor) || input.valor < 0 || input.valor >= this.opciones.length ||
        this.respuestas.has(id) || !this.ctx.jugadores().some(j => j.id === id && j.conectado && !j.cpu)) return
    const acierto = this.opciones[input.valor] === this.objetivo.palabra
    this.respuestas.set(id, acierto)
    if (acierto) this.ctx.sumarPuntos(id, 100, 'Adivinó el dibujo')
    const jugadores = this.ctx.jugadores().filter(j => j.conectado && !j.cpu && j.id !== this.dibujante)
    const pendientes = jugadores.filter(j => !this.respuestas.has(j.id)).length
    if (jugadores.length && !pendientes) return this.cerrar(t)
    // El apremio solo acorta el plazo, nunca lo alarga.
    if (pendientes === 1 && jugadores.length > 2) this.hasta = Math.min(this.hasta, t + APREMIO_ULTIMO)
    this.ctx.actualizar()
  }

  tick(ahora) {
    if (this.finalizado) return
    if (this.fase === 'dibujando' && !this.ctx.jugadores().some(j => j.id === this.dibujante && j.conectado && !j.cpu)) {
      this.siguiente(ahora)
      return
    }
    const vacio = this.fase === 'dibujando' && !this.dibujo.some(trazo => trazo.puntos.length)
    if (vacio && ahora - this.inicio >= TIEMPO_SIN_TRAZOS) return this.cerrar(ahora)
    if (ahora < this.hasta) {
      const segundos = Math.ceil((this.hasta - ahora) / 1000)
      if (this.fase === 'dibujando' && segundos !== this.segundos) {
        this.segundos = segundos
        this.ctx.actualizar()
      }
      return
    }
    if (this.fase === 'dibujando') this.cerrar(ahora)
    else if (this.fase === 'resultado') this.siguiente(ahora)
    else if (this.fase === 'galeria') this.finalizar()
  }

  cerrar(ahora) {
    if (this.fase !== 'dibujando') return
    if ([...this.respuestas.values()].some(Boolean)) this.ctx.sumarPuntos(this.dibujante, 50, 'Ayudó a adivinar')
    this.galeria.push({ jugadorId: this.dibujante, palabra: this.objetivo.palabra, dibujo: structuredClone(this.dibujo) })
    this.fase = 'resultado'
    this.hasta = ahora + TIEMPO_RESULTADO
    if ([...this.respuestas.values()].some(Boolean)) this.ctx.presentador?.('acierto-espectacular', { jugadorId: this.dibujante })
    this.ctx.actualizar()
  }

  mostrarGaleria(ahora) {
    if (!this.galeria.length) return this.finalizar()
    this.fase = 'galeria'
    this.hasta = ahora + TIEMPO_GALERIA
    this.ctx.actualizar()
  }

  finalizar() {
    if (this.finalizado) return
    this.finalizado = true
    this.ctx.terminar()
  }

  getHostState() {
    return { fase: this.fase, turno: this.turno + 1, total: this.orden.length, dibujante: this.dibujante,
      dibujo: this.fase === 'galeria' ? [] : this.dibujo, palabra: this.fase === 'resultado' ? this.objetivo.palabra : null,
      galeria: this.fase === 'galeria' ? this.galeria : [], segundos: this.segundos }
  }

  getPlayerState(id) {
    if (this.fase !== 'dibujando') return { mando: { modo: MANDO.ESPERA, texto: this.fase === 'galeria' ? '¡Mira la galería!' : 'Mira la respuesta en la tele' } }
    if (id === this.dibujante) return { mando: { modo: MANDO.DIBUJAR, titulo: '¡Te toca dibujar!',
      texto: `Dibuja: ${this.objetivo.palabra}`, dibujo: this.dibujo } }
    if (!this.dibujo.some(trazo => trazo.puntos.length)) return { mando: { modo: MANDO.ESPERA, texto: 'Espera al primer trazo' } }
    return { mando: { modo: MANDO.COLORES, titulo: '¿Qué está dibujando?', texto: 'Elige una respuesta',
      etiquetas: this.opciones, hecho: this.respuestas.has(id) } }
  }
}
