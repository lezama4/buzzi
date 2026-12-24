import QueEsEsto from '../que-es-esto/server.js'
import { MANDO } from '../../../../core/compartido/eventos.js'

// Ambos juegos comparten tiempos, puntuación, rivales y progresión de nueve pasos.
export default class ZoomExtremo extends QueEsEsto {
  static elementosPorPartida = 5

  getHostState() {
    const { visibles, ...estado } = super.getHostState()
    // Una foto aguanta empezar mucho más cerca que un emoji.
    const cerca = estado.foto ? 7 : 4
    const zoom = estado.fase === 'resultados' ? 1 : cerca - visibles * (cerca - 1) / 9
    return { ...estado, zoom, foco: this.elemento?.foco }
  }

  getPlayerState(id) {
    const estado = super.getPlayerState(id)
    if (estado.mando.modo === MANDO.COLORES) estado.mando.titulo = '¿Qué ves de cerca?'
    return estado
  }
}
