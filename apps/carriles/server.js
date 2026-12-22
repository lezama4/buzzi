import JuegoBase from '../../core/compartido/JuegoBase.js'
import { FASE, INPUT, MANDO } from '../../core/compartido/eventos.js'
import { MotorCarrera } from '../carreras/motor.js'

const META = 600
const VELOCIDAD = 12
const DISTANCIA_IMPULSO = 40
const LIMITE_MONEDAS_MS = 75000
const ESPERA_META_MS = 15000
const TIPOS = ['valla', 'barrera', 'tren', 'tunel']
// Cubre la velocidad máxima con impulso y dos separaciones de objetos.
const LONGITUD_MONEDAS = Math.ceil(VELOCIDAD * 108 * LIMITE_MONEDAS_MS / 100000) + 68

export function generarPista(azar, meta = META) {
  const obstaculos = []
  const monedas = []
  for (let distancia = 38; distancia < meta - 18; distancia += 34) {
    const carril = Math.floor(azar() * 3)
    const tipo = TIPOS[Math.floor(azar() * TIPOS.length)]
    const ladoSeguro = (carril + 1 + Math.floor(azar() * 2)) % 3
    obstaculos.push({ distancia, carril, tipo })
    monedas.push({ distancia: distancia + 10, carril: ladoSeguro })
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
    }))
    this.primeraMeta = null
    this.finalizada = false
    this.motor = new MotorCarrera({ inicio: this.inicio, paso: (dt, tiempo) => this.paso(dt, tiempo) })
    this.ctx.actualizar()
  }

  paso(dt, tiempo) {
    if (this.finalizada) return
    const primero = Math.max(0, ...this.corredores.map(corredor => corredor.distancia))
    for (const corredor of this.corredores) {
      if (corredor.llegada !== null) continue
      if (corredor.jugador.control === 'sencillo' && corredor.saltoHasta <= tiempo) {
        const valla = this.pista.obstaculos.find(objeto => objeto.tipo === 'valla' && objeto.carril === corredor.carril &&
          objeto.distancia > corredor.distancia && objeto.distancia - corredor.distancia <= 9)
        if (valla) corredor.saltoHasta = tiempo + 1000
      }
      const anterior = corredor.distancia
      const impulso = primero - anterior > DISTANCIA_IMPULSO ? 1.08 : 1
      const velocidad = corredor.penalizacion > 0 ? VELOCIDAD * 0.3 : VELOCIDAD * impulso
      corredor.penalizacion = Math.max(0, corredor.penalizacion - dt)
      corredor.distancia = Math.min(this.pista.meta, anterior + velocidad * dt)
      for (let i = 0; i < this.pista.obstaculos.length; i++) {
        const objeto = this.pista.obstaculos[i]
        if (objeto.carril !== corredor.carril || objeto.distancia <= anterior || objeto.distancia > corredor.distancia || corredor.objetos.has(`o${i}`)) continue
        corredor.objetos.add(`o${i}`)
        if (objeto.tipo === 'valla' && corredor.saltoHasta > tiempo) continue
        corredor.penalizacion = 1.4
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
    }
  }

  turnoCpu(id, dificultad) {
    const corredor = this.corredores.find(entrada => entrada.jugador.id === id && entrada.jugador.cpu)
    if (!corredor || this.finalizada || corredor.llegada !== null) return null
    const alcance = dificultad === 'dificil' ? 30 : dificultad === 'facil' ? 12 : 22
    const obstaculo = this.pista.obstaculos.find(objeto => objeto.carril === corredor.carril &&
      objeto.distancia > corredor.distancia && objeto.distancia - corredor.distancia <= alcance)
    if (!obstaculo) {
      if (this.modo !== 'monedas') return null
      const { carril, distancia } = corredor
      // La velocidad mínima permite comprobar el cierre sin consultar penalizaciones.
      const tiempoRestante = Math.max(0, LIMITE_MONEDAS_MS - this.motor.transcurrido)
      const alcanceMonedas = Math.min(alcance, VELOCIDAD * 0.3 * tiempoRestante / 1000)
      // Cubre los 180 ms sin poder girar de nuevo, más un paso del motor.
      const hastaPoderGirar = distancia + VELOCIDAD * 1.08 * (180 + this.motor.pasoMs) / 1000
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
    const disponibles = [corredor.carril - 1, corredor.carril + 1].filter(carril => carril >= 0 && carril <= 2)
    const seguro = disponibles.find(carril => !this.pista.obstaculos.some(objeto => objeto.carril === carril &&
      Math.abs(objeto.distancia - obstaculo.distancia) < 14))
    if (seguro === undefined) return null
    return { tipo: INPUT.MOVER, x: Math.sign(seguro - corredor.carril), y: 0 }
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

  getHostState() {
    return { fase: FASE.JUGANDO, juego: { id: 'carriles', meta: this.ctx.meta, estado: {
      fase: this.fase, modo: this.modo, pista: this.pista, transcurrido: this.motor.transcurrido,
      ...(this.modo === 'monedas' ? { duracionMs: LIMITE_MONEDAS_MS } : {}),
      corredores: this.corredores.map(({ jugador, carril, distancia, monedas, choques, saltoHasta, llegada }, plaza) => ({
        id: jugador.id, plaza, cpu: Boolean(jugador.cpu), nombre: jugador.nombre, avatar: jugador.avatar, color: jugador.color,
        carril, distancia, monedas, choques, saltando: saltoHasta > this.motor.transcurrido, llegada,
      })),
    } } }
  }

  getPlayerState(id) {
    const corredor = this.corredores.find(entrada => entrada.jugador.id === id)
    if (!corredor) return { fase: FASE.JUGANDO, mando: { modo: MANDO.ESPERA, texto: 'Mira la carrera en la tele' } }
    // Cada mando recibe la misma carrera pública que la TV.
    const carrera = this.getHostState().juego.estado
    return { fase: FASE.JUGANDO, estado: { carrera }, mando: { modo: MANDO.CRUCETA, carril: corredor.carril, monedas: corredor.monedas,
      distancia: corredor.distancia, control: corredor.jugador.control, hecho: corredor.llegada !== null } }
  }
}
