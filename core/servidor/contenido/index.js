import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { directorioDatos, escribirJsonAtomico } from '../datos.js'

// Normaliza los textos para reconocer contenido equivalente.
export function normalizar(texto) {
  return texto.toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim()
}

// Un identificador estable permite reconocer el contenido entre sesiones.
export function idDeContenido(texto) {
  return createHash('sha1').update(normalizar(texto)).digest('hex').slice(0, 12)
}

// Mantiene las colecciones en memoria y el historial de cada perfil en disco.
export function crearContenido({ dirSaves = directorioDatos(), perfilHistorial = 'familia', aleatorio = Math.random, ahora = () => new Date() } = {}) {
  const colecciones = new Map()
  let perfilActual = perfilHistorial
  let historial
  mkdirSync(dirSaves, { recursive: true })

  // El perfil se usa como nombre de archivo, nunca como ruta.
  function archivoPerfil(perfil) {
    if (typeof perfil !== 'string' || !perfil || perfil.includes('/') || perfil.includes('\\')) {
      throw new Error('Perfil de historial inválido')
    }
    return join(dirSaves, `historial-${perfil}.json`)
  }

  // Conserva el archivo ilegible para poder recuperarlo manualmente.
  function leerHistorial(perfil) {
    const archivo = archivoPerfil(perfil)
    let contenido
    try {
      contenido = readFileSync(archivo, 'utf8')
    } catch (error) {
      if (error.code === 'ENOENT') return {}
      throw error
    }
    try {
      const datos = JSON.parse(contenido)
      // Los historiales de F2.T1 no tienen formato; siguen siendo legibles.
      return datos?.formato === 1 ? datos.historial ?? {} : datos
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
      renameSync(archivo, `${archivo}.roto-${Date.now()}`)
      console.warn(`Historial corrupto conservado: ${archivo}`)
      return {}
    }
  }

  function guardar() {
    escribirJsonAtomico(archivoPerfil(perfilActual), { historial })
  }

  // Comparte los criterios entre el recuento y la selección.
  function disponibles(coleccion, { nivel, filtro } = {}) {
    const usados = Object.hasOwn(historial, coleccion) ? historial[coleccion] : {}
    return (colecciones.get(coleccion) || []).filter(elemento => {
      if (Object.hasOwn(usados, elemento.id)) return false
      if (nivel !== undefined && elemento.nivel !== undefined && elemento.nivel !== nivel && elemento.nivel !== 'todos') return false
      return !filtro || filtro(elemento)
    })
  }

  historial = leerHistorial(perfilActual)
  return {
    cargar(coleccion, elementos) {
      const vistos = new Set()
      const lista = []
      for (const elemento of elementos) {
        const id = elemento.id ?? idDeContenido(elemento.texto ?? elemento.pregunta ?? elemento.palabra ?? JSON.stringify(elemento))
        if (vistos.has(id)) continue
        vistos.add(id)
        lista.push({ ...elemento, id })
      }
      colecciones.set(coleccion, lista)
    },
    elegir(coleccion, n, opciones = {}) {
      const lista = disponibles(coleccion, opciones)
      for (let indice = lista.length - 1; indice > 0; indice--) {
        const otro = Math.floor(aleatorio() * (indice + 1))
        const elemento = lista[indice]
        lista[indice] = lista[otro]
        lista[otro] = elemento
      }
      return lista.slice(0, Math.max(0, n))
    },
    mostrado(coleccion, id) {
      if (!Object.hasOwn(historial, coleccion)) {
        Object.defineProperty(historial, coleccion, { value: {}, writable: true, enumerable: true, configurable: true })
      }
      Object.defineProperty(historial[coleccion], id, {
        value: ahora().toISOString(), writable: true, enumerable: true, configurable: true,
      })
      guardar()
    },
    restante(coleccion, opciones = {}) {
      return disponibles(coleccion, opciones).length
    },
    reiniciar(coleccion) {
      if (coleccion === 'todo') historial = {}
      else delete historial[coleccion]
      guardar()
    },
    cambiarPerfil(id) {
      const nuevoHistorial = leerHistorial(id)
      perfilActual = id
      historial = nuevoHistorial
    },
    perfil() {
      return perfilActual
    },
  }
}
