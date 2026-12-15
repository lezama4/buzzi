// Contrato que cumple todo minijuego: games/<id>/server.js exporta por defecto
// una clase que extiende JuegoBase. La partida (server/partida.js) la usa así:
//
//   const juego = new Clase(ctx)
//   juego.init()
//   cada 100 ms: juego.tick(ctx.ahora())
//   al llegar un input: juego.onPlayerInput(jugadorId, input, t)   // t = hora de llegada en el servidor
//   tras cada cambio: getHostState() -> tele, getPlayerState(id) -> cada mando
//   cuando el juego llama a ctx.terminar(): juego.end()
//
// Ver docs/ARQUITECTURA.md §5 para el objeto ctx.

export default class JuegoBase {
  /** @param {object} ctx  API que da la partida al minijuego (ARQUITECTURA.md §5) */
  constructor(ctx) {
    this.ctx = ctx
  }

  /** Prepara el estado inicial (rondas, contenido...). */
  init() {}

  /**
   * Llega una acción de un jugador.
   * @param {string} jugadorId
   * @param {object} input  { tipo: 'pulsar'|'color'|'texto'|'voto'|'sabotaje', valor? }
   * @param {number} t      hora de llegada al servidor (ms). Úsala para el orden de pulsación.
   */
  onPlayerInput(jugadorId, input, t) {}

  /** Se llama cada 100 ms con la hora del servidor. Aquí van los temporizadores. */
  tick(ahora) {}

  /** El juego ha terminado (lo pidió con ctx.terminar() o el anfitrión lo saltó). Limpia lo que haga falta. */
  end() {}

  /** Lo que pinta la tele. Objeto JSON serializable, libre para cada juego. */
  getHostState() {
    return {}
  }

  /**
   * Lo que ve un jugador. DEBE incluir `mando` (modo estándar de shared/eventos.js MANDO)
   * para que el shell y los bots sepan qué hacer.
   */
  getPlayerState(jugadorId) {
    return { mando: { modo: 'espera', texto: '¡Espera!' } }
  }
}
