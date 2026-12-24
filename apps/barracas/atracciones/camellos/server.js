import { FASE_CARGA, INPUT, MANDO } from '../../../../core/compartido/eventos.js'

// Carrera larga, como en la feria (Koldo, 2026-12-24).
const META = 30
const PLAZO = 90000
const RODAR_MS = 640
const REPOSO_MS = 850
const TOPE_CARGA = 4000
const CARGA_MINIMA_MS = 120
const acotar = (n, min, max) => Math.min(max, Math.max(min, n))
const redondear = n => Math.round(n * 1000) / 1000

export function crearCamellos(azar) {
  const espejo = azar() < .5 ? -1 : 1
  const base = [
    { x: 0, fuerza: .28, radio: .16, valor: 1 },
    { x: 0, fuerza: .55, radio: .13, valor: 2 },
    { x: 0, fuerza: .83, radio: .10, valor: 3 },
    { x: espejo * .61, fuerza: .48, radio: .19, valor: 2 },
    { x: -espejo * .64, fuerza: .72, radio: .14, valor: 3 },
  ]
  const agujeros = base.map(hoyo => ({
    ...hoyo, x: redondear(hoyo.x + (azar() - .5) * .09), fuerza: redondear(hoyo.fuerza + (azar() - .5) * .08),
  }))
  return { tipo: 'camellos', meta: META, agujeros }
}

function potencia(t, inicio) {
  const fase = (Math.max(0, t - inicio) % 2200) / 1100
  return redondear(.13 + .82 * Math.min(fase, 2 - fase))
}

function esUnidad(n) { return Number.isFinite(n) && n >= 0 && n <= 1 }

export class Camellos {
  constructor({ jugadores, disposicion, ahora, aleatorio }) {
    this.disposicion = disposicion
    this.aleatorio = aleatorio
    this.desde = ahora
    this.hasta = ahora + PLAZO
    this.finalizada = false
    this.ganadores = []
    this.calles = new Map(jugadores.map(({ id, nombre, avatar, control, cpu }) => [id, {
      id, nombre, avatar, sencillo: control === 'sencillo' && !cpu, cpu,
      disponiblesDesde: ahora, cpuDesde: ahora + 1000, objetivo: null, cargando: null, ultimo: null,
      pendiente: null, pasos: 0, disparos: 0, fuerzaCpu: 0,
    }]))
  }

  disponible(calle, t) {
    return !this.finalizada && calle && t >= this.desde && t < this.hasta &&
      t >= calle.disponiblesDesde && !calle.pendiente
  }

  entrada(id, input, t) {
    this.resolverHasta(t)
    const calle = this.calles.get(id)
    if (!input || !this.disponible(calle, t)) return false
    if (calle.sencillo) {
      if (input.tipo === INPUT.VOTO && input.valor === 'cancelar-carga' && calle.cargando !== null) {
        calle.cargando = null
        return true
      }
      if (input.tipo !== INPUT.CARGAR) return false
      if (input.fase === FASE_CARGA.INICIO && calle.cargando === null) calle.cargando = t
      else if (input.fase === FASE_CARGA.FIN && calle.cargando !== null && t >= calle.cargando) {
        const held = t - calle.cargando
        // Un toque breve equivale a la fuerza que antes se obtenía a los 120 ms.
        if (held < TOPE_CARGA) this.lanzar(calle, 0, potencia(calle.cargando + Math.max(CARGA_MINIMA_MS, held), calle.cargando), t)
        calle.cargando = null
      } else return false
    } else if (input.tipo === INPUT.APUNTAR && esUnidad(input.x) && esUnidad(input.y)) {
      calle.objetivo = input.x * 2 - 1
    } else if (input.tipo === INPUT.LANZAR && calle.objetivo !== null && esUnidad(input.intensidad)) {
      this.lanzar(calle, calle.objetivo, input.intensidad, t)
    } else return false
    return true
  }

  lanzar(calle, x, fuerza, ahora) {
    const lateral = acotar(x + (this.aleatorio() - .5) * .09, -1, 1)
    const avance = acotar(fuerza + (this.aleatorio() - .5) * .06, 0, 1)
    const agujero = this.disposicion.agujeros.find(hoyo => Math.hypot(lateral - hoyo.x, avance - hoyo.fuerza) <= hoyo.radio)
    calle.pendiente = { x: redondear(lateral), fuerza: redondear(avance), hasta: ahora + RODAR_MS, valor: agujero?.valor ?? 0 }
    calle.disponiblesDesde = ahora + REPOSO_MS
    calle.cpuDesde = ahora + REPOSO_MS + 450
    calle.objetivo = null
    calle.disparos++
  }

  resolverHasta(ahora) {
    if (this.finalizada) return
    const activos = [...this.calles.values()]
    const rodando = activos.filter(({ pendiente }) => pendiente && pendiente.hasta <= Math.min(ahora, this.hasta))
      .sort((a, b) => a.pendiente.hasta - b.pendiente.hasta)
    let llegada = null
    for (const calle of rodando) {
      const bola = calle.pendiente
      if (llegada !== null && bola.hasta > llegada) break
      calle.ultimo = { x: bola.x, fuerza: bola.fuerza, valor: bola.valor, disparo: calle.disparos }
      calle.pasos = Math.min(this.disposicion.meta, calle.pasos + bola.valor)
      calle.pendiente = null
      if (calle.pasos >= this.disposicion.meta) {
        llegada = bola.hasta
        this.ganadores.push(calle.id)
      }
    }
    if (llegada !== null || ahora >= this.hasta) {
      this.finalizada = true
      for (const calle of activos) {
        calle.cargando = null
        calle.pendiente = null
      }
    }
  }

  tick(ahora) {
    if (this.finalizada) return false
    this.resolverHasta(ahora)
    for (const calle of this.calles.values()) {
      if (calle.cargando !== null && ahora - calle.cargando >= TOPE_CARGA) calle.cargando = null
    }
    return true
  }

  cambioJugadores(conectados) {
    for (const [id, calle] of this.calles) {
      if (!conectados.has(id)) calle.cargando = null
    }
  }

  turnoCpu(id, dificultad, ahora) {
    const calle = this.calles.get(id)
    if (!calle?.cpu || !this.disponible(calle, ahora) || ahora < calle.cpuDesde) return null
    if (calle.objetivo !== null) return { tipo: INPUT.LANZAR, intensidad: calle.fuerzaCpu }
    const nivel = dificultad === 'dificil' ? 3 : dificultad === 'facil' ? 1 : 2
    const agujero = this.disposicion.agujeros.find(hoyo => hoyo.valor === nivel)
    const error = nivel === 3 ? .16 : .25
    const desviar = () => (this.aleatorio() - .5) * error
    calle.fuerzaCpu = acotar(agujero.fuerza + desviar(), 0, 1)
    return { tipo: INPUT.APUNTAR, x: acotar((agujero.x + desviar() + 1) / 2, 0, 1), y: .5 }
  }

  tickets() {
    return [...this.calles.values()].map(({ id, pasos }) => ({ id, tickets: Math.ceil(pasos / 2) + (this.ganadores.includes(id) ? 5 : 0) }))
  }

  segundosRestantes(ahora) {
    return Math.ceil(Math.max(0, this.hasta - ahora) / 1000)
  }

  estadoHost(ahora) {
    return {
      disposicion: this.disposicion, segundos: this.segundosRestantes(ahora),
      ganadores: [...this.ganadores],
      jugadores: [...this.calles.values()].map(calle => ({
        id: calle.id, nombre: calle.nombre, avatar: calle.avatar, pasos: calle.pasos, disparos: calle.disparos,
        rodando: Boolean(calle.pendiente), ultimo: calle.ultimo,
      })),
    }
  }

  estadoMando(id, ahora) {
    const calle = this.calles.get(id)
    if (!calle) return { mando: { modo: MANDO.ESPERA, texto: 'Mira la tele.' } }
    const cargando = calle.cargando !== null
    return {
      estado: {
        disposicion: this.disposicion, sencillo: calle.sencillo, pasos: calle.pasos,
        segundos: this.segundosRestantes(ahora),
        objetivo: calle.objetivo, potencia: cargando ? potencia(ahora, calle.cargando) : 0,
        ultimo: calle.ultimo, rodando: Boolean(calle.pendiente),
      },
      mando: {
        modo: calle.sencillo ? MANDO.POTENCIA : MANDO.APUNTAR,
        texto: calle.sencillo ? 'Toca para lanzar una bola' : 'Lanza la bola con un gesto',
        puedeTirar: this.disponible(calle, ahora), apuntado: calle.objetivo !== null,
        disparos: calle.disparos, cargando,
      },
    }
  }
}

export const variantes = [
  { id: 'camellos', nombre: 'Carrera de camellos', tipo: 'camellos', orden: 2, icono: '🐪', crear: crearCamellos, Clase: Camellos },
]
