import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import JuegoBase from '../compartido/JuegoBase.js'

export const ID_JUEGO = /^[a-z0-9-]+$/

export async function cargarJuegos(directorio) {
  const juegos = new Map()
  const entradas = await readdir(directorio, { withFileTypes: true })
  for (const entrada of entradas.sort((a, b) => a.name.localeCompare(b.name))) {
    const id = entrada.name
    if (!entrada.isDirectory() || !ID_JUEGO.test(id)) continue
    const carpeta = join(directorio, id)
    const archivos = await readdir(carpeta)
    if (!archivos.includes('meta.json')) continue
    if (!archivos.includes('server.js')) {
      console.warn(`Minijuego planificado: ${id} (falta server.js).`)
      continue
    }

    try {
      const meta = JSON.parse(await readFile(join(carpeta, 'meta.json'), 'utf8'))
      const { default: Clase } = await import(pathToFileURL(join(carpeta, 'server.js')).href)
      if (meta.id !== id || !(Clase?.prototype instanceof JuegoBase)) {
        throw new Error('El id debe coincidir y la clase debe extender JuegoBase.')
      }
      juegos.set(id, { meta, Clase })
    } catch (error) {
      console.warn(`No se pudo cargar el minijuego ${id}: ${error.message}`)
    }
  }
  return juegos
}
