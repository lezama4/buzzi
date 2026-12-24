import JuegoBase from '../../core/compartido/JuegoBase.js'
import { EV, FASE, INPUT, MANDO } from '../../core/compartido/eventos.js'

const COLORES = ['amarillo', 'azul', 'rojo', 'verde', 'morado', 'naranja']
// Mismos tonos que pinta host.js: la tele pone el atril de cada jugador del color de sus fichas.
const TONOS = ['#e7bd30', '#328ce0', '#e75250', '#43a869', '#9d71d3', '#ef8b38']
const PLAZO = 20000
// Si a quien le toca se le cae el móvil a mitad de turno, se le espera esto y después se juega por él.
const AUSENTE_MS = 5000
const PASILLO = 7
// Como en el tablero de siempre: se sale de la casilla 5 y se entra al pasillo desde la 68, sin pisar
// las cuatro que hay entre su entrada y su salida (1 a 4).
const SIN_PISAR = 4
const PUNTOS_VICTORIA = 100
// Va en las partidas guardadas. 2: el recorrido acaba en la casilla 68; las del recorrido anterior no se pueden continuar.
export const RECORRIDO = 2
// Ritmo de la CPU, pensado para seguirla en la tele a velocidad normal. Antes tiraba y movía a los 0,7 s:
// con dos o tres robots seguidos pasaban varios turnos antes de poder leer el dado.
const PENSAR_CPU = 1000
// Lo que tarda la tele en mover una ficha una casilla (host.js) y el respiro para ver dónde ha caído.
const MS_POR_CASILLA = 80
const TRAS_MOVER = 600
// Un comentario del presentador está 4 s en la tele: la CPU no juega encima de él.
const GLOBO = 4000
// La última ficha entra en la meta y se ve quién gana antes de pasar a los resultados.
const DESPEDIDA = 4000

export default class Parchis extends JuegoBase {
  // La CPU no actúa antes de este momento (ver esperarCpu); los humanos juegan cuando quieren.
  cpuDesde = 0
  animadoHasta = 0
  comentadoHasta = 0
  finEn = null

  init() {
    this.jugadores = this.ctx.jugadores()
    this.reglas = {
      rapido: this.ctx.opciones.rapido === true,
      seisComoSiete: this.ctx.opciones.seisComoSiete === true,
      barreras: this.ctx.opciones.barreras !== false,
      seguras: this.ctx.opciones.seguras !== false,
    }
    this.colores = this.jugadores.length > 4 ? 6 : 4
    this.anillo = this.colores * 17
    // Progreso de una ficha: 0 en su salida, `pasillo` en la primera casilla de color y `meta` al llegar.
    this.pasillo = this.anillo - SIN_PISAR
    this.meta = this.pasillo + PASILLO
    this.fichas = this.jugadores.map(() => Array(this.reglas.rapido ? 2 : 4).fill(-1))
    this.turno = 0
    this.ronda = 1
    this.fase = 'tirar'
    this.dado = null
    this.ultimoDado = null
    this.ultimoTirador = null
    this.numeroTirada = 0
    this.bono = 0
    this.repite = false
    this.seises = 0
    this.ultima = null
    this.ganador = null
    this.finalizada = false
    this.hasta = this.ctx.ahora() + PLAZO
    this.esperarCpu(PENSAR_CPU)
    this.ctx.actualizar()
  }

  esperarCpu(ms) {
    this.cpuDesde = Math.max(this.cpuDesde, this.ctx.ahora() + ms)
  }

  // Envía un comentario del jugador del turno y retiene a la CPU mientras está en la tele.
  // `menor` (la barrera): si el presentador aún está con otro comentario, no se dice; llegaría tarde.
  comentar(tipo, datos = {}, menor = false) {
    const ahora = this.ctx.ahora()
    if (menor && ahora < this.comentadoHasta) return
    const jugadorId = this.jugadores[this.turno].id
    // El presentador devuelve false cuando descarta un comentario.
    if (this.ctx.presentador?.(tipo, { jugadorId, datos: { ...this.progreso(), ...datos } }) === false) return
    this.comentadoHasta = Math.max(ahora, this.comentadoHasta) + GLOBO
    this.cpuDesde = Math.max(this.cpuDesde, this.comentadoHasta)
  }

  casilla(jugador, progreso) {
    return (jugador * 17 + progreso) % this.anillo
  }

  segura(casilla) {
    return this.reglas.seguras && [0, 7, 12].includes(casilla % 17)
  }

  ocupantes(casilla, excluidoJugador, excluidaFicha) {
    const ocupantes = []
    this.fichas.forEach((fichas, jugador) => fichas.forEach((posicion, ficha) => {
      if (jugador === excluidoJugador && ficha === excluidaFicha) return
      if (posicion >= 0 && posicion < this.pasillo && this.casilla(jugador, posicion) === casilla) {
        ocupantes.push({ jugador, ficha })
      }
    }))
    return ocupantes
  }

  destino(jugador, ficha, pasos) {
    const posicion = this.fichas[jugador]?.[ficha]
    if (!Number.isInteger(posicion) || posicion === this.meta || !Number.isInteger(pasos)) return null
    if (posicion === -1) {
      if (pasos !== 5 || this.bono) return null
      const salida = this.casilla(jugador, 0)
      return this.ocupantes(salida, jugador, ficha).length < 2 ? 0 : null
    }
    const destino = posicion + pasos
    if (destino > this.meta) return null
    for (let avance = posicion + 1; avance <= Math.min(destino, this.pasillo - 1); avance++) {
      const ocupantes = this.ocupantes(this.casilla(jugador, avance), jugador, ficha)
      if (ocupantes.length >= 2 && (this.reglas.barreras || avance === destino)) return null
    }
    return destino
  }

  // Para el presentador: fichas que el jugador del turno tiene ya en casa, de cuántas (así sabe cuántas le quedan).
  progreso() {
    const fichas = this.fichas[this.turno]
    return { ronda: fichas.filter(posicion => posicion === this.meta).length, rondas: fichas.length, unidad: 'ficha' }
  }

  movimientos(pasos = this.bono || this.dado) {
    if (!Number.isInteger(pasos)) return []
    const efectivos = !this.bono && pasos === 6 && this.reglas.seisComoSiete && this.fichas[this.turno].every(pos => pos !== -1) ? 7 : pasos
    return this.fichas[this.turno].flatMap((_, ficha) => this.destino(this.turno, ficha, efectivos) === null ? [] : [{ ficha, pasos: efectivos }])
  }

  tirar() {
    if (this.finalizada || this.fase !== 'tirar') return
    this.ronda++
    this.dado = Math.floor(this.ctx.aleatorio() * 6) + 1
    this.ultimoDado = this.dado
    this.ultimoTirador = this.turno
    this.numeroTirada++
    this.ctx.eventoHost(EV.PARCHIS_DADO, { valor: this.dado })
    this.repite = this.dado === 6
    this.seises = this.repite ? this.seises + 1 : 0
    if (this.seises === 3) {
      // Una ficha que ya llegó a la meta está a salvo del castigo.
      if (this.ultima !== null && this.fichas[this.turno][this.ultima] !== this.meta) {
        this.fichas[this.turno][this.ultima] = -1
      }
      this.comentar('tres-seises')
      this.repite = false
      this.pasarTurno()
      this.ctx.actualizar()
      return
    }
    this.fase = 'elegir'
    this.hasta = this.ctx.ahora() + PLAZO
    this.esperarCpu(PENSAR_CPU)
    this.resolverSiUnico()
    this.ctx.actualizar()
  }

  resolverSiUnico() {
    const movimientos = this.movimientos()
    if (!movimientos.length) {
      if (this.bono) this.bono = 0
      this.continuar()
    } else if (movimientos.length === 1) this.mover(movimientos[0].ficha, movimientos[0].pasos)
  }

  mover(ficha, pasos) {
    const desde = this.fichas[this.turno][ficha]
    const destino = this.destino(this.turno, ficha, pasos)
    if (destino === null) return
    this.ronda++
    this.fichas[this.turno][ficha] = destino
    this.ultima = ficha
    const jugadorId = this.jugadores[this.turno].id
    this.bono = 0
    const pasosAnimacion = desde < 0 ? [0] : Array.from({ length: destino - desde }, (_, indice) => desde + indice + 1)
    this.ctx.eventoHost(EV.PARCHIS_MOVIMIENTO, { jugadorId, ficha, pasos: pasosAnimacion })
    // Los movimientos encadenados (comer y contar veinte) se animan uno detrás de otro.
    this.animadoHasta = Math.max(this.animadoHasta, this.ctx.ahora()) + pasosAnimacion.length * MS_POR_CASILLA
    this.cpuDesde = Math.max(this.cpuDesde, this.animadoHasta + TRAS_MOVER)
    let comido = false
    if (destino < this.pasillo) {
      const casilla = this.casilla(this.turno, destino)
      const ocupantes = this.ocupantes(casilla, this.turno, ficha)
      if (this.reglas.barreras && ocupantes.length === 1 && ocupantes[0].jugador === this.turno) {
        this.comentar('barrera', {}, true)
      }
      const enemigos = ocupantes.filter(entrada => entrada.jugador !== this.turno)
      if (!this.segura(casilla) && enemigos.length === 1) {
        this.fichas[enemigos[0].jugador][enemigos[0].ficha] = -1
        comido = true
        // Con el nombre del rival el presentador puede decir a quién le han comido la ficha.
        const rival = this.jugadores[enemigos[0].jugador]
        this.comentar('comida', { rivalId: rival.id, rival: rival.nombre })
        this.ctx.eventoHost('sonido', { nombre: 'comida' })
      }
    }
    if (destino === this.meta) {
      this.ctx.eventoHost('sonido', { nombre: 'meta' })
      this.comentar('meta')
    }
    if (this.fichas[this.turno].every(posicion => posicion === this.meta)) {
      this.ganador = this.turno
      this.finalizada = true
      this.ctx.sumarPuntos(jugadorId, PUNTOS_VICTORIA, 'Ganó al Parchís')
      this.ctx.eventoHost('sonido', { nombre: 'fanfarria' })
      this.ctx.eventoHost('confeti', {})
      // La partida no se corta en seco: tick() la termina cuando se ha visto la última ficha y quién gana.
      this.finEn = this.ctx.ahora() + DESPEDIDA
      this.ctx.actualizar()
      return
    }
    if (comido || destino === this.meta) {
      this.bono = comido ? 20 : 10
      this.fase = 'elegir'
      this.hasta = this.ctx.ahora() + PLAZO
      this.resolverSiUnico()
      return
    }
    this.continuar()
  }

  continuar() {
    if (this.repite) {
      this.repite = false
      this.fase = 'tirar'
      this.dado = null
      this.hasta = this.ctx.ahora() + PLAZO
      this.esperarCpu(PENSAR_CPU)
    } else this.pasarTurno()
  }

  pasarTurno() {
    const conectados = new Set(this.ctx.jugadores().filter(jugador => jugador.conectado || jugador.cpu).map(jugador => jugador.id))
    for (let i = 0; i < this.jugadores.length; i++) {
      this.turno = (this.turno + 1) % this.jugadores.length
      if (conectados.has(this.jugadores[this.turno].id)) break
    }
    this.ronda++
    this.fase = 'tirar'
    this.dado = null
    this.bono = 0
    this.repite = false
    this.seises = 0
    this.ultima = null
    this.hasta = this.ctx.ahora() + PLAZO
    this.esperarCpu(PENSAR_CPU)
  }

  onPlayerInput(id, input, t) {
    if (this.finalizada || this.jugadores[this.turno]?.id !== id || input?.tipo !== INPUT.VOTO ||
        !Number.isFinite(t) || t >= this.hasta || !this.ctx.jugadores().some(j => j.id === id && (j.conectado || j.cpu))) return
    if (this.fase === 'tirar' && input.valor === 'tirar') return this.tirar()
    if (this.fase !== 'elegir' || typeof input.valor !== 'string' || !/^ficha-[0-3]$/.test(input.valor)) return
    const ficha = Number(input.valor.slice(-1))
    const movimiento = this.movimientos().find(opcion => opcion.ficha === ficha)
    if (!movimiento) return
    this.mover(ficha, movimiento.pasos)
    this.ctx.actualizar()
  }

  tick(ahora) {
    if (this.finalizada) {
      if (this.finEn === null || ahora < this.finEn) return
      this.finEn = null
      this.ctx.terminar(this.resultados())
      return
    }
    const id = this.jugadores[this.turno].id
    const presente = this.ctx.jugadores().some(jugador => jugador.id === id && (jugador.conectado || jugador.cpu))
    const ausente = !presente && ahora >= this.hasta - PLAZO + AUSENTE_MS
    if (ahora < this.hasta && !ausente) return
    if (this.fase === 'tirar') this.tirar()
    else {
      const [movimiento] = this.movimientos()
      if (movimiento) this.mover(movimiento.ficha, movimiento.pasos)
      else this.continuar()
      this.ctx.actualizar()
    }
  }

  amenazasTrasMover(ficha, destino, captura) {
    const jugador = this.turno
    const casilla = this.casilla(jugador, destino)
    if (destino >= this.pasillo || this.segura(casilla)) return 0

    // Proyecta el tablero, no el turno real: una tirada rival no hereda nuestro bono.
    const fichas = this.fichas.map(fila => [...fila])
    fichas[jugador][ficha] = destino
    if (captura) fichas[captura.jugador][captura.ficha] = -1
    const hipotetico = Object.assign(Object.create(this), { fichas, bono: 0 })

    let total = 0
    for (let rival = 0; rival < fichas.length; rival++) {
      if (rival === jugador) continue
      hipotetico.turno = rival
      const amenazas = new Set()
      for (let dado = 1; dado <= 6; dado++) {
        for (const { ficha, pasos } of hipotetico.movimientos(dado)) {
          if (amenazas.has(ficha)) continue
          const llegada = hipotetico.destino(rival, ficha, pasos)
          if (llegada !== null && llegada < this.pasillo && this.casilla(rival, llegada) === casilla) amenazas.add(ficha)
        }
      }
      total += amenazas.size
    }
    return total
  }

  turnoCpu(id, dificultad) {
    const jugador = this.jugadores[this.turno]
    if (this.finalizada || !jugador?.cpu || jugador.id !== id || this.ctx.ahora() < this.cpuDesde) return null
    if (this.fase === 'tirar') return { tipo: INPUT.VOTO, valor: 'tirar' }
    const opciones = this.movimientos()
    if (!opciones.length) return null
    let elegida
    if (dificultad === 'facil') elegida = opciones[Math.floor(this.ctx.aleatorio() * opciones.length)]
    else {
      const valorar = movimiento => {
        const destino = this.destino(this.turno, movimiento.ficha, movimiento.pasos)
        const casilla = destino < this.pasillo ? this.casilla(this.turno, destino) : null
        const enemigos = casilla !== null && !this.segura(casilla)
          ? this.ocupantes(casilla, this.turno, movimiento.ficha).filter(x => x.jugador !== this.turno) : []
        const seguridad = dificultad === 'dificil' && casilla !== null && this.segura(casilla) ? 80 : 0
        const captura = enemigos.length === 1 ? enemigos[0] : null
        const riesgo = dificultad === 'dificil' ? this.amenazasTrasMover(movimiento.ficha, destino, captura) * 30 : 0
        return (destino === this.meta ? 1000 : 0) + enemigos.length * 500 + seguridad + destino - riesgo
      }
      elegida = [...opciones].sort((a, b) => valorar(b) - valorar(a))[0]
    }
    return { tipo: INPUT.VOTO, valor: 'ficha-' + elegida.ficha }
  }

  serializar() {
    if (this.finalizada) return null
    return { formato: 1, recorrido: RECORRIDO, numeroJugadores: this.jugadores.length, colores: this.colores, reglas: { ...this.reglas },
      fichas: this.fichas.map(fichas => [...fichas]), turno: this.turno, ronda: this.ronda, fase: this.fase,
      dado: this.dado, bono: this.bono, repite: this.repite, seises: this.seises, ultima: this.ultima,
      restante: Math.max(0, Math.min(PLAZO, Math.ceil(this.hasta - this.ctx.ahora()))) }
  }

  restaurar(datos) {
    const jugadores = this.ctx.jugadores()
    const reglas = { rapido: this.ctx.opciones.rapido === true, seisComoSiete: this.ctx.opciones.seisComoSiete === true,
      barreras: this.ctx.opciones.barreras !== false, seguras: this.ctx.opciones.seguras !== false }
    const colores = jugadores.length > 4 ? 6 : 4
    const anillo = colores * 17
    const pasillo = anillo - SIN_PISAR
    const meta = pasillo + PASILLO
    const fichas = reglas.rapido ? 2 : 4
    if (!datos || datos.formato !== 1 || datos.recorrido !== RECORRIDO || jugadores.length < 1 || jugadores.length > 5 ||
        datos.numeroJugadores !== jugadores.length || datos.colores !== colores ||
        !datos.reglas || Object.keys(reglas).some(clave => datos.reglas[clave] !== reglas[clave]) ||
        !Array.isArray(datos.fichas) || datos.fichas.length !== jugadores.length ||
        !datos.fichas.every(lista => Array.isArray(lista) && lista.length === fichas &&
          lista.every(posicion => Number.isSafeInteger(posicion) && posicion >= -1 && posicion <= meta)) ||
        !Number.isSafeInteger(datos.turno) || datos.turno < 0 || datos.turno >= jugadores.length ||
        !Number.isSafeInteger(datos.ronda) || datos.ronda < 1 || !['tirar', 'elegir'].includes(datos.fase) ||
        !(datos.dado === null || (Number.isInteger(datos.dado) && datos.dado >= 1 && datos.dado <= 6)) ||
        ![0, 10, 20].includes(datos.bono) || typeof datos.repite !== 'boolean' ||
        !Number.isInteger(datos.seises) || datos.seises < 0 || datos.seises > 2 ||
        !(datos.ultima === null || (Number.isInteger(datos.ultima) && datos.ultima >= 0 && datos.ultima < fichas)) ||
        !Number.isFinite(datos.restante) || datos.restante < 0 || datos.restante > PLAZO ||
        (datos.fase === 'tirar' && (datos.dado !== null || datos.bono !== 0 || datos.repite)) ||
        (datos.fase === 'elegir' && (datos.dado === null || datos.repite !== (datos.dado === 6))) ||
        (datos.fase === 'elegir' && datos.dado !== 6 && datos.seises !== 0) ||
        (datos.fase === 'elegir' && datos.dado === 6 && datos.seises === 0) ||
        datos.finalizada === true || (datos.ganador !== undefined && datos.ganador !== null) ||
        datos.fichas.some(lista => lista.every(posicion => posicion === meta))) return false
    const ocupadas = new Map()
    datos.fichas.forEach((lista, jugador) => lista.forEach(posicion => {
      if (posicion < 0 || posicion >= pasillo) return
      const casilla = (jugador * 17 + posicion) % anillo
      const jugadoresEnCasilla = ocupadas.get(casilla) ?? []
      jugadoresEnCasilla.push(jugador)
      ocupadas.set(casilla, jugadoresEnCasilla)
    }))
    for (const [casilla, jugadoresEnCasilla] of ocupadas) {
      if (jugadoresEnCasilla.length > 2) return false
      const segura = reglas.seguras && [0, 7, 12].includes(casilla % 17)
      if (!segura && new Set(jugadoresEnCasilla).size > 1) return false
    }
    const simulacion = new Parchis(this.ctx)
    Object.assign(simulacion, { jugadores, reglas, colores, anillo, pasillo, meta, fichas: datos.fichas,
      turno: datos.turno, dado: datos.dado, bono: datos.bono })
    if (datos.fase === 'elegir' && !simulacion.movimientos().length) return false
    this.jugadores = jugadores
    this.reglas = reglas
    this.colores = colores
    this.anillo = anillo
    this.pasillo = pasillo
    this.meta = meta
    this.fichas = datos.fichas.map(lista => [...lista])
    this.turno = datos.turno
    this.ronda = datos.ronda
    this.fase = datos.fase
    this.dado = datos.dado
    this.ultimoDado = datos.dado
    this.ultimoTirador = datos.dado === null ? null : datos.turno
    this.numeroTirada = 0
    this.bono = datos.bono
    this.repite = datos.repite
    this.seises = datos.seises
    this.ultima = datos.ultima
    this.hasta = this.ctx.ahora() + datos.restante
    this.cpuDesde = this.ctx.ahora() + PENSAR_CPU
    this.ganador = null
    this.finalizada = false
    if (this.bono && this.movimientos().length === 1) this.resolverSiUnico()
    this.ctx.actualizar()
    return true
  }

  resultados() {
    return this.jugadores.map((jugador, indice) => ({ jugadorId: jugador.id, puntos: indice === this.ganador ? PUNTOS_VICTORIA : 0 }))
      .sort((a, b) => b.puntos - a.puntos)
  }

  getHostState() {
    const jugadores = this.jugadores.map((jugador, indice) => ({ id: jugador.id, nombre: jugador.nombre,
      avatar: jugador.avatar, color: COLORES[indice], fichas: [...this.fichas[indice]], cpu: jugador.cpu }))
    return { fase: FASE.JUGANDO, juego: { id: 'parchis', meta: this.ctx.meta, estado: {
      colores: this.colores, anillo: this.anillo, pasillo: this.pasillo, meta: this.meta, reglas: { ...this.reglas }, jugadores,
      turno: this.turno, fase: this.fase, dado: this.dado ?? this.ultimoDado, bono: this.bono, ganador: this.ganador,
      coloresAtril: Object.fromEntries(this.jugadores.map((jugador, indice) => [jugador.id, TONOS[indice]])),
    } } }
  }

  getPlayerState(id) {
    const indice = this.jugadores.findIndex(jugador => jugador.id === id)
    if (indice < 0) return { fase: FASE.JUGANDO, mando: { modo: MANDO.ESPERA, texto: 'Mira la tele' } }
    const esTurno = !this.finalizada && indice === this.turno
    const legales = esTurno && this.fase === 'elegir' ? this.movimientos().map(({ ficha }) => ficha) : []
    const estado = { dado: this.ultimoDado, numeroTirada: this.numeroTirada,
      dadoPropio: this.ultimoTirador === indice, color: COLORES[indice], fichas: [...this.fichas[indice]],
      legales, pasillo: this.pasillo, meta: this.meta }
    if (!esTurno) return { fase: FASE.JUGANDO, estado, mando: { modo: MANDO.ESPERA, texto: 'Espera tu turno' } }
    const opciones = this.fase === 'tirar' ? [{ valor: 'tirar', etiqueta: '🎲 Tirar dado' }]
      : legales.map(ficha => ({ valor: 'ficha-' + ficha, etiqueta: 'Ficha ' + (ficha + 1) }))
    return { fase: FASE.JUGANDO, estado, mando: { modo: MANDO.VOTAR, titulo: this.fase === 'tirar' ? '¡Tu turno!' : 'Elige una ficha',
      texto: this.bono ? `Avanza ${this.bono} casillas` : this.dado ? `Dado: ${this.dado}` : 'Tira el dado', opciones } }
  }
}
