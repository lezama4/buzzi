export function crearCtxFalso({
  id = 'prueba',
  meta = {},
  opciones = {},
  jugadores = [],
  contenido = {},
  ahora = () => 0,
  aleatorio = () => 0.5,
} = {}) {
  const registro = { puntos: [], eventosHost: [], eventosJugador: [], presentador: [], actualizaciones: 0, terminado: false }
  const reglas = { prueba: false, rondaFinal: false, modo: 'normal', ...opciones }
  const lista = structuredClone(jugadores)
  const mostrados = new Map()
  const disponibles = (nombre, { nivel, filtro } = {}) => (contenido[nombre] ?? []).filter(elemento =>
    !mostrados.get(nombre)?.has(elemento.id) &&
    (nivel === undefined || [undefined, nivel, 'todos'].includes(elemento.nivel)) && (!filtro || filtro(elemento)))
  const ctx = {
    id, meta, opciones: reglas, ahora, aleatorio,
    jugadores: () => structuredClone(lista),
    contenido: {
      elegir(nombre, opciones = {}, filtros = {}) {
        const { n = 1, nivel, filtro } = typeof opciones === 'number' ? { ...filtros, n: opciones } : opciones
        return disponibles(nombre, { nivel, filtro }).slice(0, Math.max(0, n))
      },
      mostrado(nombre, id) {
        if (!mostrados.has(nombre)) mostrados.set(nombre, new Set())
        mostrados.get(nombre).add(id)
      },
      restante: (nombre, filtros) => disponibles(nombre, filtros).length,
    },
    sumarPuntos(jugadorId, puntos, motivo) {
      const jugador = lista.find(({ id }) => id === jugadorId)
      if (!jugador) return
      const cantidad = reglas.prueba ? 0 : reglas.rondaFinal ? puntos * 2 : puntos
      jugador.puntos = (jugador.puntos ?? 0) + cantidad
      registro.puntos.push({ jugadorId, puntos: cantidad, motivo })
    },
    actualizar() { registro.actualizaciones++ },
    presentador(tipo, opciones) { registro.presentador.push({ tipo, opciones }) },
    eventoHost(tipo, datos) { registro.eventosHost.push({ tipo, datos }) },
    eventoJugador(jugadorId, tipo, datos) { registro.eventosJugador.push({ jugadorId, tipo, datos }) },
    terminar() { registro.terminado = true },
  }
  return { ctx, registro }
}
