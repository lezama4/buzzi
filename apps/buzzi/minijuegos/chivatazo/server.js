import JuegoBase from '../../../../core/compartido/JuegoBase.js'
import { COLORES, INPUT, MANDO } from '../../../../core/compartido/eventos.js'

const PREPARACION_MS = 3000
const DURACION_MS = 75000
const DURACION_PRUEBA_MS = 25000
const FINAL_MS = 6000
const PAUSA_MS = 1200 // el cofre abierto se queda un momento a la vista
export const PENALIZACION_MS = 5000 // lo que se pierde por tocar un color que no es
export const OBJETIVO = 6 // cofres para llevarse el premio
const OBJETIVO_PRUEBA = 2
// Con todos estos abiertos se acaba antes de tiempo: un equipo rapidísimo no se lleva una montaña de puntos.
export const COFRES = 10
const COFRES_PRUEBA = 3
export const PUNTOS_COFRE = 5 // para cada uno, por cofre abierto
export const PUNTOS_PREMIO = 20 // para cada uno, al llegar al objetivo
const VIBRACION_MS = 30
// Cuánto tarda cada CPU en «oír» su color y tocarlo (ms). Nunca falla: aquí se juega en equipo.
const CPU = { facil: [2500, 4500], normal: [1800, 3500], dificil: [1200, 2500] }
// Misma forma que el botón de ese color en tele y mando (core/cliente/comun/estilo.css).
const CUADROS = ['●', '▲', '■', '◆']

const entre = (aleatorio, [minimo, maximo]) => minimo + aleatorio() * (maximo - minimo)

export default class Chivatazo extends JuegoBase {
  init() {
    const ahora = this.ctx.ahora()
    this.objetivo = this.ctx.opciones.prueba ? OBJETIVO_PRUEBA : OBJETIVO
    this.total = this.ctx.opciones.prueba ? COFRES_PRUEBA : COFRES
    this.multiplicador = this.ctx.opciones.rondaFinal ? 2 : 1
    this.fase = 'preparacion'
    this.hasta = ahora + PREPARACION_MS
    this.duracion = this.ctx.opciones.prueba ? DURACION_PRUEBA_MS : DURACION_MS
    this.cofres = 0
    this.fallos = 0
    this.pausaHasta = 0
    this.finalizada = false
    this.ultimoTick = ahora
    this.jugadores = new Map(this.ctx.jugadores().map(({ id }) =>
      [id, { color: 0, chivato: null, abierto: false, fallados: [], cuandoCpu: 0, total: 0 }]))
  }

  // Cofre nuevo: un color para cada uno y un corro barajado; a cada uno le chiva el anterior del corro.
  nuevoCofre(ahora) {
    const corro = [...this.jugadores.keys()]
    for (let i = corro.length - 1; i > 0; i--) {
      const j = Math.floor(this.ctx.aleatorio() * (i + 1))
      const guardado = corro[i]
      corro[i] = corro[j]
      corro[j] = guardado
    }
    const lista = this.ctx.jugadores()
    for (const [i, id] of corro.entries()) {
      const jugador = this.jugadores.get(id)
      jugador.color = Math.floor(this.ctx.aleatorio() * COLORES.length)
      jugador.chivato = corro[(i + corro.length - 1) % corro.length]
      jugador.abierto = false
      jugador.fallados = []
      const cpu = lista.find(candidato => candidato.id === id && candidato.cpu)
      jugador.cuandoCpu = cpu ? ahora + entre(this.ctx.aleatorio, CPU[cpu.dificultad] ?? CPU.normal) : 0
    }
    this.pausaHasta = 0
  }

  // A quién le tiene que chivar el color este jugador.
  destinoDe(jugadorId) {
    for (const [id, jugador] of this.jugadores) {
      if (jugador.chivato === jugadorId) return id
    }
    return null
  }

  onPlayerInput(jugadorId, input) {
    const jugador = this.jugadores.get(jugadorId)
    if (!jugador || this.fase !== 'jugando' || this.pausaHasta || jugador.abierto) return
    if (input?.tipo !== INPUT.COLOR || !Number.isInteger(input.valor) || input.valor < 0 || input.valor >= COLORES.length) return
    if (jugador.fallados.includes(input.valor)) return
    if (input.valor === jugador.color) {
      jugador.abierto = true
      this.ctx.eventoHost('sonido', { nombre: 'acierto' })
      this.ctx.eventoJugador(jugadorId, 'vibrar', { ms: VIBRACION_MS })
    } else {
      jugador.fallados.push(input.valor)
      this.fallos++
      this.hasta -= PENALIZACION_MS
      this.ctx.eventoHost('sonido', { nombre: 'fallo' })
    }
    this.ctx.actualizar()
  }

  // Cofre abierto cuando lo están todos los cerrojos de quien sigue conectado.
  comprobarCofre(ahora) {
    const conectados = new Set(this.ctx.jugadores().filter(({ conectado }) => conectado).map(({ id }) => id))
    const todos = [...this.jugadores].every(([id, { abierto }]) => abierto || !conectados.has(id))
    if (!todos) return false
    this.cofres++
    this.pausaHasta = ahora + PAUSA_MS
    const premio = this.cofres === this.objetivo
    for (const [id, jugador] of this.jugadores) {
      const base = PUNTOS_COFRE + (premio ? PUNTOS_PREMIO : 0)
      this.ctx.sumarPuntos(id, base, premio ? 'Cofres del equipo: ¡premio!' : 'Cofre abierto entre todos')
      jugador.total += this.ctx.opciones.prueba ? 0 : base * this.multiplicador
    }
    if (premio) this.ctx.presentador?.('acierto-espectacular')
    return true
  }

  tick(ahora) {
    if (this.finalizada) return
    const segundoAntes = Math.ceil((this.hasta - this.ultimoTick) / 1000)
    this.ultimoTick = ahora
    let cambio = Math.ceil((this.hasta - ahora) / 1000) !== segundoAntes
    if (this.fase === 'preparacion' && ahora >= this.hasta) {
      this.fase = 'jugando'
      this.hasta = ahora + this.duracion
      this.nuevoCofre(ahora)
      cambio = true
    } else if (this.fase === 'jugando') {
      const todos = this.cofres >= this.total && ahora >= this.pausaHasta
      if (ahora >= this.hasta || todos) {
        this.fase = 'final'
        this.hasta = ahora + FINAL_MS
        this.pausaHasta = 0
        if (this.cofres < this.objetivo) this.ctx.presentador?.(this.cofres === this.objetivo - 1 ? 'casi' : 'fallo-tonto')
        cambio = true
      } else if (this.pausaHasta) {
        if (ahora >= this.pausaHasta) {
          this.nuevoCofre(ahora)
          cambio = true
        }
      } else if (this.comprobarCofre(ahora)) {
        cambio = true
      }
    } else if (this.fase === 'final' && ahora >= this.hasta) {
      this.finalizada = true
      this.ctx.terminar()
      return
    }
    if (cambio) this.ctx.actualizar()
  }

  turnoCpu(id) {
    const jugador = this.jugadores.get(id)
    if (!jugador || this.fase !== 'jugando' || this.pausaHasta || jugador.abierto) return null
    return this.ultimoTick >= jugador.cuandoCpu ? { tipo: INPUT.COLOR, valor: jugador.color } : null
  }

  getHostState() {
    const lista = this.ctx.jugadores()
    const jugando = this.fase === 'jugando' && !this.pausaHasta
    // Lo que sabe una CPU (o alguien que se ha desconectado) lo dice la tele: ellos no pueden hablar.
    const chivatazos = []
    if (jugando) {
      for (const { id, nombre, avatar, cpu, conectado } of lista) {
        const destino = this.destinoDe(id)
        const para = lista.find(candidato => candidato.id === destino)
        if ((!cpu && conectado) || !para || this.jugadores.get(destino).abierto) continue
        chivatazos.push({ de: (avatar ? avatar + ' ' : '') + nombre, para: para.nombre, color: this.jugadores.get(destino).color })
      }
    }
    return {
      fase: this.fase,
      restante: Math.max(0, Math.ceil((this.hasta - this.ultimoTick) / 1000)),
      cofres: this.cofres,
      objetivo: this.objetivo,
      total: this.total,
      fallos: this.fallos,
      penalizacion: PENALIZACION_MS / 1000,
      abriendo: this.pausaHasta > 0,
      chivatazos,
      jugadores: lista.map(({ id, nombre, avatar, color }) => {
        const { abierto, fallados, total } = this.jugadores.get(id)
        return { jugadorId: id, nombre, avatar, color, abierto, fallados: fallados.length, total }
      }),
    }
  }

  getPlayerState(jugadorId) {
    const jugador = this.jugadores.get(jugadorId)
    if (!jugador || this.fase === 'final') return { mando: { modo: MANDO.ESPERA, texto: 'Mira los cofres en la tele' } }
    if (this.fase === 'preparacion') return { mando: { modo: MANDO.ESPERA, texto: 'Preparados para chivar…' } }
    if (this.pausaHasta) return { mando: { modo: MANDO.ESPERA, texto: '¡Cofre abierto! Viene otro…' } }
    const lista = this.ctx.jugadores()
    const destino = this.destinoDe(jugadorId)
    const para = lista.find(({ id }) => id === destino)
    const suyo = this.jugadores.get(destino)
    // Una CPU no escucha: sabe su color ella sola, así que no hay nada que chivarle.
    const chivar = !para || para.cpu ? '' : suyo.abierto ? para.nombre + ' ya ha abierto.'
      : 'Chívale a ' + para.nombre + ': ' + CUADROS[suyo.color] + ' ¡' + COLORES[suyo.color].toUpperCase() + '!'
    if (jugador.abierto) return { mando: { modo: MANDO.ESPERA, texto: ('🔓 ¡Abierto! ' + chivar).trim() } }
    // Si quien sabe mi color es una CPU o se ha desconectado, lo dice la tele.
    const chivato = lista.find(({ id }) => id === jugador.chivato)
    const enTele = !chivato || chivato.cpu || !chivato.conectado
    return { mando: {
      modo: MANDO.COLORES, deshabilitados: [...jugador.fallados],
      titulo: chivar,
      texto: enTele ? 'Tu cerrojo: tu color sale en la tele' : 'Tu cerrojo: pregunta tu color y tócalo',
    } }
  }
}
