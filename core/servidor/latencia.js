export function crearMedidor({ ventana = 30 } = {}) {
  const valores = []
  return {
    registrar(rttMs) {
      if (!Number.isFinite(rttMs) || rttMs < 0 || rttMs > 5000) return
      valores.push(rttMs)
      if (valores.length > ventana) valores.shift()
    },
    resumen() {
      if (!valores.length) return null
      const media = valores.reduce((suma, valor) => suma + valor, 0) / valores.length
      const ordenados = [...valores].sort((a, b) => a - b)
      const p95 = ordenados[Math.ceil(ordenados.length * 0.95) - 1]
      const jitter = valores.reduce((suma, valor) => suma + Math.abs(valor - media), 0) / valores.length
      return { muestras: valores.length, media, p95, jitter }
    },
  }
}
