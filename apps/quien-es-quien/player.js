import { INPUT } from '../../core/compartido/eventos.js'

const SVG = 'http://www.w3.org/2000/svg'
const FONDOS = ['#b2d8e6', '#e7aa94', '#a8d1b3', '#e5c27c', '#c4b8e3', '#dca6bb']
const PIELES = ['#e9b08b', '#a36045', '#d18b63', '#f5cb9a', '#804938']
const PELO = { negro: '#232738', castaño: '#663f30', pelirrojo: '#ad4428', azul: '#244c9a' }
const CORTE = {
  liso: 'M25 51 V37 Q26 20 53 20 Q86 18 90 44 L87 63 L78 48 Q57 52 46 36 Q42 50 25 51Z',
  rizado: 'M24 54 Q14 39 27 35 Q21 23 37 25 Q41 12 53 23 Q64 12 72 24 Q91 19 89 36 Q100 38 90 55 L81 60 Q82 42 76 41 Q67 45 64 37 Q54 45 48 40 Q39 48 31 44 L30 61Z',
  'en puntas': 'M23 51 L20 37 L32 39 L29 23 L45 31 L51 15 L61 29 L75 19 L74 32 L91 27 L88 43 L95 49 L86 64 L80 47 L44 46 L33 59Z',
}

function figura(tipo, atributos) {
  const pieza = document.createElementNS(SVG, tipo)
  for (const [clave, valor] of Object.entries(atributos)) pieza.setAttribute(clave, valor)
  return pieza
}

// Las fotos de familia llegan por el socket del mando (nunca por una dirección web) y se pintan al recibirlas.
function retratoFoto(personaje, pedirFoto) {
  const foto = document.createElement('img')
  foto.className = 'quien-foto'
  foto.alt = ''
  pedirFoto?.(personaje.id).then(url => { if (url) foto.src = url })
  return foto
}

export function retrato(personaje, pedirFoto) {
  if (personaje.foto) return retratoFoto(personaje, pedirFoto)
  const { rasgos } = personaje
  const fondo = FONDOS[personaje.paleta] ?? FONDOS[0]
  const piel = PIELES[personaje.piel] ?? PIELES[0]
  const pelo = PELO[rasgos.pelo] ?? PELO.negro
  const svg = figura('svg', { viewBox: '0 0 116 122', 'aria-hidden': 'true', focusable: 'false' })
  const forma = (d, fill, extra = {}) => figura('path', { d, fill, ...extra })
  const circulo = (cx, cy, r, fill) => figura('circle', { cx, cy, r, fill })
  const linea = (d, stroke = '#332932', extra = {}) => forma(d, 'none', {
    stroke, 'stroke-width': 2.4, 'stroke-linecap': 'round', ...extra,
  })
  svg.append(figura('rect', { width: 116, height: 122, rx: 12, fill: fondo }))
  svg.append(circulo(58, 60, 44, '#fff3'), forma('M11 122 Q16 97 52 96 H64 Q100 96 105 122Z', pelo))
  svg.append(forma('M50 86 H66 V101 Q58 113 50 101Z', piel))
  svg.append(circulo(28, 63, 9, piel), circulo(88, 63, 9, piel))
  svg.append(forma('M28 52 Q28 27 58 26 Q88 27 88 52 V70 Q86 96 58 99 Q30 96 28 70Z', piel))
  svg.append(forma(CORTE[rasgos.peinado] ?? CORTE.liso, pelo))
  if (rasgos.sombrero) {
    svg.append(forma('M31 39 L35 21 Q57 11 80 21 L86 39Z', '#3a294c'),
      forma('M33 31 H83 L86 39 H31Z', '#eea848'),
      forma('M16 40 Q58 35 100 40 Q99 47 58 46 Q17 47 16 40Z', '#292139'))
  }
  if (rasgos.barba) {
    svg.append(forma('M29 70 Q34 82 44 79 Q58 73 72 79 Q82 82 87 70 Q85 96 58 101 Q31 96 29 70Z', pelo))
    svg.append(forma('M44 81 Q58 77 72 81 Q66 90 58 89 Q50 90 44 81Z', piel))
  }
  for (const x of [44, 72]) {
    svg.append(figura('ellipse', { cx: x, cy: 61, rx: 7, ry: 5.7, fill: '#fff9ed' }))
    svg.append(circulo(x, 61, 3.5, rasgos.ojos === 'verdes' ? '#237b54' : '#6a3b2d'))
    svg.append(circulo(x + 1, 60, 1, '#fff'))
  }
  svg.append(linea('M38 52 Q43 49 49 51 M67 51 Q73 49 78 52'))
  if (rasgos.gafas) {
    svg.append(linea('M32 55 H53 Q56 55 56 60 V64 Q55 71 44 71 Q33 71 32 64Z ' +
      'M60 60 Q60 55 64 55 H84 V64 Q83 71 72 71 Q61 71 60 64Z M56 60 H60', '#15293d'))
  }
  svg.append(linea('M57 63 L53 73 Q58 75 63 72', '#623c39'))
  svg.append(linea(rasgos.gesto === 'sonríe' ? 'M50 82 Q58 90 67 81' : 'M53 84 Q58 82 65 84'))
  if (rasgos.pendiente) svg.append(figura('circle', {
    cx: 28, cy: 71, r: 4, fill: '#ffda73', stroke: '#633c25', 'stroke-width': 1.4,
  }))
  return svg
}

function descripcion({ rasgos, foto }) {
  // La foto ya se ve; sus rasgos solo sirven para las preguntas.
  if (foto) return 'Foto de familia'
  const accesorios = [
    rasgos.gafas ? 'gafas' : 'sin gafas', rasgos.sombrero ? 'sombrero' : 'sin sombrero',
    rasgos.barba ? 'barba' : 'sin barba', rasgos.pendiente ? 'pendiente' : 'sin pendiente',
  ]
  return ['Pelo ' + rasgos.pelo + ' ' + rasgos.peinado, 'ojos ' + rasgos.ojos, ...accesorios, rasgos.gesto].join(', ')
}

function nodo(tipo, clase, texto) {
  const pieza = document.createElement(tipo)
  pieza.className = clase
  if (texto !== undefined) pieza.textContent = texto
  return pieza
}

function boton(texto, accion) {
  const pieza = nodo('button', 'quien-boton', texto)
  pieza.type = 'button'
  pieza.addEventListener('click', accion)
  return pieza
}

// Solo se interpretan los rasgos visibles de las preguntas que el servidor ofrece.
const RASGOS_PREGUNTAS = new Map([
  ['pregunta:gafas', ['gafas', true]],
  ['pregunta:sombrero', ['sombrero', true]],
  ['pregunta:barba', ['barba', true]],
  ['pregunta:pendiente', ['pendiente', true]],
  ['pregunta:sonrie', ['gesto', 'sonríe']],
  ['pregunta:ojos-verdes', ['ojos', 'verdes']],
  ['pregunta:pelo-negro', ['pelo', 'negro']],
  ['pregunta:pelo-castano', ['pelo', 'castaño']],
  ['pregunta:pelo-azul', ['pelo', 'azul']],
  ['pregunta:pelirrojo', ['pelo', 'pelirrojo']],
  ['pregunta:liso', ['peinado', 'liso']],
  ['pregunta:rizado', ['peinado', 'rizado']],
  ['pregunta:puntas', ['peinado', 'en puntas']],
  ['pregunta:nino', ['nino', true]],
  ['pregunta:ojos-azules', ['ojos', 'azules']],
  ['pregunta:pelo-rubio', ['pelo', 'rubio']],
  ['pregunta:pelo-blanco', ['pelo', 'blanco']],
])

function sugerir(tablero, preguntas) {
  const candidatas = tablero.filter(({ descartado }) => !descartado)
  let mejor
  let menor = 0
  for (const { valor, etiqueta } of preguntas) {
    const rasgo = RASGOS_PREGUNTAS.get(valor)
    if (!rasgo) continue
    const [campo, esperado] = rasgo
    const si = candidatas.filter(personaje => personaje.rasgos[campo] === esperado).length
    const no = candidatas.length - si
    // Cuanto mayor sea el grupo menor, más caras se pueden descartar con cualquiera de las respuestas.
    const divide = Math.min(si, no)
    if (divide <= menor) continue
    menor = divide
    mejor = { etiqueta, si, no }
  }
  return mejor
}

export function montar(contenedor, { enviar, fotoFamilia, mando: mandoEstandar }) {
  const input = valor => enviar({ tipo: INPUT.VOTO, valor })
  const vista = nodo('section', 'quien-mando')
  const secreto = nodo('section', 'quien-secreto')
  secreto.setAttribute('aria-label', 'Personaje secreto de tu lado')
  const panel = nodo('section', 'quien-acciones')
  const titulo = nodo('strong', 'quien-titulo')
  const mensaje = nodo('p', 'quien-mensaje')
  const ultima = nodo('p', 'quien-ultima')
  const botones = nodo('div', 'quien-acciones-voto')
  const ayuda = nodo('div', 'quien-ayuda')
  ayuda.hidden = true
  const sugerencia = nodo('p', 'quien-sugerencia')
  sugerencia.setAttribute('role', 'status')
  const botonAyuda = boton('Sugerencias de preguntas', () => {
    sugerenciasActivas = !sugerenciasActivas
    pintarAyuda()
  })
  botonAyuda.setAttribute('aria-pressed', 'false')
  ayuda.append(botonAyuda, sugerencia)
  const reloj = nodo('span', 'quien-tiempo')
  const modoAdivinar = boton('¡Ya lo sé!', () => {
    adivinar = !adivinar
    pintarModo()
  })
  const tablero = nodo('div', 'quien-tablero')
  tablero.setAttribute('aria-label', 'Tablero de personajes')
  const encabezado = nodo('h3', 'quien-leyenda')
  panel.append(titulo, reloj, mensaje, ultima, botones, ayuda, modoAdivinar)

  const dialogo = nodo('dialog', 'quien-confirmacion')
  dialogo.setAttribute('aria-label', 'Confirmar personaje')
  const pregunta = nodo('p', 'quien-confirmar-texto')
  dialogo.append(pregunta, boton('Volver al tablero', () => dialogo.close()), boton('Confirmar intento', () => {
    if (actual?.puedeAdivinar && candidato) input('adivinar:' + candidato)
    dialogo.close()
    adivinar = false
    pintarModo()
  }))

  vista.append(secreto, panel, encabezado, tablero, dialogo)
  contenedor.replaceChildren(vista)
  let actual
  let esperando = false
  let candidato
  let adivinar = false
  let nivelNino = false
  let sugerenciasActivas = false
  let preguntas = []
  let claveTablero
  let claveBotones
  let claveSecreto
  const fichas = new Map()

  function pintarAyuda() {
    ayuda.hidden = !nivelNino || actual?.etapa !== 'preguntar' || !actual.puedeAdivinar || adivinar || !preguntas.length
    botonAyuda.setAttribute('aria-pressed', String(sugerenciasActivas))
    sugerencia.hidden = ayuda.hidden || !sugerenciasActivas
    if (sugerencia.hidden) return
    const candidata = sugerir(actual.tablero, preguntas)
    const texto = candidata
      ? 'Sugerencia: ' + candidata.etiqueta + ' Quedan ' + candidata.si + ' con Sí y ' + candidata.no + ' con No.'
      : 'Ya no hay más pistas. ¡Intenta adivinar!'
    if (sugerencia.textContent !== texto) sugerencia.textContent = texto
  }

  function pintarModo() {
    modoAdivinar.hidden = !actual?.puedeAdivinar
    modoAdivinar.textContent = adivinar ? 'Cancelar intento' : '¡Ya lo sé!'
    vista.dataset.adivinar = adivinar
    const final = actual.etapa === 'resolver'
    encabezado.textContent = final ? 'Tablero final'
      : adivinar ? 'Elige a quién vas a adivinar' : 'Toca una cara para tumbarla o levantarla'
    pintarAyuda()
    for (const personaje of actual.tablero) {
      const { ficha, operacion } = fichas.get(personaje.id)
      const estado = personaje.descartado ? 'Tumbada' : 'En pie'
      const accion = adivinar ? 'Adivinar' : personaje.descartado ? 'Levantar' : 'Tumbar'
      // Al desplazarse hasta las últimas filas ya no se ve la leyenda del tablero.
      const texto = final ? estado : accion
      if (operacion.textContent !== texto) operacion.textContent = texto
      ficha.dataset.descartado = personaje.descartado
      ficha.disabled = final
      if (final || adivinar) ficha.ariaPressed = null
      else ficha.setAttribute('aria-pressed', String(personaje.descartado))
      const nota = adivinar && personaje.descartado ? 'Tumbada. ' : ''
      ficha.setAttribute('aria-label', texto + ' ' + personaje.nombre + '. ' + nota + descripcion(personaje))
    }
  }

  function mostrarBotones(mando) {
    const opciones = mando?.opciones ?? []
    const clave = JSON.stringify(opciones)
    if (clave === claveBotones) return
    claveBotones = clave
    botones.replaceChildren()
    preguntas = opciones.filter(opcion => opcion.valor.startsWith('pregunta:'))
    botones.append(...opciones.filter(opcion => !opcion.valor.startsWith('pregunta:'))
      .map(({ etiqueta, valor }) => boton(etiqueta, () => input(valor))))
    if (preguntas.length) {
      const lista = nodo('select', 'quien-preguntas')
      lista.setAttribute('aria-label', 'Elige un rasgo para preguntar')
      for (const { valor, etiqueta } of preguntas) {
        const opcion = nodo('option', '', etiqueta)
        opcion.value = valor
        lista.append(opcion)
      }
      botones.append(lista, boton('Preguntar', () => input(lista.value)))
    }
  }

  function mostrarTablero(personajes) {
    const clave = personajes.map(({ id }) => id).join(',')
    if (clave === claveTablero) return
    claveTablero = clave
    fichas.clear()
    tablero.replaceChildren(...personajes.map(personaje => {
      const ficha = boton('', () => {
        const tarjeta = actual.tablero.find(({ id }) => id === personaje.id)
        if (actual.etapa === 'resolver') return
        if (adivinar && actual.puedeAdivinar) {
          candidato = tarjeta.id
          pregunta.textContent = '¿Quieres adivinar a ' + tarjeta.nombre + '? Si fallas, gana el rival.'
          dialogo.showModal()
        } else input((tarjeta.descartado ? 'restaurar:' : 'descartar:') + tarjeta.id)
      })
      ficha.classList.add('quien-ficha')
      const operacion = nodo('span', 'quien-operacion')
      ficha.append(retrato(personaje, fotoFamilia), nodo('span', 'quien-nombre', personaje.nombre), operacion)
      fichas.set(personaje.id, { ficha, operacion })
      return ficha
    }))
  }

  return {
    actualizar({ estado, mando, yo }) {
      if (!Array.isArray(estado?.tablero)) {
        // Torneo: quien no está en un duelo se prepara, apuesta o mira con el mando estándar
        // (y con la fila de reacciones del shell).
        if (!estado?.torneo) return
        if (dialogo.open) dialogo.close()
        mandoEstandar?.(mando, !esperando)
        esperando = true
        return
      }
      if (esperando) {
        esperando = false
        contenedor.replaceChildren(vista)
      }
      actual = estado
      nivelNino = yo?.nivel === 'nino' && !yo.cpu
      if (!nivelNino) sugerenciasActivas = false
      vista.dataset.control = yo?.control ?? 'normal'
      titulo.textContent = mando?.titulo ?? estado.equipo
      mensaje.textContent = mando?.texto ?? ''
      reloj.textContent = Number.isFinite(estado.segundos) ? estado.segundos + ' s' : ''
      reloj.hidden = !reloj.textContent
      if (estado.ultima) {
        const respuesta = estado.ultima.respuesta === null ? 'Sin respuesta' : estado.ultima.respuesta ? 'Sí' : 'No'
        const { tumbadas } = estado.ultima
        ultima.textContent = estado.ultima.pregunta + ' · ' + respuesta +
          (tumbadas ? ' · ' + (tumbadas === 1 ? '1 cara tumbada' : tumbadas + ' caras tumbadas') : '')
      } else ultima.textContent = ''
      const propio = estado.tablero.find(personaje => personaje.id === estado.secreto)
      if (propio && propio.id !== claveSecreto) {
        claveSecreto = propio.id
        const nota = nodo('div', 'quien-secreto-nota')
        nota.append(nodo('strong', 'quien-etiqueta', 'Tu secreto: ' + propio.nombre),
          nodo('span', 'quien-rasgos', propio.foto ? '' : descripcion(propio)))
        secreto.replaceChildren(retrato(propio, fotoFamilia), nota)
      }
      if (!actual.puedeAdivinar) {
        adivinar = false
        if (dialogo.open) dialogo.close()
      }
      mostrarBotones(mando)
      mostrarTablero(estado.tablero)
      pintarModo()
    },
    desmontar() {
      if (dialogo.open) dialogo.close()
      contenedor.replaceChildren()
    },
  }
}
