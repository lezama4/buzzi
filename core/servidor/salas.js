import { randomInt } from 'node:crypto'
import { cargarPerfiles } from './perfiles.js'

const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'

export class Salas {
  constructor({ perfiles = cargarPerfiles(), nombreJuego = 'BUZZI', plataforma, ips = [], puerto = 3000 } = {}) {
    this.salas = new Map()
    this.perfiles = perfiles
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
      codigo, jugadores: [], dispositivos: new Map(), anfitrionId: null,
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

  tarjetas(codigo) {
    const sala = this.buscar(codigo)
    if (!sala) return { ok: false, error: 'sala-no-existe' }
    const perfiles = [...this.perfiles.values()].map(({ id, nombre, apodo, avatar, color }) => ({
      id, nombre, apodo, avatar, color, ocupado: sala.dispositivos.has(id),
    }))
    return { ok: true, perfiles }
  }

  unirse({ sala: codigo, perfilId, dispositivoId } = {}) {
    const sala = this.buscar(codigo)
    if (!sala) return { ok: false, error: 'sala-no-existe' }
    const perfil = this.perfiles.get(perfilId)
    if (!perfil || typeof dispositivoId !== 'string' || !dispositivoId.trim() || dispositivoId.length > 128) {
      return { ok: false, error: 'perfil-ocupado' }
    }
    const dueño = sala.dispositivos.get(perfilId)
    if (dueño && dueño !== dispositivoId) return { ok: false, error: 'perfil-ocupado' }

    // Un mismo dispositivo no puede reservar dos tarjetas en la misma sala.
    for (const [id, dueño] of sala.dispositivos) {
      if (id !== perfilId && dueño === dispositivoId) return { ok: false, error: 'perfil-ocupado' }
    }
    if (!dueño && sala.dispositivos.size >= 5) return { ok: false, error: 'perfil-ocupado' }

    sala.dispositivos.set(perfilId, dispositivoId)
    const existente = sala.jugadores.find(jugador => jugador.id === perfilId)
    if (existente) existente.conectado = true
    else sala.jugadores.push({
      ...perfil, puntos: 0, conectado: true, cpu: false, dificultad: null, equipo: null, fantasma: false,
    })
    sala.anfitrionId ??= perfilId
    return { ok: true, sala, jugadorId: perfilId }
  }

  liberar(sala, perfilId) {
    if (!sala.dispositivos.delete(perfilId)) return false
    this.desconectar(sala, perfilId)
    return true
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
