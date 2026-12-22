// Ventaja del perfil asistido (Atxitxe) en los minijuegos de pulsar mucho o de hacer algo rápido.
// Decisión de Koldo (2026-12-22). Todas las cifras están aquí para poder ajustarlas en casa de una vez.
export const VENTAJA = {
  TOQUE: 2, // Machaca botón: lo que vale cada toque
  AIRE: 1.5, // Infla el globo: aire de cada toque, respecto a los demás
  REFLEJO_MS: 350, // Semáforo: descuento al tiempo de reacción
  LUZ_MS: 1000, // Cazador: su mando enseña los colores de uno en uno
  ELEGIR_MS: 4000, // juegos en los que cuanto antes se acierta, más puntos
  PUESTOS: 2, // juegos por orden de llegada: cobra como si hubiera llegado estos puestos antes
  RITMO_MS: 50, // Ritmo loco: error que se le perdona en cada pausa
  VAIVEN: 1.4, // Torre de tortitas: su tortita va más despacio
  RESPUESTA_MS: 5000, // Simón dice y Patata caliente: tiempo de más para responder
}

export function esAsistido(ctx, id) {
  return ctx.jugadores().some(jugador => jugador.id === id && jugador.asistido === true)
}

// Puesto por el que cobra: el que sale en la tele sigue siendo el de verdad.
export function puestoQueCobra(ctx, id, puesto) {
  return esAsistido(ctx, id) ? Math.max(1, puesto - VENTAJA.PUESTOS) : puesto
}

// Milisegundos que ha tardado a efectos de puntos.
export function tiempoQueCuenta(ctx, id, ms, descuento = VENTAJA.ELEGIR_MS) {
  return Math.max(0, ms - (esAsistido(ctx, id) ? descuento : 0))
}
