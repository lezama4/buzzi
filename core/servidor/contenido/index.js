import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { directorioDatos, escribirJsonAtomico } from '../datos.js'
import { esRegistro } from '../seguridad.js'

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

// El presentador guarda un historial de frases por sala (por noche): los de otras noches ya no sirven
// y sin esta limpieza se acumularía un archivo nuevo cada noche en el directorio de datos.
export function borrarHistorialesDePresentador(dirSaves, conservar) {
  try {
    for (const nombre of readdirSync(dirSaves)) {
      if (!/^historial-presentador-[A-Z]{4}\.json$/.test(nombre) || nombre === `historial-${conservar}.json`) continue
      rmSync(join(dirSaves, nombre), { force: true })
    }
  } catch {
    // Limpiar es opcional: si el directorio no se puede leer, se juega igual.
  }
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
    let datos
    try {
      datos = JSON.parse(contenido)
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
    }
    // Los historiales de F2.T1 no tienen formato; siguen siendo legibles.
    const leido = datos?.formato === 1 ? datos.historial : datos
    // Cada colección debe ser un objeto { id: fecha }: otra forma rompería los juegos al marcar contenido.
    if (esRegistro(leido) && Object.values(leido).every(esRegistro)) return leido
    renameSync(archivo, `${archivo}.roto-${Date.now()}`)
    console.warn(`Historial corrupto conservado: ${archivo}`)
    return {}
  }

  let avisoDisco = false
  function guardar() {
    try {
      escribirJsonAtomico(archivoPerfil(perfilActual), { historial })
      avisoDisco = false
    } catch (error) {
      // Disco lleno o protegido: la partida sigue y el historial vale en memoria hasta que se pueda escribir.
      if (!avisoDisco) console.warn(`No se pudo guardar el historial de contenido (${error.code}).`)
      avisoDisco = true
    }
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
    // Toda la colección, ya mostrada o no (p. ej. las caras que rellenan un tablero).
    todos(coleccion) {
      return [...(colecciones.get(coleccion) || [])]
    },
    restante(coleccion, opciones = {}) {
      return disponibles(coleccion, opciones).length
    },
    // Deja al menos `n` cosas por salir olvidando las que hace más que salieron. Si ya las hay, no toca nada.
    renovar(coleccion, n) {
      const faltan = n - disponibles(coleccion).length
      if (faltan <= 0 || !Object.hasOwn(historial, coleccion)) return
      const usados = historial[coleccion]
      // En la misma fecha manda el orden en que se apuntaron (la ordenación es estable).
      const antiguos = (colecciones.get(coleccion) || []).map(({ id }) => id).filter(id => Object.hasOwn(usados, id))
      const orden = new Map(Object.keys(usados).map((id, indice) => [id, indice]))
      antiguos.sort((a, b) => usados[a] < usados[b] ? -1 : usados[a] > usados[b] ? 1 : orden.get(a) - orden.get(b))
      for (const id of antiguos.slice(0, faltan)) delete usados[id]
      guardar()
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
