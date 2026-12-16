import QueEsEsto from '../que-es-esto/server.js'
import { MANDO } from '../../../../core/compartido/eventos.js'

// Ambos juegos comparten tiempos, puntuación, rivales y progresión de nueve pasos.
export default class ZoomExtremo extends QueEsEsto {
  static elementosPorPartida = 3

  getHostState() {
    const { visibles, ...estado } = super.getHostState()
    const zoom = estado.fase === 'resultados' ? 1 : 4 - visibles / 3
    return { ...estado, zoom }
  }

  getPlayerState(id) {
    const estado = super.getPlayerState(id)
    if (estado.mando.modo === MANDO.COLORES) estado.mando.titulo = '¿Qué ves de cerca?'
    return estado
  }
}
