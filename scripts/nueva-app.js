import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export function crearApp(id, { nombre, raiz = process.cwd() } = {}) {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{1,30}$/.test(id)) {
    throw new Error('El id debe empezar con una letra minúscula y tener entre 2 y 31 letras, números o guiones')
  }
  const nombreApp = nombre ?? id.replaceAll('-', ' ').replace(/^./, letra => letra.toUpperCase())
  if (typeof nombreApp !== 'string' || !nombreApp.trim()) throw new Error('El nombre no puede estar vacío')
  const directorio = join(raiz, 'apps', id)
  mkdirSync(join(raiz, 'apps'), { recursive: true })
  try {
    mkdirSync(directorio)
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error(`La app ${id} ya existe`)
    throw error
  }
  const manifest = {
    id, nombre: nombreApp, icono: '🎲', descripcion_corta: 'Una nueva app para jugar en familia.',
    estado: 'proximamente', jugadores_min: 1, jugadores_max: 5, admite_cpu: true,
    modos_por_numero_de_jugadores: { '1': 'con CPU', '2-5': 'normal' }, duracion_aprox: 90,
    admite_equipos: false, usa_contenido: false,
    acciones: { accion: { normal: 'boton', sencillo: 'boton', movimiento: 'boton' } },
    explicacion: ['Mira la tele para descubrir cómo jugar.', 'Usa tu mando para participar.'],
    explicacion_corta: 'Mira la tele y prepara tu mando.',
    frase_mando: 'Mira la tele y pulsa «¡Entendido!» para empezar.',
  }
  writeFileSync(join(directorio, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' })
  writeFileSync(join(directorio, 'server.js'), `import JuegoBase from '../../core/compartido/JuegoBase.js'

export default class App extends JuegoBase {
  resultados() {
    return []
  }
}
`, { flag: 'wx' })
  writeFileSync(join(directorio, 'server.test.js'), `import { test } from 'node:test'
import assert from 'node:assert/strict'
import App from './server.js'
import JuegoBase from '../../core/compartido/JuegoBase.js'

test('la app cumple el contrato básico', () => {
  const app = new App({})
  assert.ok(app instanceof JuegoBase)
  app.init()
  assert.deepEqual(app.getHostState(), {})
  assert.ok(app.getPlayerState('jugador').mando)
  assert.deepEqual(app.resultados(), [])
  app.end()
})
`, { flag: 'wx' })
  console.log(`Creada: apps/${id}`)
  return directorio
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const argumentos = process.argv.slice(2)
    if (argumentos.length < 1 || argumentos.length > 2) {
      throw new Error('Uso: node scripts/nueva-app.js <id> ["Nombre"]')
    }
    crearApp(argumentos[0], { nombre: argumentos[1] })
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
