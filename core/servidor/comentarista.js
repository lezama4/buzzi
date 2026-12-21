// Comentarista del núcleo: mira el marcador y el reloj de la partida y pide al presentador los comentarios
// que ningún juego emite por su cuenta (va-ganando, va-perdiendo, remontada, rachas, tension y aburrimiento).
// No escribe frases ni decide si se dicen: solo envía eventos; la cola del presentador hace el resto.
//
// La sesión le cuenta tres cosas:
//   evento(tipo, opciones)  cada evento de presentador que envía el juego (para rachas, ronda y no duplicar).
//   hablado()               cada vez que el presentador dice algo de verdad en la tele.
//   observar(jugadores, { explicando, progreso })   en cada tick mientras se juega.

// Como mucho un comentario de marcador cada 20 s, y los de prioridad baja solo si lleva 6 s callado.
const RITMO = 20_000
const CALMA = 6_000
// Tras 40 s sin decir nada, un chiste. Si el presentador lo descarta, se vuelve a intentar a los 10 s.
const ABURRIMIENTO = 40_000
const REINTENTO = 10_000
// Una remontada o una racha se comentan mientras son noticia.
const VIGENCIA = 30_000
// Racha: 3 seguidas, y después solo cada vez que se dobla (6, 12...), para no cansar.
const RACHA = 3
// Umbrales sobre los puntos del líder, porque cada juego reparte en una escala distinta.
const VENTAJA_CLARA = 0.25
const MUY_LEJOS = 0.5
const IGUALADOS = 0.1
// Comentarios de marcador que algunos juegos ya hacen a su manera (bingo-va-ganando, bingo-falta-una...).
const PROPIOS = /va-ganando|va-perdiendo|remontada|racha|tension|falta-una/
const SIGNO = { 'acierto-espectacular': 1, 'fallo-tonto': -1 }

const entero = valor => Number.isInteger(valor)

export function crearComentarista({ decir, ahora = () => performance.now() }) {
  let estado

  function empezar() {
    const t = ahora()
    estado = {
      puntos: new Map(), firma: '', lider: null, novedad: false,
      rachas: new Map(), informa: false, pendientes: [],
      ultimaVoz: t, ultimoMarcador: -Infinity, ultimoBostezo: -Infinity,
      anterior: null, animado: null, tensionEn: null, progreso: null,
    }
  }
  empezar()

  function hablado() {
    estado.ultimaVoz = ahora()
  }

  function pendiente(tipo, jugadorId, prioridad) {
    estado.pendientes = estado.pendientes.filter(aviso => aviso.tipo !== tipo)
    estado.pendientes.push({ tipo, jugadorId, prioridad, hasta: ahora() + VIGENCIA })
  }

  function anotarRacha(jugadorId, signo) {
    const previa = estado.rachas.get(jugadorId) ?? 0
    const racha = Math.sign(previa) === signo ? previa + signo : signo
    estado.rachas.set(jugadorId, racha)
    const larga = Math.abs(racha)
    if (larga >= RACHA && Number.isInteger(Math.log2(larga / RACHA))) pendiente(racha > 0 ? 'racha-buena' : 'racha-mala', jugadorId, 'baja')
  }

  // Lo que el juego envía al presentador: de ahí salen los aciertos y fallos, y por dónde va la partida.
  function evento(tipo, opciones) {
    if (typeof tipo !== 'string') return
    const { jugadorId, datos } = opciones ?? {}
    // Si el juego ya comenta su marcador, el comentarista no lo repite.
    if (PROPIOS.test(tipo)) estado.ultimoMarcador = ahora()
    if (entero(datos?.ronda) && entero(datos?.rondas)) {
      estado.progreso = { ronda: datos.ronda, rondas: datos.rondas, unidad: datos.unidad }
    }
    if (!SIGNO[tipo] || !jugadorId) return
    // Desde que el juego informa de aciertos y fallos, las rachas se cuentan con ellos y no por puntos.
    if (!estado.informa) estado.rachas.clear()
    estado.informa = true
    anotarRacha(jugadorId, SIGNO[tipo])
  }

  // Rachas por puntos: cuenta quien suma cuando no suman todos; falla quien no suma si la mayoría de rivales sí.
  // ponytail: en juegos por turnos de 3 o más casi nunca hay racha mala; si hiciera falta, que el juego informe fallos.
  function rachasPorPuntos(orden) {
    const suman = orden.filter(({ id, puntos }) => puntos > (estado.puntos.get(id) ?? puntos))
    if (!suman.length || suman.length === orden.length) return
    for (const jugador of orden) {
      if (suman.includes(jugador)) anotarRacha(jugador.id, 1)
      else if (suman.length > (orden.length - 1) / 2) anotarRacha(jugador.id, -1)
    }
  }

  function leerCambios(orden) {
    const [primero, segundo] = orden
    const lider = primero.puntos > 0 && primero.puntos > segundo.puntos ? primero.id : null
    // Remontada: manda alguien distinto del último que mandó (un empate por el camino no borra al anterior).
    if (lider && estado.lider && lider !== estado.lider) pendiente('remontada', lider, 'normal')
    estado.lider = lider ?? estado.lider
    if (!estado.informa) rachasPorPuntos(orden)
    estado.puntos = new Map(orden.map(({ id, puntos }) => [id, puntos]))
    estado.novedad = true
  }

  function tension(orden, progreso) {
    const [primero, segundo] = orden
    const quedan = entero(progreso?.ronda) && entero(progreso?.rondas) ? progreso.rondas - progreso.ronda : -1
    if (quedan < 0 || quedan > 1 || estado.tensionEn === progreso.ronda) return undefined
    const diferencia = primero.puntos - segundo.puntos
    if (diferencia > primero.puntos * IGUALADOS) return undefined
    // Con líder, la frase puede animar a quien le persigue; empatados, no se nombra a nadie.
    return { tipo: 'tension', jugadorId: diferencia > 0 ? segundo.id : undefined, prioridad: 'normal' }
  }

  function delMarcador(orden) {
    const [primero, segundo] = orden
    const ultimo = orden.at(-1)
    const lista = []
    if (primero.puntos - segundo.puntos >= primero.puntos * VENTAJA_CLARA) {
      lista.push({ tipo: 'va-ganando', jugadorId: primero.id, prioridad: 'baja' })
    }
    const descolgado = ultimo.puntos < orden.at(-2).puntos && primero.puntos - ultimo.puntos >= primero.puntos * MUY_LEJOS
    if (descolgado) lista.push({ tipo: 'va-perdiendo', jugadorId: ultimo.id, prioridad: 'baja' })
    return lista
  }

  // Nunca el mismo comentario sobre la misma persona dos veces seguidas, y a quien va mal no se le insiste:
  // dos comentarios seguidos de «vas perdiendo» o «mala racha» nunca son para la misma persona.
  function permitido({ tipo, jugadorId }) {
    // La tensión ya va limitada a una vez por ronda.
    if (tipo !== 'tension' && estado.anterior === `${tipo}:${jugadorId}`) return false
    const paraAnimar = tipo === 'va-perdiendo' || tipo === 'racha-mala'
    return !paraAnimar || jugadorId !== estado.animado
  }

  function elegir(orden, progreso, t) {
    if (orden[0].puntos <= 0) return undefined
    const lider = orden[0].puntos > orden[1].puntos ? orden[0].id : null
    estado.pendientes = estado.pendientes.filter(aviso => t < aviso.hasta && (aviso.tipo !== 'remontada' || aviso.jugadorId === lider))
    const candidatos = [
      tension(orden, progreso),
      estado.pendientes.find(aviso => aviso.tipo === 'remontada'),
      ...estado.pendientes.filter(aviso => aviso.tipo !== 'remontada'),
      ...(estado.novedad ? delMarcador(orden) : []),
    ]
    const enCalma = t - estado.ultimaVoz >= CALMA
    return candidatos.find(aviso => aviso && permitido(aviso) && (aviso.prioridad !== 'baja' || enCalma))
  }

  function comentar(aviso, progreso, t) {
    const { tipo, jugadorId, prioridad } = aviso
    const datos = progreso ? { ronda: progreso.ronda, rondas: progreso.rondas, unidad: progreso.unidad } : {}
    if (decir(tipo, { jugadorId, prioridad, datos }) === false) {
      // El presentador no lo ha querido (nivel de charla): se prueba otra vez dentro de un rato.
      estado.ultimoMarcador = t - RITMO + REINTENTO
      return
    }
    estado.ultimoMarcador = t
    estado.anterior = `${tipo}:${jugadorId}`
    estado.pendientes = estado.pendientes.filter(otro => otro !== aviso)
    if (tipo === 'tension') estado.tensionEn = progreso.ronda
    if (tipo === 'va-perdiendo' || tipo === 'racha-mala') estado.animado = jugadorId
    if (tipo === 'va-ganando' || tipo === 'va-perdiendo') estado.novedad = false
  }

  // progreso: { ronda, rondas, unidad? } si el juego lo sabe; null = ahora no toca; undefined = lo último que dijo.
  function observar(jugadores, { explicando = false, progreso } = {}) {
    const t = ahora()
    const orden = jugadores.filter(({ puntos }) => Number.isFinite(puntos))
      .map(({ id, puntos }) => ({ id, puntos })).sort((a, b) => b.puntos - a.puntos)
    if (orden.length < 2) return
    const firma = orden.map(({ id, puntos }) => `${id}:${puntos}`).join()
    if (firma !== estado.firma) {
      if (estado.firma) leerCambios(orden)
      else estado.puntos = new Map(orden.map(({ id, puntos }) => [id, puntos]))
      estado.firma = firma
    }
    // Nunca encima de una explicación.
    if (explicando) return
    const actual = progreso === undefined ? estado.progreso : progreso
    const aviso = t - estado.ultimoMarcador >= RITMO && elegir(orden, actual, t)
    if (aviso) return comentar(aviso, actual, t)
    if (t - estado.ultimaVoz < ABURRIMIENTO || t - estado.ultimoBostezo < REINTENTO) return
    estado.ultimoBostezo = t
    decir('aburrimiento', { prioridad: 'baja' })
  }

  return { empezar, evento, hablado, observar }
}
