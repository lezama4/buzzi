import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'
import { acumularTrazos } from '../../../../core/entrada/dibujo.js'

const DIBUJO_MS = 40000
const VOTO_MS = 20000
// 20 s de voto + 8 s de resultado: quien vota enseguida espera menos de 30 s.
const RESULTADO_MS = 8000
// La tele recibe los dibujos como mucho cada 300 ms: en directo, pero sin saturar la wifi.
const REFRESCO_MS = 300
// Con este paso los 256 puntos del lienzo dan para un dibujo grande aunque se dibuje despacio.
const PASO = 0.012
const PUNTOS_VOTO_RECIBIDO = 100
const PUNTOS_DIBUJAR = 30
const PUNTOS_VOTAR = 20
const LETRAS = 'ABCDE'

function mezclar(lista, azar) {
  const copia = [...lista]
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1))
    ;[copia[i], copia[j]] = [copia[j], copia[i]]
  }
  return copia
}

const limitar = valor => Math.max(0.02, Math.min(0.98, valor))

// Garabato de la CPU: un redondel torcido, dos rayas y un zigzag. No se parece a nada, y ahí está la gracia.
export function garabatoCpu(azar) {
  const cx = 0.35 + azar() * 0.3
  const cy = 0.35 + azar() * 0.3
  const radio = 0.14 + azar() * 0.1
  const redondel = Array.from({ length: 14 }, (_, i) => {
    const angulo = i / 13 * 2 * Math.PI * 1.1
    const r = radio * (0.75 + azar() * 0.5)
    return { x: limitar(cx + r * Math.cos(angulo)), y: limitar(cy + r * Math.sin(angulo)) }
  })
  const raya = () => {
    const x = limitar(cx - 0.25 + azar() * 0.5)
    const y = limitar(cy - 0.25 + azar() * 0.5)
    return [{ x, y }, { x: limitar(x + azar() * 0.2 - 0.1), y: limitar(y + 0.05 + azar() * 0.15) }]
  }
  const zigzag = Array.from({ length: 6 }, (_, i) => ({
    x: limitar(cx - 0.25 + i * 0.1), y: limitar(cy + radio + 0.12 + (i % 2 ? -0.05 : 0.05) * (0.5 + azar())),
  }))
  return [redondel, raya(), raya(), zigzag].map((puntos, indice) => ({ id: 'cpu-' + indice, puntos }))
}

export default class DibujoACiegas extends JuegoBase {
  init() {
    this.terminado = false
    this.participantes = this.ctx.jugadores().map(({ id }) => id)
    const cosa = this.ctx.contenido?.elegir('cosas', { n: 1, filtro: ({ texto }) => typeof texto === 'string' && Boolean(texto) })[0]
    if (this.participantes.length < 2 || !cosa) return this.finalizar()
    if (!this.ctx.opciones.prueba) this.ctx.contenido.mostrado('cosas', cosa.id)
    this.cosa = cosa.texto
    // La letra se reparte al azar desde el principio: en la tele nadie sabe de quién es cada dibujo.
    this.orden = mezclar(this.participantes, this.ctx.aleatorio).map((id, indice) => ({ id, letra: LETRAS[indice] }))
    this.dibujos = new Map(this.participantes.map(id => [id, []]))
    // La CPU tiene su garabato pensado y lo va soltando trazo a trazo, como si dibujara.
    this.planCpu = new Map(this.cpus().map(id => [id, garabatoCpu(this.ctx.aleatorio)]))
    this.votos = new Map()
    this.sucio = false
    this.refresco = 0
    this.empezar('dibujando', DIBUJO_MS, this.ctx.ahora())
  }

  empezar(fase, duracion, ahora) {
    this.fase = fase
    this.inicio = ahora
    this.hasta = ahora + duracion
    this.segundos = Math.ceil(duracion / 1000)
    this.ctx.actualizar()
  }

  jugador(id) {
    return this.ctx.jugadores().find(jugador => jugador.id === id)
  }

  cpus() {
    return this.participantes.filter(id => this.jugador(id)?.cpu)
  }

  // Jugadores reales presentes: la CPU nunca espera ni recibe mensajes.
  humanos() {
    return this.ctx.jugadores().filter(({ id, conectado, cpu }) => conectado && !cpu && this.participantes.includes(id))
  }

  dentroDePlazo(id, t) {
    return Number.isFinite(t) && t >= this.inicio && t < this.hasta && this.humanos().some(jugador => jugador.id === id)
  }

  haDibujado(id) {
    return this.dibujos.get(id).some(trazo => trazo.puntos.length)
  }

  trazos(id, trazos, t) {
    if (this.fase !== 'dibujando' || !this.dentroDePlazo(id, t) || !Array.isArray(trazos)) return
    this.dibujos.set(id, acumularTrazos(this.dibujos.get(id), trazos))
    this.sucio = true
  }

  onPlayerInput(id, input, t) {
    if (this.fase !== 'votando' || !this.dentroDePlazo(id, t)) return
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
    if (this.fase === 'dibujando') this.dibujarCpu(ahora)
    const humanos = this.humanos()
    const todosVotaron = this.fase === 'votando' && humanos.length && humanos.every(({ id }) => this.votos.has(id))
    if (ahora >= this.hasta || todosVotaron) {
      if (this.fase === 'dibujando') this.abrirVotacion(ahora)
      else this.cerrarVotacion(ahora)
      return
    }
    const segundos = Math.ceil((this.hasta - ahora) / 1000)
    const tocaRefresco = this.sucio && ahora - this.refresco >= REFRESCO_MS
    if (segundos === this.segundos && !tocaRefresco) return
    this.segundos = segundos
    this.sucio = false
    this.refresco = ahora
    this.ctx.actualizar()
  }

  // Cada trazo de la CPU aparece repartido a lo largo del tiempo de dibujo.
  dibujarCpu(ahora) {
    for (const [id, plan] of this.planCpu) {
      const tocan = Math.min(plan.length, Math.floor((ahora - this.inicio) / (DIBUJO_MS / (plan.length + 1))))
      if (tocan <= this.dibujos.get(id).length) continue
      this.dibujos.set(id, acumularTrazos(plan.slice(0, tocan)))
      this.sucio = true
    }
  }

  abrirVotacion(ahora) {
    for (const [id, plan] of this.planCpu) this.dibujos.set(id, acumularTrazos(plan))
    for (const { id } of this.humanos()) {
      if (this.haDibujado(id)) this.ctx.sumarPuntos(id, PUNTOS_DIBUJAR, 'Terminó su dibujo a ciegas')
    }
    // La CPU vota al azar, nunca a sí misma.
    for (const id of this.cpus()) {
      const otros = this.orden.filter(opcion => opcion.id !== id)
      this.votos.set(id, otros[Math.floor(this.ctx.aleatorio() * otros.length)].id)
    }
    this.empezar('votando', VOTO_MS, ahora)
  }

  cerrarVotacion(ahora) {
    this.recibidos = new Map(this.participantes.map(id => [id, 0]))
    for (const [votante, destino] of this.votos) {
      this.recibidos.set(destino, this.recibidos.get(destino) + 1)
      if (!this.jugador(votante)?.cpu) this.ctx.sumarPuntos(votante, PUNTOS_VOTAR, 'Votó a tiempo')
    }
    for (const [id, votos] of this.recibidos) {
      if (votos) this.ctx.sumarPuntos(id, votos * PUNTOS_VOTO_RECIBIDO, votos === 1 ? 'Un voto' : `${votos} votos`)
    }
    const maximo = Math.max(...this.recibidos.values())
    const ganadores = [...this.recibidos].filter(([, votos]) => votos > 0 && votos === maximo)
    if (ganadores.length === 1) this.ctx.presentador?.('acierto-espectacular', { jugadorId: ganadores[0][0] })
    else if (ganadores.length > 1) this.ctx.presentador?.('empate', {})
    this.empezar('resultado', RESULTADO_MS, ahora)
  }

  finalizar() {
    if (this.terminado) return
    this.terminado = true
    this.fase = 'fin'
    this.ctx.terminar()
  }

  getHostState() {
    const total = this.humanos().length
    const anonimos = () => this.orden.map(({ id, letra }) => ({ letra, dibujo: this.dibujos.get(id) }))
    switch (this.fase) {
      case 'dibujando':
        return { fase: this.fase, cosa: this.cosa, segundos: this.segundos, dibujos: anonimos() }
      case 'votando':
        return { fase: this.fase, cosa: this.cosa, segundos: this.segundos, dibujos: anonimos(),
          votados: this.votos.size - this.cpus().length, total }
      case 'resultado': {
        const maximo = Math.max(...this.recibidos.values())
        return { fase: this.fase, cosa: this.cosa, dibujos: this.orden.map(({ id, letra }) => {
          const jugador = this.jugador(id)
          const votos = this.recibidos.get(id)
          return { letra, dibujo: this.dibujos.get(id), nombre: jugador?.nombre ?? 'Jugador', avatar: jugador?.avatar ?? '',
            votos, ganador: votos > 0 && votos === maximo }
        }) }
      }
      default:
        return { fase: this.fase ?? 'fin' }
    }
  }

  getPlayerState(id) {
    const espera = texto => ({ mando: { modo: MANDO.ESPERA, texto } })
    if (!this.participantes?.includes(id)) return espera('Mira la tele.')
    switch (this.fase) {
      case 'dibujando':
        return { mando: { modo: MANDO.DIBUJAR, titulo: '🙈 ¡Sin mirar!', texto: 'Dibuja: ' + this.cosa,
          dibujo: this.dibujos.get(id), ciego: true, paso: PASO } }
      case 'votando':
        return { mando: { modo: MANDO.VOTAR, titulo: 'Tu voto', texto: '¿Cuál es el más gracioso? El tuyo no vale.',
          opciones: this.orden.filter(opcion => opcion.id !== id).map(({ letra }) => ({ valor: letra, etiqueta: 'Dibujo ' + letra })),
          hecho: this.votos.has(id) } }
      default:
        return espera('Mira los dibujos en la tele.')
    }
  }
}
