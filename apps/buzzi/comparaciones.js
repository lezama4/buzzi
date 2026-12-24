// Cada tarjeta enseña dibujos sueltos: se compara a ojo o contando, sin multiplicar ni sumar de cabeza
// (decisión de Koldo: nada de premiar a quien calcula más rápido).
export const CATEGORIAS = [
  { id: 'galletas', unidad: 'galletas', icono: '🍪' },
  { id: 'lapices', unidad: 'lápices', icono: '✏️' },
  { id: 'balones', unidad: 'balones', icono: '⚽' },
  { id: 'estrellas', unidad: 'estrellas', icono: '⭐' },
  { id: 'ranas', unidad: 'ranas de chocolate', icono: '🐸' },
  { id: 'escobas', unidad: 'escobas voladoras', icono: '🧹' },
  { id: 'manzanas', unidad: 'manzanas', icono: '🍎' },
  { id: 'globos', unidad: 'globos', icono: '🎈' },
]

const MINIMO = 4
const MAXIMO = 15
// Dos de diferencia como poco: se distingue desde el sofá sin contar uno a uno con el dedo.
const DIFERENCIA = 2
const POR_CATEGORIA = 8
// Montoncitos desiguales: así no gana quien solo mira qué fila es más larga.
const MONTONES = [[3, 2, 4], [2, 4, 3], [4, 3, 2], [2, 3, 2]]

// Todas las selecciones de cuatro cantidades distintas, de menor a mayor y bien separadas.
function crearSelecciones() {
  const selecciones = []
  for (let a = MINIMO; a <= MAXIMO; a++) {
    for (let b = a + DIFERENCIA; b <= MAXIMO; b++) {
      for (let c = b + DIFERENCIA; c <= MAXIMO; c++) {
        for (let d = c + DIFERENCIA; d <= MAXIMO; d++) {
          selecciones.push([a, b, c, d])
        }
      }
    }
  }
  return selecciones
}

// Dibuja la cantidad en montoncitos separados por un hueco ancho (el espacio normal casi no se ve en la tele).
function dibujar(icono, cantidad, patron) {
  const montones = []
  let quedan = cantidad
  for (let i = 0; quedan > 0; i++) {
    const tamano = Math.min(quedan, patron[i % patron.length])
    montones.push(icono.repeat(tamano))
    quedan -= tamano
  }
  return montones.join('\u2003')
}

function crearObjeto(categoria, cantidad, posicion) {
  return { id: `${categoria.id}-${cantidad}`, etiqueta: dibujar(categoria.icono, cantidad, MONTONES[posicion]),
    valor: cantidad, unidad: categoria.unidad }
}

export function crearCombinaciones(juego) {
  if (!['cual-es-mas', 'ordenalos'].includes(juego)) throw new Error('Juego de comparación desconocido')
  const selecciones = crearSelecciones()
  // Cada juego recorre selecciones distintas para que no compartan combinaciones.
  const desplazamiento = juego === 'cual-es-mas' ? 0 : 3
  const combinaciones = []
  CATEGORIAS.forEach((categoria, numero) => {
    for (let i = 0; i < POR_CATEGORIA; i++) {
      const cantidades = selecciones[(i * 19 + numero * 11 + desplazamiento) % selecciones.length]
      combinaciones.push({ id: `${categoria.id}-${cantidades.join('-')}`,
        pregunta: juego === 'cual-es-mas' ? `¿Dónde hay más ${categoria.unidad}?` : `Ordena de menos a más ${categoria.unidad}`,
        icono: categoria.icono, objetos: cantidades.map((cantidad, posicion) => crearObjeto(categoria, cantidad, posicion)),
        fuente: 'Recuento de los dibujos de cada tarjeta', verificado: true })
    }
  })
  return combinaciones
}

import JuegoBase from '../../core/compartido/JuegoBase.js'
import { INPUT, MANDO } from '../../core/compartido/eventos.js'

const DURACION = 24000
const DESCANSO = 3000
const RONDAS = 5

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
