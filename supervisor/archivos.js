import { rename } from 'node:fs/promises'
import { setTimeout as esperar } from 'node:timers/promises'

// En Windows el antivirus abre lo recién escrito y, mientras lo mira, no deja moverlo: se insiste un rato.
const OCUPADO = new Set(['EPERM', 'EACCES', 'EBUSY'])
export async function mover(origen, destino, { renombrar = rename, intentos = 40, pausa = 250 } = {}) {
  for (let intento = 1; ; intento++) {
    try {
      return await renombrar(origen, destino)
    } catch (error) {
      if (!OCUPADO.has(error.code) || intento >= intentos) throw error
      await esperar(pausa)
    }
  }
}

// Borrar tiene el mismo problema; node:fs ya sabe insistir.
export const BORRAR = { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }

// Lo que se puede contar de un error: sin claves en direcciones y en una sola línea.
export function explicar(error) {
  const texto = [error?.message, error?.detalle].filter(Boolean).join(' · ')
  return texto.replace(/\/\/[^/@\s]*@/g, '//***@').replace(/[\r\n]+/g, ' | ').slice(0, 500)
}
