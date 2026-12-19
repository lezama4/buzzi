import { createHash } from 'node:crypto'

const PIEZAS = [-28, -12, 0, 14, 30]
const CARRILES = [-1, 0, 1]
const N = 18

const elegir = (lista, azar) => lista[Math.floor(azar() * lista.length)]
const angulo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x)

export function generarCircuito(azar) {
  const piezas = Array.from({ length: N }, () => elegir(PIEZAS, azar))
  const puntos = piezas.map((pieza, indice) => {
    const theta = 2 * Math.PI * indice / N
    // Los extremos compartidos empalman todas las piezas en un anillo sin saltos.
    const radio = (piezas.at(indice - 1) + 2 * pieza + piezas[(indice + 1) % N]) / 4
    return {
      x: Math.round(440 + Math.cos(theta) * (280 + radio)),
      y: Math.round(290 + Math.sin(theta) * (180 + radio)),
    }
  })
  let longitud = 0
  const tramos = puntos.map((punto, indice) => {
    const siguiente = puntos[(indice + 1) % N]
    const giro = angulo(siguiente, puntos[(indice + 2) % N]) - angulo(punto, siguiente)
    const curva = Math.atan2(Math.sin(giro), Math.cos(giro))
    const largo = Math.hypot(siguiente.x - punto.x, siguiente.y - punto.y)
    const tramo = { inicio: longitud, largo, curva }
    longitud += largo
    return tramo
  })
  const elementos = tramos.flatMap(({ inicio, largo }, indice) => {
    const tipo = indice % 3 === 0 ? 'caja' : indice % 6 === 1 ? 'charco' : indice % 6 === 4 ? 'rampa' : null
    if (!tipo) return []
    // Un par de cajas están en el centro para quien empieza a aprender a girar.
    const lateral = indice % 9 === 0 ? 0 : elegir(CARRILES, azar)
    return [{ tipo, lateral, distancia: inicio + largo * .53 }]
  })
  const id = createHash('sha256').update(JSON.stringify({ puntos, elementos })).digest('hex').slice(0, 20)
  return { id, ancho: 880, alto: 580, longitud, puntos, tramos, elementos }
}
