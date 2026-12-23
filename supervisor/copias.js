import { execFile } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const ejecutar = promisify(execFile)

async function copiar(origen, destino) {
  await mkdir(destino, { recursive: true })
  for (const nombre of await readdir(origen)) {
    if (nombre === 'copias' || nombre.startsWith('.copia-')) continue
    const entrada = join(origen, nombre)
    const tipo = await lstat(entrada)
    if (tipo.isDirectory()) await copiar(entrada, join(destino, nombre))
    else if (tipo.isFile()) await copyFile(entrada, join(destino, nombre))
    else throw new Error('Tipo de archivo no admitido en la copia')
  }
}

async function contenido(directorio, prefijo = '') {
  const archivos = []
  for (const nombre of (await readdir(directorio)).sort()) {
    const ruta = join(directorio, nombre)
    const relativa = prefijo ? `${prefijo}/${nombre}` : nombre
    const tipo = await lstat(ruta)
    if (tipo.isDirectory()) {
      archivos.push([relativa, 'directorio'])
      archivos.push(...await contenido(ruta, relativa))
    } else if (tipo.isFile()) {
      const hash = createHash('sha256')
      for await (const trozo of createReadStream(ruta)) hash.update(trozo)
      archivos.push([relativa, hash.digest('hex')])
    } else throw new Error('Tipo de archivo no admitido en la copia restaurada')
  }
  return archivos
}

export async function crearCopia(datos, fecha = new Date()) {
  const hoy = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`
  const copias = join(datos, 'copias')
  const destino = join(copias, `${hoy}.zip`)
  await mkdir(copias, { recursive: true, mode: 0o700 })
  try {
    await lstat(destino)
    return false
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const temporal = await mkdtemp(join(tmpdir(), 'kabigames-copia-'))
  const zipTemporal = join(copias, `.copia-${randomBytes(12).toString('hex')}.zip`)
  try {
    const origen = join(temporal, 'origen')
    const restaurado = join(temporal, 'restaurado')
    await copiar(datos, origen)
    await mkdir(restaurado)
    if (process.platform === 'win32') {
      await ejecutar('tar', ['-a', '-c', '-f', zipTemporal, '-C', origen, '.'], { windowsHide: true })
      await ejecutar('tar', ['-x', '-f', zipTemporal, '-C', restaurado], { windowsHide: true })
    } else {
      if ((await readdir(origen)).length) {
        await ejecutar('zip', ['-qr', zipTemporal, '.'], { cwd: origen })
        await ejecutar('unzip', ['-qq', zipTemporal, '-d', restaurado])
      } else {
        // ZIP vacío: el campo final es el directorio central sin entradas.
        const vacio = Buffer.from('504b0506000000000000000000000000000000000000', 'hex')
        await writeFile(zipTemporal, vacio)
        try {
          await ejecutar('unzip', ['-qq', zipTemporal, '-d', restaurado])
        } catch (error) {
          if (error.code !== 1 || !(await readFile(zipTemporal)).equals(vacio)) throw error
        }
      }
    }
    if (JSON.stringify(await contenido(origen)) !== JSON.stringify(await contenido(restaurado))) {
      throw new Error('La copia restaurada no coincide con los datos')
    }
    await rename(zipTemporal, destino)
    const anteriores = (await readdir(copias)).filter(nombre => /^\d{4}-\d{2}-\d{2}\.zip$/.test(nombre)).sort().reverse()
    for (const nombre of anteriores.slice(14)) await rm(join(copias, nombre))
    return true
  } finally {
    await rm(zipTemporal, { force: true })
    await rm(temporal, { recursive: true, force: true })
  }
}
