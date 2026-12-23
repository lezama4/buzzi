import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { cargarClavePrivada, crearPar, firmar, rutaClavePrivada } from '../supervisor/firma.js'

// La fecha local forma parte del nombre visible de la versión.
export function siguienteVersion(fecha, etiquetas) {
  const ano = fecha.getFullYear()
  const mes = String(fecha.getMonth() + 1).padStart(2, '0')
  const dia = String(fecha.getDate()).padStart(2, '0')
  const prefijo = `v${ano}.${mes}.${dia}-`
  const numeros = etiquetas.filter(etiqueta => etiqueta.startsWith(prefijo))
    .map(etiqueta => etiqueta.slice(prefijo.length))
    .filter(numero => /^[1-9]\d*$/.test(numero))
    .map(Number)
  return `${prefijo}${Math.max(0, ...numeros) + 1}`
}

// Calcula los hashes de todos los archivos del árbol salvo el propio manifiesto.
export function calcularArchivos(raiz) {
  const archivos = []
  function recorrer(directorio, relativa = '') {
    for (const entrada of readdirSync(directorio, { withFileTypes: true })) {
      const ruta = relativa ? `${relativa}/${entrada.name}` : entrada.name
      if (entrada.name === '.git' || ruta === 'release.json' || ruta === 'release.json.firma') continue
      if (entrada.isDirectory()) recorrer(join(directorio, entrada.name), ruta)
      else if (entrada.isFile()) archivos.push(ruta)
      else throw new Error(`Tipo de archivo no admitido: ${ruta}`)
    }
  }
  recorrer(raiz)
  archivos.sort()
  return Object.fromEntries(archivos.map(ruta => [ruta, createHash('sha256')
    .update(readFileSync(join(raiz, ruta))).digest('hex')]))
}

// Ejecuta Git sin interpretar argumentos como órdenes de consola.
function git(raiz, ...argumentos) {
  return execFileSync('git', argumentos, { cwd: raiz, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

// Solo se publican los archivos de ejecución, nunca pruebas ni herramientas.
export function copiarFuentes(raiz, destino) {
  const archivos = git(raiz, 'ls-files', '-z').split('\0').filter(Boolean)
  const archivosRaiz = new Set(['package.json', 'package-lock.json', 'config.json'])
  for (const ruta of archivos) {
    const partes = ruta.split('/')
    const permitido = archivosRaiz.has(ruta) || ['config', 'core', 'apps', 'supervisor', 'instalador'].includes(partes[0])
    if (!permitido || partes.includes('test') || ruta.endsWith('.test.js')) continue
    const origen = join(raiz, ruta)
    const salida = join(destino, ruta)
    mkdirSync(dirname(salida), { recursive: true })
    cpSync(origen, salida, { dereference: true })
  }
}

// Las puertas son inyectables para que los tests no ejecuten partidas.
export function ejecutarPuertas(raiz) {
  for (const argumentos of [
    ['test'], ['run', 'validar'],
    ...[1, 3, 5].map(numero => ['run', 'bots', '--', '--app', 'buzzi', '--minijuego', 'semaforo', '--jugadores', String(numero)]),
  ]) {
    execFileSync('npm', argumentos, { cwd: raiz, stdio: 'inherit' })
  }
}

// El trabajo pendiente de un árbol de release nunca se elimina silenciosamente.
function comprobarEstable(raiz, destino) {
  if (!existsSync(destino)) return
  if (!existsSync(join(destino, '.git'))) throw new Error('El directorio estable ya existe y no es un worktree')
  if (git(destino, 'branch', '--show-current') !== 'estable') throw new Error('El worktree no está en estable')
  if (git(destino, 'status', '--porcelain', '--untracked-files=all', '--ignored').trim()) {
    throw new Error('El worktree estable contiene cambios o archivos ignorados')
  }
}

// Publica en un repositorio explícito; los tests pasan un directorio temporal.
export function publicar({ raiz = process.cwd(), puertas = ejecutarPuertas, push = false, ahora = () => new Date(), clavePrivada = rutaClavePrivada() } = {}) {
  raiz = resolve(raiz)
  if (git(raiz, 'branch', '--show-current') !== 'main') throw new Error('Debe estar en main')
  if (git(raiz, 'status', '--porcelain')) throw new Error('El árbol de main debe estar limpio')
  // Sin clave válida no se publica nada: se comprueba antes de cualquier otra cosa.
  const pemPrivada = cargarClavePrivada(clavePrivada, join(raiz, 'supervisor', 'clave-publica.pem'))
  puertas(raiz)
  const fecha = ahora()
  const version = siguienteVersion(fecha, git(raiz, 'tag', '--list').split('\n'))
  const commit = git(raiz, 'rev-parse', 'HEAD')
  const destino = join(raiz, 'worktrees', '.estable')
  const cacheBase = join(raiz, 'worktrees', '.deps')
  const lock = readFileSync(join(raiz, 'package-lock.json'))
  const dependencias = createHash('sha256').update(lock).digest('hex')
  const cache = join(cacheBase, dependencias)
  const paquete = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8'))
  if (!paquete.buzzi || !Number.isInteger(paquete.buzzi.protocolo) || !Number.isInteger(paquete.buzzi.formatoDatos)) {
    throw new Error('Falta la configuración de protocolo o formato de datos')
  }
  comprobarEstable(raiz, destino)
  mkdirSync(cacheBase, { recursive: true })
  if (!existsSync(join(cache, 'node_modules'))) {
    const temporal = `${cache}.tmp-${process.pid}`
    mkdirSync(temporal, { recursive: false })
    try {
      cpSync(join(raiz, 'package.json'), join(temporal, 'package.json'))
      cpSync(join(raiz, 'package-lock.json'), join(temporal, 'package-lock.json'))
      execFileSync('npm', ['ci', '--omit=dev'], { cwd: temporal, stdio: 'inherit' })
      // npm no crea node_modules cuando el proyecto no tiene dependencias.
      mkdirSync(join(temporal, 'node_modules'), { recursive: true })
      renameSync(temporal, cache)
    } catch (error) {
      rmSync(temporal, { recursive: true, force: true })
      throw error
    }
  }
  if (!existsSync(destino)) {
    const existe = git(raiz, 'branch', '--list', 'estable')
    if (existe) git(raiz, 'worktree', 'add', destino, 'estable')
    else {
      git(raiz, 'worktree', 'add', '--detach', destino, 'HEAD')
      git(destino, 'switch', '--orphan', 'estable')
    }
  }
  try {
    return montarYConfirmar({ raiz, destino, cache, version, commit, fecha, dependencias, paquete, push, pemPrivada })
  } catch (error) {
    restaurarEstable(destino)
    throw error
  }
}

// Deja el worktree estable como su último commit, para que el siguiente intento empiece limpio.
function restaurarEstable(destino) {
  let tieneCommit = true
  try {
    git(destino, 'rev-parse', '--verify', 'HEAD')
  } catch {
    tieneCommit = false
  }
  if (tieneCommit) {
    git(destino, 'reset', '--hard', '-q')
  } else {
    git(destino, 'rm', '-r', '-q', '--cached', '--ignore-unmatch', '.')
  }
  git(destino, 'clean', '-fdxq')
}

// Monta el árbol de release, escribe release.json y crea commit y tag.
function montarYConfirmar({ raiz, destino, cache, version, commit, fecha, dependencias, paquete, push, pemPrivada }) {
  for (const entrada of readdirSync(destino)) {
    if (entrada !== '.git') rmSync(join(destino, entrada), { recursive: true, force: true })
  }
  copiarFuentes(raiz, destino)
  // `.bin` son enlaces a órdenes de consola: el juego no los usa y una release solo admite archivos normales.
  cpSync(join(cache, 'node_modules'), join(destino, 'node_modules'), {
    recursive: true, dereference: true, filter: ruta => basename(ruta) !== '.bin',
  })
  writeFileSync(join(destino, '.gitattributes'), '* -text\n')
  const archivos = calcularArchivos(destino)
  // El manifiesto cambia con la fecha: se compara el contenido antes de generarlo.
  let anterior
  try {
    anterior = JSON.parse(git(destino, 'show', 'HEAD:release.json'))
  } catch {
    anterior = null
  }
  if (anterior && JSON.stringify(anterior.archivos) === JSON.stringify(archivos) &&
      anterior.protocolo === paquete.buzzi.protocolo && anterior.formatoDatos === paquete.buzzi.formatoDatos) {
    throw new Error('Nada que publicar')
  }
  const release = {
    version, commit, fecha: fecha.toISOString(), protocolo: paquete.buzzi.protocolo,
    formatoDatos: paquete.buzzi.formatoDatos, node: '>=20', dependencias, archivos,
  }
  const manifiesto = Buffer.from(`${JSON.stringify(release, null, 2)}\n`)
  writeFileSync(join(destino, 'release.json'), manifiesto)
  // La firma cubre los bytes exactos del manifiesto, que a su vez fija todos los sha256.
  writeFileSync(join(destino, 'release.json.firma'), `${firmar(manifiesto, pemPrivada)}\n`)
  git(destino, 'add', '-A', '-f')
  let anteriorCommit = null
  try {
    anteriorCommit = git(destino, 'rev-parse', '--verify', 'HEAD')
  } catch {
    // La primera release todavía no tiene commit anterior.
  }
  let commitCreado = false
  try {
    git(destino, 'commit', '-m', `release ${version} (main ${commit.slice(0, 7)})`)
    commitCreado = true
    git(destino, 'tag', '-a', version, '-m', `Release ${version}`)
  } catch (error) {
    if (commitCreado) {
      const nuevoCommit = git(destino, 'rev-parse', 'HEAD')
      if (anteriorCommit) git(destino, 'update-ref', 'refs/heads/estable', anteriorCommit, nuevoCommit)
      else git(destino, 'update-ref', '-d', 'refs/heads/estable', nuevoCommit)
    }
    throw error
  }
  if (push) {
    try {
      git(raiz, 'push', '--atomic', 'origin', 'estable', version)
    } catch {
      throw new Error('Resultado indeterminado: comprueba con git ls-remote origin antes de reintentar')
    }
  }
  const tamano = Object.keys(archivos).reduce((total, ruta) => total + statSync(join(destino, ruta)).size, 0)
  console.log(`${version} · main ${commit} · ${Object.keys(archivos).length} archivos · ${tamano} bytes`)
  return release
}

// Nunca se publica al importar el módulo desde las pruebas.
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const argumentos = process.argv.slice(2)
    if (argumentos[0] === '--crear-clave' && argumentos.length === 1) {
      crearPar(rutaClavePrivada(), join(process.cwd(), 'supervisor', 'clave-publica.pem'))
      console.log('Clave lista. Guarda una copia de la privada fuera del repo; la pública va en supervisor/clave-publica.pem')
    } else if (argumentos.some(argumento => argumento !== '--push') || argumentos.length > 1) {
      throw new Error('Uso: npm run publicar -- [--push] | node scripts/publicar.js --crear-clave')
    } else {
      publicar({ push: argumentos.includes('--push') })
    }
  } catch (error) {
    console.error(`✖ ${error.message}`)
    process.exitCode = 1
  }
}
