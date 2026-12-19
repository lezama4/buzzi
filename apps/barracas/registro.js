import { readdirSync } from 'node:fs'

const raiz = new URL('./atracciones/', import.meta.url)
const atracciones = []
for (const entrada of readdirSync(raiz, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
  if (!entrada.isDirectory() || !/^[a-z0-9-]+$/.test(entrada.name)) continue
  const { variantes } = await import(new URL(entrada.name + '/server.js', raiz))
  for (const atraccion of variantes) {
    if (atracciones.some(({ id }) => id === atraccion.id)) throw new Error('Atracción duplicada: ' + atraccion.id)
    atracciones.push(atraccion)
  }
}

export const registro = new Map(atracciones.sort((a, b) => a.orden - b.orden).map(atraccion => [atraccion.id, atraccion]))
