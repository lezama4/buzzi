import { randomBytes } from 'node:crypto'
import { appendFile, cp, lstat, mkdir, open, readFile, readdir, rename, rm, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { mover } from './archivos.js'
import { compararVersiones, esVersion } from './releases.js'

const MAX_LOG = 256 * 1024
const estadoInicial = { actual: null, anterior: null }

async function leerJson(archivo, defecto, etiqueta) {
  try {
    return JSON.parse(await readFile(archivo, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return defecto
    throw new Error(`No se pudo leer ${etiqueta}`)
  }
}

async function guardarJson(archivo, valor) {
  const temporal = `${archivo}.${randomBytes(8).toString('hex')}.tmp`
  const descriptor = await open(temporal, 'wx', 0o600)
  try {
    try {
      await descriptor.writeFile(`${JSON.stringify(valor, null, 2)}\n`, 'utf8')
      await descriptor.sync()
    } finally {
      await descriptor.close()
    }
    await mover(temporal, archivo)
  } finally {
    await rm(temporal, { force: true })
  }
}

function estadoValido(valor) {
  return valor && [valor.actual, valor.anterior].every(version => version === null || esVersion(version))
}

function activacionValida(valor) {
  return valor && esVersion(valor.version) && estadoValido(valor.previo) &&
    typeof valor.respaldo === 'boolean' && typeof valor.exigeCheckpoint === 'boolean'
}

async function esDirectorio(archivo) {
  try {
    return (await lstat(archivo)).isDirectory()
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

// Los archivos del supervisor tienen su propio ciclo de vida durante un rollback.
function datosDeJuego(nombre) {
  return nombre !== 'copias' && nombre !== '.env' && !nombre.startsWith('.env.') &&
    !nombre.startsWith('.copia-') && !nombre.startsWith('.restaurar-') &&
    nombre !== 'fallidas.json' && !nombre.startsWith('fallidas.json.') &&
    nombre !== 'supervisor.log' && !nombre.startsWith('supervisor.log.')
}

async function copiarDatos(origen, destino, filtrar = () => true) {
  for (const nombre of (await readdir(origen)).filter(filtrar)) {
    await cp(join(origen, nombre), join(destino, nombre), {
      recursive: true,
      filter: async ruta => {
        const tipo = await lstat(ruta)
        if (!tipo.isFile() && !tipo.isDirectory()) throw new Error('Tipo de archivo no admitido en datos')
        return true
      },
    })
  }
}

export function crearAlmacen(raiz) {
  raiz = resolve(raiz)
  const datos = join(raiz, 'datos')
  const releases = join(raiz, 'releases')
  const estado = join(releases, 'estado.json')
  const activacion = join(releases, 'activacion.json')
  const fallidas = join(datos, 'fallidas.json')
  const registro = join(datos, 'supervisor.log')
  let colaLog = Promise.resolve()

  function rutaCopia(version) {
    if (!esVersion(version)) throw new Error('Versión de respaldo inválida')
    return join(datos, `.copia-${version}`)
  }

  async function iniciar() {
    await mkdir(releases, { recursive: true })
    await mkdir(datos, { recursive: true, mode: 0o700 })
    for (const nombre of await readdir(datos)) {
      if (/^(?:\.copia-v|\.restaurar-v|fallidas\.json\.).*\.tmp$/.test(nombre)) {
        const ruta = join(datos, nombre)
        if (nombre.endsWith('.anterior.tmp')) {
          const copia = ruta.slice(0, -'.anterior.tmp'.length)
          if (!(await esDirectorio(copia))) await rename(ruta, copia)
        }
        await rm(ruta, { recursive: true, force: true })
      }
    }
  }

  async function leerEstado() {
    const valor = await leerJson(estado, estadoInicial, 'el estado de releases')
    if (!estadoValido(valor)) throw new Error('Estado de releases inválido')
    return { actual: valor.actual, anterior: valor.anterior }
  }

  async function guardarEstado(valor) {
    if (!estadoValido(valor)) throw new Error('Estado de releases inválido')
    await guardarJson(estado, { actual: valor.actual, anterior: valor.anterior })
  }

  async function leerActivacion() {
    const valor = await leerJson(activacion, null, 'la activación pendiente')
    if (valor !== null && !activacionValida(valor)) throw new Error('Activación pendiente inválida')
    return valor
  }

  async function guardarActivacion(valor) {
    if (!activacionValida(valor)) throw new Error('Activación pendiente inválida')
    await guardarJson(activacion, valor)
  }

  async function limpiarActivacion() {
    await rm(activacion, { force: true })
  }

  async function leerFallidas() {
    const { formato, versiones } = await leerJson(fallidas, { formato: 1, versiones: [] }, 'las versiones fallidas') ?? {}
    if (formato !== 1 || !Array.isArray(versiones) || !versiones.every(esVersion)) {
      throw new Error('Registro de versiones fallidas inválido')
    }
    return new Set(versiones)
  }

  async function marcarFallida(version) {
    if (!esVersion(version)) throw new Error('Versión fallida inválida')
    const versiones = await leerFallidas()
    versiones.add(version)
    await guardarJson(fallidas, { formato: 1, versiones: [...versiones] })
  }

  async function respaldar(version) {
    const destino = rutaCopia(version)
    const temporal = `${destino}.tmp`
    const anterior = `${destino}.anterior.tmp`
    await mkdir(temporal, { mode: 0o700 })
    try {
      await copiarDatos(datos, temporal, datosDeJuego)
      if (await esDirectorio(destino)) await rename(destino, anterior)
      try {
        await rename(temporal, destino)
      } catch (error) {
        if (await esDirectorio(anterior)) await rename(anterior, destino)
        throw error
      }
      await rm(anterior, { recursive: true, force: true })
    } finally {
      await rm(temporal, { recursive: true, force: true })
    }
    const otras = (await readdir(datos)).filter(nombre => nombre.startsWith('.copia-'))
      .map(nombre => nombre.slice('.copia-'.length))
      .filter(candidata => candidata !== version && esVersion(candidata))
      .sort((a, b) => compararVersiones(b, a))
    for (const candidata of otras.slice(2)) await rm(rutaCopia(candidata), { recursive: true, force: true })
  }

  const hayRespaldo = version => esDirectorio(rutaCopia(version))

  async function restaurar(version) {
    const origen = rutaCopia(version)
    if (!(await esDirectorio(origen))) throw new Error('Falta el respaldo de migración')
    const temporal = join(datos, `.restaurar-${version}.tmp`)
    await mkdir(temporal, { mode: 0o700 })
    try {
      // No se borra ningún dato hasta que la copia de restauración esté lista.
      await copiarDatos(origen, temporal)
      for (const nombre of (await readdir(datos)).filter(datosDeJuego)) {
        await rm(join(datos, nombre), { recursive: true, force: true })
      }
      for (const nombre of await readdir(temporal)) await rename(join(temporal, nombre), join(datos, nombre))
    } finally {
      await rm(temporal, { recursive: true, force: true })
    }
  }

  function log(mensaje) {
    const linea = `${new Date().toISOString()} ${mensaje.replace(/[\r\n]/g, ' ').slice(0, 700)}\n`
    const pendiente = colaLog.then(async () => {
      const tamano = await stat(registro).then(info => info.size, error => {
        if (error.code !== 'ENOENT') throw error
        return 0
      })
      if (tamano > 0 && tamano + Buffer.byteLength(linea) > MAX_LOG) {
        const anterior = `${registro}.1`
        await rm(anterior, { force: true })
        await rename(registro, anterior)
      }
      await appendFile(registro, linea, { mode: 0o600 })
    })
    colaLog = pendiente.catch(() => {})
    return pendiente
  }

  return {
    datos, iniciar, leerEstado, guardarEstado, leerActivacion, guardarActivacion, limpiarActivacion,
    leerFallidas, marcarFallida, respaldar, restaurar, hayRespaldo, log,
  }
}
