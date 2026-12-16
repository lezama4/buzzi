import { randomBytes } from 'node:crypto'
import { closeSync, fsyncSync, mkdirSync, openSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export function directorioDatos() {
  return resolve(process.env.BUZZI_DATOS || fileURLToPath(new URL('../../saves/', import.meta.url)))
}

export function escribirJsonAtomico(archivo, datos) {
  const json = JSON.stringify({ ...datos, formato: 1 }, null, 2)
  mkdirSync(dirname(archivo), { recursive: true })
  const temporal = `${archivo}.${randomBytes(8).toString('hex')}.tmp`
  const fd = openSync(temporal, 'wx', 0o600)
  try {
    try {
      writeFileSync(fd, json)
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    renameSync(temporal, archivo)
  } catch (error) {
    rmSync(temporal, { force: true })
    throw error
  }
}
