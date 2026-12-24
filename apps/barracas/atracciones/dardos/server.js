import { INPUT, MANDO } from '../../../../core/compartido/eventos.js'

const TIROS = 3
const PLAZO = 8500
const PAUSA = 300
const PERIODO = 2600
const SECTORES = [12, 1, 8, 3, 10, 5, 11, 2, 9, 4, 7, 6]
const LIMITAR = (n, min, max) => Math.min(max, Math.max(min, n))
const redondear = n => Math.round(n * 1000) / 1000

export function crearGlobos(azar) {
  const globos = Array.from({ length: 12 }, (_, i) => ({
    id: 'g' + i,
    x: redondear(-.69 + (i % 4) * .46 + (azar() - .5) * .11),
    y: redondear(-.57 + Math.floor(i / 4) * .56 + (azar() - .5) * .16),
    radio: redondear(.13 + azar() * .044),
    puntos: [10, 20, 30][Math.floor(azar() * 3)],
  }))
  return { tipo: 'globos', globos }
}

export function crearDiana(azar) {
  return { tipo: 'diana', giro: redondear(azar() * Math.PI * 2), sectores: [...SECTORES] }
}

export function puntuarDiana({ giro, sectores }, x, y) {
  const radio = Math.hypot(x, y)
  if (radio > .93) return 0
  if (radio <= .08) return 50
  if (radio <= .15) return 25
  const circulo = 2 * Math.PI
  const angulo = (Math.atan2(y, x) - giro + 2 * circulo) % circulo
  const indice = Math.floor(angulo / circulo * sectores.length)
  const multiplicador = radio >= .84 ? 2 : radio >= .48 && radio <= .57 ? 3 : 1
  return sectores[indice] * multiplicador
}

function barrer(t, desde) {
  const fraccion = (Math.max(0, t - desde) % PERIODO) / (PERIODO / 2)
  return redondear(.92 * (2 * Math.min(fraccion, 2 - fraccion) - 1))
}

// El pulso: la mira se balancea sola alrededor de donde se apunta, y más con cada dardo. Sin esto se
// acertaba siempre (Koldo, 2026-12-24). No es azar: se ve en el móvil y hay que soltar en el momento justo.
const PULSO = { x: .2, y: .15 }

export function pulso(t, desde, disparos) {
  const s = Math.max(0, t - desde) / 1000
  const amplitud = 1 + disparos * .2
  return { x: redondear(PULSO.x * amplitud * Math.sin(2.7 * s)), y: redondear(PULSO.y * amplitud * Math.sin(3.9 * s)) }
}

export class Dardos {
  constructor({ jugadores, disposicion, ahora, aleatorio }) {
    this.disposicion = disposicion
    this.aleatorio = aleatorio
    this.puestos = new Map(jugadores.map(({ id, nombre, avatar, control, cpu }) => [id, {
      id, nombre, avatar, sencillo: control === 'sencillo' && !cpu, cpu,
      desde: ahora, disparaCpu: ahora + 1000, disparos: 0, puntos: 0,
      mira: null, fijaX: null, desdeY: null, rotos: new Set(), ultimo: null,
    }]))
    this.finalizada = false
  }

  aTiempo(puesto, t) { return puesto && puesto.disparos < TIROS && t >= puesto.desde && t < puesto.desde + PLAZO }

  entrada(id, input, t) {
    const puesto = this.puestos.get(id)
    if (!this.aTiempo(puesto, t) || !input) return false
    if (puesto.sencillo) {
      if (input.tipo !== INPUT.PULSAR) return false
      if (puesto.fijaX === null) {
        puesto.fijaX = barrer(t, puesto.desde)
        puesto.desdeY = t
      } else if (t >= puesto.desdeY + 140) {
        this.lanzar(puesto, puesto.fijaX, barrer(t, puesto.desdeY), 1, t)
      } else return false
    } else if (input.tipo === INPUT.APUNTAR && [input.x, input.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) {
      puesto.mira = { x: input.x * 2 - 1, y: input.y * 2 - 1 }
    } else if (input.tipo === INPUT.LANZAR && puesto.mira && Number.isFinite(input.intensidad) &&
        input.intensidad >= 0 && input.intensidad <= 1) {
      // El error de la CPU ya va en su puntería.
      const temblor = puesto.cpu ? { x: 0, y: 0 } : pulso(t, puesto.desde, puesto.disparos)
      this.lanzar(puesto, puesto.mira.x + temblor.x, puesto.mira.y + temblor.y, input.intensidad, t)
    } else return false
    return true
  }

  lanzar(puesto, x, miraY, fuerza, t) {
    // Juego de feria: la fuerza débil baja la ficha en la pantalla, sin física de arma real.
    const y = redondear(miraY + (1 - fuerza) * .30)
    let puntos = 0
    if (fuerza >= .18 && this.disposicion.tipo === 'globos') {
      const globo = this.disposicion.globos.find(g => !puesto.rotos.has(g.id) && Math.hypot(g.x - x, g.y - y) <= g.radio)
      if (globo) {
        puesto.rotos.add(globo.id)
        puntos = globo.puntos
      }
    } else if (fuerza >= .18) puntos = puntuarDiana(this.disposicion, x, y)
    this.cerrarTiro(puesto, { x: redondear(x), y, puntos }, t)
  }

  cerrarTiro(puesto, ultimo, t) {
    puesto.puntos += ultimo.puntos
    puesto.disparos++
    puesto.ultimo = { ...ultimo, disparo: puesto.disparos }
    puesto.desde = t + PAUSA
    puesto.disparaCpu = puesto.desde + 850
    puesto.mira = null
    puesto.fijaX = null
    puesto.desdeY = null
    this.finalizada = [...this.puestos.values()].every(entrada => entrada.disparos >= TIROS)
  }

  tick(ahora) {
    if (this.finalizada) return false
    for (const puesto of this.puestos.values()) {
      if (puesto.disparos < TIROS && ahora >= puesto.desde + PLAZO) {
        this.cerrarTiro(puesto, { x: null, y: null, puntos: 0 }, ahora)
      }
    }
    // El barrido y las cuentas se publican con el tick de la sesión, no con otro temporizador.
    return true
  }

  turnoCpu(id, dificultad, ahora) {
    const puesto = this.puestos.get(id)
    if (!puesto?.cpu || !this.aTiempo(puesto, ahora) || ahora < puesto.disparaCpu) return null
    if (puesto.mira) return { tipo: INPUT.LANZAR, intensidad: .91 }
    const globo = this.disposicion.globos?.find(entrada => !puesto.rotos.has(entrada.id))
    const error = dificultad === 'dificil' ? .07 : dificultad === 'facil' ? .42 : .22
    const desvio = () => (this.aleatorio() * 2 - 1) * error
    return { tipo: INPUT.APUNTAR,
      x: (LIMITAR((globo?.x ?? 0) + desvio(), -1, 1) + 1) / 2,
      y: (LIMITAR((globo?.y ?? 0) + desvio(), -1, 1) + 1) / 2 }
  }

  tickets() { return [...this.puestos.values()].map(({ id, puntos }) => ({ id, tickets: Math.floor(puntos / 10) })) }

  estadoHost(ahora) {
    return {
      disposicion: this.disposicion,
      jugadores: [...this.puestos.values()].map(p => ({
        id: p.id, nombre: p.nombre, avatar: p.avatar, disparos: p.disparos, puntos: p.puntos,
        ultimo: p.ultimo, rotos: [...p.rotos],
        segundos: p.disparos >= TIROS ? 0 : Math.ceil(Math.max(0, p.desde + PLAZO - ahora) / 1000),
      })),
    }
  }

  estadoMando(id, ahora) {
    const p = this.puestos.get(id)
    if (!p) return { mando: { modo: MANDO.ESPERA, texto: 'Mira la tele.' } }
    const puedeTirar = this.aTiempo(p, ahora) && (p.desdeY === null || ahora >= p.desdeY + 140)
    const barrido = !p.sencillo ? null : p.fijaX === null ? 'x' : 'y'
    const mira = !p.sencillo ? p.mira : barrido === 'x' ? { x: barrer(ahora, p.desde), y: 0 }
      : { x: p.fijaX, y: barrer(ahora, p.desdeY) }
    return {
      estado: { disposicion: this.disposicion, sencillo: p.sencillo, mira,
        pulso: p.sencillo || p.disparos >= TIROS ? null : pulso(ahora, p.desde, p.disparos), rotos: [...p.rotos],
        ultimo: p.ultimo, puntos: p.puntos, segundos: p.disparos >= TIROS ? 0 : Math.ceil(Math.max(0, p.desde + PLAZO - ahora) / 1000) },
      mando: { modo: p.disparos >= TIROS ? MANDO.ESPERA : p.sencillo ? MANDO.PULSADOR : MANDO.APUNTAR,
        texto: p.disparos >= TIROS ? 'Tanda completa' : barrido === 'x' ? 'Fija la columna' :
          barrido === 'y' ? 'Fija la altura y lanza' : '¡La mira se mueve! Toca para tirar',
        disparos: p.disparos, puedeTirar, barrido, apuntado: Boolean(p.mira) },
    }
  }
}

export const variantes = [
  { id: 'globos', nombre: 'Dardos · Globos', tipo: 'dardos', orden: 0, icono: '🎈', crear: crearGlobos, Clase: Dardos },
  { id: 'diana', nombre: 'Dardos · Diana', tipo: 'dardos', orden: 1, icono: '🎯', crear: crearDiana, Clase: Dardos },
]
