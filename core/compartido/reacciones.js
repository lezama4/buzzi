// Reacciones de quien espera: emojis que salen en la tele y no afectan a los puntos.
// Lo importan el servidor (valida), el mando (pinta los botones), la tele y los bots (miden esperas).
import { FASE, MANDO } from './eventos.js'

// Lista cerrada: el servidor rechaza cualquier otro texto.
export const REACCIONES = ['👏', '😂', '😮', '😍', '👍', '🎉']

// Una reacción cada 2 s por mando (ARQUITECTURA §3). El mando apaga los botones ese rato.
export const INTERVALO_REACCION = 2000

// Fases en las que solo se mira la tele: cortinilla, marcador, resultados y podio.
const FASES_DE_MIRAR = [FASE.CORTINILLA, FASE.MARCADOR, FASE.RESULTADOS, FASE.PODIO]

// Los juegos 3D los lleva otro equipo (decisión de Koldo, 2026-12-20): ahí el mando no ofrece
// reacciones hasta que ese equipo las enganche. Basta quitar su id de esta lista.
const APPS_SIN_REACCIONES = ['penaltis', 'carriles', 'karts', 'obstaculos', 'barracas', 'carreras']

// ¿Le toca esperar a este jugador? Entonces su mando ofrece las reacciones.
// Regla de la casa: nadie pasa más de 30 s sin poder hacer nada.
export function puedeReaccionar(estado) {
  if (!estado?.mando) return false
  if (APPS_SIN_REACCIONES.includes(estado.app?.id)) return false
  if (FASES_DE_MIRAR.includes(estado.fase) || FASES_DE_MIRAR.includes(estado.faseJuego)) return true
  if (![FASE.EXPLICACION, FASE.JUGANDO].includes(estado.fase)) return false
  if (estado.espectador) return true
  const { modo, hecho, sabotajes } = estado.mando
  // El fantasma con trampas tiene su propio botón; sin ellas, solo mira.
  if (modo === MANDO.FANTASMA) return !sabotajes?.length
  return Boolean(hecho) || [MANDO.ESPERA, MANDO.BLOQUEADO, MANDO.REACCIONES].includes(modo)
}
