const LADO = 256

export function deformarRetrato(pixeles, lado) {
  const salida = new Uint8ClampedArray(pixeles.length)
  const centro = (lado - 1) / 2
  const radio2 = (lado * 0.48) ** 2
  for (let y = 0; y < lado; y++) {
    const dy = y - centro
    for (let x = 0; x < lado; x++) {
      const dx = x - centro
      // La proyección inversa agranda el centro sin desplazar el borde.
      const fuerza = Math.max(0, 1 - (dx * dx + dy * dy) / radio2)
      const escala = 1 - 0.44 * fuerza * fuerza
      const origen = (Math.round(centro + dy * escala) * lado + Math.round(centro + dx * escala)) * 4
      const destino = (y * lado + x) * 4
      const luz = (pixeles[origen] * 0.2126 + pixeles[origen + 1] * 0.7152 + pixeles[origen + 2] * 0.0722)
      for (let canal = 0; canal < 3; canal++) {
        const saturado = luz + (pixeles[origen + canal] - luz) * 1.24
        salida[destino + canal] = 128 + (saturado - 128) * 1.1
      }
      salida[destino + 3] = pixeles[origen + 3]
    }
  }
  return salida
}

export async function crearCaricatura(foto, color) {
  const respuesta = await fetch(foto, { mode: 'same-origin', redirect: 'error' })
  if (!respuesta.ok || respuesta.headers.get('Content-Type') !== 'image/jpeg') return null
  const retrato = await createImageBitmap(await respuesta.blob())
  const lienzo = document.createElement('canvas')
  lienzo.width = LADO
  lienzo.height = LADO
  const ctx = lienzo.getContext('2d')
  try {
    ctx.drawImage(retrato, 0, 0, LADO, LADO)
  } finally {
    retrato.close()
  }
  const imagen = ctx.getImageData(0, 0, LADO, LADO)
  imagen.data.set(deformarRetrato(imagen.data, LADO))
  ctx.putImageData(imagen, 0, 0)
  ctx.beginPath()
  ctx.arc(LADO / 2, LADO / 2, LADO / 2 - 3, 0, Math.PI * 2)
  ctx.strokeStyle = color
  ctx.lineWidth = 6
  ctx.stroke()
  return lienzo.toDataURL('image/jpeg', 0.9)
}
