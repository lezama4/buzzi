import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// Crea los archivos sin reemplazar los que ya existan.
export function crearJuego(id, { nombre, raiz = process.cwd() } = {}) {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{1,30}$/.test(id)) {
    throw new Error('El id debe empezar con una letra minúscula y tener entre 2 y 31 letras, números o guiones')
  }
  const nombreJuego = nombre ?? id.replaceAll('-', ' ').replace(/^./, letra => letra.toUpperCase())
  const plantilla = join(raiz, 'scripts', 'plantilla')
  const rutaMinijuego = `apps/buzzi/minijuegos/${id}`
  const destino = join(raiz, rutaMinijuego)
  const creados = []
  mkdirSync(destino, { recursive: true })
  for (const archivo of readdirSync(plantilla)) {
    const nombreArchivo = archivo.endsWith('.tpl') ? archivo.slice(0, -4) : archivo
    const ruta = join(destino, nombreArchivo)
    const contenido = readFileSync(join(plantilla, archivo), 'utf8')
      .replaceAll('{{id}}', id)
      .replaceAll('{{nombre}}', () => JSON.stringify(nombreJuego).slice(1, -1))
    try {
      // La escritura exclusiva evita sobrescribir incluso si aparece el archivo durante la copia.
      writeFileSync(ruta, contenido, { flag: 'wx' })
      creados.push(nombreArchivo)
      console.log(`Creado: ${rutaMinijuego}/${nombreArchivo}`)
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      console.log(`${rutaMinijuego}/${nombreArchivo}: ya existe, no lo toco`)
    }
  }
  console.log(`\nSiguientes pasos:\n1. Edita ${rutaMinijuego}/meta.json (explicación, frase_mando...)`)
  console.log(`2. npm run validar\n3. npm test\n4. npm run bots -- --app buzzi --minijuego ${id} --jugadores 3`)
  return creados
}

// Solo interpreta argumentos al ejecutar el script directamente.
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const argumentos = process.argv.slice(2)
    if (argumentos.length < 1 || argumentos.length > 3 || (argumentos.length === 3 && argumentos[1] !== '--nombre')) {
      throw new Error('Uso: node scripts/nuevo-minijuego.js <id> ["Nombre"]')
    }
    crearJuego(argumentos[0], { nombre: argumentos.length === 3 ? argumentos[2] : argumentos[1] })
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
