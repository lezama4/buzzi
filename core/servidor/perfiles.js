import { readFileSync } from 'node:fs'

export function cargarPerfiles() {
  const ruta = new URL('../../config/jugadores.json', import.meta.url)
  const perfiles = JSON.parse(readFileSync(ruta, 'utf8'))
  return new Map(perfiles.map(perfil => [perfil.id, perfil]))
}
