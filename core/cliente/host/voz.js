// Cola de voz de la tele: una sola voz local (speechSynthesis) que nunca se pisa a sí misma.
//
// Hay dos clases de frase:
// - Anuncio: lo que no puede esperar (la explicación de un juego, el canto de una bola del bingo). Solo se
//   guarda el último; un anuncio nuevo sustituye al anterior.
// - Comentario: la frase del globo del presentador. Va detrás de los anuncios, no empieza si no le da tiempo
//   a terminar antes de la siguiente bola y se descarta si se queda viejo.
// Un comentario que ya suena no se corta en seco: el anuncio le espera un poco (ESPERA_ANUNCIO) y solo
// entonces lo interrumpe. Por eso un comentario nunca se oye a la vez que el canto de un número.

// Duración estimada de una frase. Depende de la voz instalada en el portátil: ajustar aquí si se queda corta.
const MS_POR_LETRA = 70
const MS_ARRANQUE = 400
const ESPERA_ANUNCIO = 3000
// Los comentarios se dicen un poco más deprisa para que quepan entre bola y bola.
const RITMO_COMENTARIO = 1.1
// Un anuncio que ha tenido que esperar más que esto se dice en su forma breve (la bola sin su cante),
// para acabar antes de que llegue el siguiente.
const RETRASO_BREVE = 700
const CADUCIDAD_COMENTARIO = 6000
const MAX_COMENTARIOS = 4
// Si la bola anunciada no llega (pausa o final de partida), el plazo deja de contar pasado este margen.
const MARGEN_PLAZO = 1000
// Algunos motores ignoran speak() si llega justo después de cancel().
const PAUSA_TRAS_CANCELAR = 50
const REVISION = 400

const idioma = ({ lang }) => lang.replace('_', '-').toLowerCase()

export function duracionEstimada(texto, ritmo = 1) {
  return MS_ARRANQUE + texto.length * MS_POR_LETRA / ritmo
}

export function crearVoz({
  sintesis, crearMensaje, silenciada = () => false,
  ahora = () => performance.now(), programar = setTimeout, cancelar = clearTimeout,
} = {}) {
  let anuncio
  let comentarios = []
  let actual
  let plazo
  let libreDesde = -Infinity
  let temporizador

  // Las voces remotas pueden necesitar conexión a internet: solo valen las locales.
  function vozLocal() {
    const voces = sintesis.getVoices().filter(voz => voz.localService && idioma(voz).startsWith('es'))
    return voces.find(voz => idioma(voz) === 'es-es') ?? voces[0]
  }

  function despertar(ms) {
    cancelar(temporizador)
    temporizador = programar(() => {
      temporizador = undefined
      bombear()
    }, Math.max(0, ms))
  }

  // Lo que sonaba deja de contar: acabó, falló o se cortó. Quien esperaba su final se entera siempre.
  function soltar() {
    const previa = actual
    actual = undefined
    previa?.alTerminar?.()
  }

  function interrumpir() {
    soltar()
    sintesis.cancel()
    libreDesde = ahora() + PAUSA_TRAS_CANCELAR
  }

  function pronunciar(texto, tipo, voz, { alEmpezar, alTerminar } = {}) {
    const mensaje = crearMensaje(texto)
    mensaje.voice = voz
    mensaje.lang = idioma(voz)
    if (tipo === 'comentario') mensaje.rate = RITMO_COMENTARIO
    // `vence` protege de los motores que a veces no avisan del final de la frase.
    const entrada = { mensaje, tipo, alTerminar, vence: ahora() + 2 * duracionEstimada(texto) + 2000 }
    const terminar = () => {
      if (actual !== entrada) return
      soltar()
      bombear()
    }
    mensaje.onend = terminar
    mensaje.onerror = terminar
    actual = entrada
    alEmpezar?.()
    sintesis.speak(mensaje)
    despertar(entrada.vence - ahora())
  }

  // Un comentario cabe si termina antes de la siguiente bola, o tan poco después que la bola conserva su cante
  // (Koldo quiere oír las rimas: el cante manda sobre el comentario).
  function cabe(texto, t) {
    if (plazo === undefined) return true
    return duracionEstimada(texto, RITMO_COMENTARIO) <= Math.max(0, plazo - t) + RETRASO_BREVE
  }

  function limpiarViejos(t) {
    comentarios = comentarios.filter(comentario => t - comentario.creado < CADUCIDAD_COMENTARIO)
    if (anuncio && t >= anuncio.caduca) anuncio = undefined
    if (plazo !== undefined && t > plazo + MARGEN_PLAZO) plazo = undefined
    if (actual && t >= actual.vence) soltar()
  }

  // Decide qué se dice ahora. Se llama con cada novedad y con cada temporizador.
  function bombear() {
    const t = ahora()
    limpiarViejos(t)
    if (silenciada()) {
      comentarios = []
      return
    }
    const voz = vozLocal()
    if (!voz) return
    if (actual) {
      if (!anuncio) return despertar(actual.vence - t)
      const espera = actual.tipo === 'comentario' ? anuncio.desde + ESPERA_ANUNCIO - t : 0
      if (espera > 0) return despertar(Math.min(espera, actual.vence - t))
      interrumpir()
    }
    if (ahora() < libreDesde) return despertar(libreDesde - ahora())
    if (anuncio) {
      const dicho = anuncio
      const texto = dicho.breve && t - dicho.desde > RETRASO_BREVE ? dicho.breve : dicho.texto
      anuncio = undefined
      return pronunciar(texto, 'anuncio', voz, dicho)
    }
    if (!comentarios.length) return
    if (!cabe(comentarios[0].texto, t)) return despertar(REVISION)
    pronunciar(comentarios.shift().texto, 'comentario', voz)
  }

  function callar() {
    comentarios = []
    cancelar(temporizador)
    temporizador = undefined
    interrumpir()
  }

  return {
    // `siguienteEn`: milisegundos hasta el próximo anuncio previsto (la siguiente bola). Con él, el anuncio
    // caduca si no llega a decirse a tiempo y los comentarios se ajustan a ese hueco.
    // `breve`: versión corta por si el anuncio sale con retraso.
    // `alEmpezar` y `alTerminar`: cuándo suena de verdad. Sin voz o en silencio no se llama a ninguno.
    anunciar(texto, { siguienteEn, breve, alEmpezar, alTerminar } = {}) {
      if (typeof texto !== 'string' || !texto) return
      const t = ahora()
      const conPlazo = Number.isFinite(siguienteEn) && siguienteEn > 0
      plazo = conPlazo ? t + siguienteEn : undefined
      anuncio = { texto, breve, alEmpezar, alTerminar, desde: t, caduca: conPlazo ? plazo : Infinity }
      bombear()
    },
    comentar(texto) {
      if (typeof texto !== 'string' || !texto || silenciada()) return
      comentarios.push({ texto, creado: ahora() })
      if (comentarios.length > MAX_COMENTARIOS) comentarios.shift()
      bombear()
    },
    // Ya no se espera ninguna bola (pausa o final): los comentarios pueden hablar con calma.
    sinPlazo() {
      if (plazo === undefined) return
      plazo = undefined
      bombear()
    },
    // Botón de silencio: se calla lo que suena. Un anuncio que aún no se ha dicho espera a que vuelva el sonido.
    callar,
    // Cambio de pantalla: nada de lo pendiente tiene ya sentido.
    vaciar() {
      anuncio = undefined
      plazo = undefined
      callar()
    },
    reanudar: bombear,
    // ¿Hay en este ordenador una voz en español que funcione sin Internet?
    disponible: () => Boolean(vozLocal()),
  }
}
