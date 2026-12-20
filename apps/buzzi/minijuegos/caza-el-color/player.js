// Mando de Caza el color: añade la cámara a los cuatro tonos de siempre. La foto se abre con la
// cámara del móvil, se mira su color medio aquí mismo y solo viaja ese color (un número): la foto
// no se envía ni se guarda. Con el mando sencillo este archivo no se carga: quedan los tonos.
import { INPUT } from '../../../../core/compartido/eventos.js'

const LADO = 32 // la foto se reduce a 32 x 32 puntos: sobra para saber su color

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

// Solo cuenta el centro de la foto (la mitad de ancho y de alto): los bordes suelen ser fondo.
async function colorDeFoto(archivo) {
  const imagen = await createImageBitmap(archivo)
  try {
    const lienzo = document.createElement('canvas')
    lienzo.width = LADO
    lienzo.height = LADO
    const pincel = lienzo.getContext('2d', { willReadFrequently: true })
    pincel.drawImage(imagen, imagen.width / 4, imagen.height / 4, imagen.width / 2, imagen.height / 2, 0, 0, LADO, LADO)
    return colorMedio(pincel.getImageData(0, 0, LADO, LADO).data)
  } finally {
    imagen.close()
  }
}

export function montar(contenedor, api) {
  const panel = document.createElement('div')
  panel.className = 'caza-panel'
  const archivo = document.createElement('input')
  archivo.type = 'file'
  archivo.accept = 'image/*'
  archivo.setAttribute('capture', 'environment')
  archivo.hidden = true
  const hacer = document.createElement('button')
  hacer.type = 'button'
  hacer.className = 'caza-foto'
  hacer.textContent = '📷 Hacer foto de cerca'
  const estado = document.createElement('p')
  estado.className = 'caza-estado'
  estado.setAttribute('role', 'status')
  const ayuda = document.createElement('p')
  ayuda.className = 'caza-o'
  ayuda.textContent = 'Sin cámara:'
  panel.append(archivo, hacer, estado, ayuda)
  let ocupado = false
  let vivo = true

  hacer.addEventListener('click', () => { if (!ocupado) archivo.click() })
  archivo.addEventListener('change', async () => {
    const elegido = archivo.files[0]
    archivo.value = ''
    if (!elegido || ocupado) return
    ocupado = true
    estado.textContent = 'Mirando el color…'
    try {
      const color = await colorDeFoto(elegido)
      if (vivo) api.enviar({ tipo: INPUT.ELEGIR, valor: color })
      estado.textContent = ''
    } catch {
      estado.textContent = 'No se pudo leer la foto. Prueba otra vez o elige un tono.'
    } finally {
      ocupado = false
    }
  })

  return {
    actualizar({ mando }) {
      api.mando(mando)
      if (!panel.isConnected) contenedor.querySelector('.mando-mensaje')?.before(panel)
      panel.hidden = mando.camara !== true || Boolean(mando.hecho)
    },
    desmontar() {
      vivo = false
    },
  }
}
