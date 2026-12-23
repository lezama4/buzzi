import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { escribirJsonAtomico } from './datos.js'
import { esRegistro, esToken, vigenciaReserva } from './seguridad.js'

const VIGENCIA = 12 * 60 * 60 * 1000
const archivoSesion = 'sesion.json'

export function cargarCheckpoint(dirDatos, ahora = Date.now()) {
  try {
    const datos = JSON.parse(readFileSync(join(dirDatos, archivoSesion), 'utf8'))
    if (datos?.formato !== 1 || typeof datos.sala !== 'string' || !/^[A-HJ-NP-Z]{4}$/.test(datos.sala) ||
        !esToken(datos.tokenTele) || !esRegistro(datos.dispositivos) || !esRegistro(datos.puntosNoche) ||
        !Array.isArray(datos.jugadores) || datos.jugadores.length > 5 || !Number.isSafeInteger(datos.actualizado) ||
        ahora - datos.actualizado < 0 || ahora - datos.actualizado >= VIGENCIA) return null
    return datos
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('No se pudo leer el checkpoint de la sesión.')
    return null
  }
}

export function recuperarSala(salas, datos, ahora = Date.now()) {
  const sala = salas.crear({ codigo: datos.sala, tokenTele: datos.tokenTele })
  if (datos.ipElegida !== undefined) salas.elegirIp(sala, datos.ipElegida)
  // Se restauran los datos de juego, nunca las conexiones ni el rol de anfitrión.
  for (const [id, perfil] of salas.perfiles) {
    const puntos = Object.hasOwn(datos.puntosNoche, id) ? datos.puntosNoche[id] : undefined
    if (Number.isFinite(puntos)) sala.puntosNoche[id] = puntos
    const dispositivo = Object.hasOwn(datos.dispositivos, id) ? datos.dispositivos[id] : undefined
    if (!esToken(dispositivo?.token) || !Number.isSafeInteger(dispositivo.usado) ||
        dispositivo.usado > ahora || ahora - dispositivo.usado >= vigenciaReserva(dispositivo)) continue
    const anterior = datos.jugadores.find(jugador => jugador?.id === id)
    sala.dispositivos.set(id, { token: dispositivo.token, usado: dispositivo.usado, jugo: dispositivo.jugo !== false })
    sala.jugadores.push({
      ...perfil, puntos: Number.isFinite(anterior?.puntos) ? anterior.puntos : 0,
      conectado: false, cpu: false, dificultad: null, equipo: null, fantasma: false,
    })
  }
  return sala
}

export function guardarCheckpoint(dirDatos, sala, ahora = Date.now()) {
  const dispositivos = Object.fromEntries([...sala.dispositivos].map(([id, dispositivo]) => [
    id, {
      token: dispositivo.token,
      usado: sala.mandos.has(id) ? ahora : dispositivo.usado,
      jugo: dispositivo.jugo !== false,
    },
  ]))
  try {
    escribirJsonAtomico(join(dirDatos, archivoSesion), {
      sala: sala.codigo,
      tokenTele: sala.tokenTele,
      ...(sala.ipElegida === sala.ips[0] ? {} : { ipElegida: sala.ipElegida }),
      dispositivos,
      jugadores: sala.jugadores,
      puntosNoche: sala.puntosNoche,
      // { copa, presentador }: lo que la noche recuerda entre partidas (apps jugadas, cartones, rachas...).
      ...sala.sesion?.memoria?.(),
      actualizado: ahora,
    })
    return true
  } catch (error) {
    console.warn('No se pudo guardar el checkpoint de la sesión.', error.code)
    return false
  }
}
