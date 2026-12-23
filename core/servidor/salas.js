import { randomInt } from 'node:crypto'
import { cargarPerfiles } from './perfiles.js'
import { coincideToken, nuevoToken, vigenciaReserva } from './seguridad.js'

const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'

export class Salas {
  constructor({ perfiles = cargarPerfiles(), nombreJuego = 'KabiBuzzi', plataforma, ips = [], puerto = 3000, fecha = Date.now } = {}) {
    this.salas = new Map()
    // Los ids cpu-N se reservan para jugadores sin mando ni perfil recuperable.
    this.perfiles = new Map([...perfiles].filter(([id]) => !/^cpu-\d+$/.test(id)))
    this.nombreJuego = nombreJuego
    this.plataforma = plataforma
    this.ips = ips.length ? ips : ['127.0.0.1']
    this.puerto = puerto
    this.fecha = fecha
  }

  buscar(codigo) {
    return typeof codigo === 'string' ? this.salas.get(codigo.trim().toUpperCase()) : undefined
  }

  crear({ codigo, tokenTele = nuevoToken() } = {}) {
    while (!codigo) {
      codigo = Array.from({ length: 4 }, () => LETRAS[randomInt(LETRAS.length)]).join('')
      if (this.salas.has(codigo)) codigo = null
    }
    const sala = {
      codigo, tokenTele, jugadores: [], dispositivos: new Map(), anfitrionId: null, puntosNoche: Object.create(null),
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
    const ocupados = this.reservasVigentes(sala)
    const perfiles = [...this.perfiles.values()].map(({ id, nombre, apodo, avatar, color }) => ({
      id, nombre, apodo, avatar, color, ocupado: ocupados.includes(id),
    }))
    return { ok: true, perfiles }
  }

  reservasVigentes(sala, ahora = this.fecha()) {
    return [...sala.dispositivos.keys()].filter(id => this.reservaVigente(sala, id, ahora))
  }

  // Un mando conectado conserva su perfil; desconectado, la reserva dura según si llegó a jugar.
  reservaVigente(sala, id, ahora = this.fecha()) {
    const dueño = sala.dispositivos.get(id)
    if (!dueño) return false
    return ahora - dueño.usado < vigenciaReserva(dueño) ||
      sala.jugadores.some(jugador => jugador.id === id && jugador.conectado)
  }

  // Con una partida en marcha, la reserva de los mandos conectados pasa a ser la larga:
  // quien se caiga a mitad de partida recupera su perfil como siempre.
  marcarJugando(sala) {
    for (const jugador of sala.jugadores) {
      const dueño = sala.dispositivos.get(jugador.id)
      if (jugador.conectado && dueño) dueño.jugo = true
    }
  }

  unirse({ sala: codigo, perfilId, tokenDispositivo } = {}) {
    const sala = this.buscar(codigo)
    if (!sala) return { ok: false, error: 'sala-no-existe' }
    const perfil = this.perfiles.get(perfilId)
    if (!perfil) return { ok: false, error: 'perfil-ocupado' }
    const existente = sala.jugadores.find(jugador => jugador.id === perfilId)
    if (!existente && sala.jugadores.length >= 5) return { ok: false, error: 'perfil-ocupado' }

    const ahora = this.fecha()
    const dueño = sala.dispositivos.get(perfilId)
    // Un dispositivo nuevo aún no ha jugado; el que vuelve con su token conserva lo que tenía.
    let jugo = false
    if (tokenDispositivo !== undefined) {
      if (!this.reservaVigente(sala, perfilId, ahora) || !coincideToken(tokenDispositivo, dueño.token)) {
        return { ok: false, error: 'perfil-ocupado' }
      }
      jugo = dueño.jugo !== false
    } else {
      const ocupados = this.reservasVigentes(sala, ahora)
      if (ocupados.includes(perfilId) || ocupados.length >= 5) return { ok: false, error: 'perfil-ocupado' }
      tokenDispositivo = nuevoToken()
    }

    sala.dispositivos.set(perfilId, { token: tokenDispositivo, usado: ahora, jugo })
    if (existente) existente.conectado = true
    else sala.jugadores.push({
      ...perfil, puntos: 0, conectado: true, cpu: false, dificultad: null, equipo: null, fantasma: false,
    })
    sala.anfitrionId ??= perfilId
    return { ok: true, sala, jugadorId: perfilId, tokenDispositivo }
  }

  liberar(sala, perfilId) {
    if (!sala.dispositivos.delete(perfilId)) return false
    this.desconectar(sala, perfilId)
    return true
  }

  desconectar(sala, jugadorId) {
    const jugador = sala.jugadores.find(jugador => jugador.id === jugadorId)
    if (!jugador) return
    this.registrarUso(sala, jugadorId)
    jugador.conectado = false
    if (sala.anfitrionId === jugadorId) {
      sala.anfitrionId = sala.jugadores.find(jugador => jugador.conectado)?.id ?? null
    }
  }

  registrarUso(sala, jugadorId) {
    const dispositivo = sala.dispositivos.get(jugadorId)
    if (dispositivo) dispositivo.usado = this.fecha()
  }
}
