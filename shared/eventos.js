// Contrato de eventos de Socket.IO entre servidor, tele (/host), mandos (/play) y bots.
// Lo importan el servidor (Node) y el navegador (servido en /shared/eventos.js).
// Si cambias un nombre aquí, cámbialo en docs/ARQUITECTURA.md.

export const EV = {
  // ---- Tele -> servidor ----
  HOST_CREAR_SALA: 'host:crear-sala',     // datos: {}                -> ack { ok, sala, urls, ips, ipElegida }
  HOST_ELEGIR_IP: 'host:elegir-ip',       // datos: { ip }            -> ack { ok, urls }
  HOST_ACCION: 'host:accion',             // datos: { accion, datos } (teclado de la tele, mismas acciones que el anfitrión)

  // ---- Mando -> servidor ----
  JUGADOR_UNIRSE: 'jugador:unirse',       // datos: { sala, jugadorId?, nombre, avatar, nivel } -> ack { ok, jugadorId, error? }
  JUGADOR_ENTENDIDO: 'jugador:entendido', // datos: {}
  JUGADOR_INPUT: 'jugador:input',         // datos: Input (ver ARQUITECTURA.md §4)
  ANFITRION_ACCION: 'anfitrion:accion',   // datos: { accion, datos } (solo lo acepta del anfitrión)
  DIBUJO_TRAZOS: 'dibujo:trazos',         // datos: { trazos: [...] } (fase 3, cada ~50 ms)

  // ---- Servidor -> tele ----
  HOST_ESTADO: 'host:estado',             // instantánea completa (ver ARQUITECTURA.md §3)
  HOST_EVENTO: 'host:evento',             // efecto puntual: { tipo, datos } (sonido, presentador, confeti...)

  // ---- Servidor -> mando ----
  JUGADOR_ESTADO: 'jugador:estado',       // instantánea completa para ESE jugador
  JUGADOR_EVENTO: 'jugador:evento',       // efecto puntual: { tipo, datos } (vibrar, sonido...)
}

// Acciones del anfitrión (móvil del primer jugador) y del teclado de la tele.
export const ACCION = {
  EMPEZAR: 'empezar',                 // datos: { modo: 'rapida' } | { modo: 'manual', juegos: [id, ...] }
  SIGUIENTE: 'siguiente',             // avanza de fase (cortinilla, marcador...)
  SALTAR: 'saltar',                   // salta la explicación o el minijuego actual
  RONDA_PRUEBA: 'ronda-prueba',       // durante la explicación: jugar una ronda que no puntúa
  REPETIR_EXPLICACION: 'repetir-explicacion',
  TERMINAR: 'terminar',               // ir al podio
}

// Fases de la partida (máquina de estados de server/partida.js).
export const FASE = {
  SALA: 'sala',
  CORTINILLA: 'cortinilla',
  EXPLICACION: 'explicacion',
  JUGANDO: 'jugando',
  MARCADOR: 'marcador',
  PODIO: 'podio',
}

// Modos estándar del mando. El shell de /play sabe pintarlos y los bots saben jugarlos.
export const MANDO = {
  ESPERA: 'espera',         // "¡Espera!" (gris)
  PULSADOR: 'pulsador',     // pulsador rojo enorme
  COLORES: 'colores',       // 4 botones: azul, naranja, verde, amarillo (valor 0..3)
  ESCRIBIR: 'escribir',     // caja de texto + enviar
  VOTAR: 'votar',           // lista de opciones (jugadores u otras)
  DIBUJAR: 'dibujar',       // lienzo (fase 3)
  BLOQUEADO: 'bloqueado',   // "Bloqueado"
  FANTASMA: 'fantasma',     // "Eliminado: modo fantasma 👻" (fase 5)
  ENTENDIDO: 'entendido',   // frase_mando + icono + botón "¡Entendido!"
}

export const NIVEL = { NINO: 'nino', ADULTO: 'adulto' }

export const COLORES = ['azul', 'naranja', 'verde', 'amarillo']
