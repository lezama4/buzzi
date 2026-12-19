import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { acumularTrazos } from '../../../../core/entrada/dibujo.js'

const DIBUJO_MS = 45000
const TITULO_MS = 15000
const VOTO_MS = 20000
const RESULTADO_MS = 9000
const MAX_TITULO = 40
const PUNTOS_VOTO_RECIBIDO = 100
const PUNTOS_DIBUJAR = 30
const PUNTOS_VOTAR = 20
const LETRAS = 'ABCDE'
// Los trazos del garabato inicial llevan ids "g0", "g1"...: el mando los pinta de otro color.
// Los ids de los mandos son hexadecimales, así que ninguno puede empezar por "g".
const esDelGarabato = trazo => trazo.id.startsWith('g')
const TITULOS_CPU = ['¡Soy un robot artista!', 'Cara de robot feliz', 'Bip bip, obra maestra']
const SIN_TITULO = 'Sin título'

function mezclar(lista, azar) {
  const copia = [...lista]
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1))
    ;[copia[i], copia[j]] = [copia[j], copia[i]]
  }
  return copia
}

export default class Garabato extends JuegoBase {
  init() {
    this.terminado = false
    this.participantes = this.ctx.jugadores().map(({ id }) => id)
    const garabato = this.ctx.contenido?.elegir('garabatos', { n: 1, filtro: ({ trazos }) => Array.isArray(trazos) })[0]
    if (this.participantes.length < 2 || !garabato) return this.finalizar()
    if (!this.ctx.opciones.prueba) this.ctx.contenido.mostrado('garabatos', garabato.id)
    this.base = garabato.trazos.map((puntos, indice) => ({ id: 'g' + indice, puntos }))
    this.dibujos = new Map(this.participantes.map(id => [id, acumularTrazos(this.base)]))
    this.titulos = new Map()
    this.votos = new Map()
    this.puntosDados = new Set()
    this.listos = 0
    this.empezar('dibujando', DIBUJO_MS, this.ctx.ahora())
  }

  empezar(fase, duracion, ahora) {
    this.fase = fase
    this.inicio = ahora
    this.hasta = ahora + duracion
    this.segundos = Math.ceil(duracion / 1000)
    this.ctx.actualizar()
  }

  // Jugadores reales presentes: la CPU nunca espera ni recibe mensajes.
  humanos() {
    return this.ctx.jugadores().filter(({ id, conectado, cpu }) => conectado && !cpu && this.participantes.includes(id))
  }

  nombreDe(id) {
    return this.ctx.jugadores().find(jugador => jugador.id === id)
  }

  dentroDePlazo(id, t) {
    return Number.isFinite(t) && t >= this.inicio && t < this.hasta && this.humanos().some(jugador => jugador.id === id)
  }

  // Lo que ha añadido el jugador, sin contar el garabato inicial.
  propios(id) {
    return (this.dibujos.get(id) ?? []).filter(trazo => !esDelGarabato(trazo) && trazo.puntos.length)
  }

  trazos(id, trazos, t) {
    if (this.fase !== 'dibujando' || !this.dentroDePlazo(id, t) || !Array.isArray(trazos)) return
    // El garabato inicial no se puede modificar desde el mando.
    const libres = trazos.filter(trazo => typeof trazo?.id === 'string' && !esDelGarabato(trazo))
    this.dibujos.set(id, acumularTrazos(this.dibujos.get(id), libres))
  }

  onPlayerInput(id, input, t) {
    if (!this.dentroDePlazo(id, t)) return
    if (this.fase === 'titulos') this.recibirTitulo(id, input)
    else if (this.fase === 'votando') this.recibirVoto(id, input)
  }

  recibirTitulo(id, input) {
    if (input?.tipo !== INPUT.TEXTO || typeof input.valor !== 'string' || this.titulos.has(id)) return
    const texto = input.valor.trim().replace(/\s+/gu, ' ').slice(0, MAX_TITULO)
    if (!texto) return
    this.titulos.set(id, texto)
    this.ctx.actualizar()
  }

  recibirVoto(id, input) {
    if (input?.tipo !== INPUT.VOTO || this.votos.has(id)) return
    const destino = this.orden.find(({ letra }) => letra === input.valor)
    // No se puede votar el propio dibujo.
    if (!destino || destino.id === id) return
    this.votos.set(id, destino.id)
    this.ctx.actualizar()
  }

  tick(ahora) {
    if (this.terminado) return
    if (this.fase === 'resultado') {
      if (ahora >= this.hasta) this.finalizar()
      return
    }
    const humanos = this.humanos()
    const completo = this.fase === 'titulos' ? humanos.every(({ id }) => this.titulos.has(id))
      : this.fase === 'votando' ? humanos.every(({ id }) => this.votos.has(id)) : false
    if (ahora >= this.hasta || (completo && humanos.length)) return this.avanzar(ahora)
    const segundos = Math.ceil((this.hasta - ahora) / 1000)
    const listos = this.fase === 'dibujando' ? humanos.filter(({ id }) => this.propios(id).length).length : this.listos
    if (segundos !== this.segundos || listos !== this.listos) {
      this.segundos = segundos
      this.listos = listos
      this.ctx.actualizar()
    }
  }

  avanzar(ahora) {
    if (this.fase === 'dibujando') this.cerrarDibujo(ahora)
    else if (this.fase === 'titulos') this.abrirVotacion(ahora)
    else if (this.fase === 'votando') this.cerrarVotacion(ahora)
  }

  cerrarDibujo(ahora) {
    for (const { id } of this.humanos()) {
      if (this.propios(id).length) this.ctx.sumarPuntos(id, PUNTOS_DIBUJAR, 'Terminó su dibujo')
    }
    // La CPU "dibuja" unos pocos trazos sencillos sobre el garabato para que se note que es ella.
    for (const id of this.participantes.filter(id => this.nombreDe(id)?.cpu)) {
      this.dibujos.set(id, acumularTrazos(this.dibujos.get(id), this.trazosCpu()))
      this.titulos.set(id, TITULOS_CPU[Math.floor(this.ctx.aleatorio() * TITULOS_CPU.length)])
    }
    this.sugerencias = this.prepararSugerencias()
    this.listos = 0
    this.empezar('titulos', TITULO_MS, ahora)
  }

  // Dos ojos y una sonrisa en un sitio al azar: humor blanco de robot.
  trazosCpu() {
    const azar = () => this.ctx.aleatorio()
    const cx = 0.3 + azar() * 0.4
    const cy = 0.3 + azar() * 0.4
    const ojo = (dx, indice) => ({ id: 'cpu-ojo-' + indice, puntos: [
      { x: cx + dx - 0.03, y: cy - 0.03 }, { x: cx + dx + 0.03, y: cy - 0.03 },
      { x: cx + dx + 0.03, y: cy + 0.03 }, { x: cx + dx - 0.03, y: cy + 0.03 }, { x: cx + dx - 0.03, y: cy - 0.03 },
    ] })
    const sonrisa = { id: 'cpu-boca', puntos: [-0.1, -0.05, 0, 0.05, 0.1].map(dx => ({
      // Parábola: los extremos suben y el centro baja, como una sonrisa.
      x: cx + dx, y: cy + 0.2 - 0.08 * (dx * 10) ** 2,
    })) }
    return [ojo(-0.08, 0), ojo(0.08, 1), sonrisa]
  }

  prepararSugerencias() {
    const humanos = this.humanos()
    const ideas = this.ctx.contenido?.elegir('titulos', { n: humanos.length * 3, filtro: ({ texto }) => Boolean(texto) }) ?? []
    if (!this.ctx.opciones.prueba) for (const { id } of ideas) this.ctx.contenido.mostrado('titulos', id)
    return new Map(humanos.map(({ id }, indice) => [id, ideas.slice(indice * 3, indice * 3 + 3).map(({ texto }) => texto)]))
  }

  abrirVotacion(ahora) {
    this.orden = mezclar(this.participantes, this.ctx.aleatorio).map((id, indice) => ({ id, letra: LETRAS[indice] }))
    // La CPU vota al azar, nunca a sí misma.
    for (const id of this.participantes.filter(id => this.nombreDe(id)?.cpu)) {
      const otros = this.orden.filter(opcion => opcion.id !== id)
      this.votos.set(id, otros[Math.floor(this.ctx.aleatorio() * otros.length)].id)
    }
    this.listos = 0
    this.empezar('votando', VOTO_MS, ahora)
  }

  cerrarVotacion(ahora) {
    this.recibidos = new Map(this.participantes.map(id => [id, 0]))
    for (const [votante, destino] of this.votos) {
      this.recibidos.set(destino, this.recibidos.get(destino) + 1)
      if (!this.nombreDe(votante)?.cpu) this.ctx.sumarPuntos(votante, PUNTOS_VOTAR, 'Votó a tiempo')
    }
    for (const [id, votos] of this.recibidos) {
      if (votos) this.ctx.sumarPuntos(id, votos * PUNTOS_VOTO_RECIBIDO, votos === 1 ? 'Un voto' : `${votos} votos`)
    }
    this.empezar('resultado', RESULTADO_MS, ahora)
  }

  finalizar() {
    if (this.terminado) return
    this.terminado = true
    this.fase = 'fin'
    this.ctx.terminar()
  }

  dibujosVotacion() {
    return this.orden.map(({ id, letra }) => ({ letra, titulo: this.titulos.get(id) || SIN_TITULO, dibujo: this.dibujos.get(id) }))
  }

  getHostState() {
    const total = this.humanos().length
    switch (this.fase) {
      case 'dibujando':
        return { fase: this.fase, segundos: this.segundos, garabato: this.base, listos: this.listos, total }
      case 'titulos':
        return { fase: this.fase, segundos: this.segundos, listos: this.titulos.size - this.cpus(), total }
      case 'votando':
        return { fase: this.fase, segundos: this.segundos, votados: this.votos.size - this.cpus(), total, dibujos: this.dibujosVotacion() }
      case 'resultado': {
        const maximo = Math.max(...this.recibidos.values())
        return { fase: this.fase, dibujos: this.orden.map(({ id, letra }) => {
          const jugador = this.nombreDe(id)
          const votos = this.recibidos.get(id)
          return { letra, titulo: this.titulos.get(id) || SIN_TITULO, dibujo: this.dibujos.get(id),
            nombre: jugador?.nombre ?? 'Jugador', avatar: jugador?.avatar ?? '', votos, ganador: votos > 0 && votos === maximo }
        }) }
      }
      default:
        return { fase: this.fase ?? 'fin' }
    }
  }

  cpus() {
    return this.participantes.filter(id => this.nombreDe(id)?.cpu).length
  }

  getPlayerState(id) {
    const espera = texto => ({ mando: { modo: MANDO.ESPERA, texto } })
    if (!this.participantes?.includes(id)) return espera('Mira la tele.')
    switch (this.fase) {
      case 'dibujando':
        return { mando: { modo: MANDO.DIBUJAR, titulo: '¡Dibuja!', texto: 'Convierte el garabato rosa en algo increíble.',
          dibujo: this.dibujos.get(id) } }
      case 'titulos':
        return { mando: { modo: MANDO.ESCRIBIR, titulo: 'Ponle título', texto: 'Elige uno o escribe el tuyo.',
          maxLength: MAX_TITULO, sugerencias: this.sugerencias?.get(id) ?? [], hecho: this.titulos.has(id) } }
      case 'votando':
        return { mando: { modo: MANDO.VOTAR, titulo: 'Tu voto', texto: 'Vota el que más te guste. El tuyo no vale.',
          opciones: this.orden.filter(opcion => opcion.id !== id).map(({ letra }) => ({ valor: letra, etiqueta: 'Dibujo ' + letra })),
          hecho: this.votos.has(id) } }
      default:
        return espera('Mira los dibujos en la tele.')
    }
  }
}
