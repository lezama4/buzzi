import { createHash } from 'node:crypto'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { RECORRIDO } from '../../apps/parchis/server.js'
import { directorioDatos, escribirJsonAtomico } from './datos.js'

// Cada asiento tiene un color: no entregar un turno guardado a otro grupo.
export function partidaParchis(jugadores, directorio = directorioDatos()) {
  const asientos = jugadores.map(j => [j.id, j.dificultad ?? null])
  const clave = createHash('sha256').update(JSON.stringify(asientos)).digest('hex')
  const archivo = join(directorio, 'partidas', 'parchis-' + clave + '.json')
  let anterior
  let recuperada
  try {
    const datos = JSON.parse(readFileSync(archivo, 'utf8'))
    if (datos?.formato === 1 && datos.recorrido === RECORRIDO && datos.numeroJugadores === jugadores.length && datos.reglas) recuperada = datos
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('No se pudo leer la partida de Parchís.')
  }
  return {
    clave, recuperada,
    guardar(juego) {
      try {
        const datos = juego.serializar()
        if (!datos || anterior === datos.ronda) return
        escribirJsonAtomico(archivo, datos)
        anterior = datos.ronda
      } catch {
        console.warn('No se pudo guardar Parchís. La partida sigue en curso.')
      }
    },
    terminar() {
      try {
        rmSync(archivo, { force: true })
      } catch {
        console.warn('No se pudo retirar la partida terminada de Parchís.')
      }
    },
  }
}
