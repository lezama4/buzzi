import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { acumularTrazos } from '../../../../core/entrada/dibujo.js'
import { garabatoCpu } from '../dibujo-a-ciegas/server.js'
import { generarPlantillas } from './plantillas.js'

const PASO_MS = 12000
const PAGINA_MS = 4000
const MAX_TEXTO = 100
const OPCION_LIBRE = 'Empezar con dibujo libre'
const ADIVINANZAS = [
  'Parece un animal haciendo algo raro.',
  'Alguien va de excursión.',
  'Veo una fiesta muy divertida.',
  'Un objeto está donde no debería.',
  'Alguien tiene una sorpresa.',
  'Parece una carrera improvisada.',
  'Veo gente jugando.',
  'Parece una aventura por el aire.',
  'Es un lugar lleno de cosas raras.',
]
const normalizar = texto => (texto ?? '').trim().toLowerCase().replace(/\s+/gu, ' ')

export default class TelefonoEscacharrado extends JuegoBase {
  init() {
    const jugadores = this.ctx.jugadores()
    // Con 2 personas la cadena tiene dos pasos (frase y dibujo): se enseña la galería igual.
    // La CPU rellena huecos, pero sin ninguna persona no hay nadie a quien enseñar las cadenas.
    if (jugadores.length < 2 || jugadores.length > 5 || jugadores.every(({ cpu }) => cpu)) {
      this.fase = 'fin'
      this.ctx.terminar()
      return
    }
    this.jugadores = jugadores
    this.pasos = this.ctx.opciones.prueba ? 3 : jugadores.length
    this.cadenas = jugadores.map(({ nombre }) => ({ nombre, entradas: [] }))
    this.sugerenciasMostradas = new Set()
    this.sugerencias = this.prepararSugerencias()
    this.iniciarPaso(0, this.ctx.ahora())
  }

  prepararSugerencias() {
    const lotes = (this.ctx.opciones.prueba ? ['demo'] : ['frases', 'plantillas']).map(coleccion => ({
      coleccion, ideas: this.ctx.contenido?.elegir(coleccion, { n: this.jugadores.length }) ?? [],
    }))
    return new Map(this.jugadores.map(({ id }, indice) => [id, lotes.flatMap(({ coleccion, ideas }) => {
      const idea = ideas[indice]
      return idea ? [{ ...idea, coleccion }] : []
    })]))
  }

  iniciarPaso(paso, ahora) {
    this.fase = 'cadena'
    this.paso = paso
    this.ronda = paso + 1
    this.desde = ahora
    this.hasta = ahora + PASO_MS
    this.segundos = PASO_MS / 1000
    this.entregas = new Map()
    this.dibujos = new Map()
    this.cambioDibujo = false
    this.jugarCpu()
    this.ctx.actualizar()
  }

  azar(lista) {
    return lista[Math.floor((this.ctx.aleatorio?.() ?? 0) * lista.length)]
  }

  // La CPU entrega nada más empezar cada paso: así nunca hace esperar a las personas.
  jugarCpu() {
    for (const { id, cpu } of this.jugadores) {
      if (!cpu) continue
      if (this.tarea === 'dibujo') {
        // Un garabato que no se parece a nada: quien lo interprete tendrá que echarle imaginación.
        this.dibujos.set(id, acumularTrazos([], garabatoCpu(() => this.ctx.aleatorio?.() ?? 0)))
      } else if (this.tarea === 'frase') this.entregas.set(id, this.fraseCpu(id))
      else this.entregas.set(id, this.azar(this.adivinanzasPara(this.cadenaDe(id))))
    }
  }

  // La CPU usa una de sus sugerencias del banco (y solo esa cuenta como mostrada); sin banco, una plantilla.
  fraseCpu(id) {
    const idea = this.azar(this.sugerencias.get(id) ?? [])
    if (!idea) return this.azar(generarPlantillas()).texto
    if (!this.ctx.opciones.prueba) this.ctx.contenido.mostrado(idea.coleccion, idea.id)
    return idea.texto
  }

  get tarea() {
    if (!this.paso) return 'frase'
    return this.paso % 2 ? 'dibujo' : 'interpretacion'
  }

  cadenaDe(id) {
    const indice = this.jugadores.findIndex(jugador => jugador.id === id)
    if (indice < 0) return null
    return this.cadenas[(indice - this.paso + this.jugadores.length) % this.jugadores.length]
  }

  acepta(id, t) {
    return this.fase === 'cadena' && Number.isFinite(t) && t >= this.desde && t < this.hasta &&
      this.ctx.jugadores().some(jugador => jugador.id === id && jugador.conectado && !jugador.cpu)
  }

  onPlayerInput(id, input, t) {
    if (this.tarea === 'dibujo' || input?.tipo !== INPUT.TEXTO || typeof input.valor !== 'string' ||
        !this.acepta(id, t) || this.entregas.has(id)) return
    const texto = input.valor.trim().slice(0, MAX_TEXTO)
    if (!texto) return
    this.entregas.set(id, texto === OPCION_LIBRE && this.tarea === 'frase' ? null : texto)
    this.ctx.actualizar()
  }

  trazos(id, trazos, t) {
    if (this.tarea !== 'dibujo' || !this.acepta(id, t)) return
    this.dibujos.set(id, acumularTrazos(this.dibujos.get(id), trazos))
    // Los mandos dibujan a la vez; una instantánea reúne los cambios del tick.
    this.cambioDibujo = true
  }

  cerrarPaso(ahora) {
    for (const { id, nombre } of this.jugadores) {
      const cadena = this.cadenaDe(id)
      if (this.tarea === 'dibujo') {
        const dibujo = this.dibujos.get(id) ?? []
        cadena.entradas.push({ tipo: 'dibujo', autor: nombre, dibujo })
        if (dibujo.length) this.ctx.sumarPuntos(id, 20, 'Dibujo enviado')
      } else {
        const texto = this.entregas.get(id) ?? null
        cadena.entradas.push({ tipo: this.tarea, autor: nombre, texto })
        if (this.entregas.has(id)) this.ctx.sumarPuntos(id, 20, 'Frase enviada')
      }
    }
    if (this.paso + 1 < this.pasos) return this.iniciarPaso(this.paso + 1, ahora)
    this.fase = 'galeria'
    this.indiceGaleria = 0
    this.hasta = ahora + PAGINA_MS
    this.ronda++
    this.ctx.actualizar()
  }

  tick(ahora) {
    if (this.fase === 'galeria' && ahora >= this.hasta) {
      this.indiceGaleria++
      if (this.indiceGaleria === this.cadenas.length) {
        this.fase = 'fin'
        this.ctx.terminar()
      } else {
        this.hasta = ahora + PAGINA_MS
        this.ctx.actualizar()
      }
      return
    }
    if (this.fase !== 'cadena') return
    const todosEscribieron = this.tarea !== 'dibujo' && this.ctx.jugadores()
      .every(({ id, conectado }) => !conectado || this.entregas.has(id))
    if (ahora >= this.hasta || todosEscribieron) return this.cerrarPaso(ahora)
    const segundos = Math.ceil((this.hasta - ahora) / 1000)
    if (this.cambioDibujo || segundos !== this.segundos) {
      this.segundos = segundos
      this.cambioDibujo = false
      this.ctx.actualizar()
    }
  }

  getHostState() {
    // Antes de la galería nunca se incluyen frases, interpretaciones ni dibujos.
    if (this.fase === 'galeria') {
      return {
        fase: this.fase, pagina: this.indiceGaleria + 1, paginas: this.cadenas.length,
        cadena: this.cadenas[this.indiceGaleria],
      }
    }
    return {
      fase: this.fase, paso: this.paso + 1, pasos: this.pasos, tarea: this.tarea,
      segundos: this.segundos, listos: this.tarea === 'dibujo' ? this.dibujos.size : this.entregas.size,
      total: this.jugadores.length,
    }
  }

  ideasPara(id) {
    const ideas = this.sugerencias.get(id) ?? []
    if (!this.sugerenciasMostradas.has(id)) {
      this.sugerenciasMostradas.add(id)
      // Solo cuentan las sugerencias enviadas al mando, no el lote al elegirlo.
      if (!this.ctx.opciones.prueba) {
        for (const { coleccion, id } of ideas) this.ctx.contenido.mostrado(coleccion, id)
      }
    }
    return ideas.length ? ideas.map(({ texto }) => texto) : [OPCION_LIBRE]
  }

  adivinanzasPara(cadena) {
    const ocultos = new Set(this.cadenas.map(({ entradas }) => normalizar(entradas[0]?.texto)))
    ocultos.add(normalizar(cadena.entradas[this.paso - 2]?.texto))
    return ADIVINANZAS.filter(idea => !ocultos.has(normalizar(idea))).slice(0, 3)
  }

  getPlayerState(id) {
    if (this.fase === 'galeria') {
      // Lo mismo que se lee en la tele, para quien la tiene lejos: cómo empezó la cadena y cómo ha acabado.
      const frases = this.cadenas[this.indiceGaleria].entradas.filter(({ texto }) => texto).map(({ texto }) => '«' + texto + '»')
      const texto = frases.length > 1 ? frases[0] + ' acabó siendo ' + frases.at(-1) : frases[0] ?? 'Mira la galería en la tele.'
      return { mando: { modo: MANDO.ESPERA, texto } }
    }
    if (this.fase !== 'cadena' || !this.cadenaDe(id)) {
      return { mando: { modo: MANDO.ESPERA, texto: 'Mira la galería en la tele.' } }
    }
    const cadena = this.cadenaDe(id)
    const anterior = cadena.entradas.at(-1)
    if (this.tarea === 'dibujo') {
      return { mando: {
        modo: MANDO.DIBUJAR, titulo: 'Dibuja tu frase', texto: anterior?.texto ?? 'Haz un dibujo libre.',
        dibujo: this.dibujos.get(id) ?? [],
      } }
    }
    const mando = {
      modo: MANDO.ESCRIBIR, maxLength: MAX_TEXTO, hecho: this.entregas.has(id),
      texto: this.tarea === 'frase' ? 'Inventa una frase o elige una sugerencia.' : '¿Qué ves en el dibujo?',
      sugerencias: this.tarea === 'frase' ? this.ideasPara(id) : this.adivinanzasPara(cadena),
    }
    if (this.tarea === 'interpretacion') mando.dibujoPrevio = anterior?.dibujo ?? []
    return { mando }
  }
}
