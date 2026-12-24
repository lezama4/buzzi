// Frases del presentador escritas por una IA (NaN Builders, API compatible con OpenAI).
// Es un extra: sin clave, sin Internet o si tarda, el presentador compone sus frases como siempre.
// Privacidad: fuera del portátil no sale ningún nombre. Los jugadores van como J1, J2… y el nombre se
// pone aquí, al recibir la frase. Nunca se envían fotos, voces ni nada del perfil.
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const PLAZO_MS = 25_000
const RITMO_MS = 60_000 // como mucho una petición por minuto de juego
const DESCANSO_MS = 5 * 60_000 // tras un fallo
const FRASES = 14
// Momentos que se repiten en cualquier juego; el presentador usa la frase si llega uno así de ese jugador.
const TIPOS = {
  'acierto-espectacular': 'acaba de acertar', 'fallo-tonto': 'acaba de fallar', 'racha-buena': 'lleva varios aciertos seguidos',
  'racha-mala': 'lleva varios fallos seguidos', 'va-ganando': 'va en cabeza', 'va-perdiendo': 'va en última posición',
  remontada: 'está remontando',
}
// Comentarios que no van para nadie en concreto.
const TIPOS_GENERALES = {
  'acierto-espectacular': 'alguien acierta a la primera', 'fallo-tonto': 'nadie acierta', empate: 'hay empate en cabeza',
  tension: 'está todo muy igualado', aburrimiento: 'hace rato que no pasa nada', 'puntos-dobles': 'esta ronda vale el doble',
}
const NO_SON_DE_TEXTO = /embed|whisper|tts|speech|audio|image|vision-only|rerank|moderation|diffusion|flux/i
// Red de seguridad por si el modelo se sale del tono: es una tele con un niño de 10 años delante.
const PROHIBIDO = /\b(?:mierda|joder|put[ao]s?|cabr[oó]n|gilipollas|imb[eé]cil|idiota|est[uú]pid[ao]|tont[ao]s?|in[uú]til|gord[ao]|fe[ao]|viej[ao]|muert[eo]|matar|sexo|sexy|borrach[ao]|cerveza|vino|droga|dios|pol[ií]tic[ao])\b|https?:|www\./i

export function leerClaveNan(texto) {
  const linea = texto.split(/\r?\n/).find(renglon => /^\s*NAN_API_KEY\s*=/.test(renglon))
  const valor = linea?.slice(linea.indexOf('=') + 1).trim().replace(/^(['"])(.*)\1$/, '$2')
  return /^[\x21-\x7e]{10,300}$/.test(valor ?? '') ? valor : null
}

// Lo que se cuenta fuera: apodos, puesto y racha. Ni nombres ni ids.
export function describirPartida({ jugadores = [] } = {}, juego = 'un minijuego') {
  const lineas = jugadores.map(({ puesto, racha }, i) => {
    const marcha = racha >= 2 ? `, lleva ${racha} aciertos seguidos` : racha <= -2 ? `, lleva ${-racha} fallos seguidos` : ''
    return `J${i + 1}: puesto ${puesto}${marcha}`
  })
  return `Juego: ${juego}.\n${lineas.join('\n')}`
}

function instrucciones(cuantos) {
  const listar = (tipos, quien = '') => Object.entries(tipos).map(([tipo, momento]) => `- "${tipo}": ${quien}${momento}`).join('\n')
  return `Eres el presentador de un concurso familiar en la tele, con humor blanco y cariñoso. Juegan ${cuantos} personas de 10 a 80 años.
Escribe ${FRASES} frases en español de España, para momentos que pueden pasar enseguida: la mitad sobre un jugador y la mitad para todos.
Sobre un jugador:
${listar(TIPOS, 'el jugador ')}
Para todos ("jugador": null, sin nombrar a nadie):
${listar(TIPOS_GENERALES)}
Reglas: máximo 16 palabras. Nombra al jugador solo como {J1}, {J2}… Trátalo en neutro: no des a entender si es hombre o mujer, ni su edad.
Nada de cifras, insultos, burlas hirientes, alcohol, religión ni política. Que suenen distintas y con gracia.
Responde solo con JSON: [{"tipo":"va-ganando","jugador":"J1","texto":"..."},{"tipo":"empate","jugador":null,"texto":"..."}]`
}

// El modelo puede envolver el JSON en texto, en un bloque de código o en su razonamiento.
export function leerFrases(respuesta, jugadores) {
  const limpio = String(respuesta ?? '').replace(/<think>[\s\S]*?<\/think>/g, '')
  const inicio = limpio.indexOf('[')
  const fin = limpio.lastIndexOf(']')
  if (inicio < 0 || fin <= inicio) return []
  let lista
  try {
    lista = JSON.parse(limpio.slice(inicio, fin + 1))
  } catch {
    return []
  }
  if (!Array.isArray(lista)) return []
  return lista.slice(0, 20).flatMap(entrada => {
    const general = entrada?.jugador === null
    const indice = Number(/^J([1-9])$/.exec(entrada?.jugador)?.[1]) - 1
    const jugador = jugadores[indice]
    if ((!jugador && !general) || !Object.hasOwn(general ? TIPOS_GENERALES : TIPOS, entrada.tipo) || typeof entrada.texto !== 'string') return []
    if (PROHIBIDO.test(entrada.texto) || /\d/.test(entrada.texto.replace(/\{?J[1-9]\}?/g, ''))) return []
    // Una frase para todos que nombra a alguien diría algo que quizá no es verdad.
    if (general && /J[1-9]/.test(entrada.texto)) return []
    let desconocido = false
    const texto = entrada.texto.replace(/\{?\bJ([1-9])\b\}?/g, (_, n) => {
      const nombre = jugadores[n - 1]?.nombre
      if (!nombre) desconocido = true
      return nombre ?? ''
    }).trim()
    return desconocido || !texto ? [] : [{ tipo: entrada.tipo, ...(general ? {} : { jugadorId: jugador.id }), texto, tono: 'chiste' }]
  })
}

export function crearNan({ url, modelos = [], dirDatos, carpetaConfig = process.env.KABIGAMES_CONFIG || join(dirname(dirDatos), 'config'),
  pedir = fetch, ahora = () => performance.now() }) {
  let estado = 'comprobando'
  let claveActual = null
  let elegido = null
  let detalle = null
  let recibidas = 0
  let enCurso = false
  let proxima = 0

  async function llamar(ruta, clave, cuerpo) {
    const respuesta = await pedir(url.replace(/\/$/, '') + ruta, {
      method: cuerpo ? 'POST' : 'GET', signal: AbortSignal.timeout(PLAZO_MS), redirect: 'error',
      headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
      ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
    })
    // Nunca se guarda ni se enseña lo que conteste el servidor en un error: podría repetir la clave.
    if (!respuesta.ok) throw Object.assign(new Error('NaN'), { codigo: respuesta.status })
    return respuesta.json()
  }

  async function elegirModelo(clave) {
    if (elegido) return elegido
    const { data } = await llamar('/models', clave)
    const ids = (Array.isArray(data) ? data : []).map(({ id }) => id).filter(id => typeof id === 'string' && !NO_SON_DE_TEXTO.test(id))
    // Por orden de preferencia. Si no está ninguno no se coge otro cualquiera: podría gastar muchos créditos.
    const preferido = modelos.map(nombre => ids.find(id => id === nombre) ?? ids.find(id => id.split('/').at(-1).startsWith(nombre))).find(Boolean)
    const modelo = modelos.length ? preferido : ids[0]
    if (!modelo) throw Object.assign(new Error('NaN'), { codigo: 'sin-modelo' })
    elegido = modelo
    return elegido
  }

  function anotarFallo(error) {
    proxima = ahora() + DESCANSO_MS
    estado = [401, 403].includes(error.codigo) ? 'clave' : error.codigo === 'sin-modelo' ? 'sin-modelo' : error.codigo ? 'servicio' : 'sin-internet'
    detalle = Number.isInteger(error.codigo) ? `código ${error.codigo}` : null
  }

  // Lee la clave del disco cada vez, para no tener que reiniciar al ponerla. Una clave nueva empieza de cero.
  async function leerClave() {
    let texto = ''
    let ilegible = false
    try {
      texto = await readFile(join(carpetaConfig, '.env'), 'utf8')
    } catch (error) {
      ilegible = error.code !== 'ENOENT'
    }
    const clave = leerClaveNan(texto)
    if (!clave) estado = ilegible ? 'ilegible' : 'sin-clave'
    if (clave !== claveActual) {
      claveActual = clave
      elegido = null
      detalle = null
      proxima = 0
      if (clave) estado = 'comprobando'
    }
    return clave
  }

  // Comprueba la clave sin esperar a que haya una partida (pedir la lista de modelos no gasta). Nunca lanza.
  async function comprobar() {
    if (enCurso) return
    enCurso = true
    try {
      const clave = await leerClave()
      if (!clave || elegido || ahora() < proxima) return
      await elegirModelo(clave)
      estado = 'preparada'
      detalle = null
    } catch (error) {
      anotarFallo(error)
    } finally {
      enCurso = false
    }
  }

  // Pide frases para lo que puede pasar ahora. Devuelve [] si no toca, no hay clave o algo falla: nunca lanza.
  async function frases(contexto, juego) {
    const jugadores = contexto?.jugadores ?? []
    if (enCurso || jugadores.length < 2) return []
    enCurso = true
    try {
      const clave = await leerClave()
      if (!clave || ahora() < proxima) return []
      proxima = ahora() + RITMO_MS
      const respuesta = await llamar('/chat/completions', clave, {
        model: await elegirModelo(clave), temperature: 0.9, max_tokens: 1500,
        messages: [{ role: 'system', content: instrucciones(jugadores.length) }, { role: 'user', content: describirPartida(contexto, juego) }],
      })
      const nuevas = leerFrases(respuesta?.choices?.[0]?.message?.content, jugadores)
      estado = 'listo'
      detalle = nuevas.length ? null : 'la última respuesta no servía'
      recibidas += nuevas.length
      return nuevas
    } catch (error) {
      anotarFallo(error)
      return []
    } finally {
      enCurso = false
    }
  }

  return { frases, comprobar, get estado() { return { estado, modelo: elegido, detalle, recibidas } } }
}
