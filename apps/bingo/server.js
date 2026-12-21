import JuegoBase from '../../core/compartido/JuegoBase.js'
import { ACCION, EV, FASE, INPUT, MANDO, NIVEL } from '../../core/compartido/eventos.js'

const INTERVALOS = { lenta: 7000, normal: 4500, rapida: 2500 }
// Tras la última bola se espera este tiempo a que alguien cante.
const PLAZO_SIN_CANTO = 15000
// Cada cuántas bolas hay un comentario de calma (chiste, rima, quién va mejor o peor).
const CALMA = 4
// Celebración del bingo: da tiempo a oír la rima del ganador antes de cambiar de pantalla.
const CELEBRACION = 6500
// Tiempo que se alarga el final por cada premio de broma, para que el presentador lo diga entero.
const PAUSA_PREMIO = 5000
// Un comentario (línea, falta una, chiste...) necesita su rato en la tele: el globo sale cuando acaba el cante
// de la bola y hay que poder leerlo y oírlo entero antes de la siguiente. A velocidad normal la bola lo tapaba
// a los 2 s y casi nunca llegaba a oírse.
const ESPERA_CANTE = 2500
const TURNO_COMENTARIO = 4500

function mezclar(valores, azar, desplazamiento = 0) {
  const lista = [...valores]
  for (let i = lista.length - 1; i > 0; i--) {
    const j = (Math.floor(azar() * (i + 1)) + desplazamiento) % (i + 1)
    ;[lista[i], lista[j]] = [lista[j], lista[i]]
  }
  return lista
}

function crearCarton(bolas, azar, intento) {
  const columnas = bolas / 10
  const orden = mezclar(Array.from({ length: columnas }, (_, i) => i), azar, intento)
  const filas = Array.from({ length: 3 }, () => Array(columnas).fill(null))
  for (let columna = 0; columna < columnas; columna++) {
    let filasColumna
    if (bolas === 30) filasColumna = [0, 1, 2]
    else if (bolas === 60) filasColumna = [0, 1, 2].filter(fila => Math.floor(orden.indexOf(columna) / 2) !== fila)
    else filasColumna = [0, 1, 2].filter(fila => {
      const posicion = orden.indexOf(columna)
      return posicion >= fila * 2 && posicion < fila * 2 + 5
    })
    const minimo = bolas === 90 ? (columna === 0 ? 1 : columna * 10) : columna * 10 + 1
    const maximo = bolas === 90 ? (columna === 8 ? 90 : columna * 10 + 9) : columna * 10 + 10
    const numeros = mezclar(Array.from({ length: maximo - minimo + 1 }, (_, i) => minimo + i), azar, intento + columna)
      .slice(0, filasColumna.length).sort((a, b) => a - b)
    filasColumna.forEach((fila, i) => { filas[fila][columna] = numeros[i] })
  }
  return filas
}

function cartonUnico(bolas, azar, usados) {
  for (let intento = 0; intento < 10000; intento++) {
    const carton = crearCarton(bolas, azar, usados.size + intento)
    const clave = JSON.stringify(carton)
    if (!usados.has(clave)) {
      usados.add(clave)
      return carton
    }
  }
  throw new Error('No se pudo generar un cartón único')
}

export default class Bingo extends JuegoBase {
  // El bingo comenta la partida por cartones y a su ritmo (entre bola y bola): el comentarista del núcleo,
  // que mira los puntos, hablaba a destiempo («quedan 6 bolas» con el bingo ya cantado).
  comentaMarcador = true

  init() {
    this.bolas = [30, 60, 90].includes(this.ctx.opciones.bolas) ? this.ctx.opciones.bolas : 30
    this.totalPartidas = this.ctx.opciones.partidas === 3 ? 3 : 1
    this.velocidad = 'normal'
    this.pausa = false
    this.finalizada = false
    this.ronda = 0
    const memoria = this.ctx.memoria ?? new Map()
    if (!memoria.has('cartones')) memoria.set('cartones', new Set())
    this.cartonesUsados = memoria.get('cartones')
    // Los cantes falsos se cuentan por noche, no por partida (la memoria solo guarda conjuntos).
    this.memoria = memoria
    this.nuevaPartida(this.ctx.ahora())
  }

  nuevaPartida(ahora) {
    this.ronda++
    this.salidos = []
    this.bombo = mezclar(Array.from({ length: this.bolas }, (_, i) => i + 1), this.ctx.aleatorio)
    const anteriores = this.jugadores
    this.jugadores = new Map(this.ctx.jugadores().map(jugador => [jugador.id, {
      jugador, carton: cartonUnico(this.bolas, this.ctx.aleatorio, this.cartonesUsados), marcados: new Set(),
      automatico: anteriores?.get(jugador.id)?.automatico ?? (jugador.nivel === NIVEL.NINO || jugador.control === 'sencillo' || jugador.cpu),
      bloqueoHasta: 0, cantosFalsos: 0, lineaCantada: false, aviso: '', cpuDesde: 0,
    }]))
    this.ganador = null
    this.terminarEn = null
    this.finSinCanto = undefined
    this.respiro = false
    this.ultimaBola = -Infinity
    this.comentadoHasta = 0
    this.proxima = ahora + INTERVALOS[this.velocidad]
    this.ctx.actualizar()
  }

  cerrarPartida(ahora) {
    if (this.ronda >= this.totalPartidas) this.finalizar()
    else this.nuevaPartida(ahora)
  }

  tick(ahora) {
    if (this.finalizada) return
    if (this.pausa) return
    if (this.terminarEn !== null) {
      if (ahora >= this.terminarEn) this.cerrarPartida(ahora)
      return
    }
    if (!this.bombo.length) {
      if (ahora >= this.finSinCanto) this.cerrarPartida(ahora)
      return
    }
    if (ahora < this.proxima) return
    const numero = this.bombo.pop()
    this.respiro = false
    this.ultimaBola = ahora
    this.salidos.push(numero)
    let aciertos = 0
    let cerca
    for (const datos of this.jugadores.values()) {
      const acierto = datos.carton.flat().includes(numero)
      if (acierto) aciertos++
      if (datos.automatico && acierto) datos.marcados.add(numero)
      datos.racha = acierto ? (datos.racha ?? 0) + 1 : 0
      datos.aviso = ''
      datos.cpuDesde = ahora + 1000
      const faltan = datos.carton.flat().filter(n => Number.isInteger(n) && !this.salidos.includes(n)).length
      if (faltan === 1 && !datos.casiAvisado) {
        cerca = datos.jugador.id
        datos.casiAvisado = true
        datos.aviso = '¡Te falta una!'
        this.ctx.eventoJugador(datos.jugador.id, EV.SUSURRO, { texto: datos.aviso })
      }
    }
    this.proxima = ahora + INTERVALOS[this.velocidad]
    if (!this.bombo.length) this.finSinCanto = ahora + PLAZO_SIN_CANTO
    // `siguiente` avisa a la tele de cuánto falta para la próxima bola: así no la pisa con un comentario.
    const siguiente = this.bombo.length ? INTERVALOS[this.velocidad] : PLAZO_SIN_CANTO
    this.ctx.presentador?.('numero', { datos: { numero, siguiente } })
    if (this.velocidad !== 'rapida') this.comentar(numero, aciertos, cerca)
    this.ctx.actualizar()
  }

  // Envía un comentario al presentador y, si lo va a decir, retiene el bombo para que quepa.
  // Varios seguidos (dos líneas a la vez) se ponen en fila: cada uno tiene su turno.
  decir(tipo, opciones) {
    // El presentador devuelve false cuando descarta un comentario de prioridad baja.
    if (this.ctx.presentador(tipo, opciones) === false || this.velocidad === 'rapida') return
    const ahora = this.ctx.ahora()
    // Empieza cuando acaba el cante de la última bola y el comentario anterior, igual que hace el presentador.
    const empieza = Math.max(ahora, this.ultimaBola + ESPERA_CANTE, this.comentadoHasta)
    this.comentadoHasta = empieza + TURNO_COMENTARIO
    this.proxima = Math.max(this.proxima, this.comentadoHasta)
    // `respiro` avisa a la tele de que la bola se retrasa: el comentario ya no tiene que hacerle hueco.
    this.respiro = true
  }

  // Números del cartón que ya han salido, se hayan marcado a mano o no.
  llevados(datos) {
    return datos.carton.flat().filter(n => this.salidos.includes(n)).length
  }

  // Lo que el presentador puede contar de un cartón: bolas salidas, números llevados y los que faltan.
  contexto(datos) {
    const llevados = this.llevados(datos)
    const total = datos.carton.flat().filter(Number.isInteger).length
    // ronda/rondas en bolas: así el presentador sabe cuántas quedan en el bombo.
    const quedan = { ronda: this.salidos.length, rondas: this.bolas, unidad: 'bola' }
    return { bolas: this.salidos.length, llevados, faltan: total - llevados, ...quedan }
  }

  comentar(numero, aciertos, cerca) {
    const bolas = this.salidos.length
    const orden = [...this.jugadores.values()].sort((a, b) => this.llevados(b) - this.llevados(a))
    const racha = orden.find(datos => datos.racha >= 3)
    if (cerca) {
      this.decir('bingo-falta-una', { jugadorId: cerca, datos: this.contexto(this.jugadores.get(cerca)) })
    } else if (racha) {
      this.decir('bingo-racha', { jugadorId: racha.jugador.id, datos: { numero: racha.racha } })
    } else if (bolas % CALMA === 2 && !aciertos) {
      // Con pocos jugadores casi ninguna bola la lleva alguien: solo se comenta de vez en cuando.
      this.decir('sin-marca', { prioridad: 'baja', datos: { numero } })
    } else if (bolas % CALMA === 0) this.comentarCalma(orden)
  }

  // Cada pocas bolas, por turnos: chiste o rima con un nombre, quién va mejor, otra calma y quién va peor.
  comentarCalma(orden) {
    const vuelta = this.salidos.length / CALMA
    const primero = orden[0]
    const ultimo = orden.at(-1)
    if (vuelta % 2 === 1 || this.llevados(primero) === this.llevados(ultimo)) {
      // La rima va rotando entre los jugadores para nombrar a todos.
      const elegido = orden[Math.floor(vuelta / 2) % orden.length]
      this.decir('bingo-calma', { jugadorId: elegido.jugador.id, prioridad: 'baja' })
      return
    }
    const lider = vuelta % 4 === 2
    const aludido = lider ? primero : ultimo
    this.decir(lider ? 'bingo-va-ganando' : 'bingo-va-perdiendo', {
      jugadorId: aludido.jugador.id, prioridad: 'baja', datos: this.contexto(aludido),
    })
  }

  // Premios de broma para quienes no han ganado: como mucho uno por persona.
  premios() {
    const otros = [...this.jugadores.values()].filter(datos => datos.jugador.id !== this.ganador)
    const lista = []
    const premiados = new Set()
    const dar = (datos, tipo, etiqueta) => {
      premiados.add(datos)
      lista.push({ id: datos.jugador.id, nombre: datos.jugador.nombre, tipo, etiqueta })
    }
    const masFalsos = [...otros].sort((a, b) => b.cantosFalsos - a.cantosFalsos)[0]
    if (masFalsos?.cantosFalsos) dar(masFalsos, 'bingo-premio-falso', '¡Voz de ensayo!')
    const porLlevados = otros.filter(datos => !premiados.has(datos)).sort((a, b) => this.llevados(a) - this.llevados(b))
    const gafe = porLlevados[0]
    const mejor = porLlevados.at(-1)
    if (gafe) dar(gafe, 'bingo-premio-gafe', '¡Paciencia de campeón!')
    if (gafe && this.llevados(mejor) > this.llevados(gafe)) dar(mejor, 'bingo-premio-numeros', '¡Imán de bolas!')
    return lista
  }

  accion(accion, datos) {
    if (accion === ACCION.TERMINAR) return this.finalizar()
    if (accion !== ACCION.OPCIONES_APP || !datos || this.finalizada) return
    if (typeof datos.pausa === 'boolean' && datos.pausa !== this.pausa) {
      this.pausa = datos.pausa
      if (this.pausa) this.pausadoDesde = this.ctx.ahora()
      else {
        const demora = this.ctx.ahora() - this.pausadoDesde
        this.proxima += demora
        this.comentadoHasta += demora
        if (this.finSinCanto !== undefined) this.finSinCanto += demora
        if (this.terminarEn !== null) this.terminarEn += demora
      }
    }
    if (Object.hasOwn(INTERVALOS, datos.velocidad)) {
      this.velocidad = datos.velocidad
      this.proxima = (this.pausa ? this.pausadoDesde : this.ctx.ahora()) + INTERVALOS[this.velocidad]
    }
    this.ctx.actualizar()
  }

  onPlayerInput(id, input) {
    const datos = this.jugadores.get(id)
    if (!datos || this.pausa || this.finalizada || this.terminarEn !== null || input?.tipo !== INPUT.ELEGIR) return
    const valor = input.valor
    if (valor === 'auto') {
      datos.automatico = !datos.automatico
      if (datos.automatico) {
        for (const n of datos.carton.flat()) {
          if (this.salidos.includes(n)) datos.marcados.add(n)
        }
      }
    } else if (Number.isInteger(valor)) {
      if (!datos.carton.flat().includes(valor) || !this.salidos.includes(valor)) return
      if (datos.marcados.has(valor)) datos.marcados.delete(valor)
      else datos.marcados.add(valor)
    } else if (valor === 'linea' || valor === 'bingo') {
      if (this.salidos.length < datos.bloqueoHasta || (valor === 'linea' && datos.lineaCantada)) return
      const completa = fila => fila.filter(Number.isInteger).every(numero => datos.marcados.has(numero) && this.salidos.includes(numero))
      const valido = valor === 'linea' ? datos.carton.some(completa) : datos.carton.every(completa)
      if (!valido) {
        datos.cantosFalsos++
        datos.bloqueoHasta = this.salidos.length + 1
        if (!this.memoria.has('falsos:' + id)) this.memoria.set('falsos:' + id, new Set())
        const falsosHoy = this.memoria.get('falsos:' + id)
        falsosHoy.add(falsosHoy.size + 1)
        // `numero`: cuántas veces ha cantado en falso esta noche, para las frases con contador.
        const aviso = { jugadorId: id, datos: { numero: falsosHoy.size } }
        // Solo el primer cante falso de cada uno retiene el bombo: quien insiste no frena la partida.
        if (datos.cantosFalsos === 1) this.decir('bingo-falso', aviso)
        else this.ctx.presentador('bingo-falso', aviso)
      } else if (valor === 'linea') {
        datos.lineaCantada = true
        datos.aviso = '¡Línea conseguida!'
        this.ctx.sumarPuntos(id, 50, 'Línea')
        this.ctx.eventoHost('sonido', { nombre: 'fanfarria' })
        this.ctx.eventoHost('confeti', {})
        this.decir('linea', { jugadorId: id })
      } else {
        this.ctx.sumarPuntos(id, 100, 'Bingo')
        this.ganador = id
        // Los premios de broma se dicen en voz alta solo al acabar la última partida de la serie.
        const premios = this.ronda >= this.totalPartidas ? this.premios() : []
        this.terminarEn = this.ctx.ahora() + CELEBRACION + premios.length * PAUSA_PREMIO
        this.ctx.eventoHost('sonido', { nombre: 'fanfarria' })
        this.ctx.eventoHost('confeti', {})
        this.ctx.presentador('bingo', { jugadorId: id, prioridad: 'alta' })
        for (const premio of premios) this.ctx.presentador(premio.tipo, { datos: { nombre: premio.nombre } })
      }
    } else return
    this.ctx.actualizar()
  }

  turnoCpu(id) {
    const datos = this.jugadores.get(id)
    if (!datos?.jugador.cpu || this.pausa || this.ctx.ahora() < datos.cpuDesde || this.finalizada || this.terminarEn !== null || this.salidos.length < datos.bloqueoHasta) return null
    const completa = fila => fila.filter(Number.isInteger).every(n => datos.marcados.has(n))
    if (datos.carton.every(completa)) return { tipo: INPUT.ELEGIR, valor: 'bingo' }
    if (!datos.lineaCantada && datos.carton.some(completa)) return { tipo: INPUT.ELEGIR, valor: 'linea' }
    return null
  }

  finalizar() {
    if (this.finalizada) return
    this.finalizada = true
    this.ctx.terminar()
  }

  getHostState() {
    const jugadores = [...this.jugadores.values()].map(({ jugador, carton, marcados }) => ({
      id: jugador.id, nombre: jugador.nombre, avatar: jugador.avatar, color: jugador.color,
      carton: carton.map(fila => fila.map(n => marcados.has(n) ? n : null)), marcados: marcados.size,
    }))
    if (this.ganador) {
      const premios = this.premios()
      for (const j of jugadores) {
        if (j.id === this.ganador) j.premio = '¡Cartón de oro!'
        else j.premio = premios.find(premio => premio.id === j.id)?.etiqueta
      }
    }
    return { fase: FASE.JUGANDO, juego: { id: 'bingo', meta: this.ctx.meta, estado: {
      partida: this.ronda, totalPartidas: this.totalPartidas, bolas: this.bolas, salidos: [...this.salidos], ultima: this.salidos.at(-1) ?? null,
      jugadores, ganador: this.ganador ?? null, pausa: this.pausa, velocidad: this.velocidad, respiro: this.respiro,
    } } }
  }

  getPlayerState(id) {
    const datos = this.jugadores.get(id)
    const estado = { partida: this.ronda, totalPartidas: this.totalPartidas, pausa: this.pausa, velocidad: this.velocidad }
    if (!datos) return { fase: FASE.JUGANDO, estado, mando: { modo: MANDO.ESPERA, texto: 'Mira la tele' } }
    return { fase: FASE.JUGANDO, estado, mando: {
      modo: MANDO.CARTON, carton: datos.carton.map(fila => [...fila]), marcados: [...datos.marcados],
      salidos: [...this.salidos], automatico: datos.automatico, bloqueo: this.salidos.length < datos.bloqueoHasta,
      lineaCantada: datos.lineaCantada, aviso: datos.aviso, partida: this.ronda, totalPartidas: this.totalPartidas,
      ganador: this.ganador, pausa: this.pausa, velocidad: this.velocidad,
    } }
  }
}
