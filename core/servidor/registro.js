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
      juegos.set(id, { meta, Clase, mandoPropio: archivos.includes('player.js') })
    } catch (error) {
      console.warn(`No se pudo cargar el minijuego ${id}: ${error.message}`)
    }
  }
  return juegos
}

export async function cargarApps(directorio) {
  const apps = new Map()
  const entradas = await readdir(directorio, { withFileTypes: true })
  for (const entrada of entradas.sort((a, b) => a.name.localeCompare(b.name))) {
    const id = entrada.name
    if (!entrada.isDirectory() || !ID_JUEGO.test(id)) continue
    const carpeta = join(directorio, id)
    if (!(await readdir(carpeta)).includes('manifest.json')) continue

    try {
      const manifest = JSON.parse(await readFile(join(carpeta, 'manifest.json'), 'utf8'))
      if (manifest.id !== id || !['disponible', 'proximamente'].includes(manifest.estado) ||
          !Number.isInteger(manifest.jugadores_min) || !Number.isInteger(manifest.jugadores_max) ||
          manifest.jugadores_min < 1 || manifest.jugadores_max > 5 || manifest.jugadores_min > manifest.jugadores_max) {
        throw new Error('El identificador, el estado o el aforo no son válidos.')
      }
      if (manifest.estado === 'proximamente') {
        apps.set(id, { manifest })
        continue
      }
      const { default: Clase } = await import(pathToFileURL(join(carpeta, 'server.js')).href)
      if (!(Clase?.prototype instanceof JuegoBase)) throw new Error('La clase debe extender JuegoBase.')
      const app = { manifest, Clase }
      if (id === 'bingo') {
        app.cantes = JSON.parse(await readFile(join(carpeta, 'presentador', 'cantes.json'), 'utf8'))
        if (!Array.isArray(app.cantes) || app.cantes.length !== 90 ||
            app.cantes.some(textos => !Array.isArray(textos) || textos.length < 3 ||
              textos.some(texto => typeof texto !== 'string' || !texto.trim()))) {
          throw new Error('Bingo necesita al menos tres cantes por cada bola.')
        }
      }
      apps.set(id, app)
    } catch (error) {
      console.warn(`No se pudo cargar la app ${id}: ${error.message}`)
    }
  }
  const orden = ['buzzi', 'bingo', 'quien-es-quien', 'penaltis', 'parchis', 'obstaculos', 'carriles', 'karts', 'barracas']
  const prioridad = id => {
    const indice = orden.indexOf(id)
    return indice < 0 ? orden.length : indice
  }
  return new Map([...apps].sort(([idA, a], [idB, b]) => {
    const disponibles = Number(b.manifest.estado === 'disponible') - Number(a.manifest.estado === 'disponible')
    if (disponibles) return disponibles
    return prioridad(idA) - prioridad(idB) || idA.localeCompare(idB)
  }))
}
