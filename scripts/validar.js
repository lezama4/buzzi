// Valida los datos y las fichas de minijuegos de BUZZI. Uso: npm run validar
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

const RUTA_DATOS = 'apps/buzzi/data'
const RUTA_MINIJUEGOS = 'apps/buzzi/minijuegos'

// Comprueba que un texto tenga contenido visible.
function esTexto(valor) {
  return typeof valor === 'string' && !!valor.trim()
}

// Ignora mayúsculas y espacios extremos al comparar textos.
function normalizar(valor) {
  return valor.trim().toLowerCase()
}

// Distingue los objetos de los arrays y de null.
function esObjeto(valor) {
  return valor && typeof valor === 'object' && !Array.isArray(valor)
}

// Comprueba los campos de la ficha de un juego.
export function validarMeta(meta, carpeta) {
  if (!esObjeto(meta)) return ['debe ser un objeto']
  const errores = []
  if (!esTexto(meta.id) || !/^[a-z0-9-]+$/.test(meta.id) || meta.id !== carpeta) {
    errores.push('id no coincide con la carpeta o es inválido')
  }
  for (const campo of ['nombre', 'icono', 'frase_mando', 'explicacion_corta', 'consejo_nino']) {
    if (!esTexto(meta[campo])) errores.push(`${campo} debe ser un texto no vacío`)
  }
  const tipos = ['reflejos', 'ver-oir', 'risas', 'familia', 'dibujo', 'equipos', 'eliminacion']
  if (!tipos.includes(meta.tipo)) errores.push('tipo no válido')
  if (!Number.isInteger(meta.jugadores_min) || !Number.isInteger(meta.jugadores_max) ||
      meta.jugadores_min < 1 || meta.jugadores_max > 8 || meta.jugadores_min > meta.jugadores_max) {
    errores.push('límites de jugadores inválidos')
  }
  if (!Number.isInteger(meta.duracion_aprox) || meta.duracion_aprox <= 0) {
    errores.push('duracion_aprox inválida')
  }
  for (const campo of ['admite_equipos', 'admite_eliminacion']) {
    if (typeof meta[campo] !== 'boolean') errores.push(`${campo} debe ser booleano`)
  }
  if (!Array.isArray(meta.explicacion) || ![2, 3].includes(meta.explicacion.length) ||
      !meta.explicacion.every(esTexto)) {
    errores.push('explicacion debe contener 2 o 3 textos no vacíos')
  }
  if (!esObjeto(meta.demo) || typeof meta.demo.segundos !== 'number' ||
      !Number.isFinite(meta.demo.segundos) || meta.demo.segundos < 5 || meta.demo.segundos > 10) {
    errores.push('demo.segundos debe estar entre 5 y 10')
  }
  return errores
}

export function validarManifest(manifest, carpeta) {
  if (!esObjeto(manifest)) return ['debe ser un objeto']
  const errores = []
  if (manifest.id !== carpeta || !/^[a-z0-9-]+$/.test(manifest.id)) {
    errores.push('id no coincide con la carpeta o es inválido')
  }
  for (const campo of ['nombre', 'icono', 'descripcion_corta']) {
    if (!esTexto(manifest[campo])) errores.push(`${campo} debe ser un texto no vacío`)
  }
  if (!['disponible', 'proximamente'].includes(manifest.estado)) errores.push('estado no válido')
  const { jugadores_min: minimo, jugadores_max: maximo } = manifest
  if (!Number.isInteger(minimo) || !Number.isInteger(maximo) || minimo < 1 || maximo > 5 || minimo > maximo) {
    errores.push('límites de jugadores inválidos')
  }
  if (manifest.estado === 'disponible') {
    if (!esTexto(manifest.frase_mando)) errores.push('frase_mando debe ser un texto no vacío')
    if (!Array.isArray(manifest.explicacion) || !manifest.explicacion.length || !manifest.explicacion.every(esTexto)) {
      errores.push('explicacion debe contener textos no vacíos')
    }
  }
  return errores
}

// Aplica las reglas comunes y registra la posición de cada error.
function validarLista(lista, clave, comprobar) {
  if (!Array.isArray(lista) || !lista.length) return ['debe ser un array no vacío']
  const errores = []
  const vistos = new Set()
  lista.forEach((elemento, posicion) => {
    // Conserva la posición para asociar el mensaje al elemento original.
    function error(mensaje) {
      errores.push(`[${posicion}]: ${mensaje}`)
    }
    if (!esObjeto(elemento)) return error('debe ser un objeto')
    if (!esTexto(elemento[clave])) error(`${clave} debe ser un texto no vacío`)
    else if (vistos.has(normalizar(elemento[clave]))) error(`${clave} duplicado`)
    else vistos.add(normalizar(elemento[clave]))
    comprobar(elemento, error)
  })
  return errores
}

// Comprueba que un campo contenga texto.
function validarCampo(elemento, campo, error) {
  if (!esTexto(elemento[campo])) error(`${campo} debe ser un texto no vacío`)
}

// Comprueba el nivel de un elemento.
function validarNivel(elemento, error) {
  if (!['facil', 'normal'].includes(elemento.nivel)) error('nivel inválido')
}

// Comprueba la cantidad, el contenido y la unicidad de una lista de textos.
function validarTextos(lista, cantidad, campo, error) {
  if (!Array.isArray(lista) || lista.length !== cantidad || !lista.every(esTexto)) {
    error(`${campo} debe tener ${cantidad} textos no vacíos`)
    return false
  }
  if (new Set(lista.map(normalizar)).size !== cantidad) error(`${campo} debe tener textos distintos`)
  return true
}

// Comprueba los elementos del juego de adivinar imágenes.
export function validarQueEsEsto(lista) {
  return validarLista(lista, 'id', (elemento, error) => {
    validarNivel(elemento, error)
    validarCampo(elemento, 'respuesta', error)
    if (validarTextos(elemento.opciones, 4, 'opciones', error) && esTexto(elemento.respuesta) &&
        !elemento.opciones.some(opcion => normalizar(opcion) === normalizar(elemento.respuesta))) {
      error(`las opciones no incluyen la respuesta "${elemento.respuesta}"`)
    }
    if (('emoji' in elemento) === ('svg' in elemento)) {
      error('debe incluir exactamente uno de emoji o svg')
    } else {
      validarCampo(elemento, 'emoji' in elemento ? 'emoji' : 'svg', error)
    }
  })
}

// Comprueba las frases del juego de probabilidades.
export function validarQuienEsMasProbable(lista) {
  return validarLista(lista, 'texto', () => {})
}

// Comprueba los premios de broma de la tómbola de Barracas.
export function validarPremios(lista) {
  const errores = validarLista(lista, 'id', (elemento, error) => {
    validarCampo(elemento, 'nombre', error)
    validarCampo(elemento, 'icono', error)
    if (!Number.isInteger(elemento.coste) || elemento.coste < 1 || elemento.coste > 40) error('coste debe ser un entero de 1 a 40')
  })
  if (Array.isArray(lista) && lista.length < 30) errores.push('hacen falta al menos 30 premios')
  return errores
}

// Comprueba los retos de Foto reto.
export function validarRetosFoto(lista) {
  return validarLista(lista, 'texto', () => {})
}

// Comprueba las preguntas de gustos de "¿Qué ha contestado…?": cuatro opciones distintas.
export function validarQueHaContestado(lista) {
  return validarLista(lista, 'pregunta', (elemento, error) => {
    validarTextos(elemento.opciones, 4, 'opciones', error)
  })
}

// Comprueba las frases del teléfono escacharrado.
export function validarTelefono(lista) {
  return validarLista(lista, 'texto', () => {})
}

// Comprueba las preguntas y sugerencias del mentiroso.
export function validarMentiroso(lista) {
  return validarLista(lista, 'pregunta', (elemento, error) => {
    validarCampo(elemento, 'respuesta', error)
    if (validarTextos(elemento.sugerencias_nino, 3, 'sugerencias_nino', error) &&
        esTexto(elemento.respuesta) && elemento.sugerencias_nino.some(
          sugerencia => normalizar(sugerencia) === normalizar(elemento.respuesta)
        )) {
      error('las sugerencias deben ser distintas de la respuesta')
    }
    if ('fuente' in elemento && !esTexto(elemento.fuente)) error('fuente debe ser un texto no vacío')
  })
}

// Comprueba las palabras y niveles de Pictionary.
export function validarPictionary(lista) {
  return validarLista(lista, 'palabra', validarNivel)
}

function validarSonidos(lista) {
  return validarLista(lista, 'id', (elemento, error) => {
    validarCampo(elemento, 'pista', error)
    if (validarTextos(elemento.opciones, 4, 'opciones', error) && !elemento.opciones.includes(elemento.respuesta)) {
      error('La respuesta debe aparecer entre las cuatro opciones')
    }
  })
}

function validarComparaciones(lista) {
  return validarLista(lista, 'id', (elemento, error) => {
    validarCampo(elemento, 'pregunta', error)
    validarCampo(elemento, 'fuente', error)
    if (elemento.verificado !== true) error('falta verificar la combinación')
    if (!Array.isArray(elemento.objetos) || elemento.objetos.length !== 4) return error('se necesitan cuatro objetos')
    const valores = new Set()
    for (const objeto of elemento.objetos) {
      if (!esObjeto(objeto)) return error('objeto inválido')
      validarCampo(objeto, 'etiqueta', error)
      validarCampo(objeto, 'unidad', error)
      const { grupos, porGrupo, valor } = objeto
      if (![grupos, porGrupo, valor].every(n => Number.isSafeInteger(n) && n > 0) || grupos * porGrupo !== valor) {
        error('cantidad incorrecta')
      }
      valores.add(valor)
    }
    if (valores.size !== 4) error('los valores deben ser distintos')
  })
}

function validarEstimaciones(lista) {
  return validarLista(lista, 'id', (elemento, error) => {
    for (const campo of ['pregunta', 'unidad', 'escena', 'fuente']) validarCampo(elemento, campo, error)
    if (!['facil', 'normal'].includes(elemento.nivel)) error('nivel desconocido')
    if (elemento.verificado !== true) error('estimación sin verificar')
    const { minimo, maximo, respuesta } = elemento
    if (![minimo, maximo, respuesta].every(Number.isSafeInteger) ||
        minimo < 0 || minimo >= maximo || respuesta < minimo || respuesta > maximo) error('intervalo inválido')
    validarCampo(elemento, 'nota', error)
  })
}

// Comprueba los garabatos iniciales (trazos simples) y los títulos sugeridos de Garabato.
export function validarGarabato(lista) {
  return validarLista(lista, 'id', (elemento, error) => {
    if ('texto' in elemento) return validarCampo(elemento, 'texto', error)
    validarCampo(elemento, 'nombre', error)
    const { trazos } = elemento
    if (!Array.isArray(trazos) || !trazos.length || trazos.length > 3) return error('trazos: de 1 a 3 trazos')
    let puntos = 0
    for (const trazo of trazos) {
      const valido = Array.isArray(trazo) && trazo.length >= 2 && trazo.every(p => esObjeto(p) &&
        [p.x, p.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1))
      if (!valido) return error('trazo con puntos fuera de 0..1')
      puntos += trazo.length
    }
    // Deja sitio al dibujo del jugador: el lienzo admite 256 puntos.
    if (puntos > 48) error('el garabato tiene demasiados puntos')
  })
}

// Cosas sencillas para dibujar en Dibujo a ciegas.
export function validarCosasDibujo(lista) {
  return validarLista(lista, 'texto', (elemento, error) => {
    validarCampo(elemento, 'id', error)
    if (esTexto(elemento.texto) && elemento.texto.length > 40) error('la cosa a dibujar debe ser corta (40 caracteres)')
  })
}

// Siluetas de Calca la forma: trazos normalizados 0..1 con dificultad 1 (fácil) a 3 (difícil).
export function validarFormas(lista) {
  return validarLista(lista, 'id', (elemento, error) => {
    validarCampo(elemento, 'nombre', error)
    if (![1, 2, 3].includes(elemento.dificultad)) error('dificultad debe ser 1, 2 o 3')
    const { trazos } = elemento
    if (!Array.isArray(trazos) || !trazos.length || trazos.length > 3) return error('trazos: de 1 a 3 trazos')
    let puntos = 0
    let largo = 0
    for (const trazo of trazos) {
      const valido = Array.isArray(trazo) && trazo.length >= 2 && trazo.every(p => esObjeto(p) &&
        [p.x, p.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1))
      if (!valido) return error('trazo con puntos fuera de 0..1')
      puntos += trazo.length
      for (let i = 1; i < trazo.length; i++) largo += Math.hypot(trazo[i].x - trazo[i - 1].x, trazo[i].y - trazo[i - 1].y)
    }
    // El lienzo admite 256 puntos entre la silueta y el calco: la silueta debe dejar sitio para repasarla entera.
    if (puntos > 40) error('la silueta tiene demasiados puntos (máximo 40)')
    if (largo > 2.8) error('la silueta es demasiado larga para repasarla (máximo 2.8)')
  })
}

// Canciones de Tararea: título conocido más tres falsas del mismo estilo.
export function validarCanciones(lista) {
  return validarLista(lista, 'titulo', (elemento, error) => {
    validarCampo(elemento, 'id', error)
    validarCampo(elemento, 'estilo', error)
    if (validarTextos(elemento.falsas, 3, 'falsas', error) && esTexto(elemento.titulo) &&
        elemento.falsas.some(falsa => normalizar(falsa) === normalizar(elemento.titulo))) {
      error('las falsas deben ser distintas del título')
    }
  })
}

// Voces de Voces locas (viven en voces.js, no en un JSON de contenido) y sus frases.
export function validarVoces(lista) {
  return validarLista(lista, 'id', (elemento, error) => {
    for (const campo of ['nombre', 'icono', 'consejo']) validarCampo(elemento, campo, error)
  })
}

export function validarFrasesVoces(lista) {
  return validarLista(lista, 'texto', (elemento, error) => {
    validarCampo(elemento, 'id', error)
    if (esTexto(elemento.texto) && elemento.texto.length > 90) error('la frase debe ser corta (90 caracteres)')
  })
}

// Cantes del bingo: una lista por bola (1-90) con al menos tres remates cortos y ninguno repetido.
export function validarCantes(lista) {
  if (!Array.isArray(lista) || lista.length !== 90) return ['debe tener una lista de cantes por cada una de las 90 bolas']
  const errores = []
  const vistos = new Set()
  lista.forEach((cantes, indice) => {
    const bola = `[bola ${indice + 1}]`
    if (!Array.isArray(cantes) || cantes.length < 3) return errores.push(`${bola}: necesita al menos 3 cantes`)
    for (const cante of cantes) {
      if (!esTexto(cante)) errores.push(`${bola}: hay un cante vacío`)
      else if (cante.length >= 60) errores.push(`${bola}: cante demasiado largo: ${cante}`)
      else if (vistos.has(normalizar(cante))) errores.push(`${bola}: cante repetido: ${cante}`)
      else vistos.add(normalizar(cante))
    }
  })
  return errores
}

// Datos de Patata caliente: una pregunta con respuesta numérica y referencias a ambos lados para «mayor o menor».
export function validarPatata(lista) {
  return validarLista(lista, 'id', (elemento, error) => {
    for (const campo of ['pregunta', 'unidad', 'fuente']) validarCampo(elemento, campo, error)
    if (elemento.verificado !== true) error('dato sin verificar')
    const { respuesta, referencias } = elemento
    if (!Number.isSafeInteger(respuesta)) return error('respuesta debe ser un número entero')
    if (!Array.isArray(referencias) || referencias.length < 3 || referencias.length > 5 ||
        !referencias.every(Number.isSafeInteger) || new Set(referencias).size !== referencias.length) {
      return error('referencias debe tener de 3 a 5 enteros distintos')
    }
    if (referencias.includes(respuesta)) error('una referencia no puede ser igual que la respuesta')
    // Con números a los dos lados la verdad puede ser «mayor» o «menor» y se reparte.
    if (!referencias.some(n => n < respuesta) || !referencias.some(n => n > respuesta)) {
      error('hacen falta referencias menores y mayores que la respuesta')
    }
  })
}

export const VALIDADORES = {
  'pasa-la-bomba/datos.json': validarPatata,
  'pasa-la-bomba/demo.json': validarPatata,
  'dibujo-a-ciegas/cosas.json': validarCosasDibujo,
  'dibujo-a-ciegas/demo.json': validarCosasDibujo,
  'calca-la-forma/formas.json': validarFormas,
  'calca-la-forma/demo.json': validarFormas,
  'garabato/garabatos.json': validarGarabato,
  'garabato/titulos.json': validarGarabato,
  'garabato/demo.json': validarGarabato,
  'tararea/canciones.json': validarCanciones,
  'tararea/demo.json': validarCanciones,
  'voces-locas/frases.json': validarFrasesVoces,
  'voces-locas/demo.json': validarFrasesVoces,
  'se-acerca-mas/preguntas.json': validarEstimaciones,
  'se-acerca-mas/demo.json': validarEstimaciones,
  'pictionary-equipos/demo.json': validarPictionary,
  'cual-es-mas/demo.json': validarComparaciones,
  'ordenalos/demo.json': validarComparaciones,
  'que-suena/sonidos.json': validarSonidos,
  'que-suena/demo.json': validarSonidos,
  'zoom-extremo/elementos.json': validarQueEsEsto,
  'zoom-extremo/demo.json': validarQueEsEsto,
  'telefono-escacharrado/demo.json': validarTelefono,
  'telefono-escacharrado/plantillas.json': validarTelefono,
  'que-es-esto/elementos.json': validarQueEsEsto,
  'que-es-esto/demo.json': validarQueEsEsto,
  'quien-es-mas-probable/demo.json': validarQuienEsMasProbable,
  // Las fotos reales están en el directorio de datos; en el repo solo va el ejemplo de la ronda de prueba.
  'quien-es-el-bebe/demo.json': validarQuienEsMasProbable,
  'quien-es-mas-probable/frases.json': validarQuienEsMasProbable,
  'que-ha-contestado/preguntas.json': validarQueHaContestado,
  'que-ha-contestado/demo.json': validarQueHaContestado,
  'el-mentiroso/preguntas.json': validarMentiroso,
  'el-mentiroso/demo.json': validarMentiroso,
  'telefono-escacharrado/frases.json': validarTelefono,
  'pictionary-equipos/palabras.json': validarPictionary,
  'dibuja-y-acierta/demo.json': validarPictionary,
  'foto-reto/retos.json': validarRetosFoto,
  'barracas/premios.json': validarPremios,
  'foto-reto/demo.json': validarRetosFoto,
}

// Comprueba los recursos SVG y avisa si faltan elementos por nivel.
function revisarContenido(raiz, ruta, datos, errores, avisos) {
  if (!Array.isArray(datos)) return
  if (ruta.endsWith('/que-suena/sonidos.json')) {
    datos.forEach((elemento, posicion) => {
      if (!esObjeto(elemento) || elemento.audio === undefined) return
      if (!/^[\w-]+\.mp3$/.test(elemento.audio) || !existsSync(resolve(raiz, `${RUTA_DATOS}/que-suena/audios`, elemento.audio))) {
        errores.push(`${ruta} [${posicion}]: no existe el audio "${elemento.audio}"`)
      }
      if (!esTexto(elemento.credito)) errores.push(`${ruta} [${posicion}]: el sonido no cita a su autor`)
    })
  }
  const [, juego] = ruta.match(/\/(que-es-esto|zoom-extremo)\/elementos\.json$/) ?? []
  if (juego) {
    datos.forEach((elemento, posicion) => {
      if (!esObjeto(elemento) || elemento.foto === undefined) return
      const nombre = elemento.foto
      if (!/^[\w-]+\.jpg$/.test(nombre) || !existsSync(resolve(raiz, `${RUTA_DATOS}/${juego}/fotos`, nombre))) {
        errores.push(`${ruta} [${posicion}]: no existe la foto "${nombre}"`)
      }
      if (!esTexto(elemento.credito)) errores.push(`${ruta} [${posicion}]: la foto no cita a su autor`)
    })
  }
  if (ruta.startsWith(`${RUTA_DATOS}/que-es-esto/`)) {
    datos.forEach((elemento, posicion) => {
      if (!esObjeto(elemento) || !esTexto(elemento.svg)) return
      const base = resolve(raiz, `${RUTA_DATOS}/que-es-esto/svg`)
      const destino = resolve(base, elemento.svg)
      // Impide que el nombre del SVG escape del directorio de recursos.
      if (!destino.startsWith(base + sep) || !existsSync(destino)) {
        errores.push(`${ruta} [${posicion}]: no existe el svg "${elemento.svg}"`)
      }
    })
  }
  if (![`${RUTA_DATOS}/que-es-esto/elementos.json`, `${RUTA_DATOS}/pictionary-equipos/palabras.json`].includes(ruta)) return
  const minimo = ruta.includes('pictionary') ? 30 : 10
  for (const nivel of ['facil', 'normal']) {
    const cantidad = datos.filter(elemento => elemento?.nivel === nivel).length
    // La falta de contenido recomendado es un aviso, no invalida el archivo.
    if (cantidad < minimo) {
      avisos.push(`${ruta}: solo hay ${cantidad} elementos de nivel ${nivel} (se esperan ${minimo})`)
    }
  }
}

// Recorre los archivos del proyecto y reúne errores, avisos y aciertos.
export function validarTodo(raiz = process.cwd()) {
  const errores = []
  const avisos = []
  const correctos = []
  let revisados = 0

  // Parsea y valida un archivo; un JSON roto siempre es un error.
  function revisar(ruta, validar) {
    revisados++
    let datos
    try {
      datos = JSON.parse(readFileSync(join(raiz, ruta), 'utf8'))
    } catch (error) {
      errores.push(`${ruta}: ${error.message}`)
      return
    }
    const anteriores = errores.length
    // Los archivos desconocidos se parsean, pero solo generan un aviso.
    if (!validar) avisos.push(`${ruta}: sin validador`)
    else {
      for (const error of validar(datos)) {
        errores.push(`${ruta}${error.startsWith('[') ? ' ' : ': '}${error}`)
      }
    }
    revisarContenido(raiz, ruta, datos, errores, avisos)
    if (errores.length === anteriores) correctos.push(ruta)
  }

  // Recorre recursivamente los JSON de contenido.
  function recorrer(directorio, relativa = '') {
    if (!existsSync(directorio)) return
    for (const entrada of readdirSync(directorio, { withFileTypes: true })) {
      const ruta = relativa ? `${relativa}/${entrada.name}` : entrada.name
      if (entrada.isDirectory()) recorrer(join(directorio, entrada.name), ruta)
      else if (entrada.isFile() && entrada.name.endsWith('.json')) revisar(`${RUTA_DATOS}/${ruta}`, VALIDADORES[ruta])
    }
  }
  recorrer(join(raiz, RUTA_DATOS))
  const juegos = join(raiz, RUTA_MINIJUEGOS)
  if (existsSync(juegos)) {
    for (const entrada of readdirSync(juegos, { withFileTypes: true })) {
      if (entrada.isDirectory()) {
        revisar(`${RUTA_MINIJUEGOS}/${entrada.name}/meta.json`, meta => validarMeta(meta, entrada.name))
      }
    }
  }
  const apps = join(raiz, 'apps')
  if (existsSync(apps)) {
    for (const entrada of readdirSync(apps, { withFileTypes: true })) {
      const ruta = `apps/${entrada.name}/manifest.json`
      if (entrada.isDirectory() && existsSync(join(raiz, ruta))) {
        revisar(ruta, manifest => validarManifest(manifest, entrada.name))
      }
    }
  }
  const cantes = 'apps/bingo/presentador/cantes.json'
  if (existsSync(join(raiz, cantes))) revisar(cantes, validarCantes)
  return { errores, revisados, avisos, correctos }
}

// Imprime el informe solo cuando el módulo se ejecuta directamente.
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const resultado = validarTodo()
  for (const ruta of resultado.correctos) console.log(`✔ ${ruta}`)
  for (const error of resultado.errores) console.log(`✖ ${error}`)
  for (const aviso of resultado.avisos) console.log(`⚠ ${aviso}`)
  console.log(`Revisados ${resultado.revisados} archivos: ${resultado.errores.length} error(es), ` +
    `${resultado.avisos.length} aviso(s).`)
  if (resultado.errores.length) process.exitCode = 1
}
