import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { escribirJsonAtomico } from './datos.js'
import { esRegistro } from './seguridad.js'

// Pequeños recuerdos entre noches (p. ej. qué minijuegos salieron en la última rápida).
// Viven en <directorio de datos>/recuerdos.json; sin directorio, solo en memoria (tests).
export function crearRecuerdos(dirDatos) {
  const archivo = dirDatos ? join(dirDatos, 'recuerdos.json') : null
  let datos = {}
  let avisado = false
  if (archivo && existsSync(archivo)) {
    try {
      const leido = JSON.parse(readFileSync(archivo, 'utf8'))
      // Solo vale un objeto corriente: null o una lista romperían cada lectura.
      if (esRegistro(leido?.recuerdos)) datos = leido.recuerdos
    } catch {
      // Un archivo roto no debe impedir jugar: se empieza sin recuerdos.
      datos = {}
    }
  }
  return {
    leer(clave) {
      return datos[clave]
    },
    guardar(clave, valor) {
      datos = { ...datos, [clave]: valor }
      if (!archivo) return
      try {
        escribirJsonAtomico(archivo, { recuerdos: datos })
        avisado = false
      } catch (error) {
        // Disco lleno o protegido: el recuerdo vale esta noche y la partida empieza igual.
        if (!avisado) console.warn(`No se pudieron guardar los recuerdos (${error.code}).`)
        avisado = true
      }
    },
  }
}
