// Contrato de eventos de Socket.IO entre servidor, tele (/host), mandos (/play) y bots.
// Lo importan el servidor (Node) y el navegador (servido en /core/compartido/eventos.js).
// Si cambias un nombre aquí, cámbialo en docs/ARQUITECTURA.md.

export const EV = {
  // ---- Tele -> servidor ----
  HOST_CREAR_SALA: 'host:crear-sala',     // datos: {}                -> ack { ok, sala, urls, ips, ipElegida }
  HOST_ELEGIR_IP: 'host:elegir-ip',       // datos: { ip }            -> ack { ok, urls }
  HOST_ACCION: 'host:accion',             // datos: { accion, datos } (teclado de la tele, mismas acciones que el anfitrión)

  // ---- Mando -> servidor ----
  JUGADOR_PERFILES: 'jugador:perfiles',   // datos: { sala } -> ack { ok, perfiles }
  JUGADOR_UNIRSE: 'jugador:unirse',       // datos: { sala, perfilId, dispositivoId } -> ack { ok, error? }
  JUGADOR_FOTO: 'jugador:foto',           // datos: { datos } -> ack { ok, foto?, error? }
  JUGADOR_MI_FOTO: 'jugador:mi-foto',     // sin datos -> ack { ok, datos? } (JPEG; cada mando solo recibe la de su perfil)
  JUGADOR_SALIR: 'jugador:salir',
  JUGADOR_ENTENDIDO: 'jugador:entendido', // datos: {}
  JUGADOR_INPUT: 'jugador:input',         // datos: Input (ver ARQUITECTURA.md §4)
  JUGADOR_REACCION: 'jugador:reaccion',   // datos: { emoji } de REACCIONES (compartido/reacciones.js); 1 cada 2 s, sin puntos
  ANFITRION_ACCION: 'anfitrion:accion',   // datos: { accion, datos } (solo lo acepta del anfitrión)
  ANFITRION_BORRAR_FOTO: 'anfitrion:borrar-foto', // datos: { perfilId } -> ack { ok, error? }
  DIBUJO_TRAZOS: 'dibujo:trazos',         // datos: { trazos: [...] } (fase 3, cada ~50 ms)
  // Fotos de familia (docs/GUIA-FAMILIA.md). Gestionan la tele y el anfitrión, y solo fuera de una partida.
  FAMILIA_LISTA: 'familia:lista',         // datos: {} -> ack { ok, fotos: [{ id, nombre, rasgos, bebeDe }], max, perfiles } (al móvil: { soloSubir, fotos: [], total })
  FAMILIA_GUARDAR: 'familia:guardar',     // datos: { datos (JPEG ≤ 256 px), nombre, rasgos?, bebeDe? } -> ack { ok, id?, error? }
  FAMILIA_EDITAR: 'familia:editar',       // datos: { id, nombre, rasgos?, bebeDe? } -> ack { ok, error? }
  FAMILIA_BORRAR: 'familia:borrar',       // datos: { id } -> ack { ok, error? }
  FAMILIA_FOTO: 'familia:foto',           // datos: { id } -> ack { ok, datos? } (solo ids de la partida en curso para ese jugador)

  PING: 'ping',
  PROTOCOLO: 'protocolo',                 // servidor -> tele y mando: { protocolo, version }

  // ---- Servidor -> tele ----
  PARCHIS_DADO: 'parchis:dado',
  PARCHIS_MOVIMIENTO: 'parchis:movimiento',
  HOST_ESTADO: 'host:estado',             // instantánea completa (ver ARQUITECTURA.md §3)
  HOST_EVENTO: 'host:evento',             // efecto puntual: { tipo, datos } (sonido, presentador, confeti...)
  HOST_ACTUALIZACION_LISTA: 'host:actualizacion-lista', // { version }
  HOST_MEJORANDO: 'host:mejorando',       // { activo }
  PRESENTADOR: 'presentador',             // tipo de HOST_EVENTO: { animacion, texto, jugadorId }
  REACCION: 'reaccion',                   // tipo de HOST_EVENTO: { jugadorId, emoji } (emoji flotante en la tele)

  // ---- Servidor -> mando ----
  JUGADOR_ESTADO: 'jugador:estado',       // instantánea completa para ESE jugador
  JUGADOR_EVENTO: 'jugador:evento',       // efecto puntual: { tipo, datos } (vibrar, sonido...)
  SUSURRO: 'susurro',                     // tipo de JUGADOR_EVENTO: { texto }
}

// Acciones del anfitrión (móvil del primer jugador) y del teclado de la tele.
export const ACCION = {
  MENU_MOVER: 'menu-mover',
  MENU_OK: 'menu-ok',                 // datos opcionales: { id } (clic en una carátula de la tele: abre ese juego)
  VOLVER_MENU: 'volver-menu',
  ELEGIR_JUGADORES: 'elegir-jugadores',
  OPCIONES_APP: 'opciones-app',
  LIBERAR_PERFIL: 'liberar-perfil',
  EMPEZAR: 'empezar',                 // datos: { modo: 'rapida' } | { modo: 'manual', juegos: [id, ...] }
  SIGUIENTE: 'siguiente',             // avanza de fase (cortinilla, marcador...)
  SALTAR: 'saltar',                   // salta la explicación o el minijuego actual
  RONDA_PRUEBA: 'ronda-prueba',       // durante la explicación: jugar una ronda que no puntúa
  REPETIR_EXPLICACION: 'repetir-explicacion',
  NARRANDO: 'narrando',               // la tele: { activo } mientras lee la explicación en voz alta (la partida la espera)
  TERMINAR: 'terminar',               // ir al podio
}

// Acciones abstractas del jugador, independientes del tipo de mando.
export const INPUT = {
  PULSAR: 'pulsar',
  COLOR: 'color',
  TEXTO: 'texto',
  VOTO: 'voto',
  SABOTAJE: 'sabotaje',
  CONFIRMAR: 'confirmar',
  ACCION: 'accion',
  SECUNDARIA: 'secundaria',
  MOVER: 'mover',
  GIRAR: 'girar',
  SALTAR: 'saltar',
  APUNTAR: 'apuntar',
  LANZAR: 'lanzar',
  CARGAR: 'cargar',
  ELEGIR: 'elegir',
  FOTO: 'foto',     // { datos: 'data:image/jpeg;base64,...' } foto reducida del móvil (ver MAX_FOTO_DATOS)
}

// Tamaño máximo (en caracteres) del data URL de una foto: cabe holgado en MAX_MENSAJE (64 KB).
export const MAX_FOTO_DATOS = 56 * 1024

export const FASE_CARGA = { INICIO: 'inicio', FIN: 'fin' }

// La sesión y la secuencia interna de BUZZI comparten las fases de explicación y juego.
export const FASE = {
  SALA: 'sala',
  MENU: 'menu',
  PREPARAR: 'preparar',
  RESULTADOS: 'resultados',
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
  COLORES: 'colores',       // 4 botones: azul, naranja, verde, amarillo (valor 0..3). Campo opcional `orden`: permutación de [0,1,2,3] que
                            // solo cambia el sitio de los botones; el valor enviado y su color no cambian.
  ESCRIBIR: 'escribir',     // caja de texto + enviar
  VOTAR: 'votar',           // lista de opciones (jugadores u otras)
  // lienzo (fase 3). Campos opcionales: `dibujo` (trazos ya hechos; los de id "g..." son el fondo rosa),
  // `ciego: true` (el mando no pinta los trazos, solo un punto bajo el dedo; se envían igual) y
  // `paso` (distancia mínima entre puntos, 0.008..0.05: más paso = trazos más largos con los 256 puntos)
  DIBUJAR: 'dibujar',
  BLOQUEADO: 'bloqueado',   // "Bloqueado"
  FANTASMA: 'fantasma',     // "Eliminado: modo fantasma 👻" (fase 5)
  ENTENDIDO: 'entendido',   // frase_mando + icono + botón "¡Entendido!"
  CRUCETA: 'cruceta',
  REJILLA: 'rejilla',
  APUNTAR: 'apuntar',
  POTENCIA: 'potencia',
  DADO: 'dado',
  CARTON: 'carton',
  TABLERO: 'tablero',
  // Igual que ESPERA, para esperas largas (turno ajeno, escuchar clips, eliminado). El shell de /play
  // añade la fila de reacciones a CUALQUIER espera (compartido/reacciones.js), no solo a este modo.
  REACCIONES: 'reacciones',
  FOTO: 'foto',             // cámara del móvil: botón "Hacer foto" (+ cámara frontal y saltar); envía INPUT.FOTO o INPUT.SALTAR
  // Mando de movimiento: `eje` = 'mover' (inclinar: INPUT.MOVER {x,y}) o 'girar' (INPUT.GIRAR {valor}).
  // El servidor añade `sensores` solo si el jugador usa el control movimiento; sin él (o sin
  // sensores en el móvil) se pintan flechas que envían las mismas acciones. `boton` (texto)
  // añade un botón que envía INPUT.ACCION. `vertical: true` (solo con eje 'mover') deja solo las
  // flechas de subir y bajar, para juegos que no usan la x.
  INCLINAR: 'inclinar',
  // Graba un clip con el micro (o con la grabadora del móvil) y lo sube por POST /api/audio.
  // mando: { titulo, texto, maxSegundos, clave, hecho, sinMicro } ("sinMicro" es el valor del voto de quien no graba).
  GRABAR: 'grabar',
}

export const NIVEL = { NINO: 'nino', ADULTO: 'adulto' }

export const COLORES = ['azul', 'naranja', 'verde', 'amarillo']
