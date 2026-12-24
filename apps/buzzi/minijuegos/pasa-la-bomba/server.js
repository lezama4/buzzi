import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { esAsistido, VENTAJA } from '../../ventaja.js'

const COLECCION = 'datos'
// Cuántos datos hacen falta como mucho en una partida larga de cinco (el núcleo guarda reserva).
const DATOS_POR_PARTIDA = 25
// Segundos de globo hinchándose antes de que pueda estallar: el límite se sortea dentro de este rango.
const ESTALLA_MS = [30000, 55000]
const ESTALLA_PRUEBA_MS = [10000, 14000]
const DATO_MS = 1200
const PASAR_MS = 7000
const PAUSA_MS = 4000
const FIN_MS = 3500
const PUBLICAR_MS = 500
const PUNTOS_PUESTO = [300, 200, 130, 80, 40]
const PUNTOS_DATO = 10
const TOPE_DATOS = 100
const PUNTOS_APUESTA = 20
const ACIERTO_CPU = { facil: 0.6, normal: 0.75, dificil: 0.9 }

// Por si el banco se agotara a mitad de partida: la partida nunca se queda sin dato.
const DATO_DE_RESERVA = { id: 'reserva-semana', pregunta: '¿Cuántos días tiene una semana?', unidad: 'días',
  respuesta: 7, referencias: [5, 6, 8, 10], fuente: 'conocimiento general', verificado: true }

export default class PasaLaBomba extends JuegoBase {
  static elementosPorPartida = DATOS_POR_PARTIDA

  init() {
    const jugadores = this.ctx.jugadores()
    this.orden = jugadores.map(({ id }) => id)
    this.vivos = new Set(this.orden)
    this.caidos = []
    this.aciertos = new Map(this.orden.map(id => [id, 0]))
    this.verdades = { mayor: 0, menor: 0 }
    this.vistos = new Set()
    this.planes = new Map()
    this.globo = 0
    this.serie = 0
    this.titular = null
    this.dato = null
    this.referencia = null
    this.revelado = null
    this.ultimoCaido = null
    this.acertaron = []
    this.ganador = null
    this.terminado = false
    this.ultimo = this.ctx.ahora()
    this.publicado = this.ultimo
    this.nuevoGlobo(this.ultimo)
  }

  // ---------- Ayudas ----------

  jugador(id) {
    return this.ctx.jugadores().find(jugador => jugador.id === id)
  }

  conectado(id) {
    return this.jugador(id)?.conectado === true
  }

  vivosConectados() {
    return this.orden.filter(id => this.vivos.has(id) && this.conectado(id))
  }

  elegirUno(lista) {
    return lista[Math.floor(this.ctx.aleatorio() * lista.length)]
  }

  cambiarFase(fase, ahora, duracion = 0) {
    this.fase = fase
    this.hasta = ahora + duracion
    this.serie++
    this.publicado = ahora
    this.ctx.actualizar()
  }

  // ---------- Globos ----------

  nuevoGlobo(ahora) {
    const candidatos = this.vivosConectados()
    if (candidatos.length < 2) return this.terminarPartida(ahora)
    this.globo++
    this.aire = 0
    const [minimo, maximo] = this.ctx.opciones.prueba ? ESTALLA_PRUEBA_MS : ESTALLA_MS
    // Este límite es secreto: nunca sale del servidor ni se puede deducir del estado público.
    this.limite = minimo + this.ctx.aleatorio() * (maximo - minimo)
    this.apuestas = new Map()
    this.acertaron = []
    this.ultimoCaido = null
    this.titular = this.elegirUno(candidatos)
    this.sacarDato(ahora)
  }

  // Un dato nuevo para quien tiene el globo: aquí vuelve a hincharse.
  sacarDato(ahora) {
    this.dato = this.elegirDato()
    this.elegirReferencia()
    this.revelado = null
    if (!this.ctx.opciones.prueba && this.ctx.contenido) this.ctx.contenido.mostrado(COLECCION, this.dato.id)
    this.vistos.add(this.dato.id)
    this.cambiarFase('pregunta', ahora)
  }

  elegirDato() {
    const banco = this.ctx.contenido
    const nuevo = banco?.elegir(COLECCION, { n: 1, filtro: dato => !this.vistos.has(dato.id) })[0]
    if (nuevo) return nuevo
    // Sin datos nuevos se repite uno ya visto de esta partida antes que quedarse parado.
    const todos = banco?.todos?.(COLECCION) ?? []
    const otros = todos.filter(dato => !this.vistos.has(dato.id))
    return this.elegirUno(otros.length ? otros : todos.length ? todos : [DATO_DE_RESERVA])
  }

  // Se reparte entre «mayor» y «menor» para que la verdad no sea siempre la misma.
  elegirReferencia() {
    const { respuesta, referencias } = this.dato
    const validas = referencias.filter(numero => numero !== respuesta)
    const menores = validas.filter(numero => numero < respuesta)
    const mayores = validas.filter(numero => numero > respuesta)
    const { mayor, menor } = this.verdades
    const quiereMayor = mayor === menor ? this.ctx.aleatorio() < 0.5 : mayor < menor
    // Si la verdad es «mayor», la referencia es más pequeña que la respuesta.
    const pozo = quiereMayor ? menores : mayores
    this.referencia = this.elegirUno(pozo.length ? pozo : validas)
    this.verdad = this.dato.respuesta > this.referencia ? 'mayor' : 'menor'
    this.verdades[this.verdad]++
  }

  // ---------- Reloj ----------

  tick(ahora) {
    const pasado = Math.max(0, ahora - this.ultimo)
    this.ultimo = ahora
    if (this.terminado) return
    if (this.fase === 'fin') return ahora >= this.hasta ? this.cerrar() : undefined
    if (this.fase !== 'estallido' && this.vivosConectados().length < 2) return this.terminarPartida(ahora)
    if (this.fase === 'pregunta') return this.hincharYVigilar(ahora, pasado)
    if (this.fase === 'pasar' && !this.conectado(this.titular)) return this.pasarA(this.elegirUno(this.candidatos()), ahora)
    if (ahora < this.hasta) return
    if (this.fase === 'dato') return this.despuesDelDato(ahora)
    if (this.fase === 'pasar') return this.pasarA(this.elegirUno(this.candidatos()), ahora)
    if (this.fase === 'estallido') return this.despuesDelEstallido(ahora)
  }

  // Solo se hincha mientras quien lo tiene piensa la respuesta.
  hincharYVigilar(ahora, pasado) {
    if (!this.conectado(this.titular)) return this.pasarA(this.elegirUno(this.candidatos()), ahora)
    const ritmo = esAsistido(this.ctx, this.titular) ? VENTAJA.GLOBO : 1
    this.aire += pasado * ritmo
    if (this.aire >= this.limite) return this.estallar(ahora)
    if (ahora - this.publicado < PUBLICAR_MS) return
    this.publicado = ahora
    this.ctx.actualizar()
  }

  candidatos() {
    return this.vivosConectados().filter(id => id !== this.titular)
  }

  // ---------- Respuestas ----------

  onPlayerInput(id, input, t) {
    if (this.terminado || input?.tipo !== INPUT.VOTO || typeof input.valor !== 'string') return
    if (this.fase === 'pregunta' && id === this.titular) return this.responder(input.valor, t)
    if (this.fase === 'pasar' && id === this.titular) return this.elegirDestino(input.valor, t)
    if (['pregunta', 'dato', 'pasar'].includes(this.fase)) this.apostar(id, input.valor)
  }

  responder(valor, ahora) {
    if (!['mayor', 'menor'].includes(valor)) return
    const acierto = valor === this.verdad
    if (acierto) this.aciertos.set(this.titular, this.aciertos.get(this.titular) + 1)
    this.revelado = { respuesta: this.dato.respuesta, acierto, eligio: valor }
    this.cambiarFase('dato', ahora, DATO_MS)
  }

  despuesDelDato(ahora) {
    if (!this.revelado.acierto) return this.sacarDato(ahora)
    const opciones = this.candidatos()
    // Con un solo jugador posible, el pase es automático.
    if (opciones.length === 1) return this.pasarA(opciones[0], ahora)
    this.cambiarFase('pasar', ahora, PASAR_MS)
  }

  elegirDestino(valor, ahora) {
    if (this.candidatos().includes(valor)) this.pasarA(valor, ahora)
  }

  pasarA(id, ahora) {
    if (!id) return this.terminarPartida(ahora)
    this.titular = id
    this.sacarDato(ahora)
  }

  // Quien ya ha caído apuesta quién será el siguiente en caer, una vez por globo.
  apostar(id, valor) {
    if (this.vivos.has(id) || this.apuestas.has(id) || !this.orden.includes(id) || !this.vivos.has(valor)) return
    this.apuestas.set(id, valor)
    this.ctx.actualizar()
  }

  // ---------- Estallido ----------

  estallar(ahora) {
    const caido = this.titular
    this.vivos.delete(caido)
    this.caidos.push(caido)
    this.ultimoCaido = caido
    this.ctx.eventoHost('atril', { jugadorId: caido, efecto: 'apagar' })
    this.acertaron = [...this.apuestas].filter(([, apostado]) => apostado === caido).map(([id]) => id)
    for (const id of this.acertaron) this.ctx.sumarPuntos(id, PUNTOS_APUESTA, 'Apuesta acertada')
    this.cambiarFase('estallido', ahora, PAUSA_MS)
  }

  despuesDelEstallido(ahora) {
    if (this.ctx.opciones.prueba) return this.terminarPartida(ahora)
    this.nuevoGlobo(ahora)
  }

  // ---------- Final ----------

  terminarPartida(ahora) {
    if (this.fase === 'fin') return
    const enPie = this.orden.filter(id => this.vivos.has(id))
    // Gana quien sigue vivo y conectado; si nadie lo está, el primero que quede vivo.
    this.ganador = enPie.find(id => this.conectado(id)) ?? enPie[0] ?? this.caidos.at(-1) ?? null
    const clasificacion = [this.ganador, ...enPie.filter(id => id !== this.ganador), ...[...this.caidos].reverse()]
    this.repartirPuntos(clasificacion.filter(Boolean))
    this.cambiarFase('fin', ahora, FIN_MS)
  }

  repartirPuntos(clasificacion) {
    clasificacion.forEach((id, puesto) => {
      const porDatos = Math.min(TOPE_DATOS, this.aciertos.get(id) * PUNTOS_DATO)
      this.ctx.sumarPuntos(id, (PUNTOS_PUESTO[puesto] ?? 0) + porDatos, 'Patata caliente')
    })
  }

  cerrar() {
    this.terminado = true
    this.ctx.terminar()
  }

  // ---------- CPU ----------

  turnoCpu(id, dificultad) {
    if (this.terminado) return null
    const ahora = this.ctx.ahora()
    const clave = this.fase + ':' + this.serie
    let plan = this.planes.get(id)
    if (plan?.clave !== clave) {
      plan = { clave, enviado: false, ...this.planearCpu(id, dificultad, ahora) }
      this.planes.set(id, plan)
    }
    if (!plan.valor || plan.enviado || ahora < plan.cuando) return null
    plan.enviado = true
    return { tipo: INPUT.VOTO, valor: plan.valor }
  }

  planearCpu(id, dificultad, ahora) {
    const azar = this.ctx.aleatorio
    if (id === this.titular && this.fase === 'pregunta') {
      const acierta = azar() < (ACIERTO_CPU[dificultad] ?? ACIERTO_CPU.normal)
      const falso = this.verdad === 'mayor' ? 'menor' : 'mayor'
      return { valor: acierta ? this.verdad : falso, cuando: ahora + 1500 + 2500 * azar() }
    }
    if (id === this.titular && this.fase === 'pasar') {
      return { valor: this.elegirUno(this.candidatos()), cuando: ahora + 800 + 1500 * azar() }
    }
    const puedeApostar = !this.vivos.has(id) && !this.apuestas.has(id) && ['pregunta', 'dato', 'pasar'].includes(this.fase)
    if (!puedeApostar) return { valor: null, cuando: 0 }
    return { valor: this.elegirUno([...this.vivos]), cuando: ahora + 1000 + 3000 * azar() }
  }

  // ---------- Lo que se ve ----------

  getHostState() {
    const jugadores = this.ctx.jugadores()
    const base = {
      fase: this.fase,
      globo: this.globo,
      // Solo el aire que lleva, en segundos: nada dice cuánto le queda al globo.
      aire: Math.round(this.aire / 100) / 10,
      titularId: this.titular,
      jugadores: this.orden.map(id => {
        const { nombre, avatar, color, conectado } = jugadores.find(jugador => jugador.id === id) ?? {}
        return { id, nombre, avatar, color, conectado: conectado === true, vivo: this.vivos.has(id) }
      }),
    }
    if (['pregunta', 'dato'].includes(this.fase)) {
      Object.assign(base, { pregunta: this.dato.pregunta, unidad: this.dato.unidad, referencia: this.referencia })
    }
    if (this.fase === 'dato') base.revelado = { ...this.revelado }
    if (this.fase === 'pasar') base.plazo = Math.max(0, Math.ceil((this.hasta - this.ctx.ahora()) / 1000))
    if (this.fase === 'estallido') Object.assign(base, { caidoId: this.ultimoCaido, acertaron: [...this.acertaron] })
    if (this.fase === 'fin') base.ganadorId = this.ganador
    return base
  }

  nombre(id) {
    return this.jugador(id)?.nombre ?? 'Jugador'
  }

  opcionesDe(ids) {
    return ids.map(id => ({ valor: id, etiqueta: this.nombre(id), avatar: this.jugador(id)?.avatar }))
  }

  getPlayerState(id) {
    if (this.terminado || this.fase === 'fin') return { mando: { modo: MANDO.ESPERA, texto: 'Mira la tele.' } }
    if (id === this.titular && this.fase === 'pregunta') {
      const { pregunta, unidad } = this.dato
      return { mando: { modo: MANDO.VOTAR, titulo: '¿Mayor o menor que ' + this.referencia + '?',
        texto: pregunta + ' (' + unidad + ')',
        opciones: [{ valor: 'mayor', etiqueta: 'MAYOR' }, { valor: 'menor', etiqueta: 'MENOR' }] } }
    }
    if (id === this.titular && this.fase === 'pasar') {
      return { mando: { modo: MANDO.VOTAR, titulo: '¡Bien! ¿A quién se lo pasas?', texto: 'Elige rápido.',
        opciones: this.opcionesDe(this.candidatos()) } }
    }
    const puedeApostar = !this.vivos.has(id) && this.orden.includes(id) && ['pregunta', 'dato', 'pasar'].includes(this.fase)
    if (puedeApostar && !this.apuestas.has(id)) {
      return { mando: { modo: MANDO.VOTAR, titulo: '¿A quién le explota?', texto: 'Si aciertas, ganas puntos.',
        opciones: this.opcionesDe([...this.vivos]) } }
    }
    return { mando: { modo: MANDO.ESPERA, texto: this.textoEspera(id) } }
  }

  textoEspera(id) {
    if (this.fase === 'estallido') return '¡PUM! Mira la tele.'
    if (this.apuestas.has(id)) return 'Has apostado por ' + this.nombre(this.apuestas.get(id)) + '. ¡Suerte!'
    const titular = this.nombre(this.titular)
    if (!this.vivos.has(id)) return 'Mira la tele.'
    return id === this.titular ? 'Mira la tele.' : titular + ' tiene el globo. ¡Que no te lo pase!'
  }
}
