import { randomInt, randomUUID } from 'node:crypto'
import { FASE, NIVEL } from '../compartido/eventos.js'

const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const COLORES = ['#1565c0', '#e65100', '#2e7d32', '#ad1457', '#6a1b9a', '#00695c', '#795548', '#616161']

export class Salas {
  constructor({ maxJugadores = 8, nombreJuego = 'BUZZI', plataforma, ips = [], puerto = 3000 } = {}) {
    this.salas = new Map()
    this.maxJugadores = maxJugadores
    this.nombreJuego = nombreJuego
    this.plataforma = plataforma
    this.ips = ips.length ? ips : ['127.0.0.1']
    this.puerto = puerto
  }

  buscar(codigo) {
    return typeof codigo === 'string' ? this.salas.get(codigo.trim().toUpperCase()) : undefined
  }

  crear() {
    let codigo
    do {
      codigo = Array.from({ length: 4 }, () => LETRAS[randomInt(LETRAS.length)]).join('')
    } while (this.salas.has(codigo))
    const sala = {
      codigo, fase: FASE.SALA, jugadores: [], anfitrionId: null,
      nombreJuego: this.nombreJuego, plataforma: this.plataforma, ips: this.ips,
    }
    this.elegirIp(sala, this.ips[0])
    this.salas.set(codigo, sala)
    return sala
  }

  elegirIp(sala, ip) {
    if (!sala.ips.includes(ip)) return false
    const base = `http://${ip}:${this.puerto}`
    sala.ipElegida = ip
    sala.urls = { host: `${base}/host`, play: `${base}/play?sala=${sala.codigo}` }
    return true
  }

  unirse({ sala: codigo, jugadorId, nombre, avatar, nivel } = {}) {
    const sala = this.buscar(codigo)
    if (!sala) return { ok: false, error: 'sala-no-existe' }
    const existente = sala.jugadores.find(jugador => jugador.id === jugadorId)
    if (existente) {
      existente.conectado = true
      sala.anfitrionId ??= existente.id
      return { ok: true, sala, jugadorId: existente.id }
    }
    if (sala.fase !== FASE.SALA) return { ok: false, error: 'partida-empezada' }

    const nombreLimpio = typeof nombre === 'string' ? nombre.trim().slice(0, 24) : ''
    const clave = texto => texto.normalize('NFKC').toLowerCase()
    // El protocolo no tiene un código separado para nombres vacíos.
    if (!nombreLimpio || sala.jugadores.some(jugador => clave(jugador.nombre) === clave(nombreLimpio))) {
      return { ok: false, error: 'nombre-repetido' }
    }
    if (sala.jugadores.length >= this.maxJugadores) return { ok: false, error: 'sala-llena' }

    const id = randomUUID()
    sala.jugadores.push({
      id, nombre: nombreLimpio, avatar: typeof avatar === 'string' ? avatar.trim().slice(0, 16) : '',
      nivel: nivel === NIVEL.NINO ? NIVEL.NINO : NIVEL.ADULTO,
      color: COLORES[sala.jugadores.length % COLORES.length],
      puntos: 0, conectado: true, equipo: null, fantasma: false,
    })
    sala.anfitrionId ??= id
    return { ok: true, sala, jugadorId: id }
  }

  desconectar(sala, jugadorId) {
    const jugador = sala.jugadores.find(jugador => jugador.id === jugadorId)
    if (!jugador) return
    jugador.conectado = false
    if (sala.anfitrionId === jugadorId) {
      sala.anfitrionId = sala.jugadores.find(jugador => jugador.conectado)?.id ?? null
    }
  }
}
