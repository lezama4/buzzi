import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { crearJuego } from './nuevo-minijuego.js'

export { crearJuego }

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.warn('nuevo-juego está obsoleto; usa nuevo-minijuego.')
  try {
    const argumentos = process.argv.slice(2)
    if (argumentos.length !== 1 && !(argumentos.length === 3 && argumentos[1] === '--nombre')) {
      throw new Error('Uso: node scripts/nuevo-juego.js <id> [--nombre "Mi juego"]')
    }
    crearJuego(argumentos[0], { nombre: argumentos[2] })
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
