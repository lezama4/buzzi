// Cada objeto describe una cantidad exacta construida con grupos iguales.
export const CATEGORIAS = [
  { id: 'lapices', pregunta: '¿Qué grupo tiene más lápices?', orden: 'Ordena de menos a más lápices',
    unidad: 'lápices', icono: '✏️', tipo: 'cantidad' },
  { id: 'galletas', pregunta: '¿Qué grupo tiene más galletas?', orden: 'Ordena de menos a más galletas',
    unidad: 'galletas', icono: '🍪', tipo: 'cantidad' },
  { id: 'figuras', pregunta: '¿Qué grupo tiene más lados?', orden: 'Ordena de menos a más lados',
    unidad: 'lados', icono: '🔺', tipo: 'figuras' },
  { id: 'distancias', pregunta: '¿Qué recorrido es más largo?', orden: 'Ordena de menor a mayor distancia',
    unidad: 'metros', icono: '📏', tipo: 'distancia' },
  { id: 'duraciones', pregunta: '¿Qué tiempo es mayor?', orden: 'Ordena de menor a mayor duración',
    unidad: 'minutos', icono: '⏱️', tipo: 'duracion' },
]

const GRUPOS = [[1, 2], [2, 3], [3, 4], [4, 5], [5, 3], [6, 4], [7, 5], [8, 4]]
const FIGURAS = [[1, 3], [1, 4], [1, 5], [1, 6], [2, 4], [2, 5], [2, 6], [3, 5]]
const NOMBRES_FIGURAS = {
  3: ['triángulo', 'triángulos'], 4: ['cuadrado', 'cuadrados'],
  5: ['pentágono', 'pentágonos'], 6: ['hexágono', 'hexágonos'],
}

function crearObjeto(categoria, grupos, porGrupo) {
  let etiqueta
  if (categoria.tipo === 'figuras') {
    etiqueta = `${grupos} ${NOMBRES_FIGURAS[porGrupo][grupos === 1 ? 0 : 1]} ${grupos === 1 ? 'separado' : 'separados'}`
  } else {
    const envase = categoria.tipo === 'cantidad' ? (grupos === 1 ? 'caja' : 'cajas') : (grupos === 1 ? 'tramo' : 'tramos')
    etiqueta = `${grupos} ${envase} de ${porGrupo} ${categoria.unidad}`
  }
  return { id: `${categoria.id}-${grupos}-${porGrupo}`, etiqueta, grupos, porGrupo,
    valor: grupos * porGrupo, unidad: categoria.unidad }
}

export function crearCombinaciones(juego) {
  if (!['cual-es-mas', 'ordenalos'].includes(juego)) throw new Error('Juego de comparación desconocido')
  const combinaciones = []
  for (const categoria of CATEGORIAS) {
    const objetos = (categoria.tipo === 'figuras' ? FIGURAS : GRUPOS)
      .map(([grupos, porGrupo]) => crearObjeto(categoria, grupos, porGrupo))
    const selecciones = []
    for (let a = 0; a < 5; a++) {
      for (let b = a + 1; b < 6; b++) {
        for (let c = b + 1; c < 7; c++) {
          for (let d = c + 1; d < 8; d++) {
            selecciones.push([a, b, c, d])
          }
        }
      }
    }
    const desplazamiento = juego === 'cual-es-mas' ? 0 : 1
    for (let i = 0; i < 8; i++) {
      const indices = selecciones[(i * 19 + desplazamiento) % selecciones.length]
      combinaciones.push({ id: `${categoria.id}-${indices.map(indice => indice + 1).join('-')}`,
        pregunta: juego === 'cual-es-mas' ? categoria.pregunta : categoria.orden,
        icono: categoria.icono, objetos: indices.map(indice => objetos[indice]),
        fuente: 'Cálculo aritmético: grupos por cantidad de cada grupo', verificado: true })
    }
  }
  return combinaciones
}

import JuegoBase from '../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../core/compartido/eventos.js'

const DURACION = 24000
const DESCANSO = 3000
const RONDAS = 3

function mezclar(lista, azar) {
  const copia = [...lista]
  for (let i = copia.length - 1; i > 0; i--) {
    const otro = Math.floor(azar() * (i + 1))
    ;[copia[i], copia[otro]] = [copia[otro], copia[i]]
  }
  return copia
}

export class JuegoComparacion extends JuegoBase {
  static elementosPorPartida = RONDAS

  init() {
    this.ronda = 0
    this.total = this.ctx.opciones.prueba ? 1 : RONDAS
    this.terminado = false
    this.nuevaRonda(this.ctx.ahora())
  }

  nuevaRonda(ahora) {
    const elemento = this.ctx.contenido?.elegir('combinaciones', 1)[0]
    if (!elemento) return this.finalizar()
    this.ronda++
    this.elemento = elemento
    this.objetos = mezclar(elemento.objetos, this.ctx.aleatorio)
    this.respuestas = new Map()
    this.cpuSiguiente = new Map()
    this.inicio = ahora
    this.hasta = ahora + DURACION
    this.fase = 'jugando'
    this.ctx.contenido.mostrado('combinaciones', elemento.id)
    this.ctx.actualizar()
  }

  tick(ahora) {
    if (this.terminado || ahora < this.hasta) return
    if (this.fase === 'jugando') return this.cerrar(ahora)
    if (this.ronda >= this.total) this.finalizar()
    else this.nuevaRonda(ahora)
  }

  onPlayerInput(id, input, t) {
    if (this.fase !== 'jugando' || !Number.isFinite(t) || t < this.inicio || t >= this.hasta ||
        input?.tipo !== INPUT.COLOR || !Number.isInteger(input.valor) || input.valor < 0 || input.valor > 3 ||
        !this.ctx.jugadores().some(jugador => jugador.id === id && jugador.conectado)) return
    const elecciones = this.respuestas.get(id) ?? []
    const maximo = this.ordenar ? 4 : 1
    if (elecciones.length >= maximo || elecciones.includes(input.valor)) return
    elecciones.push(input.valor)
    this.respuestas.set(id, elecciones)
    if (elecciones.length === maximo) {
      const orden = this.objetos.map((objeto, indice) => ({ indice, valor: objeto.valor }))
        .sort((a, b) => a.valor - b.valor).map(objeto => objeto.indice)
      const aciertos = this.ordenar ? elecciones.filter((valor, indice) => valor === orden[indice]).length
        : Number(elecciones[0] === orden.at(-1)) * 4
      const puntos = aciertos * 25
      if (puntos) this.ctx.sumarPuntos(id, puntos, this.ordenar ? 'Ordenó las cantidades' : 'Eligió la cantidad mayor')
    }
    const activos = this.ctx.jugadores().filter(jugador => jugador.conectado)
    if (activos.length && activos.every(jugador => (this.respuestas.get(jugador.id)?.length ?? 0) === maximo)) this.cerrar(t)
    else this.ctx.actualizar()
  }

  turnoCpu(id, dificultad) {
    const jugador = this.ctx.jugadores().find(entrada => entrada.id === id && entrada.cpu && entrada.conectado)
    const elegidos = this.respuestas.get(id) ?? []
    const maximo = this.ordenar ? 4 : 1
    if (!jugador || this.fase !== 'jugando' || elegidos.length >= maximo) return null
    const ahora = this.ctx.ahora()
    if (!this.cpuSiguiente.has(id)) this.cpuSiguiente.set(id, this.inicio + 1500)
    if (ahora < this.cpuSiguiente.get(id)) return null
    const disponibles = this.objetos.map((objeto, indice) => ({ indice, valor: objeto.valor }))
      .filter(objeto => !elegidos.includes(objeto.indice)).sort((a, b) => a.valor - b.valor)
    const probabilidad = dificultad === 'dificil' ? 0.9 : dificultad === 'facil' ? 0.5 : 0.75
    const bien = this.ctx.aleatorio() < probabilidad
    const indice = bien ? (this.ordenar ? 0 : disponibles.length - 1) : Math.floor(this.ctx.aleatorio() * disponibles.length)
    this.cpuSiguiente.set(id, ahora + 1000)
    return { tipo: INPUT.COLOR, valor: disponibles[indice].indice }
  }

  cerrar(ahora) {
    if (this.fase !== 'jugando') return
    this.fase = 'resultados'
    this.hasta = ahora + DESCANSO
    this.ctx.actualizar()
  }

  finalizar() {
    if (this.terminado) return
    this.terminado = true
    this.ctx.terminar()
  }

  getHostState() {
    return { ronda: this.ronda, total: this.total, fase: this.fase, pregunta: this.elemento?.pregunta,
      icono: this.elemento?.icono, ordenar: this.ordenar,
      objetos: this.objetos.map(objeto => ({ etiqueta: objeto.etiqueta,
        ...(this.fase === 'resultados' ? { valor: objeto.valor, unidad: objeto.unidad } : {}) })),
      respondidos: [...this.respuestas.values()].filter(elecciones => elecciones.length === (this.ordenar ? 4 : 1)).length }
  }

  getPlayerState(id) {
    if (this.fase !== 'jugando') return { mando: { modo: MANDO.ESPERA, texto: 'Mira la solución en la tele' } }
    const elegidos = this.respuestas.get(id) ?? []
    const lista = elegidos.map(indice => this.objetos[indice].etiqueta).join(' → ')
    const texto = this.ordenar ? (lista ? `De menor a mayor: ${lista}` : 'Elige de menor a mayor') : 'Elige la cantidad mayor'
    return { mando: { modo: MANDO.COLORES, titulo: this.ordenar ? '¡Ordénalos!' : '¿Cuál es más?', texto,
      etiquetas: this.objetos.map(objeto => objeto.etiqueta), deshabilitados: this.ordenar ? [...elegidos] : [],
      hecho: elegidos.length === (this.ordenar ? 4 : 1) } }
  }
}
