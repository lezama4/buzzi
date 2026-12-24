import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, mkdir, readFile, readdir, rm } from 'node:fs/promises'
import { isAbsolute, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { BORRAR, mover } from './archivos.js'
import { verificarFirma } from './firma.js'

const ejecutar = promisify(execFile)
const rama = 'refs/heads/estable'
const shaGit = /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/
const sha256 = /^[a-f0-9]{64}$/
const formatoVersion = /^v\d{4}\.(?:0[1-9]|1[0-2])\.(?:0[1-9]|[12]\d|3[01])-[1-9]\d{0,15}$/
const servidor = 'core/servidor/index.js'

export const esVersion = version => typeof version === 'string' && formatoVersion.test(version)

export function compararVersiones(a, b) {
  const [fechaA, numeroA] = a.split('-')
  const [fechaB, numeroB] = b.split('-')
  if (fechaA !== fechaB) return fechaA < fechaB ? -1 : 1
  return BigInt(numeroA) < BigInt(numeroB) ? -1 : Number(BigInt(numeroA) > BigInt(numeroB))
}

// Una ruta válida en Git también tiene que ser inequívoca en Windows.
function rutaValida(ruta) {
  return ruta.split('/').every(parte => parte && parte !== '.' && parte !== '..' &&
    parte.toLowerCase() !== '.git' && !/[\\:*?"<>|\x00-\x1f]|[. ]$/.test(parte) &&
    !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(parte))
}

function manifiesto(json) {
  let datos
  try {
    datos = JSON.parse(json)
  } catch {
    throw new Error('Manifiesto de release inválido')
  }
  const { version, protocolo, formatoDatos, archivos } = datos ?? {}
  if (!esVersion(version) || !Number.isSafeInteger(protocolo) || protocolo < 1 ||
      !Number.isSafeInteger(formatoDatos) || formatoDatos < 1 || !archivos ||
      typeof archivos !== 'object' || Array.isArray(archivos) ||
      !Object.hasOwn(archivos, servidor) || Object.hasOwn(archivos, 'release.json') ||
      Object.hasOwn(archivos, 'release.json.firma') ||
      Object.entries(archivos).some(([ruta, hash]) => !rutaValida(ruta) ||
        typeof hash !== 'string' || !sha256.test(hash))) {
    throw new Error('Manifiesto de release inválido')
  }
  return datos
}

function validarArbol(salida, archivos) {
  const rutas = new Set()
  const nombres = new Map()
  for (const linea of salida.split('\0').filter(Boolean)) {
    const separador = linea.indexOf('\t')
    const ruta = linea.slice(separador + 1)
    if (!/^100(?:644|755) blob [a-f0-9]+$/.test(linea.slice(0, separador)) || !rutaValida(ruta)) {
      throw new Error('Tipo de archivo o ruta no admitidos en la release')
    }
    const partes = ruta.split('/')
    let prefijo = ''
    for (const parte of partes) {
      prefijo = prefijo ? `${prefijo}/${parte}` : parte
      const plegado = prefijo.toLowerCase()
      if (nombres.has(plegado) && nombres.get(plegado) !== prefijo) {
        throw new Error('La release contiene rutas equivalentes en Windows')
      }
      nombres.set(plegado, prefijo)
    }
    rutas.add(ruta)
  }
  if (!rutas.has('release.json') || !rutas.has('release.json.firma') ||
      rutas.size !== Object.keys(archivos).length + 2 ||
      Object.keys(archivos).some(ruta => !rutas.has(ruta))) {
    throw new Error('El árbol de Git no coincide con el manifiesto')
  }
}

async function hashArchivo(archivo) {
  const hash = createHash('sha256')
  for await (const trozo of createReadStream(archivo)) hash.update(trozo)
  return hash.digest('hex')
}

async function verificar(directorio, esperada) {
  if (!(await lstat(directorio)).isDirectory() ||
      !(await lstat(join(directorio, 'release.json'))).isFile()) throw new Error('Release inválida')
  const datos = manifiesto(await readFile(join(directorio, 'release.json'), 'utf8'))
  if (datos.version !== esperada) throw new Error('La versión no coincide con su directorio')
  const pendientes = new Map(Object.entries(datos.archivos))
  async function recorrer(base, relativa = '') {
    for (const entrada of await readdir(base, { withFileTypes: true })) {
      const ruta = relativa ? `${relativa}/${entrada.name}` : entrada.name
      if (ruta === 'release.json' || ruta === 'release.json.firma') continue
      const destino = join(base, entrada.name)
      if (entrada.isDirectory()) {
        await recorrer(destino, ruta)
      } else {
        if (!entrada.isFile() || !pendientes.has(ruta)) throw new Error('La release contiene archivos no declarados')
        if (await hashArchivo(destino) !== pendientes.get(ruta)) throw new Error('Checksum de release incorrecto')
        pendientes.delete(ruta)
      }
    }
  }
  await recorrer(directorio)
  if (pendientes.size) throw new Error('Faltan archivos de la release')
  return datos
}

// Clave pública que acompaña a este supervisor: solo vale para la primera instalación.
const claveInicial = fileURLToPath(new URL('./clave-publica.pem', import.meta.url))

export function crearReleases({ raiz, remoto, timeoutGit = 30_000, clavePublica }) {
  raiz = resolve(raiz)
  const bare = join(raiz, 'repo')
  const releases = join(raiz, 'releases')
  let fuente

  async function git(operacion, argumentos, envExtra, limite = timeoutGit) {
    try {
      const { stdout } = await ejecutar('git', [
        `--git-dir=${bare}`, '-c', 'core.autocrlf=false', '-c', 'protocol.ext.allow=never', ...argumentos,
      ], {
        cwd: raiz, encoding: 'utf8', windowsHide: true, timeout: limite,
        maxBuffer: 32 * 1024 * 1024,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...envExtra },
      })
      return stdout
    } catch (error) {
      // El mensaje no lleva lo que dijo Git (puede traer direcciones); va aparte y `explicar` lo limpia.
      const motivo = error.killed ? 'tiempo agotado' : error.code === 'ENOENT' ? 'no se encuentra Git' : String(error.stderr ?? '').trim().slice(-300)
      throw Object.assign(new Error(`Git: no se pudo ${operacion}`), { detalle: motivo })
    }
  }

  async function iniciar() {
    let valor = remoto
    if (valor === undefined) {
      try {
        valor = (await readFile(join(raiz, 'config', 'remoto.txt'), 'utf8')).trim()
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
    }
    if (typeof valor !== 'string' || !valor.trim() || /[\r\n]/.test(valor.trim())) {
      throw new Error('Falta el remoto: usa --remoto o config/remoto.txt')
    }
    valor = valor.trim()
    fuente = isAbsolute(valor) || /^[^/\\:]+:/.test(valor) ? valor : resolve(valor)
    await mkdir(releases, { recursive: true })
    for (const nombre of await readdir(releases)) {
      if (nombre.endsWith('.tmp')) await rm(join(releases, nombre), { recursive: true, force: true })
    }
    let contenido
    try {
      contenido = await readdir(bare)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      contenido = []
    }
    if (!contenido.length) await git('inicializar el repositorio local', ['init', '--bare', '--quiet'])
  }

  async function detectar() {
    const salida = (await git('consultar estable', ['ls-remote', '--refs', '--', fuente, rama])).trim()
    if (!salida) return null
    const [sha, referencia, ...resto] = salida.split(/\s+/)
    if (!shaGit.test(sha) || referencia !== rama || resto.length) throw new Error('Referencia estable inválida')
    return sha
  }

  // La clave sale de la versión ACTUAL ya instalada, nunca del árbol descargado:
  // si no, quien manipulase estable pondría su propia clave.
  async function claveConfianza() {
    try {
      const { actual } = JSON.parse(await readFile(join(releases, 'estado.json'), 'utf8'))
      if (esVersion(actual)) return await readFile(join(releases, actual, 'supervisor', 'clave-publica.pem'), 'utf8')
    } catch {
      // Sin versión previa (o sin clave en ella) se usa la del supervisor.
    }
    return clavePublica ?? readFile(claveInicial, 'utf8')
  }

  async function leer(version) {
    if (!esVersion(version)) return null
    try {
      return await verificar(join(releases, version), version)
    } catch {
      return null
    }
  }

  async function listar() {
    const nombres = (await readdir(releases)).filter(esVersion).sort((a, b) => compararVersiones(b, a))
    const lista = []
    for (const nombre of nombres) {
      const datos = await leer(nombre)
      if (datos) lista.push(datos)
    }
    return lista
  }

  async function preparar(sha) {
    if (!shaGit.test(sha)) throw new Error('Referencia estable inválida')
    await git('obtener estable', ['fetch', '--depth=1', '--no-tags', '--', fuente, rama], undefined, timeoutGit * 4)
    const obtenido = (await git('resolver estable', ['rev-parse', '--verify', 'FETCH_HEAD'])).trim()
    if (obtenido !== sha) throw new Error('Estable cambió durante la descarga')
    const crudo = await git('leer el manifiesto', ['show', `${sha}:release.json`])
    const firma = await git('leer la firma', ['show', `${sha}:release.json.firma`]).catch(() => '')
    // Se comprueba antes de confiar en ningún sha256 del manifiesto.
    if (!verificarFirma(Buffer.from(crudo, 'utf8'), firma, await claveConfianza().catch(() => ''))) {
      throw new Error('Firma de release ausente o inválida')
    }
    const datos = manifiesto(crudo)
    const destino = join(releases, datos.version)
    const existente = await leer(datos.version)
    if (existente) {
      if (JSON.stringify(existente) !== JSON.stringify(datos)) throw new Error('La versión ya se publicó con otro contenido')
      return existente
    }
    validarArbol(await git('enumerar la release', ['ls-tree', '-r', '-z', '--full-tree', sha]), datos.archivos)
    const temporal = `${destino}.tmp`
    const indice = join(releases, `.indice-${datos.version}.tmp`)
    await mkdir(temporal)
    try {
      await mkdir(indice)
      const entorno = { GIT_INDEX_FILE: join(indice, 'index'), GIT_WORK_TREE: temporal }
      await git('leer el árbol', ['read-tree', sha], entorno)
      await git('extraer la release', ['checkout-index', '--all', `--prefix=${temporal}${sep}`], entorno, timeoutGit * 4)
      await verificar(temporal, datos.version)
      await rm(destino, BORRAR)
      await mover(temporal, destino)
      return datos
    } finally {
      await rm(indice, BORRAR)
      await rm(temporal, BORRAR)
    }
  }

  async function limpiar({ actual, anterior }, extra) {
    const nombres = (await readdir(releases)).filter(esVersion).sort((a, b) => compararVersiones(b, a))
    const restante = nombres.filter(version => version !== actual && version !== anterior)
    const conservar = extra === undefined ? restante[0] : extra
    for (const version of restante) {
      if (version !== conservar) await rm(join(releases, version), { recursive: true, force: true })
    }
  }

  return { iniciar, detectar, preparar, leer, listar, limpiar }
}
