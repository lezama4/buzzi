// Ayuda del perfil asistido en los minijuegos de pulsar mucho o de hacer algo rápido (Koldo, 2026-12-22).
// ES SECRETA: no se dice, no se escribe y no se nota en la tele ni en los móviles. Por eso se ayuda en el
// juego (más margen, más tiempo) y nunca con puntos que no cuadren con el puesto o el tiempo que se ve.
// Todas las cifras están aquí para poder ajustarlas de una vez.
export const VENTAJA = {
  TOQUE: 1.8, // Machaca botón: lo que cuenta cada toque (con decimales: el contador no va de dos en dos)
  AIRE: 1.5, // Infla el globo: aire de cada toque, respecto a los demás
  REFLEJO_MS: 350, // Semáforo: descuento al tiempo de reacción…
  REFLEJO_MINIMO_MS: 240, // …sin bajar de un tiempo creíble
  LUZ_MS: 1000, // Cazador: su mando enseña los colores de uno en uno
  ELEGIR_MS: 4000, // juegos en los que cuanto antes se acierta, más puntos
  CAJA: 2, // Caja fuerte: números de más a cada lado con los que también abre
  TESORO: 0.06, // Brújula: distancia de más a la que también lo encuentra
  QUIETO_MS: 0, // ¡Ponlo así!: rato que tiene que dejar quieto el móvil (los demás, 500)
  HOLGURA: 1.4, // Pulso firme: hueco hasta el cable, respecto a los demás
  ATURDIDO: 0.6, // Pulso firme: parada tras tocar el cable, respecto a los demás
  RITMO_MS: 50, // Ritmo loco: error que se le perdona en cada pausa
  PUNTERIA: 1.4, // Torre de tortitas: margen para que caiga dentro, respecto a los demás
  RESPUESTA_MS: 5000, // Simón dice: tiempo de más para responder
  GLOBO: 0.7, // Patata caliente: el globo se hincha más despacio (por tanto, aguanta más) mientras piensa
}

export function esAsistido(ctx, id) {
  return ctx.jugadores().some(jugador => jugador.id === id && jugador.asistido === true)
}

// Milisegundos que ha tardado a efectos de puntos.
export function tiempoQueCuenta(ctx, id, ms, descuento = VENTAJA.ELEGIR_MS) {
  return Math.max(0, ms - (esAsistido(ctx, id) ? descuento : 0))
}
