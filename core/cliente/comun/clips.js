// Reproduce en la tele los clips de voz de los móviles (GET /api/audio/:id).
// Pasa por la salida de audio de la tele para respetar el silencio y el volumen global.
// Cada clip se descarga una vez a memoria del navegador (Blob) y se libera con liberar().
export function crearReproductor(api) {
  const descargas = new Map()
  let sonando

  function descargar(url) {
    if (!descargas.has(url)) {
      descargas.set(url, fetch(url).then(respuesta => {
        if (!respuesta.ok) throw new Error('Clip no disponible')
        return respuesta.blob()
      }).then(blob => URL.createObjectURL(blob)))
    }
    return descargas.get(url)
  }

  function parar() {
    sonando?.()
    sonando = undefined
  }

  return {
    // Descarga por adelantado para que al reproducir no haya hueco.
    precargar: url => descargar(url).catch(() => {}),
    // Devuelve una promesa que se resuelve al terminar (o a los maxMs). Nunca falla.
    async reproducir(url, maxMs = 8000) {
      parar()
      const salida = api.salidaAudio?.()
      if (!salida) return false
      try {
        const audio = new Audio(await descargar(url))
        const origen = salida.context.createMediaElementSource(audio)
        origen.connect(salida)
        let fin
        const terminado = new Promise(resolver => { fin = resolver })
        const tope = setTimeout(fin, maxMs)
        audio.addEventListener('ended', fin)
        audio.addEventListener('error', fin)
        sonando = () => {
          clearTimeout(tope)
          audio.pause()
          origen.disconnect()
          fin()
        }
        await audio.play()
        await terminado
        return true
      } catch {
        return false
      }
    },
    parar,
    liberar() {
      parar()
      for (const url of descargas.values()) url.then(objeto => URL.revokeObjectURL(objeto)).catch(() => {})
      descargas.clear()
    },
  }
}
