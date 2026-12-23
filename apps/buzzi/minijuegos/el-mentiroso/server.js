import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'

const PREGUNTAS = 'preguntas'
const TOTAL = 3
const MAX_TEXTO = 60
const MAX_CARTAS = 6
const MAX_SUGERENCIAS = 3
const TIEMPOS = { inventar: 14000, votar: 12000, revelar: 5000 }
const ACIERTO = 100
const ENGAÑO = 50
const ACIERTO_CPU = { facil: 0.2, normal: 0.4, dificil: 0.65 }

function limpiar(valor) {
  return typeof valor === 'string'
    ? valor.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, MAX_TEXTO).trimEnd()
    : ''
}

function clave(texto) {
  // Conserva números y signos internos: «1,5» no es «15».
  return texto.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/^[¿¡]+|[.!?…]+$/gu, '').replace(/\s+/gu, ' ').trim()
}

function mentirasValidas(lista, verdad) {
  const vistos = new Set([clave(verdad), ''])
  const falsas = []
  for (const valor of Array.isArray(lista) ? lista : []) {
    const texto = limpiar(valor)
    const id = clave(texto)
    if (!vistos.has(id)) {
      vistos.add(id)
      falsas.push(texto)
    }
  }
  return falsas
}

function mezclar(lista, azar) {
  const copia = [...lista]
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1))
    const anterior = copia[i]
    copia[i] = copia[j]
    copia[j] = anterior
  }
  return copia
}

function publica({ valor, etiqueta }) {
  return { valor, etiqueta }
}

function loteNuevo(ordenadas, lotes) {
  for (let cantidad = Math.min(MAX_SUGERENCIAS, ordenadas.length); cantidad > 0; cantidad--) {
    for (let desde = 0; desde < ordenadas.length; desde++) {
      const lote = Array.from({ length: cantidad }, (_, i) => ordenadas[(desde + i) % ordenadas.length])
      const firma = JSON.stringify(lote.map(clave).sort())
      if (lotes.has(firma)) continue
      lotes.add(firma)
      return lote
    }
  }
  return ordenadas.slice(0, 1)
}

export default class ElMentiroso extends JuegoBase {
  static elementosPorPartida = TOTAL

  init() {
    this.participantes = new Map(this.ctx.jugadores().map(jugador => [jugador.id, jugador]))
    this.ronda = 0
    this.total = this.ctx.opciones.prueba ? 1 : TOTAL
    this.terminado = false
    this.nuevaPregunta(this.ctx.ahora())
  }

  nuevaPregunta(ahora) {
    const [dato] = this.ctx.contenido?.elegir(PREGUNTAS, 1) ?? []
    const verdad = limpiar(dato?.respuesta)
    if (!dato?.pregunta || !clave(verdad)) return this.finalizar()
    this.verdad = verdad
    this.pregunta = dato.pregunta
    this.falsasCpu = mentirasValidas(dato.falsas_cpu, verdad)
    const alternativas = Array.isArray(dato.alternativas) ? dato.alternativas : []
    const sugerencias = mentirasValidas(dato.sugerencias_nino, verdad)
    this.reserva = mentirasValidas([...this.falsasCpu, ...sugerencias, ...alternativas], verdad)
    if (this.reserva.length < 2) return this.finalizar()
    this.repartirSugerencias()
    this.ronda++
    this.envios = new Map()
    this.votos = new Map()
    this.opciones = []
    this.puntosRonda = new Map()
    if (!this.ctx.opciones.prueba) this.ctx.contenido.mostrado(PREGUNTAS, dato.id)
    this.cambiarFase('inventar', ahora)
  }

  repartirSugerencias() {
    this.sugerencias = new Map()
    this.exposiciones = new Map()
    const bolsa = mezclar(this.reserva, this.ctx.aleatorio)
    // Aparta un señuelo que ningún mando haya visto, si el dominio lo permite.
    this.senuelo = bolsa.length > MAX_SUGERENCIAS ? bolsa.shift() : null
    const lotes = new Set()
    for (const { id, cpu } of this.participantes.values()) {
      if (cpu) continue
      const ordenadas = [...bolsa].sort((a, b) => this.exposicion(a) - this.exposicion(b))
      const lote = loteNuevo(ordenadas, lotes)
      this.sugerencias.set(id, lote)
      for (const texto of lote) this.exposiciones.set(clave(texto), this.exposicion(texto) + 1)
    }
  }

  exposicion(texto) { return this.exposiciones.get(clave(texto)) ?? 0 }

  cambiarFase(fase, ahora) {
    this.fase = fase
    this.desde = ahora
    this.hasta = ahora + TIEMPOS[fase]
    this.segundos = TIEMPOS[fase] / 1000
    this.turnosCpu = new Map()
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
      if (this.fase === 'inventar') return this.abrirVotacion(ahora)
      if (this.fase === 'votar') return this.revelar(ahora)
      if (this.ronda >= this.total) return this.finalizar()
      return this.nuevaPregunta(ahora)
    }
    const segundos = Math.ceil((this.hasta - ahora) / 1000)
    if (segundos === this.segundos) return
    this.segundos = segundos
    this.ctx.actualizar()
  }

  activos() {
    return this.ctx.jugadores().filter(({ id, conectado }) => conectado && this.participantes.has(id))
  }

  aTiempo(t) {
    return !this.terminado && Number.isFinite(t) && t >= this.desde && t < this.hasta
  }

  onPlayerInput(id, input, t) {
    if (!this.aTiempo(t)) return
    const activos = this.activos()
    if (!activos.some(jugador => jugador.id === id)) return
    if (this.fase === 'inventar' && input?.tipo === INPUT.TEXTO && !this.envios.has(id)) {
      const texto = limpiar(input.valor)
      if (!clave(texto)) return
      // Confirmar todos los envíos por igual no delata si alguien escribió la respuesta real.
      this.envios.set(id, texto)
      if (activos.every(jugador => this.envios.has(jugador.id))) return this.abrirVotacion(t)
      this.ctx.actualizar()
    } else if (this.fase === 'votar' && input?.tipo === INPUT.VOTO && !this.votos.has(id)) {
      if (!this.elegibles(id).some(opcion => opcion.valor === input.valor)) return
      this.votos.set(id, input.valor)
      if (activos.every(jugador => this.votos.has(jugador.id))) return this.revelar(t)
      this.ctx.actualizar()
    }
  }

  abrirVotacion(ahora) {
    const verdad = clave(this.verdad)
    const tarjetas = new Map([[verdad, { etiqueta: this.verdad, correcta: true, autores: [] }]])
    for (const [id, etiqueta] of this.envios) {
      const huella = clave(etiqueta)
      if (!tarjetas.has(huella)) tarjetas.set(huella, { etiqueta, correcta: false, autores: [] })
      tarjetas.get(huella).autores.push(id)
    }
    this.rellenarPapeleta(tarjetas)
    this.opciones = mezclar(tarjetas.values(), this.ctx.aleatorio).map((opcion, indice) => ({
      ...opcion, valor: 'carta-' + this.ronda + '-' + indice,
    }))
    this.cambiarFase('votar', ahora)
  }

  rellenarPapeleta(tarjetas) {
    const protegidos = []
    const verdad = clave(this.verdad)
    for (const [id, sugerencias] of this.sugerencias) {
      const envio = this.envios.get(id)
      if (envio && clave(envio) === verdad) continue
      protegidos.push({ id, conocidas: new Set(sugerencias.map(clave)) })
    }
    const total = this.participantes.size + 1
    const candidatas = mezclar(this.reserva, this.ctx.aleatorio).filter(texto => !tarjetas.has(clave(texto)))
      .sort((a, b) => this.exposicion(a) - this.exposicion(b))
    // Primero cubre huecos con falsedades poco vistas. Si alguien aún puede
    // deducir la verdad por descarte de su trío, añade un señuelo sin pasar de seis.
    while (candidatas.length && tarjetas.size < MAX_CARTAS) {
      let indice = 0
      if (tarjetas.size >= total) {
        const faltan = protegidos.filter(({ id, conocidas }) => [...tarjetas].filter(([huella, carta]) =>
          !conocidas.has(huella) && !carta.autores.includes(id)).length < 2)
        if (!faltan.length) break
        indice = candidatas.findIndex(texto => faltan.some(({ conocidas }) => !conocidas.has(clave(texto))))
        if (indice < 0) break
      }
      const [etiqueta] = candidatas.splice(indice, 1)
      tarjetas.set(clave(etiqueta), { etiqueta, correcta: false, autores: [] })
    }
  }

  elegibles(id) {
    return this.opciones.filter(opcion => !opcion.autores.includes(id))
  }

  premiar(id, puntos, motivo) {
    this.puntosRonda.set(id, (this.puntosRonda.get(id) ?? 0) + puntos)
    if (!this.ctx.opciones.prueba) this.ctx.sumarPuntos(id, puntos, motivo)
  }

  revelar(ahora) {
    for (const [votante, valor] of this.votos) {
      const opcion = this.opciones.find(carta => carta.valor === valor)
      if (opcion.correcta) this.premiar(votante, ACIERTO, 'Encontró la verdad')
      else for (const autor of opcion.autores) this.premiar(autor, ENGAÑO, 'Coló una mentira')
    }
    this.cambiarFase('revelar', ahora)
  }

  turnoCpu(id, dificultad) {
    const ahora = this.ctx.ahora()
    if (!this.aTiempo(ahora) || !this.activos().some(jugador => jugador.id === id && jugador.cpu)) return null
    const escribir = this.fase === 'inventar' && !this.envios.has(id)
    const votar = this.fase === 'votar' && !this.votos.has(id)
    if (!escribir && !votar) return null
    if (!this.turnosCpu.has(id)) this.turnosCpu.set(id, this.desde + 1200 + 2400 * this.ctx.aleatorio())
    if (ahora < this.turnosCpu.get(id)) return null
    if (escribir) {
      const usadas = new Set([...this.envios.values()].map(clave))
      const banco = this.falsasCpu.length ? this.falsasCpu : this.reserva
      const libres = banco.filter(texto => !usadas.has(clave(texto)))
      const discretas = libres.filter(texto => texto !== this.senuelo && this.exposicion(texto) === 0)
      const valor = this.sortear(discretas) ?? this.sortear(libres.filter(texto => texto !== this.senuelo))
        ?? this.sortear(libres) ?? this.sortear(banco)
      return { tipo: INPUT.TEXTO, valor }
    }
    const opciones = this.elegibles(id)
    const correcta = opciones.find(opcion => opcion.correcta)
    const falsas = opciones.filter(opcion => !opcion.correcta)
    const acierta = correcta && this.ctx.aleatorio() < (ACIERTO_CPU[dificultad] ?? ACIERTO_CPU.normal)
    const opcion = acierta ? correcta : this.sortear(falsas) ?? correcta
    return opcion ? { tipo: INPUT.VOTO, valor: opcion.valor } : null
  }

  sortear(lista) {
    return lista.length ? lista[Math.floor(this.ctx.aleatorio() * lista.length)] : undefined
  }

  getHostState() {
    const revelar = this.fase === 'revelar'
    return {
      fase: this.fase, ronda: this.ronda, total: this.total, segundos: this.segundos, pregunta: this.pregunta,
      participantes: [...this.participantes.values()].map(({ id, nombre, avatar, cpu }) => ({
        id, nombre, avatar, cpu: Boolean(cpu),
        listo: (this.fase === 'inventar' ? this.envios : this.votos)?.has(id) ?? false,
        ...(revelar ? { puntos: this.puntosRonda.get(id) ?? 0 } : {}),
      })),
      opciones: (this.opciones ?? []).map(opcion => revelar ? {
        ...publica(opcion), correcta: opcion.correcta,
        autores: opcion.correcta ? [] : opcion.autores.map(id => this.participantes.get(id).nombre),
        votos: [...this.votos.values()].filter(valor => valor === opcion.valor).length,
      } : publica(opcion)),
    }
  }

  getPlayerState(id) {
    if (!this.terminado && this.participantes.has(id)) {
      if (this.fase === 'inventar') return { mando: {
        modo: MANDO.ESCRIBIR, titulo: 'Inventa una respuesta', texto: this.pregunta, maxLength: MAX_TEXTO,
        sugerencias: [...(this.sugerencias.get(id) ?? [])], hecho: this.envios.has(id),
      } }
      if (this.fase === 'votar') return { mando: {
        modo: MANDO.VOTAR, titulo: 'Encuentra la verdad', texto: this.pregunta,
        opciones: this.elegibles(id).map(publica), hecho: this.votos.has(id),
      } }
    }
    return { mando: { modo: MANDO.ESPERA, texto: 'Mira la revelación en la tele.' } }
  }
}
