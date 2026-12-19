// Puntuación de un calco, todo en coordenadas normalizadas 0..1 (el lienzo mide 1 x 1).
//
// 1. La silueta y el calco se convierten en puntos repartidos cada PASO a lo largo de sus líneas,
//    para que dibujar deprisa o despacio (más o menos puntos) no cambie la nota.
// 2. Precisión: distancia media de los puntos del calco a la línea de la silueta. 0 de distancia es
//    un 100 %; a partir de `tolerancia` de distancia media es un 0 %.
// 3. Cobertura: parte de la silueta que tiene algún punto del calco a menos de media tolerancia.
// 4. Nota = precisión x cobertura. Así no vale ni un puntito perfecto (poca cobertura) ni
//    emborronar todo el lienzo (mala precisión).
const PASO = 0.02
export const TOLERANCIA = 0.1

// Reparte puntos cada `paso` a lo largo de cada trazo (lista de listas de { x, y }).
export function muestrear(trazos, paso = PASO) {
  const puntos = []
  for (const trazo of trazos) {
    if (!trazo.length) continue
    puntos.push(trazo[0])
    for (let i = 1; i < trazo.length; i++) {
      const a = trazo[i - 1]
      const b = trazo[i]
      const partes = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / paso)
      for (let parte = 1; parte <= partes; parte++) {
        puntos.push({ x: a.x + (b.x - a.x) * parte / partes, y: a.y + (b.y - a.y) * parte / partes })
      }
    }
  }
  return puntos
}

function distanciaASegmento(p, a, b) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const largo = dx * dx + dy * dy
  const t = largo ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / largo)) : 0
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t))
}

function distanciaASilueta(punto, silueta) {
  let minima = Infinity
  for (const trazo of silueta) {
    for (let i = 1; i < trazo.length; i++) minima = Math.min(minima, distanciaASegmento(punto, trazo[i - 1], trazo[i]))
  }
  return minima
}

// silueta y calco: listas de trazos, cada trazo una lista de { x, y }. Devuelve valores de 0 a 1 y la nota de 0 a 100.
export function puntuarCalco(silueta, calco, tolerancia = TOLERANCIA) {
  const dedo = muestrear(calco)
  const forma = muestrear(silueta)
  if (!dedo.length || !forma.length) return { precision: 0, cobertura: 0, porcentaje: 0 }
  const media = dedo.reduce((suma, punto) => suma + distanciaASilueta(punto, silueta), 0) / dedo.length
  const precision = Math.max(0, 1 - media / tolerancia)
  const cerca = tolerancia / 2
  const cubiertos = forma.filter(punto => dedo.some(otro => Math.hypot(punto.x - otro.x, punto.y - otro.y) <= cerca)).length
  const cobertura = cubiertos / forma.length
  return { precision, cobertura, porcentaje: Math.round(100 * precision * cobertura) }
}
