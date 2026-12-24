import JuegoBase from '../../core/compartido/JuegoBase.js'
import { FASE, INPUT, MANDO } from '../../core/compartido/eventos.js'
import { MotorCarrera } from '../carreras/motor.js'

const META = 1500
// Cada 300 m sube un nivel: se corre más deprisa, las filas llegan antes y dejan menos huecos.
const TRAMO_NIVEL = 300
const NIVELES = [
  { velocidad: 12, separacion: 34, segundo: 0, vallas: 0 },
  { velocidad: 13, separacion: 32, segundo: 0.35, vallas: 0 },
  { velocidad: 14.2, separacion: 30, segundo: 0.6, vallas: 0.12 },
  { velocidad: 15.5, separacion: 29, segundo: 0.8, vallas: 0.16 },
  { velocidad: 17, separacion: 28, segundo: 1, vallas: 0.2 },
]
// Quien se queda atrás recupera un poco: así los corredores se vuelven a juntar y se pueden empujar.
const DISTANCIA_IMPULSO = 15
const LIMITE_MONEDAS_MS = 110000
const ESPERA_META_MS = 15000
const TIPOS = ['valla', 'barrera', 'tren', 'tunel']
// En 110 s, sin chocar nunca, se recorren unos 1560 m: la pista no se acaba antes que el tiempo.
const LONGITUD_MONEDAS = 1700
// Empujón: frena un momento a un rival que esté al lado. Quien lo recibe queda a salvo unos segundos
// para que no le empujen todos seguidos.
const ALCANCE_EMPUJON = 8
const ESPERA_EMPUJON_MS = 6000
const PROTECCION_MS = 4000
const EMPUJADO_S = 1.2
const CHOQUE_S = 1.4
const ESPERA_CPU = { facil: 20000, normal: 12000, dificil: 8000 }

export function nivelEn(distancia) {
  return Math.min(NIVELES.length, 1 + Math.floor(distancia / TRAMO_NIVEL))
}

export function generarPista(azar, meta = META) {
  const obstaculos = []
  const monedas = []
  const sortearTipo = () => TIPOS[Math.floor(azar() * TIPOS.length)]
  for (let distancia = 38; distancia < meta - 18;) {
    const { separacion, segundo, vallas } = NIVELES[nivelEn(distancia) - 1]
    const seguro = Math.floor(azar() * 3)
    const lado = 1 + Math.floor(azar() * 2)
    if (azar() < vallas) {
      // Fila entera de vallas: no hay hueco, solo se pasa saltando.
      for (let carril = 0; carril < 3; carril++) obstaculos.push({ distancia, carril, tipo: 'valla' })
    } else {
      obstaculos.push({ distancia, carril: (seguro + lado) % 3, tipo: sortearTipo() })
      if (azar() < segundo) obstaculos.push({ distancia, carril: (seguro + 3 - lado) % 3, tipo: sortearTipo() })
    }
    monedas.push({ distancia: distancia + 10, carril: seguro })
    distancia += separacion
  }
  return { meta, obstaculos, monedas }
}

export default class Carriles extends JuegoBase {
  init() {
    this.inicio = this.ctx.ahora()
    this.fase = 'corriendo'
    this.modo = this.ctx.opciones.modoCarrera === 'monedas' ? 'monedas' : 'meta'
    const crear = () => generarPista(this.ctx.aleatorio, this.modo === 'monedas' ? LONGITUD_MONEDAS : META)
    this.pista = this.ctx.recorrido?.(crear) ?? crear()
    this.corredores = this.ctx.jugadores().map((jugador, indice) => ({
      jugador, carril: indice % 3, distancia: 0, monedas: 0, choques: 0, penalizacion: 0,
      saltoHasta: 0, llegada: null, objetos: new Set(), ultimoMovimiento: -Infinity,
      empujonListo: 0, ultimoEmpujon: 0, protegidoHasta: 0, empujadoHasta: 0, empujadoPor: null,
    }))
    this.primeraMeta = null
    this.finalizada = false
    this.motor = new MotorCarrera({ inicio: this.inicio, paso: (dt, tiempo) => this.paso(dt, tiempo) })
    this.ctx.actualizar()
  }

  // El nivel lo marca quien va primero: todos corren a la misma velocidad y nadie se queda descolgado.
  nivel() {
    return nivelEn(Math.max(0, ...this.corredores.map(corredor => corredor.distancia)))
  }

  velocidad() {
    return NIVELES[this.nivel() - 1].velocidad
  }

  // El rival más cercano que se puede empujar: en tu carril o en el de al lado, y casi a tu altura.
  rivalCerca(corredor) {
    const tiempo = this.motor.transcurrido
    const cerca = otro => Math.abs(otro.distancia - corredor.distancia)
    return this.corredores
      .filter(otro => otro !== corredor && otro.llegada === null && otro.protegidoHasta <= tiempo &&
        Math.abs(otro.carril - corredor.carril) <= 1 && cerca(otro) <= ALCANCE_EMPUJON)
      .sort((a, b) => cerca(a) - cerca(b))[0] ?? null
  }

  empujar(corredor) {
    const tiempo = this.motor.transcurrido
    if (corredor.empujonListo > tiempo) return
    const rival = this.rivalCerca(corredor)
    if (!rival) return
    corredor.empujonListo = tiempo + ESPERA_EMPUJON_MS
    corredor.ultimoEmpujon = tiempo
    const segundos = rival.jugador.asistido ? 0.7 : EMPUJADO_S
    rival.penalizacion = Math.max(rival.penalizacion, segundos)
    rival.protegidoHasta = tiempo + PROTECCION_MS
    rival.empujadoHasta = tiempo + 1500
    rival.empujadoPor = corredor.jugador.id
    this.ctx.actualizar()
  }

  paso(dt, tiempo) {
    if (this.finalizada) return
    const primero = Math.max(0, ...this.corredores.map(corredor => corredor.distancia))
    const base = this.velocidad()
    for (const corredor of this.corredores) {
      if (corredor.llegada !== null) continue
      if (corredor.jugador.control === 'sencillo' && corredor.saltoHasta <= tiempo) {
        const valla = this.pista.obstaculos.find(objeto => objeto.tipo === 'valla' && objeto.carril === corredor.carril &&
          objeto.distancia > corredor.distancia && objeto.distancia - corredor.distancia <= 9)
        if (valla) corredor.saltoHasta = tiempo + 1000
      }
      const anterior = corredor.distancia
      const impulso = primero - anterior > DISTANCIA_IMPULSO ? 1.08 : 1
      const velocidad = corredor.penalizacion > 0 ? base * 0.3 : base * impulso
      corredor.penalizacion = Math.max(0, corredor.penalizacion - dt)
      corredor.distancia = Math.min(this.pista.meta, anterior + velocidad * dt)
      for (let i = 0; i < this.pista.obstaculos.length; i++) {
        const objeto = this.pista.obstaculos[i]
        if (objeto.carril !== corredor.carril || objeto.distancia <= anterior || objeto.distancia > corredor.distancia || corredor.objetos.has(`o${i}`)) continue
        corredor.objetos.add(`o${i}`)
        if (objeto.tipo === 'valla' && corredor.saltoHasta > tiempo) continue
        corredor.penalizacion = corredor.jugador.asistido ? 0.9 : CHOQUE_S
        corredor.choques++
        corredor.monedas = Math.max(0, corredor.monedas - 1)
        this.ctx.presentador?.('fallo-tonto', { jugadorId: corredor.jugador.id })
      }
      for (let i = 0; i < this.pista.monedas.length; i++) {
        const moneda = this.pista.monedas[i]
        if (moneda.carril !== corredor.carril || moneda.distancia <= anterior || moneda.distancia > corredor.distancia || corredor.objetos.has(`m${i}`)) continue
        corredor.objetos.add(`m${i}`)
        corredor.monedas++
      }
      if (corredor.distancia >= this.pista.meta) {
        corredor.llegada = tiempo
        if (this.primeraMeta === null) this.primeraMeta = tiempo
      }
    }
    if ((this.modo === 'monedas' && tiempo >= LIMITE_MONEDAS_MS) ||
        (this.modo === 'meta' && this.primeraMeta !== null &&
          (this.corredores.every(corredor => corredor.llegada !== null) || tiempo - this.primeraMeta >= ESPERA_META_MS))) this.finalizar()
  }

  tick(ahora) {
    if (this.finalizada) return
    const pasos = this.motor.avanzar(ahora)
    if (pasos && !this.finalizada) this.ctx.actualizar()
  }

  onPlayerInput(id, input, t) {
    const corredor = this.corredores.find(entrada => entrada.jugador.id === id)
    if (!corredor || this.finalizada || corredor.llegada !== null || !Number.isFinite(t) ||
        !this.ctx.jugadores().some(jugador => jugador.id === id && (jugador.conectado || jugador.cpu))) return
    if (input?.tipo === INPUT.MOVER && Number.isFinite(input.x) && Math.abs(input.x) >= 0.5) {
      if (t - corredor.ultimoMovimiento < 180) return
      corredor.ultimoMovimiento = t
      corredor.carril = Math.max(0, Math.min(2, corredor.carril + Math.sign(input.x)))
      this.ctx.actualizar()
    } else if (input?.tipo === INPUT.SALTAR && corredor.jugador.control !== 'sencillo') {
      if (corredor.saltoHasta > this.motor.transcurrido) return
      corredor.saltoHasta = this.motor.transcurrido + 1000
      this.ctx.actualizar()
    } else if (input?.tipo === INPUT.SABOTAJE && input.valor === 'empujar') {
      this.empujar(corredor)
    }
  }

  turnoCpu(id, dificultad) {
    const corredor = this.corredores.find(entrada => entrada.jugador.id === id && entrada.jugador.cpu)
    if (!corredor || this.finalizada || corredor.llegada !== null) return null
    return this.correrCpu(corredor, dificultad) ?? this.empujarCpu(corredor, dificultad)
  }

  // La CPU solo empuja cuando no tiene nada que esquivar, y mucho menos a menudo que una persona.
  empujarCpu(corredor, dificultad) {
    const espera = ESPERA_CPU[dificultad] ?? ESPERA_CPU.normal
    if (this.motor.transcurrido - corredor.ultimoEmpujon < espera || !this.rivalCerca(corredor)) return null
    return { tipo: INPUT.SABOTAJE, valor: 'empujar' }
  }

  correrCpu(corredor, dificultad) {
    const velocidad = this.velocidad()
    const alcance = dificultad === 'dificil' ? 30 : dificultad === 'facil' ? 12 : 22
    const obstaculo = this.pista.obstaculos.find(objeto => objeto.carril === corredor.carril &&
      objeto.distancia > corredor.distancia && objeto.distancia - corredor.distancia <= alcance)
    if (!obstaculo) {
      if (this.modo !== 'monedas') return null
      const { carril, distancia } = corredor
      // La velocidad mínima permite comprobar el cierre sin consultar penalizaciones.
      const tiempoRestante = Math.max(0, LIMITE_MONEDAS_MS - this.motor.transcurrido)
      const alcanceMonedas = Math.min(alcance, velocidad * 0.3 * tiempoRestante / 1000)
      // Cubre los 180 ms sin poder girar de nuevo, más un paso del motor.
      const hastaPoderGirar = distancia + velocidad * 1.08 * (180 + this.motor.pasoMs) / 1000
      let cercana
      for (const moneda of this.pista.monedas) {
        if (moneda.distancia <= distancia || moneda.distancia - distancia > alcanceMonedas ||
            Math.abs(moneda.carril - carril) > 1 || moneda.distancia > (cercana?.distancia ?? Infinity)) continue
        if (moneda.carril !== carril) {
          if (moneda.distancia === cercana?.distancia) continue
          const finTramo = Math.max(moneda.distancia, hastaPoderGirar)
          if (this.pista.obstaculos.some(objeto => objeto.carril === moneda.carril &&
              objeto.distancia > distancia && objeto.distancia <= finTramo)) continue
          // Compartir carril no causa choque: solo evita desviar a la CPU hacia un tramo ocupado.
          if (this.corredores.some(otro => otro.carril === moneda.carril &&
              otro.distancia >= distancia && otro.distancia <= moneda.distancia)) continue
        }
        cercana = moneda
      }
      if (!cercana || cercana.carril === carril) return null
      return { tipo: INPUT.MOVER, x: Math.sign(cercana.carril - carril), y: 0 }
    }
    if (obstaculo.tipo === 'valla' && corredor.saltoHasta <= this.motor.transcurrido && obstaculo.distancia - corredor.distancia <= 9) {
      return { tipo: INPUT.SALTAR }
    }
    // El hueco puede estar dos carriles más allá: se va hacia él de uno en uno, sin meterse en otro obstáculo.
    const seguro = [0, 1, 2].filter(carril => carril !== corredor.carril &&
      !this.pista.obstaculos.some(objeto => objeto.carril === carril && Math.abs(objeto.distancia - obstaculo.distancia) < 14))
      .sort((a, b) => Math.abs(a - corredor.carril) - Math.abs(b - corredor.carril))[0]
    if (seguro === undefined) return null
    const x = Math.sign(seguro - corredor.carril)
    const estorba = this.pista.obstaculos.some(objeto => objeto.carril === corredor.carril + x &&
      objeto.distancia > corredor.distancia && objeto.distancia - corredor.distancia < 4)
    return estorba ? null : { tipo: INPUT.MOVER, x, y: 0 }
  }

  resultados() {
    const orden = [...this.corredores].sort((a, b) => this.modo === 'monedas'
      ? b.monedas - a.monedas || b.distancia - a.distancia
      : (a.llegada ?? Infinity) - (b.llegada ?? Infinity) || b.distancia - a.distancia || b.monedas - a.monedas)
    let puesto = 0
    return orden.map((corredor, indice) => {
      const anterior = orden[indice - 1]
      const empatado = anterior && (this.modo === 'monedas'
        ? anterior.monedas === corredor.monedas && anterior.distancia === corredor.distancia
        : anterior.llegada === corredor.llegada && anterior.distancia === corredor.distancia && anterior.monedas === corredor.monedas)
      if (!empatado) puesto = indice + 1
      return { jugadorId: corredor.jugador.id, puesto, puntos: Math.max(20, 120 - puesto * 20),
        monedas: corredor.monedas, distancia: corredor.distancia }
    })
  }

  finalizar() {
    if (this.finalizada) return
    this.finalizada = true
    this.fase = 'resultado'
    const resultados = this.resultados()
    for (const resultado of resultados) this.ctx.sumarPuntos(resultado.jugadorId, resultado.puntos, 'Carrera terminada')
    this.ctx.terminar(resultados)
  }

  nombreEmpujon({ empujadoHasta, empujadoPor }) {
    if (empujadoHasta <= this.motor.transcurrido) return null
    return this.corredores.find(({ jugador }) => jugador.id === empujadoPor)?.jugador.nombre ?? 'Un rival'
  }

  getHostState() {
    return { fase: FASE.JUGANDO, juego: { id: 'carriles', meta: this.ctx.meta, estado: {
      fase: this.fase, modo: this.modo, pista: this.pista, transcurrido: this.motor.transcurrido,
      nivel: this.nivel(), niveles: NIVELES.length,
      ...(this.modo === 'monedas' ? { duracionMs: LIMITE_MONEDAS_MS } : {}),
      corredores: this.corredores.map(({ jugador, carril, distancia, monedas, choques, saltoHasta, llegada, ...corredor }, plaza) => ({
        id: jugador.id, plaza, cpu: Boolean(jugador.cpu), nombre: jugador.nombre, avatar: jugador.avatar, color: jugador.color,
        carril, distancia, monedas, choques, saltando: saltoHasta > this.motor.transcurrido, llegada,
        empujadoPor: this.nombreEmpujon(corredor),
        empujando: corredor.ultimoEmpujon > 0 && this.motor.transcurrido - corredor.ultimoEmpujon < 500,
      })),
    } } }
  }

  getPlayerState(id) {
    const corredor = this.corredores.find(entrada => entrada.jugador.id === id)
    if (!corredor) return { fase: FASE.JUGANDO, mando: { modo: MANDO.ESPERA, texto: 'Mira la carrera en la tele' } }
    // Cada mando recibe la misma carrera pública que la TV.
    const carrera = this.getHostState().juego.estado
    return { fase: FASE.JUGANDO, estado: { carrera }, mando: { modo: MANDO.CRUCETA, carril: corredor.carril, monedas: corredor.monedas,
      distancia: corredor.distancia, control: corredor.jugador.control, hecho: corredor.llegada !== null,
      empujon: { rival: this.rivalCerca(corredor)?.jugador.nombre ?? null,
        espera: Math.ceil(Math.max(0, corredor.empujonListo - this.motor.transcurrido) / 1000) },
      empujadoPor: this.nombreEmpujon(corredor) } }
  }
}
