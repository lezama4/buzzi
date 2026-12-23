import JuegoBase from '../../core/compartido/JuegoBase.js'
import { FASE, INPUT, MANDO } from '../../core/compartido/eventos.js'
import { MotorCarrera } from '../carreras/motor.js'

const ETAPAS = ['carrera', 'supervivencia', 'equipos', 'final']
const TIPOS = ['rodillo', 'martillo', 'puerta', 'rampa', 'cinta', 'giratoria', 'tobogan']
const VELOCIDAD = 10
const META = 180
const ESPERA_FANTASMA_MS = 6000
const PAUSA_RONDA_MS = 3000
const TIEMPO_SALTO_MS = 1000
const CICLO_PLATAFORMA_MS = 5000
const AVISO_PLATAFORMA_MS = 1200
const CAIDA_PLATAFORMA_MS = 3000
const AVISO_TRAMPA_MS = 2500

export function generarCircuito(azar) {
  return { rondas: ETAPAS.map((tipo, ronda) => {
    const obstaculos = []
    const plataformas = []
    for (let distancia = 25; distancia < META - 15; distancia += 25) {
      if (tipo === 'supervivencia') {
        plataformas.push({ distancia, carril: Math.floor(azar() * 3), desfase: Math.floor(azar() * CICLO_PLATAFORMA_MS) })
      } else {
        obstaculos.push({ distancia, carril: Math.floor(azar() * 3), tipo: TIPOS[Math.floor(azar() * TIPOS.length)] })
      }
    }
    return { tipo, meta: META + (ronda === ETAPAS.length - 1 ? 30 : 0), obstaculos, plataformas }
  }) }
}

function opcionesAyuda(opciones = {}) {
  if (!opciones || typeof opciones !== 'object') opciones = {}
  const limites = (valor, defecto, min, max) => Number.isFinite(valor) ? Math.min(max, Math.max(min, valor)) : defecto
  return { penalizacionNormal: limites(opciones.penalizacionNormal, 1.2, 0.3, 3),
    penalizacionAsistido: limites(opciones.penalizacionAsistido, 0.7, 0.2, 2),
    impulso: limites(opciones.impulso, 0.06, 0, 0.15),
    distanciaImpulso: limites(opciones.distanciaImpulso, 30, 10, 100),
    proteccionPrimera: opciones.proteccionPrimera !== false }
}

export default class Obstaculos extends JuegoBase {
  init() {
    this.inicio = this.ctx.ahora()
    this.ayudas = opcionesAyuda(this.ctx.opciones.ayudas)
    const crear = () => generarCircuito(this.ctx.aleatorio)
    this.circuito = this.ctx.recorrido?.(crear) ?? crear()
    this.jugadores = this.ctx.jugadores().map((jugador, indice) => ({
      jugador, equipo: indice % 2, eliminado: false, distancia: 0, carril: indice % 3,
      saltoHasta: 0, penalizacion: 0, choques: 0, llegada: null, rondaEliminado: 0, checkpoint: 0,
      ultimoMovimiento: -Infinity, ultimaTrampa: -Infinity, trampas: 0, objetos: new Set(), planesCpu: new Map(),
      confirmacion: '', confirmacionHasta: 0,
    }))
    this.ronda = 0
    this.fase = 'corriendo'
    this.finalizada = false
    this.motor = new MotorCarrera({ inicio: this.inicio, paso: (dt, tiempo) => this.paso(dt, tiempo) })
    this.iniciarRonda()
  }

  iniciarRonda() {
    this.ronda++
    this.fase = 'corriendo'
    this.pista = this.circuito.rondas[this.ronda - 1]
    this.inicioRonda = this.motor.transcurrido
    this.primeraMeta = null
    this.eliminadoId = null
    this.trampasActivas = []
    if (this.pista.tipo === 'equipos') {
      this.jugadores.filter(jugador => !jugador.eliminado).forEach((jugador, indice) => { jugador.equipo = indice % 2 })
    }
    for (const corredor of this.jugadores) {
      if (corredor.eliminado) continue
      corredor.distancia = 0
      corredor.llegada = null
      corredor.penalizacion = 0
      corredor.checkpoint = 0
      corredor.saltoHasta = 0
      corredor.objetos = new Set()
      corredor.planesCpu.clear()
    }
    this.ctx.actualizar()
  }

  paso(dt, tiempo) {
    if (this.finalizada) return
    if (this.fase === 'resumen') {
      if (tiempo >= this.hastaResumen) this.iniciarRonda()
      return
    }
    const activos = this.jugadores.filter(jugador => !jugador.eliminado)
    const primero = Math.max(0, ...activos.map(jugador => jugador.distancia))
    for (const corredor of activos) {
      if (corredor.llegada !== null) continue
      const anterior = corredor.distancia
      const impulso = primero - anterior > this.ayudas.distanciaImpulso ? 1 + this.ayudas.impulso : 1
      const velocidad = corredor.penalizacion > 0 ? VELOCIDAD * 0.35 : VELOCIDAD * impulso
      corredor.penalizacion = Math.max(0, corredor.penalizacion - dt)
      corredor.distancia = Math.min(this.pista.meta, anterior + velocidad * dt)
      const separacion = corredor.jugador.asistido ? 30 : 60
      corredor.checkpoint = Math.floor(corredor.distancia / separacion) * separacion
      for (let i = 0; i < this.pista.obstaculos.length; i++) {
        const obstaculo = this.pista.obstaculos[i]
        if (obstaculo.carril !== corredor.carril || obstaculo.distancia <= anterior ||
            obstaculo.distancia > corredor.distancia || corredor.objetos.has(i)) continue
        corredor.objetos.add(i)
        const saltando = corredor.saltoHasta > tiempo
        const esquivaAsistida = corredor.jugador.asistido && obstaculo.tipo === 'puerta'
        if (saltando || esquivaAsistida) continue
        if (obstaculo.tipo === 'cinta') {
          corredor.penalizacion = Math.max(corredor.penalizacion, 0.6)
        } else if (obstaculo.tipo === 'giratoria') {
          corredor.carril = (corredor.carril + 1) % 3
        } else if (obstaculo.tipo === 'tobogan') {
          const siguientes = [...this.pista.obstaculos, ...(this.pista.plataformas || [])]
            .filter(objeto => objeto.carril === corredor.carril && objeto.distancia > corredor.distancia)
          const limite = Math.min(this.pista.meta, ...siguientes.map(objeto => objeto.distancia - 0.001))
          corredor.distancia = Math.min(limite, corredor.distancia + 3)
          corredor.checkpoint = Math.floor(corredor.distancia / separacion) * separacion
        } else {
          this.aplicarCaida(corredor)
        }
      }
      for (let i = 0; i < (this.pista.plataformas || []).length; i++) {
        const plataforma = this.pista.plataformas[i]
        if (plataforma.carril !== corredor.carril || plataforma.distancia <= anterior ||
            plataforma.distancia > corredor.distancia || corredor.objetos.has(`p${i}`)) continue
        corredor.objetos.add(`p${i}`)
        if (this.estadoPlataforma(plataforma, tiempo) === 'caida' && corredor.saltoHasta <= tiempo) this.aplicarCaida(corredor)
      }
      if (corredor.distancia >= this.pista.meta) {
        corredor.llegada = tiempo
        if (this.primeraMeta === null) this.primeraMeta = tiempo
      }
    }
    if (this.primeraMeta !== null && (activos.every(corredor => corredor.llegada !== null) || tiempo - this.primeraMeta >= 10000)) {
      this.cerrarRonda(tiempo)
    }
  }

  estadoPlataforma(plataforma, tiempo) {
    const fase = (tiempo - this.inicioRonda + plataforma.desfase) % CICLO_PLATAFORMA_MS
    if (fase < AVISO_PLATAFORMA_MS) return 'aviso'
    if (fase < CAIDA_PLATAFORMA_MS) return 'caida'
    return 'firme'
  }

  aplicarCaida(corredor) {
    corredor.penalizacion = corredor.jugador.asistido ? this.ayudas.penalizacionAsistido : this.ayudas.penalizacionNormal
    const retroceso = corredor.jugador.asistido ? 3 : 6
    corredor.distancia = Math.max(corredor.checkpoint, corredor.distancia - retroceso)
    corredor.choques++
  }

  cerrarRonda(tiempo) {
    const activos = this.jugadores.filter(j => !j.eliminado)
    if (this.ronda === ETAPAS.length) return this.finalizar()
    if (activos.length > 2) {
      let candidatos = activos
      if (this.ronda === 1 && this.ayudas.proteccionPrimera && activos.some(j => !j.jugador.asistido)) {
        candidatos = activos.filter(j => !j.jugador.asistido)
      }
      if (this.pista.tipo === 'equipos') {
        const promedios = [0, 1].map(equipo => {
          const miembros = activos.filter(j => j.equipo === equipo)
          return miembros.length ? miembros.reduce((suma, j) => suma + (j.llegada ?? tiempo + (this.pista.meta - j.distancia) * 100), 0) / miembros.length : null
        })
        if (promedios.every(valor => valor !== null) && promedios[0] !== promedios[1]) {
          const perdedor = promedios[0] > promedios[1] ? 0 : 1
          candidatos = candidatos.filter(j => j.equipo === perdedor)
        }
      }
      const orden = [...candidatos].sort((a, b) => (b.llegada ?? Infinity) - (a.llegada ?? Infinity) || a.distancia - b.distancia)
      const ultimo = orden[0]
      const penultimo = orden[1]
      const empate = penultimo && ultimo.llegada === penultimo.llegada && ultimo.distancia === penultimo.distancia
      if (ultimo && !empate) {
        ultimo.eliminado = true
        ultimo.rondaEliminado = this.ronda
        this.eliminadoId = ultimo.jugador.id
      }
    }
    this.fase = 'resumen'
    this.hastaResumen = tiempo + PAUSA_RONDA_MS
    this.ctx.actualizar()
  }

  tick(ahora) {
    if (this.finalizada) return
    if (this.motor.avanzar(ahora) && !this.finalizada) this.ctx.actualizar()
  }

  onPlayerInput(id, input, t) {
    const corredor = this.jugadores.find(entrada => entrada.jugador.id === id)
    if (!corredor || this.finalizada || this.fase !== 'corriendo' || !Number.isFinite(t) ||
        !this.ctx.jugadores().some(j => j.id === id && (j.conectado || j.cpu))) return
    if (corredor.eliminado) {
      if (input?.tipo !== INPUT.SABOTAJE || input.valor !== 'trampa' || t - corredor.ultimaTrampa < ESPERA_FANTASMA_MS) return
      const activos = this.jugadores.filter(j => !j.eliminado && j.llegada === null && j.penalizacion <= 0)
        .sort((a, b) => b.distancia - a.distancia)
      if (!activos.length) {
        corredor.confirmacion = 'Los corredores ya están frenados'
        corredor.confirmacionHasta = t + AVISO_TRAMPA_MS
        this.ctx.actualizar()
        return
      }
      const victima = activos[0]
      corredor.ultimaTrampa = t
      corredor.trampas++
      victima.penalizacion = 0.8
      corredor.confirmacion = `¡Has frenado a ${victima.jugador.nombre || 'un corredor'}!`
      corredor.confirmacionHasta = t + AVISO_TRAMPA_MS
      this.trampasActivas = this.trampasActivas.filter(trampa => this.motor.transcurrido < trampa.hasta)
      this.trampasActivas.push({ autorId: corredor.jugador.id, victimaId: victima.jugador.id,
        hasta: this.motor.transcurrido + AVISO_TRAMPA_MS })
      this.ctx.actualizar()
      return
    }
    if (corredor.llegada !== null) return
    if (input?.tipo === INPUT.MOVER && corredor.jugador.control !== 'sencillo' && Number.isFinite(input.x) && Math.abs(input.x) >= 0.5) {
      if (t - corredor.ultimoMovimiento < 180) return
      corredor.ultimoMovimiento = t
      corredor.carril = Math.min(2, Math.max(0, corredor.carril + Math.sign(input.x)))
      this.ctx.actualizar()
    } else if (input?.tipo === INPUT.SALTAR || (input?.tipo === INPUT.PULSAR && corredor.jugador.control === 'sencillo')) {
      if (corredor.saltoHasta > this.motor.transcurrido) return
      corredor.saltoHasta = this.motor.transcurrido + TIEMPO_SALTO_MS
      this.ctx.actualizar()
    }
  }

  turnoCpu(id, dificultad) {
    const corredor = this.jugadores.find(j => j.jugador.id === id && j.jugador.cpu)
    if (!corredor || this.finalizada || this.fase !== 'corriendo') return null
    if (corredor.eliminado) {
      return this.ctx.ahora() - corredor.ultimaTrampa >= ESPERA_FANTASMA_MS ? { tipo: INPUT.SABOTAJE, valor: 'trampa' } : null
    }
    if (corredor.llegada !== null) return null
    const alcance = dificultad === 'dificil' ? 14 : dificultad === 'facil' ? 7 : 10
    const plataformas = (this.pista.plataformas || []).map((objeto, indice) => ({ objeto, clave: `p${indice}` }))
      .filter(({ objeto }) => this.estadoPlataforma(objeto, this.motor.transcurrido) !== 'firme')
    const obstaculos = this.pista.obstaculos.map((objeto, indice) => ({ objeto, clave: indice }))
      .filter(({ objeto }) => objeto.tipo !== 'tobogan')
    const cercano = [...obstaculos, ...plataformas].find(({ objeto }) => objeto.carril === corredor.carril &&
      objeto.distancia > corredor.distancia && objeto.distancia - corredor.distancia <= alcance)
    if (!cercano) return null
    const { objeto, clave } = cercano
    if (!corredor.planesCpu.has(clave)) {
      const probabilidad = dificultad === 'dificil' ? 0.95 : dificultad === 'facil' ? 0.55 : 0.8
      corredor.planesCpu.set(clave, this.ctx.aleatorio() < probabilidad)
    }
    if (!corredor.planesCpu.get(clave)) return null
    const distanciaSalto = dificultad === 'dificil' ? 9 : dificultad === 'facil' ? 5 : 7
    if (!objeto || objeto.distancia - corredor.distancia > distanciaSalto || corredor.saltoHasta > this.motor.transcurrido) return null
    return { tipo: INPUT.SALTAR }
  }

  resultados() {
    const orden = [...this.jugadores].sort((a, b) => Number(a.eliminado) - Number(b.eliminado) ||
      b.rondaEliminado - a.rondaEliminado || (a.llegada ?? Infinity) - (b.llegada ?? Infinity) || b.distancia - a.distancia || a.choques - b.choques)
    let puesto = 0
    return orden.map((corredor, indice) => {
      const anterior = orden[indice - 1]
      const empate = anterior && anterior.eliminado === corredor.eliminado && anterior.rondaEliminado === corredor.rondaEliminado && anterior.llegada === corredor.llegada &&
        anterior.distancia === corredor.distancia && anterior.choques === corredor.choques
      if (!empate) puesto = indice + 1
      return { jugadorId: corredor.jugador.id, puesto, puntos: Math.max(20, 120 - puesto * 20) }
    })
  }

  finalizar() {
    if (this.finalizada) return
    this.finalizada = true
    this.fase = 'resultado'
    const resultados = this.resultados()
    for (const resultado of resultados) this.ctx.sumarPuntos(resultado.jugadorId, resultado.puntos, 'Carrera de obstáculos')
    this.ctx.terminar(resultados)
  }

  alerta(corredor) {
    const obstaculoCerca = this.pista.obstaculos.some((obstaculo, indice) => obstaculo.tipo !== 'tobogan' && obstaculo.carril === corredor.carril &&
      !corredor.objetos.has(indice) && obstaculo.distancia > corredor.distancia && obstaculo.distancia - corredor.distancia <= 8)
    const plataformaCerca = (this.pista.plataformas || []).some((plataforma, indice) => plataforma.carril === corredor.carril &&
      !corredor.objetos.has(`p${indice}`) && plataforma.distancia > corredor.distancia && plataforma.distancia - corredor.distancia <= 8 &&
      this.estadoPlataforma(plataforma, this.motor.transcurrido) !== 'firme')
    return obstaculoCerca || plataformaCerca
  }

  getHostState() {
    // Mismo desempate que al cierre, sin conceder puntos durante la carrera.
    const puestos = new Map(this.resultados().map(fila => [fila.jugadorId, fila.puesto]))
    return { fase: FASE.JUGANDO, juego: { id: 'obstaculos', meta: this.ctx.meta, estado: {
      fase: this.fase, ronda: this.ronda, totalRondas: ETAPAS.length, pista: this.pista, eliminadoId: this.eliminadoId,
      plataformas: (this.pista.plataformas || []).map(plataforma => ({ ...plataforma, estado: this.estadoPlataforma(plataforma, this.motor.transcurrido) })),
      trampas: this.trampasActivas.filter(trampa => this.motor.transcurrido < trampa.hasta)
        .map(({ autorId, victimaId }) => ({ autorId, victimaId })),
      corredores: this.jugadores.map(({ jugador, equipo, eliminado, distancia, carril, choques, saltoHasta, llegada }) => ({
        id: jugador.id, puesto: puestos.get(jugador.id), nombre: jugador.nombre, avatar: jugador.avatar, color: jugador.color, cpu: Boolean(jugador.cpu), equipo,
        fantasma: eliminado, distancia, carril, choques, alerta: this.alerta(this.jugadores.find(j => j.jugador.id === jugador.id)), saltando: saltoHasta > this.motor.transcurrido, llegada,
      })),
    } } }
  }

  getPlayerState(id) {
    const corredor = this.jugadores.find(j => j.jugador.id === id)
    if (!corredor || this.fase !== 'corriendo') return { fase: FASE.JUGANDO, mando: { modo: MANDO.ESPERA, texto: 'Mira la tele' } }
    if (corredor.eliminado) return { fase: FASE.JUGANDO, mando: { modo: MANDO.FANTASMA, titulo: '¡Eres fantasma!',
      texto: 'Activa una trampa', sabotajes: [{ valor: 'trampa', etiqueta: '¡Trampa!' }],
      confirmacion: this.ctx.ahora() < corredor.confirmacionHasta ? corredor.confirmacion : '',
      hecho: this.ctx.ahora() - corredor.ultimaTrampa < ESPERA_FANTASMA_MS } }
    return { fase: FASE.JUGANDO, mando: { modo: corredor.jugador.control === 'sencillo' ? MANDO.PULSADOR : MANDO.CRUCETA,
      plaza: this.jugadores.indexOf(corredor),
      carril: corredor.carril, distancia: corredor.distancia, control: corredor.jugador.control, alerta: this.alerta(corredor),
      frenadoPor: this.jugadores.find(j => j.jugador.id === this.trampasActivas.find(trampa =>
        trampa.victimaId === id && this.motor.transcurrido < trampa.hasta)?.autorId)?.jugador.nombre ?? null,
      hecho: corredor.llegada !== null } }
  }
}
