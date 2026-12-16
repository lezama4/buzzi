export const MAX_TRAZOS_LOTE = 8
export const MAX_PUNTOS_LOTE = 48
export const MAX_TRAZOS_DIBUJO = 16
export const MAX_PUNTOS_DIBUJO = 256
export const MAX_DIBUJOS_PAGINA = 6

const ID_TRAZO = /^[a-z0-9-]{1,24}$/
const registro = valor => valor !== null && typeof valor === 'object' && Object.getPrototypeOf(valor) === Object.prototype
const coordenada = valor => Number.isFinite(valor) && valor >= 0 && valor <= 1
const redondear = valor => Math.round(valor * 1000) / 1000

function normalizarTrazo(trazo, maximo) {
  if (!registro(trazo) || typeof trazo.id !== 'string' || !ID_TRAZO.test(trazo.id) ||
      !Array.isArray(trazo.puntos) || !trazo.puntos.length || trazo.puntos.length > maximo) return null
  const puntos = []
  for (const punto of trazo.puntos) {
    if (!registro(punto) || !coordenada(punto.x) || !coordenada(punto.y)) return null
    puntos.push({ x: redondear(punto.x), y: redondear(punto.y) })
  }
  return { id: trazo.id, puntos }
}

export function normalizarLoteTrazos(trazos) {
  if (!Array.isArray(trazos) || !trazos.length || trazos.length > MAX_TRAZOS_LOTE) return null
  const lote = []
  let disponibles = MAX_PUNTOS_LOTE
  for (const trazo of trazos) {
    const limpio = normalizarTrazo(trazo, disponibles)
    if (!limpio) return null
    lote.push(limpio)
    disponibles -= limpio.puntos.length
  }
  return lote
}

// Devuelve un dibujo nuevo y acotado: el juego guarda el resultado como estado canónico.
export function acumularTrazos(dibujo = [], trazos = []) {
  const porId = new Map()
  let disponibles = MAX_PUNTOS_DIBUJO
  for (const lista of [dibujo, trazos]) {
    if (!Array.isArray(lista)) continue
    for (const trazo of lista) {
      if (!disponibles) break
      const limpio = normalizarTrazo(trazo, MAX_PUNTOS_DIBUJO)
      if (!limpio) continue
      const guardado = porId.get(limpio.id)
      if (!guardado && porId.size >= MAX_TRAZOS_DIBUJO) continue
      const aceptados = limpio.puntos.slice(0, disponibles)
      if (guardado) guardado.puntos.push(...aceptados)
      else porId.set(limpio.id, { id: limpio.id, puntos: aceptados })
      disponibles -= aceptados.length
    }
  }
  return [...porId.values()]
}

// La galería transmite una página sin mezclar palabras ni metadatos de otras cadenas.
export function paginaDibujos(dibujos, pagina = 0) {
  if (!Array.isArray(dibujos)) dibujos = []
  const totalPaginas = Math.ceil(dibujos.length / MAX_DIBUJOS_PAGINA)
  const indice = Number.isSafeInteger(pagina) ? Math.min(Math.max(0, pagina), Math.max(0, totalPaginas - 1)) : 0
  const desde = indice * MAX_DIBUJOS_PAGINA
  return {
    pagina: indice,
    totalPaginas,
    dibujos: dibujos.slice(desde, desde + MAX_DIBUJOS_PAGINA).map(dibujo => acumularTrazos(dibujo)),
  }
}
