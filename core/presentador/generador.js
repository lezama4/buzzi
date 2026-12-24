// Generador local de frases del presentador.
//
// El banco de core/presentador/frases/ tiene frases fijas. Este módulo compone frases NUEVAS durante la noche:
//   [arranque] + núcleo + [remate]
// - El núcleo (piezas.json → nucleos.<tipo>) lleva marcadores {…} que se rellenan con lo que está pasando de
//   verdad: quién manda y por cuánto, rachas, remontadas, empates, ronda, victorias de la noche...
// - Arranques y remates son exclamaciones y coletillas sueltas, agrupadas por ambiente (bueno, malo, tenso, neutro).
// Un núcleo solo se usa si TODOS sus marcadores tienen valor, así nunca se dice algo que no ha ocurrido.
//
// Género: config/jugadores.json no guarda el género de los perfiles, así que todas las piezas son neutras
// (nada de adjetivos sobre la persona). El número sí se concuerda aquí ("1 punto", "2 puntos").
//
// PUNTO DE ENGANCHE PARA LA IA DE NaN (docs/AMPLIACION_03.md §A), todavía sin implementar la llamada:
//   1. Una cola asíncrona del backend pide el contexto con `presentador.contexto()` (solo nombres y marcador;
//      nunca fotos ni audio) y llama a NaN con timeout.
//   2. Si la respuesta llega a tiempo, la entrega con `presentador.aportar({ tipo, texto, jugadorId?, tono? })`.
//   3. La siguiente frase generada de ese tipo usa la aportada. Si no llega nada, o llega tarde (caduca a los
//      CADUCIDAD_APORTE eventos), este generador compone la suya como hasta ahora: es el respaldo local.
// Nada de esto bloquea el bucle: `aportar` solo guarda el texto en memoria y `generar` es síncrono y corto.

import { readFileSync } from 'node:fs'

const LIMITE = 110
// La tele se lee desde el sofá: ninguna frase llega a las 20 palabras.
const MAX_PALABRAS = 19
const MAX_APORTES = 20
// Las frases van atadas a un momento y a un jugador, así que siguen siendo verdad cuando se usan.
const CADUCIDAD_APORTE = 12
const RECIENTES = { nucleos: 10, arranques: 6, remates: 6 }
const TONOS = new Set(['burla', 'animo', 'chiste', 'rima', 'dato'])
const MARCADOR = /\{([a-z]+)\}/g
const AMBIENTE = {
  'acierto-espectacular': 'bueno', 'racha-buena': 'bueno', 'va-ganando': 'bueno', remontada: 'bueno', podio: 'bueno',
  'fallo-tonto': 'malo', 'racha-mala': 'malo', 'va-perdiendo': 'malo', casi: 'malo',
  empate: 'tenso', tension: 'tenso', inicio: 'neutro', final: 'neutro',
  meta: 'bueno', 'bingo-va-ganando': 'bueno', 'bingo-va-perdiendo': 'malo', 'bingo-falta-una': 'tenso',
  comida: 'bueno', 'tres-seises': 'malo', 'quien-duelo': 'bueno', 'quien-final': 'tenso',
}
// Las rachas las anuncia el comentarista del núcleo después de los aciertos o fallos que ya se han contado
// aquí: `racha-buena` y `racha-mala` no suman otra vez.
const ACIERTOS = new Set(['acierto-espectacular', 'bingo'])
const FALLOS = new Set(['fallo-tonto'])
// El índice es el número de partida de la noche o el puesto en el marcador.
const ORDINALES = [null, null, 'segunda', 'tercera', 'cuarta', 'quinta', 'sexta', 'séptima', 'octava', 'novena', 'décima']
const PUESTOS = [null, null, 'el segundo puesto', 'el tercer puesto', 'el cuarto puesto', 'el quinto puesto']
// Cómo se cuenta lo que queda según el juego (datos.unidad): [queda una, plural, la última].
// Sin unidad son rondas; las carreras cuentan vueltas, el bingo bolas, el parchís fichas y los penaltis tiros (carreras y penaltis aún no la envían).
const UNIDADES = {
  ronda: ['queda una ronda', 'rondas', 'la última ronda'],
  vuelta: ['queda una vuelta', 'vueltas', 'la última vuelta'],
  bola: ['queda una bola', 'bolas', 'la última bola'],
  ficha: ['queda una ficha', 'fichas', 'la última ficha'],
  tiro: ['queda un tiro', 'tiros', 'el último tiro'],
}
// Límites al restaurar la memoria guardada en el checkpoint: nunca se confía en un archivo.
const MAX_FICHAS = 20
const CAMPOS_FICHA = ['racha', 'rota', 'aciertos', 'victorias', 'peor']
const CAMPOS_NOCHE = ['eventos', 'partidas', 'empates']

let piezasLocales
function cargarPiezas() {
  piezasLocales ??= JSON.parse(readFileSync(new URL('./piezas.json', import.meta.url), 'utf8'))
  return piezasLocales
}

const marcadoresDe = texto => [...texto.matchAll(MARCADOR)].map(([, clave]) => clave)

// "1 punto", "2 puntos": la concordancia de número se resuelve antes de rellenar la plantilla.
function contar(cantidad, palabra) {
  if (!Number.isInteger(cantidad) || cantidad < 1) return undefined
  return cantidad === 1 ? `1 ${palabra}` : `${cantidad} ${palabra}s`
}

function enumerar(nombres) {
  if (nombres.length < 2) return nombres[0]
  return `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}`
}

function palabras(texto) {
  return texto.trim().split(/\s+/).length
}

// Cabe en el globo y se lee de un vistazo.
function cabe(texto) {
  return texto.length <= LIMITE && palabras(texto) <= MAX_PALABRAS
}

function textoCorto(valor) {
  return typeof valor === 'string' && valor.trim() && valor.length <= 30 ? valor.trim() : undefined
}

// Marcador ordenado; sin puntos repartidos todavía no hay ni líder ni puestos.
function clasificar(perfiles) {
  const orden = perfiles.filter(perfil => Number.isFinite(perfil.puntos)).sort((a, b) => b.puntos - a.puntos)
  if (orden.length < 2 || orden[0].puntos <= 0) return []
  return orden
}

function puestoDe(orden, id) {
  const perfil = orden.find(candidato => candidato.id === id)
  if (!perfil) return 0
  return 1 + orden.filter(otro => otro.puntos > perfil.puntos).length
}

export function crearGenerador({ aleatorio = Math.random, piezas = cargarPiezas() } = {}) {
  const memoria = new Map()
  const noche = { eventos: 0, partidas: 0, empates: 0, ganador: undefined, campeon: undefined }
  const recientes = { nucleos: [], arranques: [], remates: [] }
  const aportes = []
  let formaAnterior

  function ficha(id) {
    if (!memoria.has(id)) memoria.set(id, { racha: 0, rota: 0, aciertos: 0, victorias: 0, peor: 0 })
    return memoria.get(id)
  }

  function sortear(lista) {
    return lista[Math.min(lista.length - 1, Math.floor(aleatorio() * lista.length))]
  }

  function recordar(grupo, texto) {
    recientes[grupo].push(texto)
    if (recientes[grupo].length > RECIENTES[grupo]) recientes[grupo].shift()
  }

  // Guarda el peor puesto de cada uno en esta partida: así se sabe después quién ha remontado.
  function observar(perfiles) {
    const orden = clasificar(perfiles)
    for (const { id } of orden) {
      const datos = ficha(id)
      datos.peor = Math.max(datos.peor, puestoDe(orden, id))
    }
  }

  // Apunta lo que ocurre aunque luego el presentador no llegue a comentarlo.
  function anotar(tipo, jugadorId, perfiles = []) {
    noche.eventos++
    if (tipo === 'inicio') {
      noche.partidas++
      noche.campeon = noche.ganador
      for (const datos of memoria.values()) datos.peor = 0
    }
    if (tipo === 'empate') noche.empates++
    if (jugadorId) anotarJugada(tipo, ficha(jugadorId), jugadorId)
    observar(perfiles)
  }

  function anotarJugada(tipo, datos, jugadorId) {
    if (tipo === 'podio') {
      datos.victorias++
      noche.ganador = jugadorId
    }
    if (ACIERTOS.has(tipo)) {
      datos.rota = 0
      datos.racha = Math.max(datos.racha, 0) + 1
      datos.aciertos++
    }
    if (FALLOS.has(tipo)) {
      // La racha que se acaba de romper solo vale para comentar este fallo.
      datos.rota = datos.racha >= 2 ? datos.racha : 0
      datos.racha = Math.min(datos.racha, 0) - 1
    }
  }

  // Cuanto más avanza la noche, más frases compuestas y menos del banco (que nunca desaparece del todo).
  function peso() {
    return Math.min(0.7, 0.12 + 0.025 * noche.eventos + 0.06 * Math.max(0, noche.partidas - 1))
  }

  function valoresDelMarcador(orden, jugadorId, nombres) {
    const [primero, segundo, tercero] = orden
    if (!primero) return {}
    const hayLider = primero.puntos > segundo.puntos
    const empatados = orden.filter(perfil => perfil.puntos === primero.puntos)
    const soyLider = hayLider && primero.id === jugadorId
    const yo = orden.find(perfil => perfil.id === jugadorId)
    const segundoClaro = !tercero || segundo.puntos > tercero.puntos
    return {
      lider: hayLider && !soyLider ? nombres.get(primero.id) : undefined,
      margen: hayLider ? contar(primero.puntos - segundo.puntos, 'punto') : undefined,
      ventaja: soyLider ? contar(primero.puntos - segundo.puntos, 'punto') : undefined,
      perseguidor: soyLider && segundoClaro ? nombres.get(segundo.id) : undefined,
      distancia: hayLider && yo && !soyLider ? contar(primero.puntos - yo.puntos, 'punto') : undefined,
      igualados: empatados.length === 2 || empatados.length === 3
        ? enumerar(empatados.map(perfil => nombres.get(perfil.id))) : undefined,
    }
  }

  function valoresDeLaMemoria(orden, jugadorId, perfiles) {
    if (!jugadorId) return {}
    const datos = ficha(jugadorId)
    const puesto = puestoDe(orden, jugadorId)
    const ultimo = perfiles.length >= 3 && datos.peor === perfiles.length
    return {
      racha: datos.racha >= 2 ? datos.racha : undefined,
      malas: datos.racha <= -2 ? -datos.racha : undefined,
      rota: datos.rota || undefined,
      aciertos: datos.aciertos >= 3 ? datos.aciertos : undefined,
      victorias: contar(datos.victorias, 'victoria'),
      desde: puesto > 0 && datos.peor > puesto ? (ultimo ? 'el último puesto' : PUESTOS[datos.peor]) : undefined,
    }
  }

  function valoresDeLaPartida(datos, partida) {
    const ronda = Number.isInteger(datos.ronda) && datos.ronda >= 1 ? datos.ronda : undefined
    const quedan = ronda && Number.isInteger(datos.rondas) ? datos.rondas - ronda : undefined
    const unidad = Object.hasOwn(UNIDADES, datos.unidad ?? 'ronda') ? datos.unidad ?? 'ronda' : undefined
    const [una, plural, ultima] = UNIDADES[unidad] ?? []
    return {
      juego: textoCorto(datos.juego) ?? textoCorto(partida.juego),
      // "Ronda 3" solo se dice cuando de verdad son rondas; lo que queda se cuenta en la unidad del juego.
      ronda: unidad === 'ronda' ? ronda : undefined,
      restan: !unidad ? undefined : quedan === 1 ? una : quedan > 1 ? `quedan ${quedan} ${plural}` : undefined,
      ultima: unidad && quedan === 0 ? ultima : undefined,
      partida: ORDINALES[noche.partidas] ?? undefined,
      empates: noche.empates >= 2 ? noche.empates : undefined,
      // Bingo: bolas que han salido ya.
      bolas: contar(datos.bolas, 'bola'),
    }
  }

  // Bingo: lo que lleva tachado el jugador aludido y lo que le falta para completar el cartón.
  function valoresDelCarton(datos, aludido) {
    if (!aludido) return {}
    return { llevados: contar(datos.llevados, 'número'), faltan: contar(datos.faltan, 'número') }
  }

  // Todos los datos que una plantilla puede pedir. Lo que no se sabe queda sin valor y descarta la plantilla.
  function valores({ jugadorId, mencionar = true, perfiles = [], datos = {}, partida = {} }) {
    const nombres = new Map(perfiles.map(perfil => [perfil.id, perfil.nombre]))
    const orden = clasificar(perfiles)
    // Si no toca nombrar a este jugador (reparto justo), tampoco se cuentan sus rachas ni su ventaja.
    const aludido = mencionar && nombres.get(jugadorId) ? jugadorId : undefined
    const yo = perfiles.find(perfil => perfil.id === aludido)
    const campeon = noche.campeon !== jugadorId ? nombres.get(noche.campeon) : undefined
    return {
      ...valoresDelMarcador(orden, aludido, nombres),
      ...valoresDeLaMemoria(orden, aludido, perfiles),
      ...valoresDeLaPartida(datos ?? {}, partida ?? {}),
      ...valoresDelCarton(datos ?? {}, aludido),
      nombre: yo?.nombre,
      puntos: contar(yo?.puntos, 'punto'),
      campeon,
    }
  }

  function aplicable(nucleo, datos) {
    const pedidos = [...marcadoresDe(nucleo.texto), ...(nucleo.si ?? [])]
    return pedidos.every(clave => datos[clave] !== undefined) && !recientes.nucleos.includes(nucleo.texto)
  }

  // Los núcleos con contexto (algo más que el nombre) ganan peso según avanza la noche.
  function elegirNucleo(tipo, datos) {
    const candidatos = (piezas.nucleos[tipo] ?? []).filter(nucleo => aplicable(nucleo, datos))
    const conContexto = candidatos.filter(nucleo =>
      nucleo.si?.length || marcadoresDe(nucleo.texto).some(clave => clave !== 'nombre'))
    const preferir = aleatorio() < Math.min(0.9, 0.4 + 0.05 * noche.eventos)
    if (conContexto.length && preferir) return sortear(conContexto)
    return candidatos.length ? sortear(candidatos) : undefined
  }

  function elegirPieza(grupo, ambiente) {
    const lista = [...(piezas[grupo][ambiente] ?? []), ...(piezas[grupo].neutro ?? [])]
    const libres = lista.filter(texto => !recientes[grupo].includes(texto))
    return libres.length ? sortear(libres) : undefined
  }

  // Formas: n (núcleo solo), an (arranque + núcleo), nr (núcleo + remate) y anr. Nunca dos veces seguidas la misma.
  function componer(nucleo, texto, tipo) {
    const ambiente = AMBIENTE[tipo] ?? 'neutro'
    const formas = ['n', 'an', 'nr', 'anr'].filter(forma => forma !== formaAnterior)
    // Los comentarios del bingo se dicen en voz alta entre bola y bola: van sin arranque ni remate.
    const forma = nucleo.tono === 'rima' || tipo.startsWith('bingo-') ? 'n' : sortear(formas)
    let arranque = forma.includes('a') ? elegirPieza('arranques', ambiente) : undefined
    let remate = forma.includes('r') ? elegirPieza('remates', ambiente) : undefined
    const unir = () => [arranque, texto, remate].filter(Boolean).join(' ')
    // Si no cabe en el globo, se quita primero el remate y después el arranque.
    if (!cabe(unir())) remate = undefined
    if (!cabe(unir())) arranque = undefined
    formaAnterior = (arranque ? 'a' : '') + 'n' + (remate ? 'r' : '')
    if (arranque) recordar('arranques', arranque)
    if (remate) recordar('remates', remate)
    return unir()
  }

  function componerLocal(tipo, contexto) {
    const datos = valores(contexto)
    const nucleo = elegirNucleo(tipo, datos)
    if (!nucleo) return undefined
    const texto = nucleo.texto.replace(MARCADOR, (_, clave) => datos[clave])
    if (!cabe(texto)) return undefined
    recordar('nucleos', nucleo.texto)
    return { texto: componer(nucleo, texto, tipo), tono: nucleo.tono }
  }

  // Una frase aportada desde fuera (NaN) tiene preferencia si es de este tipo, de este jugador y aún es reciente.
  function buscarAporte(tipo, { jugadorId, mencionar = true } = {}) {
    const vigentes = aportes.filter(aporte => noche.eventos - aporte.evento <= CADUCIDAD_APORTE)
    aportes.splice(0, aportes.length, ...vigentes)
    return aportes.findIndex(aporte => aporte.tipo === tipo &&
      (!aporte.jugadorId || (mencionar && aporte.jugadorId === jugadorId)))
  }

  const tieneAporte = (tipo, contexto) => buscarAporte(tipo, contexto) >= 0

  function tomarAporte(tipo, contexto) {
    const indice = buscarAporte(tipo, contexto)
    if (indice < 0) return undefined
    const [{ texto, tono }] = aportes.splice(indice, 1)
    return { texto, tono, externa: true }
  }

  // Devuelve { texto, tono } o undefined si para este tipo o este momento no hay nada que componer.
  function generar(tipo, contexto = {}) {
    return tomarAporte(tipo, contexto) ?? componerLocal(tipo, contexto)
  }

  // Entrada de frases externas. No se fía de quien llama: valida forma y tamaño, y limita la memoria.
  function aportar(frase) {
    const texto = typeof frase?.texto === 'string' ? frase.texto.trim() : ''
    if (typeof frase?.tipo !== 'string' || !texto || !cabe(texto) || /[{}<>]/.test(texto)) return false
    const jugadorId = typeof frase.jugadorId === 'string' ? frase.jugadorId : undefined
    const tono = TONOS.has(frase.tono) ? frase.tono : 'chiste'
    aportes.push({ tipo: frase.tipo, texto, jugadorId, tono, evento: noche.eventos })
    if (aportes.length > MAX_APORTES) aportes.shift()
    return true
  }

  // Resumen de la noche para quien quiera pedir frases fuera (solo nombres y marcador).
  function contexto(perfiles = []) {
    const orden = clasificar(perfiles)
    return {
      partidas: noche.partidas, eventos: noche.eventos, empates: noche.empates, campeon: noche.campeon,
      jugadores: perfiles.map(({ id, nombre, puntos }) => {
        const { racha, aciertos, victorias } = ficha(id)
        return { id, nombre, puntos, puesto: puestoDe(orden, id), racha, aciertos, victorias }
      }),
    }
  }

  // Memoria de la noche para el checkpoint de sesión: solo números e ids, nada de frases.
  function exportar() {
    return {
      noche: { ...noche },
      jugadores: Object.fromEntries([...memoria].map(([id, datos]) => [id, { ...datos }])),
    }
  }

  // Recupera lo exportado tras un reinicio. Lo que no tenga la forma esperada se ignora sin romper nada.
  function restaurar(guardado) {
    const idValido = id => typeof id === 'string' && id.length > 0 && id.length <= 40
    const entero = valor => Number.isSafeInteger(valor) && Math.abs(valor) <= 100000
    for (const campo of CAMPOS_NOCHE) {
      if (entero(guardado?.noche?.[campo]) && guardado.noche[campo] >= 0) noche[campo] = guardado.noche[campo]
    }
    for (const campo of ['ganador', 'campeon']) {
      if (idValido(guardado?.noche?.[campo])) noche[campo] = guardado.noche[campo]
    }
    const fichas = guardado?.jugadores && typeof guardado.jugadores === 'object' ? Object.entries(guardado.jugadores) : []
    for (const [id, datos] of fichas.slice(0, MAX_FICHAS)) {
      if (!idValido(id) || !CAMPOS_FICHA.every(campo => entero(datos?.[campo]))) continue
      Object.assign(ficha(id), Object.fromEntries(CAMPOS_FICHA.map(campo => [campo, datos[campo]])))
    }
  }

  return { anotar, peso, generar, aportar, tieneAporte, contexto, exportar, restaurar }
}
