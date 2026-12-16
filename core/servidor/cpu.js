import { NIVEL } from '../compartido/eventos.js'
import { esRegistro } from './seguridad.js'

const NOMBRES = ['Robotín', 'Chispas', 'Tuerca', 'Bip']
const COLORES = ['#9ca3af', '#64748b', '#a8a29e', '#71717a']
const DIFICULTADES = new Set(['facil', 'normal', 'dificil'])

export function crearCpus(configuracion) {
  if (!Array.isArray(configuracion) || configuracion.length > NOMBRES.length) return null
  for (const entrada of configuracion) {
    if (!esRegistro(entrada) || !DIFICULTADES.has(entrada.dificultad)) return null
  }
  return configuracion.map(({ dificultad }, indice) => ({
    id: `cpu-${indice + 1}`, nombre: NOMBRES[indice], avatar: '🤖', color: COLORES[indice],
    nivel: NIVEL.ADULTO, control: 'normal', asistido: false, conectado: true,
    cpu: true, dificultad, puntos: 0, equipo: null, fantasma: false,
  }))
}
