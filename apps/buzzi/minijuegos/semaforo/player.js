// Reutiliza el pulsador estándar y deja el color en el CSS del juego.
export function montar(_contenedor, api) {
  return {
    actualizar({ mando }) {
      api.mando(mando)
    },
  }
}
