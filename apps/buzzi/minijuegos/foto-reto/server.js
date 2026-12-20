import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'

const RETOS = 2
const TIEMPO_FOTO = 40000
// Cuando llega la primera foto, a los demás les quedan como mucho 25 s:
// quien la hace pronto no espera el plazo entero (regla de la casa: nadie más de 30 s parado).
const APREMIO_FOTO = 25000
// 20 s de voto + 8 s de resultado: quien vota enseguida espera menos de 30 s.
const TIEMPO_VOTO = 20000
const TIEMPO_RESULTADO = 8000
const PUNTOS_VOTO = 100
const PUNTOS_A_TIEMPO = 30
const LETRAS = ['A', 'B', 'C', 'D', 'E']

export default class FotoReto extends JuegoBase {
  static elementosPorPartida = RETOS

  init() {
    this.ronda = 0
    this.total = this.ctx.opciones.prueba ? 1 : RETOS
    this.terminado = false
    this.nuevoReto(this.ctx.ahora())
  }

  humanos() {
    return this.ctx.jugadores().filter(j => j.conectado && !j.cpu)
  }

  cpus() {
    return this.ctx.jugadores().filter(j => j.cpu)
  }

  nuevoReto(ahora) {
    const reto = this.ctx.contenido?.elegir('retos', 1)[0]
    if (!reto) return this.finalizar()
    this.ronda++
    this.reto = reto
    // Las fotos viven solo en esta memoria: nunca se escriben en disco ni en logs.
    this.fotos = new Map()
    this.omitidas = new Set()
    this.votos = new Map()
    this.fase = 'foto'
    this.hasta = ahora + TIEMPO_FOTO
    this.segundos = Math.ceil(TIEMPO_FOTO / 1000)
    this.ctx.contenido.mostrado('retos', reto.id)
    this.ctx.actualizar()
  }

  onPlayerInput(id, input, t) {
    if (!Number.isFinite(t) || t >= this.hasta || !this.humanos().some(j => j.id === id)) return
    if (this.fase === 'foto') this.recibirFoto(id, input)
    else if (this.fase === 'votando') this.recibirVoto(id, input, t)
  }

  recibirFoto(id, input) {
    if (this.fotos.has(id) || this.omitidas.has(id)) return
    if (input?.tipo === INPUT.FOTO && typeof input.datos === 'string') this.fotos.set(id, input.datos)
    else if (input?.tipo === INPUT.SALTAR) this.omitidas.add(id)
    else return
    const ahora = this.ctx.ahora()
    if (this.humanos().every(j => this.fotos.has(j.id) || this.omitidas.has(j.id))) return this.abrirVotacion(ahora)
    // El apremio solo acorta el plazo, nunca lo alarga.
    this.hasta = Math.min(this.hasta, ahora + APREMIO_FOTO)
    this.ctx.actualizar()
  }

  // Letras anónimas: el orden se baraja para que A no delate al primero en enviar.
  abrirVotacion(ahora) {
    if (this.fase !== 'foto') return
    const autores = [...this.fotos.keys()]
    for (let i = autores.length - 1; i > 0; i--) {
      const j = Math.floor(this.ctx.aleatorio() * (i + 1))
      ;[autores[i], autores[j]] = [autores[j], autores[i]]
    }
    this.galeria = autores.map((autor, i) => ({ letra: LETRAS[i], autor, datos: this.fotos.get(autor) }))
    if (!this.galeria.length) return this.mostrarResultado(ahora)
    this.fase = 'votando'
    this.hasta = ahora + TIEMPO_VOTO
    this.votarCpu()
    if (this.puedenVotar().every(j => this.votos.has(j.id))) return this.mostrarResultado(ahora)
    this.ctx.actualizar()
  }

  // Quien tiene alguna foto ajena que votar. Con una sola foto, su autor solo espera.
  opcionesDe(id) {
    return this.galeria.filter(foto => foto.autor !== id)
  }

  puedenVotar() {
    return this.humanos().filter(j => this.opcionesDe(j.id).length)
  }

  // La CPU no hace foto, pero vota al azar (decide el servidor).
  votarCpu() {
    for (const cpu of this.cpus()) {
      const letra = this.galeria[Math.floor(this.ctx.aleatorio() * this.galeria.length)].letra
      this.votos.set(cpu.id, letra)
    }
  }

  recibirVoto(id, input, ahora) {
    if (input?.tipo !== INPUT.VOTO || this.votos.has(id)) return
    if (!this.opcionesDe(id).some(foto => foto.letra === input.valor)) return
    this.votos.set(id, input.valor)
    if (this.puedenVotar().every(j => this.votos.has(j.id))) this.mostrarResultado(ahora)
    else this.ctx.actualizar()
  }

  mostrarResultado(ahora) {
    if (this.fase === 'resultado') return
    const cuentas = new Map()
    for (const letra of this.votos.values()) cuentas.set(letra, (cuentas.get(letra) ?? 0) + 1)
    for (const foto of this.galeria ?? []) {
      foto.votos = cuentas.get(foto.letra) ?? 0
      if (foto.votos) this.ctx.sumarPuntos(foto.autor, foto.votos * PUNTOS_VOTO, 'Votos a su foto')
      this.ctx.sumarPuntos(foto.autor, PUNTOS_A_TIEMPO, 'Foto a tiempo')
    }
    const maximo = Math.max(0, ...(this.galeria ?? []).map(foto => foto.votos))
    const ganadoras = (this.galeria ?? []).filter(foto => foto.votos === maximo && maximo > 0)
    if (ganadoras.length === 1) this.ctx.presentador?.('acierto-espectacular', { jugadorId: ganadoras[0].autor })
    else if (ganadoras.length > 1) this.ctx.presentador?.('empate', {})
    this.fase = 'resultado'
    this.hasta = ahora + TIEMPO_RESULTADO
    this.ctx.actualizar()
  }

  tick(ahora) {
    if (this.terminado) return
    if (ahora < this.hasta) {
      const segundos = Math.ceil((this.hasta - ahora) / 1000)
      if (this.fase !== 'resultado' && segundos !== this.segundos) {
        this.segundos = segundos
        this.ctx.actualizar()
      }
      return
    }
    if (this.fase === 'foto') this.abrirVotacion(ahora)
    else if (this.fase === 'votando') this.mostrarResultado(ahora)
    else if (this.ronda >= this.total) this.finalizar()
    else this.nuevoReto(ahora)
  }

  finalizar() {
    if (this.terminado) return
    this.terminado = true
    this.borrarFotos()
    this.ctx.terminar()
  }

  end() {
    this.borrarFotos()
  }

  borrarFotos() {
    this.fotos?.clear()
    this.galeria = []
  }

  quien(id) {
    const jugador = this.ctx.jugadores().find(j => j.id === id)
    return { nombre: jugador?.nombre ?? 'Jugador', avatar: jugador?.avatar ?? '' }
  }

  getHostState() {
    const base = { ronda: this.ronda, total: this.total, fase: this.fase, reto: this.reto?.texto, segundos: this.segundos }
    if (this.fase === 'foto') {
      const participantes = this.ctx.jugadores().map(j => ({ ...this.quien(j.id), cpu: Boolean(j.cpu),
        listo: this.fotos.has(j.id), omitida: this.omitidas.has(j.id) }))
      return { ...base, participantes }
    }
    const reveladas = this.fase === 'resultado'
    const fotos = (this.galeria ?? []).map(foto => ({ letra: foto.letra, datos: foto.datos,
      ...(reveladas ? { votos: foto.votos, ...this.quien(foto.autor) } : {}) }))
    return { ...base, fotos, votados: this.votos.size }
  }

  getPlayerState(id) {
    if (this.fase === 'foto') {
      return { mando: { modo: MANDO.FOTO, titulo: this.reto?.texto, texto: 'Haz tu foto', hecho: this.fotos.has(id) || this.omitidas.has(id) } }
    }
    if (this.fase === 'votando') {
      const opciones = this.opcionesDe(id).map(foto => ({ valor: foto.letra, etiqueta: `Foto ${foto.letra}` }))
      if (!opciones.length) return { mando: { modo: MANDO.ESPERA, texto: 'Los demás votan. ¡Mira la tele!' } }
      return { mando: { modo: MANDO.VOTAR, titulo: 'Vota tu favorita', texto: 'No puedes votar la tuya', opciones, hecho: this.votos.has(id) } }
    }
    return { mando: { modo: MANDO.ESPERA, texto: 'Mira las fotos en la tele' } }
  }
}
