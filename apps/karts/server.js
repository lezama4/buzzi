import { MotorCarrera } from '../carreras/motor.js'
import JuegoBase from '../../core/compartido/JuegoBase.js'
import { ACCION, FASE, INPUT, MANDO } from '../../core/compartido/eventos.js'
import { generarCircuito } from './circuito.js'

const ID = 'karts'
const VUELTAS = 3
const SALIDA_MS = 3000
const GRACIA_MS = 18000
const LIMITE_MS = 120000
const META_MS = 4000
const BASE = 64
const OBJETOS = ['turbo', 'escudo', 'platano', 'nieve']
const PUNTOS = [100, 70, 50, 30, 20]
const ACCIONES = new Set(['izquierda', 'derecha', 'objeto'])
const COLORES = ['#7addff', '#ffbc6e', '#e88fff', '#9cfa92', '#fff070']
const VELOCIDAD_CPU = { facil: .93, normal: .99, dificil: 1.035 }

const acotar = (n, min, max) => Math.max(min, Math.min(max, n))
const modulo = (n, largo) => (n % largo + largo) % largo
const num = (n, decimales = 100) => Math.round(n * decimales) / decimales
const opcion = (valor, etiqueta) => ({ valor, etiqueta })

export default class Karts extends JuegoBase {
  init() {
    const jugadores = this.ctx.jugadores()
    if (jugadores.length < 1 || jugadores.length > 2) throw new RangeError('Karts admite uno o dos participantes.')
    const crear = () => generarCircuito(this.ctx.aleatorio)
    this.circuito = this.ctx.recorrido?.(crear) ?? crear()
    this.largo = this.circuito.longitud
    this.inicio = this.ctx.ahora()
    this.etapa = 'salida'
    this.fase = FASE.JUGANDO
    this.tiempo = 0
    this.ultimoPublicado = 0
    this.primeraMeta = null
    this.metaHasta = null
    this.terminado = false
    this.peligros = []
    this.tabla = []
    this.karts = jugadores.map((jugador, indice) => {
      const carril = [0, -1, 1, -.5, .5][indice]
      return {
        id: jugador.id, nombre: jugador.nombre, avatar: jugador.avatar, color: jugador.color ?? COLORES[indice],
        cpu: Boolean(jugador.cpu), control: jugador.control, dificultad: jugador.dificultad,
        distancia: 0, antes: 0, velocidad: 0, lateral: carril, objetivo: Math.round(carril),
        objeto: null, aireHasta: 0, turboHasta: 0, frenoHasta: 0, escudoHasta: 0,
        llegada: null, ultimaOrden: this.inicio, siguienteGiro: 0, siguienteObjeto: 0,
      }
    })
    this.porId = new Map(this.karts.map(kart => [kart.id, kart]))
    this.motor = new MotorCarrera({ inicio: this.inicio, frecuencia: 30, paso: (dt, t) => this.paso(dt, t) })
    this.ctx.actualizar()
  }

  tick(ahora) {
    if (this.terminado) return
    this.motor.avanzar(ahora)
    if (!this.terminado && this.tiempo > this.ultimoPublicado) {
      this.ultimoPublicado = this.tiempo
      this.ctx.actualizar()
    }
  }

  paso(dt, t) {
    if (this.terminado) return
    this.tiempo = t
    if (this.etapa === 'salida' && t + 1e-6 < SALIDA_MS) return
    if (this.etapa === 'salida') this.etapa = 'carrera'
    if (this.etapa === 'meta') {
      if (t >= this.metaHasta) this.finalizar()
      return
    }
    const lider = Math.max(0, ...this.karts.map(({ distancia }) => distancia))
    const conectados = new Set(this.ctx.jugadores().filter(({ conectado }) => conectado).map(({ id }) => id))
    for (const kart of this.karts) {
      if (kart.llegada === null) this.mover(kart, dt, t, lider, conectados.has(kart.id))
    }
    this.resolverPeligros(dt, t)
    if (this.karts.every(({ llegada }) => llegada !== null) || t >= LIMITE_MS ||
        (this.primeraMeta !== null && t >= this.primeraMeta + GRACIA_MS)) this.mostrarMeta(t)
  }

  mover(kart, dt, t, lider, conectado) {
    const local = modulo(kart.distancia, this.largo)
    const tramo = this.circuito.tramos.find(({ inicio, largo }) => local < inicio + largo) ?? this.circuito.tramos[0]
    const interior = acotar(-tramo.curva * 1.8, -.9, .9)
    const asistido = kart.cpu || kart.control === 'sencillo' || !conectado
    let objetivo = kart.objetivo
    if (asistido) {
      objetivo = interior * .75
      const caja = !kart.objeto && this.circuito.elementos.find(elemento =>
        elemento.tipo === 'caja' && modulo(elemento.distancia - local, this.largo) < 48)
      if (caja) objetivo = caja.lateral * .9
    }
    kart.lateral += acotar(objetivo - kart.lateral, -2.7 * dt, 2.7 * dt)
    const velocidad = BASE * (kart.cpu ? VELOCIDAD_CPU[kart.dificultad] ?? VELOCIDAD_CPU.normal : 1)
    const correccion = 1 - acotar(Math.abs(kart.lateral - interior) * Math.abs(tramo.curva) * .19, 0, .24)
    const alcance = 1 + acotar((lider - kart.distancia - 30) / 1700, 0, .075)
    const efecto = t < kart.frenoHasta ? .55 : t < kart.turboHasta ? 1.40 : 1
    kart.velocidad += acotar(velocidad * correccion * alcance * efecto - kart.velocidad, -115 * dt, 52 * dt)
    kart.antes = kart.distancia
    const avance = kart.velocidad * dt
    kart.distancia = Math.min(kart.antes + avance, this.largo * VUELTAS)
    this.pasarElementos(kart, local, avance, t)
    if (kart.distancia >= this.largo * VUELTAS) {
      const fraccion = (kart.distancia - kart.antes) / avance
      kart.llegada = Math.round(t - (1 - fraccion) * dt * 1000)
      if (this.primeraMeta === null || kart.llegada < this.primeraMeta) this.primeraMeta = kart.llegada
      kart.velocidad = 0
    }
  }

  pasarElementos(kart, local, avance, t) {
    for (const elemento of this.circuito.elementos) {
      const falta = modulo(elemento.distancia - local, this.largo)
      if (falta === 0 || falta > avance || Math.abs(kart.lateral - elemento.lateral) > .58) continue
      if (elemento.tipo === 'caja' && !kart.objeto) {
        kart.objeto = OBJETOS[Math.floor(this.ctx.aleatorio() * OBJETOS.length)]
      } else if (elemento.tipo === 'rampa') kart.aireHasta = t + 650
      else if (elemento.tipo === 'charco') this.frenar(kart, t, 950)
    }
  }

  frenar(kart, t, duracion) {
    if (t < kart.aireHasta) return
    if (t < kart.escudoHasta) kart.escudoHasta = 0
    else {
      kart.frenoHasta = Math.max(kart.frenoHasta, t + duracion)
      this.ctx.presentador?.('fallo-tonto', { jugadorId: kart.id })
    }
  }

  usarObjeto(kart, t) {
    const tipo = kart.objeto
    if (!tipo) return
    kart.objeto = null
    if (tipo === 'turbo') kart.turboHasta = t + 1800
    else if (tipo === 'escudo') kart.escudoHasta = t + 8000
    else {
      const nieve = tipo === 'nieve'
      this.peligros.push({
        tipo, autor: kart.id, distancia: modulo(kart.distancia + (nieve ? 9 : -14), this.largo),
        lateral: kart.lateral, velocidad: nieve ? 138 : 0, vence: t + (nieve ? 2200 : 6500),
      })
    }
  }

  resolverPeligros(dt, t) {
    this.peligros = this.peligros.filter(peligro => {
      if (t >= peligro.vence) return false
      const anterior = peligro.distancia
      peligro.distancia = modulo(anterior + peligro.velocidad * dt, this.largo)
      const distancia = (a, b) => modulo(a - b + this.largo / 2, this.largo) - this.largo / 2
      const victima = this.karts.find(kart => {
        if (kart.llegada !== null || kart.id === peligro.autor || t < kart.aireHasta ||
            Math.abs(kart.lateral - peligro.lateral) > .5) return false
        const antes = distancia(anterior, kart.antes)
        const ahora = distancia(peligro.distancia, kart.distancia)
        return Math.abs(ahora) <= 8 || (antes * ahora < 0 && Math.abs(antes) < 20)
      })
      if (!victima) return true
      this.frenar(victima, t, 1450)
      return false
    })
  }

  onPlayerInput(id, input, t) {
    const kart = this.porId.get(id)
    if (this.terminado || !kart || input?.tipo !== INPUT.VOTO || !ACCIONES.has(input.valor) ||
        !Number.isFinite(t) || t < kart.ultimaOrden || t > this.ctx.ahora() ||
        !this.ctx.jugadores().some(jugador => jugador.id === id && jugador.conectado)) return
    kart.ultimaOrden = t
    // Aplica las órdenes al paso que toca, sin publicar por cada pulsación.
    this.motor.avanzar(t)
    if (this.etapa !== 'carrera' || kart.llegada !== null) return
    if (input.valor === 'objeto') this.usarObjeto(kart, this.tiempo)
    else if (!kart.cpu && kart.control !== 'sencillo' && t >= kart.siguienteGiro) {
      kart.siguienteGiro = t + 110
      kart.objetivo = acotar(kart.objetivo + (input.valor === 'izquierda' ? 1 : -1), -1, 1)
    }
  }

  turnoCpu(id, dificultad) {
    const kart = this.porId.get(id)
    if (this.etapa !== 'carrera' || !kart?.cpu || kart.llegada !== null || !kart.objeto) return null
    if (!kart.siguienteObjeto) {
      const espera = dificultad === 'dificil' ? 700 : dificultad === 'facil' ? 2200 : 1300
      kart.siguienteObjeto = this.tiempo + espera
    }
    if (this.tiempo < kart.siguienteObjeto) return null
    kart.siguienteObjeto = 0
    return { tipo: INPUT.VOTO, valor: 'objeto' }
  }

  orden() {
    return [...this.karts].sort((a, b) =>
      (a.llegada ?? Infinity) - (b.llegada ?? Infinity) || b.distancia - a.distancia)
  }

  resultados() {
    let puesto = 0
    const orden = this.orden()
    return orden.map((kart, indice) => {
      const anterior = orden[indice - 1]
      if (!anterior || kart.llegada !== anterior.llegada || kart.distancia !== anterior.distancia) puesto = indice + 1
      return { jugadorId: kart.id, puesto, puntos: PUNTOS[puesto - 1] ?? 0 }
    })
  }

  mostrarMeta(t) {
    this.etapa = 'meta'
    this.metaHasta = t + META_MS
    this.tabla = this.resultados()
    for (const { jugadorId, puntos } of this.tabla) this.ctx.sumarPuntos(jugadorId, puntos, 'Posición en Karts')
  }

  finalizar() {
    if (this.terminado) return
    this.terminado = true
    this.ctx.terminar(this.tabla)
  }

  accion(accion) {
    if (accion !== ACCION.TERMINAR || this.terminado) return
    if (this.etapa !== 'meta') {
      this.tabla = this.resultados().map(entrada => ({ ...entrada, puntos: 0 }))
    }
    this.finalizar()
  }

  getHostState(efectosTv = true) {
    return { fase: this.fase, juego: { id: ID, meta: this.ctx.meta, numero: 1, total: 1, estado: {
      etapa: this.etapa, circuito: this.circuito, vueltas: VUELTAS,
      cronometro: Math.max(0, Math.round(this.tiempo - SALIDA_MS)),
      salida: Math.max(0, Math.ceil((SALIDA_MS - this.tiempo - 1e-6) / 1000)),
      clasificacion: this.orden().map(kart => ({
        id: kart.id, plaza: this.karts.indexOf(kart), cpu: kart.cpu, nombre: kart.nombre, avatar: kart.avatar, color: kart.color,
        distancia: num(kart.distancia), lateral: num(kart.lateral), llegada: kart.llegada,
        ...(efectosTv && this.tiempo < kart.turboHasta ? { turbo: true } : {}),
        aire: this.tiempo < kart.aireHasta, escudo: this.tiempo < kart.escudoHasta,
        vuelta: Math.min(VUELTAS, 1 + Math.floor(kart.distancia / this.largo)),
      })),
      peligros: this.peligros.map(({ tipo, distancia, lateral }) => ({ tipo, distancia: num(distancia), lateral: num(lateral) })),
      resultados: this.tabla.map(entrada => ({ ...entrada })),
    } } }
  }

  getPlayerState(id) {
    const kart = this.porId.get(id)
    if (!kart) return { mando: { modo: MANDO.ESPERA, texto: 'Mira la carrera en la tele.' } }
    const vuelta = Math.min(VUELTAS, 1 + Math.floor(kart.distancia / this.largo))
    const sencillo = kart.control === 'sencillo'
    // El efecto decorativo del turbo solo viaja a la TV; el mando conserva su carga.
    const carrera = this.getHostState(false).juego.estado
    const estado = { vuelta, vueltas: VUELTAS, sencillo, objeto: kart.objeto, etapa: this.etapa, objetivo: kart.objetivo, carrera }
    if (this.etapa !== 'carrera' || kart.llegada !== null) {
      return { estado, mando: {
        modo: MANDO.ESPERA, texto: this.etapa === 'salida' ? '¡Prepara el volante!' : 'Mira la clasificación en la tele.',
      } }
    }
    const opciones = sencillo ? [] : [opcion('izquierda', 'Gira a la izquierda'), opcion('derecha', 'Gira a la derecha')]
    if (kart.objeto) opciones.push(opcion('objeto', 'Usar objeto'))
    return { estado, mando: {
      modo: MANDO.VOTAR, titulo: 'Vuelta ' + vuelta + ' / ' + VUELTAS, opciones,
      texto: sencillo ? 'Tu kart sigue la trazada. Usa el objeto cuando quieras.' : 'Tu kart acelera solo. Tú eliges la trazada.',
    } }
  }
}
