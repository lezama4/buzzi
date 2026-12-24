// Calibración de micro, sensores y cámara: el ÚNICO sitio donde viven los umbrales que dependen
// de cada móvil. Los leen los minijuegos y la página «Probar mi móvil» (/play/prueba), así que lo
// que enseña la página es exactamente lo que usa el juego. Para ajustar un valor tras probar en
// casa se cambia aquí y en ningún otro sitio (ver docs/PRUEBA-EN-CASA.md, «Calibrar cada móvil»).
// Lógica pura salvo colorDeFoto: lo importan también el servidor y los tests.

// --- Inclinación (Equilibrio, Pulso firme, Caja fuerte, Brújula del tesoro, carreras) ---
export const INCLINAR = {
  GRADOS_MAXIMOS: 15, // con ±15° de muñeca se alcanza el máximo: se juega sentado
  ZONA_MUERTA: 0.12, // temblor de la mano: no cuenta
  SUAVIZADO: 0.35, // 0..1: cuánto avanza el valor suave hacia la lectura en cada muestra
  UMBRAL: 0.04, // cambio mínimo para volver a enviar
}

// --- Soplido al micro (Infla el globo): volumen RMS de 0 a 1 ---
// Soplar pegado al micro lo satura; hablar o el jaleo del salón se quedan por debajo del umbral.
export const SOPLIDO = {
  UMBRAL: 0.12, // por debajo no infla
  TOPE: 0.5, // a partir de aquí infla al máximo
  TAMANO_FFT: 1024, // muestras de cada medida
  // Sin filtros de llamada: el de ruido se comería justo el soplido.
  MICRO: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
}

// --- Postura del móvil (¡Ponlo así!): gravedad en m/s² sobre cada eje ---
export const POSTURA = {
  // De los 9,8 m/s² de la gravedad, cuánto debe caer sobre un eje para dar la postura por buena
  // (unos 40° de margen).
  GRAVEDAD_MINIMA: 7.5,
}
export const POSTURAS = ['Boca arriba', 'Boca abajo', 'De pie', 'Tumbado']

// --- Gesto de lanzar con el móvil (Camellos): aceleración en m/s², sin contar la gravedad ---
export const LANZAMIENTO = {
  UMBRAL: 8, // por debajo no es un lanzamiento: es mover la mano
  TOPE: 30, // a partir de aquí la bola sale con toda la fuerza
  VENTANA_MS: 260, // desde que empieza el gesto se busca el tirón más fuerte (coger impulso también cuenta como inicio)
  DESCANSO_MS: 600, // el rebote de la mano no lanza otra bola
  LATERAL: 1.8, // cuánto desvía la bola tener el móvil inclinado: con unos 33° llega al borde
}

// --- Color de una foto (Caza el color) ---
export const COLOR = {
  LADO_FOTO: 32, // la foto se reduce a 32 x 32 puntos: sobra para saber su color
  TOLERANCIA_TONO: 60, // a 60° de distancia en la rueda el parecido ya es 0
  VIVEZA_PLENA: 0.45, // un color más apagado que esto vale menos
  BRILLO_PLENO: 0.35, // un color más oscuro que esto vale menos
}
// Colores que pide Caza el color: el tono es el ángulo (0..360) en la rueda de color.
export const COLORES = [
  { nombre: 'rojo', tono: 0 },
  { nombre: 'naranja', tono: 28 },
  { nombre: 'amarillo', tono: 55 },
  { nombre: 'verde', tono: 120 },
  { nombre: 'azul', tono: 220 },
  { nombre: 'morado', tono: 275 },
  { nombre: 'rosa', tono: 325 },
]

// --- Ajuste propio de cada móvil: se guarda en su localStorage y nunca viaja al servidor ---
export const CLAVE_FACTOR_MICRO = 'kabi:factorMicro'
export const FACTOR_MICRO_MINIMO = 0.25
export const FACTOR_MICRO_MAXIMO = 4

const recortar = (valor, minimo, maximo) => Math.min(maximo, Math.max(minimo, valor))

// Grados respecto a la posición de calma -> -1..1, con zona muerta que no deja un salto al salir de ella.
export function normalizarInclinacion(grados) {
  const valor = recortar(grados / INCLINAR.GRADOS_MAXIMOS, -1, 1)
  const magnitud = Math.abs(valor)
  if (magnitud <= INCLINAR.ZONA_MUERTA) return 0
  return Math.sign(valor) * (magnitud - INCLINAR.ZONA_MUERTA) / (1 - INCLINAR.ZONA_MUERTA)
}

// Volumen RMS de un bloque de muestras (-1..1).
export function volumenDe(muestras) {
  let suma = 0
  for (const muestra of muestras) suma += muestra * muestra
  return muestras.length ? Math.sqrt(suma / muestras.length) : 0
}

// Volumen (ya multiplicado por el ajuste del móvil) -> cuánto infla, de 0 a 1 con dos decimales.
export function intensidadSoplido(volumen) {
  const escala = recortar((volumen - SOPLIDO.UMBRAL) / (SOPLIDO.TOPE - SOPLIDO.UMBRAL), 0, 1)
  return Math.round(escala * 100) / 100
}

// Un ajuste raro (texto, cero, negativo) se ignora: vale 1, que es no tocar nada.
export function factorValido(valor) {
  const numero = Number(valor)
  if (!Number.isFinite(numero) || numero <= 0) return 1
  return recortar(numero, FACTOR_MICRO_MINIMO, FACTOR_MICRO_MAXIMO)
}

// Con el volumen (sin ajuste) del soplido más fuerte, el factor que lo deja justo en el tope.
export function factorParaSoplido(volumenMaximo) {
  if (!Number.isFinite(volumenMaximo) || volumenMaximo <= 0) return 1
  return Math.round(factorValido(SOPLIDO.TOPE / volumenMaximo) * 100) / 100
}

// El almacén puede no existir (tests, servidor) o estar bloqueado: entonces no hay ajuste.
export function leerFactorMicro(almacen = globalThis.localStorage) {
  try {
    const guardado = almacen?.getItem(CLAVE_FACTOR_MICRO)
    return guardado ? factorValido(guardado) : 1
  } catch {
    return 1
  }
}

// factor 1 (o nada) borra el ajuste. Devuelve false si el móvil no deja guardar.
export function guardarFactorMicro(factor, almacen = globalThis.localStorage) {
  try {
    if (factorValido(factor) === 1) almacen.removeItem(CLAVE_FACTOR_MICRO)
    else almacen.setItem(CLAVE_FACTOR_MICRO, String(factorValido(factor)))
    return true
  } catch {
    return false
  }
}

// Gravedad sobre los ejes del móvil -> postura (0..3, índice de POSTURAS) o null si está a medias.
export function posturaDe(x, y, z) {
  if (![x, y, z].every(Number.isFinite)) return null
  if (z > POSTURA.GRAVEDAD_MINIMA) return 0 // pantalla hacia el techo
  if (z < -POSTURA.GRAVEDAD_MINIMA) return 1 // pantalla hacia el suelo
  if (y > POSTURA.GRAVEDAD_MINIMA) return 2 // de pie, como para leer
  if (Math.abs(x) > POSTURA.GRAVEDAD_MINIMA) return 3 // tumbado de lado, apoyado en un canto largo
  return null
}

// Color medio de un bloque RGBA -> entero 0xRRGGBB.
export function colorMedio(datos) {
  let rojo = 0
  let verde = 0
  let azul = 0
  const puntos = Math.floor(datos.length / 4)
  if (!puntos) return 0
  for (let i = 0; i < puntos * 4; i += 4) {
    rojo += datos[i]
    verde += datos[i + 1]
    azul += datos[i + 2]
  }
  return Math.round(rojo / puntos) << 16 | Math.round(verde / puntos) << 8 | Math.round(azul / puntos)
}

// Solo navegador. Solo cuenta el centro de la foto (la mitad de ancho y de alto): los bordes
// suelen ser fondo.
export async function colorDeFoto(archivo) {
  const imagen = await createImageBitmap(archivo)
  try {
    const lienzo = document.createElement('canvas')
    lienzo.width = COLOR.LADO_FOTO
    lienzo.height = COLOR.LADO_FOTO
    const pincel = lienzo.getContext('2d', { willReadFrequently: true })
    pincel.drawImage(imagen, imagen.width / 4, imagen.height / 4, imagen.width / 2, imagen.height / 2, 0, 0, COLOR.LADO_FOTO, COLOR.LADO_FOTO)
    return colorMedio(pincel.getImageData(0, 0, COLOR.LADO_FOTO, COLOR.LADO_FOTO).data)
  } finally {
    imagen.close()
  }
}

// Color 0xRRGGBB -> tono (0..360), viveza (0..1) y brillo (0..1).
export function tonoDeColor(color) {
  const [r, g, b] = [color >> 16 & 255, color >> 8 & 255, color & 255].map(canal => canal / 255)
  const maximo = Math.max(r, g, b)
  const rango = maximo - Math.min(r, g, b)
  let tono = 0
  if (rango > 0) {
    if (maximo === r) tono = ((g - b) / rango + 6) % 6
    else if (maximo === g) tono = (b - r) / rango + 2
    else tono = (r - g) / rango + 4
  }
  return { tono: tono * 60, viveza: maximo ? rango / maximo : 0, brillo: maximo }
}

// Parecido (0..100) entre un color 0xRRGGBB y el tono pedido.
export function parecido(color, tonoPedido) {
  const { tono, viveza, brillo } = tonoDeColor(color)
  const distancia = Math.abs(tono - tonoPedido)
  const cerca = Math.max(0, 1 - Math.min(distancia, 360 - distancia) / COLOR.TOLERANCIA_TONO)
  return Math.round(100 * cerca * Math.min(1, viveza / COLOR.VIVEZA_PLENA) * Math.min(1, brillo / COLOR.BRILLO_PLENO))
}

// --- Vibración como pista (Cosquillas): hay que poder contar los pulsos con la mano ---
export const VIBRACION = {
  PULSO_MS: 35, // el máximo del mando son 40 ms
  PAUSA_MINIMA_MS: 300, // con menos, el motor de algunos móviles junta dos pulsos en uno
}
