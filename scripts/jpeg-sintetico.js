// Fotos de PRUEBA sintéticas para tests, bots y capturas: nunca fotos reales.
// Genera un JPEG de verdad (lo abre cualquier navegador) sin dependencias: cada bloque de 8x8
// lleva solo su color medio, así que la imagen es un mosaico de 32x32 con una cara de dibujo.

const LADO = 256
const CELDAS = LADO / 8
const segmento = (marcador, datos) => Buffer.concat([
  Buffer.from([0xff, marcador, (datos.length + 2) >> 8, (datos.length + 2) & 0xff]), Buffer.from(datos),
])

// Tablas mínimas: el color medio usa códigos de 4 bits (categorías 0-8) y «fin de bloque» es un solo bit.
const CABECERA = Buffer.concat([
  Buffer.from([0xff, 0xd8]),
  segmento(0xdb, [0, ...Array(64).fill(8)]),
  segmento(0xc0, [8, LADO >> 8, LADO & 0xff, LADO >> 8, LADO & 0xff, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0]),
  segmento(0xc4, [0x00, 0, 0, 0, 9, ...Array(12).fill(0), 0, 1, 2, 3, 4, 5, 6, 7, 8]),
  segmento(0xc4, [0x10, 1, ...Array(15).fill(0), 0]),
  segmento(0xda, [3, 1, 0, 2, 0, 3, 0, 0, 63, 0]),
])

function componentes([r, g, b]) {
  const y = 0.299 * r + 0.587 * g + 0.114 * b
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b
  return [y, cb, cr].map(valor => Math.max(-128, Math.min(127, Math.round(valor) - 128)))
}

// `celdas` es una función (x, y) -> [r, g, b] con x e y de 0 a 31.
export function jpegMosaico(celdas) {
  const bytes = []
  let acumulado = 0
  let bits = 0
  const escribir = (valor, cantidad) => {
    for (let i = cantidad - 1; i >= 0; i--) {
      acumulado = (acumulado << 1) | ((valor >> i) & 1)
      if (++bits < 8) continue
      bytes.push(acumulado)
      // Un 0xFF dentro de los datos se marca con un cero detrás para no parecer un marcador.
      if (acumulado === 0xff) bytes.push(0)
      acumulado = 0
      bits = 0
    }
  }
  const anterior = [0, 0, 0]
  for (let y = 0; y < CELDAS; y++) {
    for (let x = 0; x < CELDAS; x++) {
      componentes(celdas(x, y)).forEach((valor, indice) => {
        const diferencia = valor - anterior[indice]
        anterior[indice] = valor
        const categoria = diferencia ? 32 - Math.clz32(Math.abs(diferencia)) : 0
        escribir(categoria, 4)
        if (categoria) escribir(diferencia > 0 ? diferencia : diferencia + (1 << categoria) - 1, categoria)
        escribir(0, 1)
      })
    }
  }
  // El último byte se rellena con unos, como pide el formato.
  while (bits) escribir(1, 1)
  return Buffer.concat([CABECERA, Buffer.from(bytes), Buffer.from([0xff, 0xd9])])
}

const FONDOS = [[178, 216, 230], [231, 170, 148], [168, 209, 179], [229, 194, 124], [196, 184, 227], [220, 166, 187]]
const PIELES = [[233, 176, 139], [163, 96, 69], [209, 139, 99], [245, 203, 154]]
const PELOS = [[35, 39, 56], [102, 63, 48], [173, 68, 40], [226, 190, 96], [230, 230, 230]]

// Una cara de dibujo distinta por número: sirve para distinguir las fotos de prueba a simple vista.
export function caraSintetica(numero = 0, { bebe = false } = {}) {
  const fondo = FONDOS[numero % FONDOS.length]
  const piel = PIELES[Math.floor(numero / 2) % PIELES.length]
  const pelo = PELOS[Math.floor(numero / 3) % PELOS.length]
  const radio = bebe ? 12 : 10
  return jpegMosaico((x, y) => {
    const dx = x - 15.5
    const dy = y - 17
    const dentro = dx * dx + dy * dy <= radio * radio
    if ((x === 12 || x === 19) && (y === 15 || y === 16)) return [30, 30, 40]
    if (y === 22 && x >= 13 && x <= 18) return [150, 40, 50]
    // El bebé lleva chupete en vez de pelo.
    if (bebe && dentro && y >= 20 && y <= 23 && x >= 14 && x <= 17) return [90, 160, 230]
    if (!bebe && dentro && dy < -5) return pelo
    if (dentro) return piel
    if (y > 28 && Math.abs(dx) < 11) return pelo
    return fondo
  })
}
