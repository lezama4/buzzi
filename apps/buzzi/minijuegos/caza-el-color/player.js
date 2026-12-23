// Mando de Caza el color: añade la cámara a los cuatro tonos de siempre. La foto se abre con la
// cámara del móvil, se mira su color medio aquí mismo y solo viaja ese color (un número): la foto
// no se envía ni se guarda. Con el mando sencillo este archivo no se carga: quedan los tonos.
import { INPUT } from '../../../../core/compartido/eventos.js'
import { colorDeFoto, colorMedio } from '../../../../core/compartido/calibracion.js'

// El cálculo del color vive en core/compartido/calibracion.js (se prueba en /play/prueba).
export { colorMedio }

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
