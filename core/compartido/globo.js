// Cuánto está el globo del presentador en la tele: ~1 s por cada 3 palabras, entre 4 y 7 s.
// Lo usan el presentador (cuándo puede hablar otra vez) y la tele (cuándo lo oculta) para no desacordarse.
export function duracionGlobo(texto) {
  const palabras = String(texto ?? '').trim().split(/\s+/).filter(Boolean).length
  return Math.min(7000, Math.max(4000, Math.ceil(palabras / 3) * 1000))
}
