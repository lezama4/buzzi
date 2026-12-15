export function crearCtxFalso({
  id = 'prueba',
  meta = {},
  opciones = {},
  jugadores = [],
  contenido = {},
  ahora = () => 0,
  aleatorio = () => 0.5,
} = {}) {
  const registro = { puntos: [], eventosHost: [], eventosJugador: [], actualizaciones: 0, terminado: false }
  const reglas = { prueba: false, rondaFinal: false, modo: 'normal', ...opciones }
  const lista = structuredClone(jugadores)
  const ctx = {
    id, meta, opciones: reglas, ahora, aleatorio,
    jugadores: () => structuredClone(lista),
    contenido: (nombre) => contenido[nombre],
    sumarPuntos(jugadorId, puntos, motivo) {
      const jugador = lista.find(({ id }) => id === jugadorId)
      if (!jugador) return
      const cantidad = reglas.prueba ? 0 : reglas.rondaFinal ? puntos * 2 : puntos
      jugador.puntos = (jugador.puntos ?? 0) + cantidad
      registro.puntos.push({ jugadorId, puntos: cantidad, motivo })
    },
    actualizar() { registro.actualizaciones++ },
    eventoHost(tipo, datos) { registro.eventosHost.push({ tipo, datos }) },
    eventoJugador(jugadorId, tipo, datos) { registro.eventosJugador.push({ jugadorId, tipo, datos }) },
    terminar() { registro.terminado = true },
  }
  return { ctx, registro }
}
