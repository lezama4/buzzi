AMPLIACIÓN 01 (VERSIÓN 3): LÉELA AHORA, NO DETENGAS TU TRABAJO
Si ya tienes guardada una versión anterior de AMPLIACION_01 (v1 o v2), esta la SUSTITUYE por completo.

Instrucciones de cómo aplicarla:
1. Ahora mismo: guarda este mensaje íntegro en docs/AMPLIACION_01.md (sobrescribiendo si existía) y deja en docs/TAREAS.md la línea "PENDIENTE: integrar AMPLIACION_01 v3". No interrumpas ni cambies las tareas que ya están en curso con SOL o TERRA.
2. Si todavía estás en la FASE 0 y no has repartido tareas: incorpórala directamente a los contratos y al plan que me vas a presentar.
3. Si ya hay tareas repartidas: termina la fase en curso tal como estaba planificada. Al cerrarla, antes de pedirme aprobación para la siguiente, integra esta ampliación: actualiza los contratos, AGENTS.md, docs/ARQUITECTURA.md y docs/TAREAS.md, haz la refactorización necesaria y preséntame en 5-10 líneas qué cambia en el plan.
4. Al integrarla, pregúntame el nivel (niño/adulto), el avatar o color preferido y un apodo opcional de cada jugador (sección B). Hasta que te conteste, usa "adulto" y avatares provisionales.
5. Las reglas de asignación SOL/TERRA y de trabajo en Herdr siguen siendo las mismas.

══════════════════════════════════════
A. EL PROYECTO PASA A SER UNA PLATAFORMA CON MENÚ DE JUEGOS
- La pantalla principal de la tele es un MENÚ DE JUEGOS. Los jugadores se unen una sola vez y juegan a varios juegos seguidos sin volver a unirse.
- Nombre de la plataforma: "Juegos en Casa" (configurable en config.json).
- El juego de fiesta tipo Buzz que estamos construyendo se llama BUZZI (sustituye a "¡PULSA!") y es uno de los juegos del menú.
- Juegos del menú: 1. BUZZI, 2. BINGO, 3. QUIÉN ES QUIÉN, 4. PENALTIS, 5. PARCHÍS. Los no implementados aparecen como "Próximamente".

Arquitectura:
- Núcleo común en /core: perfiles de jugador, salas, reconexión, niveles, equipos, jugadores CPU, servicio de contenido, PRESENTADOR INTERACTIVO (sección C), componentes del mando, estilo, sonidos, explicaciones y menú.
- Cada juego es una app en /apps/<id>/ con:
  · manifest.json: { id, nombre, icono, descripcion_corta, jugadores_min, jugadores_max, admite_cpu, modos_por_numero_de_jugadores, duracion_aprox, estado: "disponible" | "proximamente", admite_equipos, usa_contenido, explicacion: [3 frases], frase_mando, demo },
  · server.js (interfaz común: init, onPlayerInput, tick, end, getHostState, getPlayerState, resultados),
  · host.js/css + player.js/css,
  · data/ (si usa contenido) y presentador/ (frases propias del juego, si las tiene).
- Registro automático escaneando /apps/.
- Los minijuegos de Buzzi pasan a /apps/buzzi/minijuegos/<id>/ y sus datos a /apps/buzzi/data/<id>/.
- Scripts: `npm run nueva-app <id>` y `npm run nuevo-minijuego <id>` (sustituye a nuevo-juego). El script de bots acepta `--app <id> [--minijuego <id>]` y `--jugadores 1..5`. Nueva guía docs/NUEVA_APP.md.

Menú (tele):
- Carrusel estilo consola: icono, nombre, modos según el nº de jugadores, duración y contenido nuevo restante.
- Atenuados, explicando por qué, los juegos sin contenido nuevo.
- El anfitrión navega con cruceta + OK en su móvil (o con el teclado en la tele); el resto ve el menú en modo espera.
- Botón global "Volver al menú" (solo el anfitrión, con confirmación).
- "Copa de la noche" opcional: puntos por podio en cada juego y clasificación acumulada en el menú.

Nuevos componentes del mando: cruceta + OK, rejilla de selección, joystick/arrastre para apuntar, botón de mantener y soltar con potencia, dado y cartón/tablero personal.
Cada app puede tener su propio "decorado" manteniendo la tipografía, el presentador y los atriles comunes (salvo Penaltis, que tiene presentación propia de retransmisión: ver sección E).
En juegos por turnos, los que esperan ven en su móvil qué pasa y pueden lanzar reacciones con emojis que salen en la tele.

══════════════════════════════════════
B. JUGADORES: 5 PERFILES FIJOS Y PARTIDAS DE 1 A 5
Esto SUSTITUYE el "unirse escribiendo nombre" y el rango de "2-8 jugadores" del prompt original.

Perfiles fijos (config/jugadores.json, editable):
- Atxitxe
- Leire
- Belén
- Amets
- Koldobika
Cada perfil tiene: nombre, apodo opcional, avatar (emoji o SVG generado; opción de foto), color propio fijo en toda la plataforma, nivel (niño/adulto), récords personales y estadísticas que usa el presentador (victorias, rachas, cantes falsos, etc.).

Unirse:
- Al abrir /play, el móvil muestra las 5 tarjetas de jugador. Tocas la tuya y listo. Las tarjetas ya cogidas aparecen en gris con el móvil que las usa.
- El móvil recuerda el perfil (localStorage) y la próxima vez ofrece "¿Eres Leire? → Entrar".
- Opción "cambiar de jugador" y, para el anfitrión, "liberar perfil" si un móvil se queda colgado.

Número de jugadores:
- TODOS los juegos principales se pueden jugar con 1, 2, 3, 4 o 5 jugadores.
- Antes de cada juego, el anfitrión elige quiénes juegan de entre los conectados (los demás miran y pueden lanzar reacciones).
- Nuevo sistema del núcleo: JUGADORES CPU con dificultad (fácil / normal / difícil) y avatar de robot, para rellenar rivales cuando un juego lo necesita o el anfitrión lo pide.
- Modos por número de jugadores en cada juego:
  · BUZZI:
    – 1 jugador: "modo reto" contra su propio récord y contra CPU en los minijuegos que lo admiten.
    – 2 jugadores: duelo.
    – 3-5 jugadores: normal.
    Cada minijuego declara jugadores_min y admite_cpu. La partida rápida solo elige minijuegos compatibles y rellena con CPU donde tenga sentido. Por ejemplo, en "El mentiroso" la CPU usa mentiras pregeneradas del banco (campo "falsas_cpu"). "Pictionary por equipos" con 2 jugadores pasa a modo cooperativo contra el reloj. "Teléfono escacharrado" y "¿Quién es más probable que…?" necesitan 3 o más y se ocultan si hay menos.
  · BINGO: 1-5 (con 1 jugador, contra 1-3 cartones CPU).
  · QUIÉN ES QUIÉN:
    – 1 jugador: contra CPU.
    – 2 jugadores: 1 contra 1.
    – 3-5 jugadores: torneo por parejas o 2 equipos.
  · PENALTIS:
    – 1 jugador: contra CPU.
    – 2 jugadores: 1 contra 1.
    – 3-5 jugadores: torneo eliminatorio o liguilla.
  · PARCHÍS:
    – 1 jugador: contra 1-3 CPU.
    – 2-4 jugadores: tablero clásico de 4.
    – 5 jugadores: tablero de 6 colores (variante existente), con el sexto color vacío o como CPU.

══════════════════════════════════════
C. PRESENTADOR INTERACTIVO (sistema del núcleo, para todos los juegos)
El presentador (micrófono con cara, pajarita y gafas de sol) deja de ser solo decorativo: comenta lo que pasa, se dirige a cada jugador por su nombre, se ríe de ellos, anima, suelta chistes y rimas.

Motor:
- /core/presentador: recibe EVENTOS de los juegos y decide si habla, qué dice y a quién. API: presentador.evento(tipo, { jugador, datos }).
- Eventos comunes: inicio de juego, va ganando, va perdiendo, remontada, racha buena, racha mala, casi lo consigue, fallo tonto, acierto espectacular, empate, tensión (a uno le falta poco), aburrimiento (pasa un rato sin que ocurra nada), final y podio. Cada juego añade los suyos (ej. Bingo: "le falta una", "cante falso", "número que no lleva nadie").
- Usa las estadísticas del perfil y de la noche ("Koldobika, tercera vez que cantas en falso hoy… ¡te voy a cobrar entrada!").
- Tipos de intervención: comentario, burla cariñosa, ánimo, chiste, rima con el nombre del jugador o con el número, pregunta retórica al público y "dato" gracioso.
- Salida: bocadillo en la tele + voz (Web Speech es-ES) + animación del presentador (reír, señalar al jugador, taparse los ojos, bailar). Mensajes privados al móvil de un jugador cuando tenga gracia ("Psst… te falta una. Disimula.").
- Prioridad y ritmo: cola de intervenciones con prioridad; nunca bloquea ni retrasa el juego; no habla encima de lo importante (número cantado, resultado); frecuencia según el ajuste "nivel de charla" (callado / normal / pesado) que elige el anfitrión.
- Reparto justo: lleva la cuenta de a quién se ha dirigido y reparte las burlas y los ánimos entre todos. Al que va peor lo anima más de lo que se ríe de él.
- Tono: humor blanco, apto para un niño de 10 años, burlas cariñosas y nunca hirientes (nada sobre físico, edad, peso ni temas delicados). Nada de chistes de doble sentido.
- Contenido: frases en /core/presentador/frases/*.json por tipo de evento, con plantillas ({nombre}, {apodo}, {numero}, {puntos}, {rival}). Rimas preparadas para cada uno de los 5 nombres (Atxitxe, Leire, Belén, Amets, Koldobika) y para los números.
- Las frases del presentador también cumplen la regla de contenido sin repeticiones (sección D): no se repite una frase ni un chiste en la misma noche, y entre noches se priorizan las no usadas. Se pueden ampliar con `npm run generar-contenido -- --juego presentador`.

══════════════════════════════════════
D. CONTENIDO SIN REPETICIONES (requisito transversal y obligatorio)
Principio: los juegos se pueden repetir, pero su CONTENIDO no (preguntas, imágenes, palabras, frases, puzzles, soluciones, personajes, combinaciones, chistes y rimas del presentador), entre partidas y entre días distintos.

1. Historial persistente
- /saves/historial-<perfil>.json con los ids usados por app/minijuego y la fecha. Escrituras atómicas (archivo temporal + renombrar).
- id estable = hash del contenido normalizado (minúsculas, sin tildes ni signos, espacios colapsados). En las frases con plantilla, el id se calcula sobre la plantilla, no sobre el texto ya rellenado.
- Servicio del núcleo: contenido.elegir(appId, n, { nivel, filtro }) devuelve solo elementos no usados y los marca al MOSTRARLOS en partida (no al cargarlos). Ningún juego elige contenido por su cuenta.
- La demo y la ronda de prueba usan un mini-banco propio que nunca sale en partida.
- Perfiles de historial (por defecto "familia"), elegibles en la sala.
- Menú del anfitrión: contenido restante por juego (en partidas aproximadas) y "reiniciar historial" de uno o de todos (con confirmación).
- Documenta cómo copiar o sincronizar /saves entre el PC y el portátil para que no se repita contenido.

2. Contenido generado por el juego (prioritario siempre que se pueda)
- "¿Cuál es más?" y "Ordénalos": base de objetos con atributos y combinaciones generadas; no se repite la misma combinación.
- "Quién es quién": personajes y tableros generados combinando rasgos; no se repite el personaje secreto ni el tablero.
- "Teléfono escacharrado": plantillas (sujeto + acción + lugar + giro absurdo) además de las frases a mano.
- "Se acerca más": base de datos numéricos verificables.
- Presentador: plantillas por evento combinadas con nombres, números y estadísticas.
- Los juegos de mecánica pura (Semáforo, Isla que se hunde, Penaltis, Bingo, Parchís) no pasan por el historial en su mecánica: solo necesitan aleatoriedad bien sembrada. Las frases del presentador en esos juegos sí pasan por el historial.

3. Bancos y generador
- Cada banco inicial debe alcanzar para al menos 10 partidas sin repetir, por nivel. Calcúlalo y documéntalo en un nuevo docs/CONTENIDO.md. Mínimos orientativos:
  · "¿Qué es esto?": 120 (60 niño y 60 adulto),
  · "El mentiroso": 80 verificadas (con "falsas_cpu"),
  · "¿Quién es más probable que…?": 120,
  · "Teléfono escacharrado": 60 a mano + plantillas,
  · Pictionary: 300 palabras (150 fáciles y 150 normales),
  · Presentador: al menos 400 frases y plantillas repartidas por tipo de evento, 60 chistes cortos, 10 rimas por cada jugador y una rima o "cante" para cada número del 1 al 90.
  Estos mínimos sustituyen a las cantidades de contenido de ejemplo del prompt original.
- `npm run generar-contenido -- --juego <id> --cantidad <n> --nivel <niño|adulto>`: API de IA (clave en .env, que va en .gitignore), deduplicación contra el banco y el historial (por hash y por similitud), validación de esquema, salida a data/pendiente/.
- `npm run aprobar-contenido -- --juego <id>`: pasa lo revisado al banco.
- Datos con respuesta real (El mentiroso, Se acerca más, ¿Cuál es más?): campos "fuente" y "verificado"; solo entran en partida los verificados.

4. Contenido agotado
- Menos de 2 partidas de contenido nuevo → aviso en la tele y en el móvil del anfitrión.
- Contenido agotado → etiqueta "Sin contenido nuevo" en el menú, y solo se puede elegir si el anfitrión acepta repetir. Para el presentador: si se agotan las frases de un evento, prefiere callarse antes que repetir en la misma noche.

5. Tests
- Simular 10 partidas seguidas de cada juego o minijuego con contenido y comprobar que no se repite ningún id.
- Simular una noche de 5 juegos con el presentador en "pesado" y comprobar que no repite ninguna frase.
- Deduplicador probado con casi duplicados (mayúsculas, tildes, sinónimos simples).

══════════════════════════════════════
E. JUEGOS NUEVOS

BINGO
- Antes de empezar, el anfitrión elige el tipo de bingo:
  · 30 bolas (rápido): cartón de 3x3 con 9 números; columnas 1-10, 11-20 y 21-30.
  · 60 bolas (medio): cartón de 3x6 con 12 números (2 por columna, 4 por fila); columnas de 10 en 10 (1-10 … 51-60).
  · 90 bolas (clásico español): cartón de 3x9 con 15 números (5 por fila); columnas 1-9, 10-19 … 80-90.
  · Línea = una fila completa; bingo = cartón completo.
- UN ÚNICO cartón por jugador, generado en el servidor, válido para su formato y sin dos iguales en la misma partida. Los cartones de las partidas seguidas de la misma noche tampoco se repiten.
- Tele: bombo animado, bola grande con el número + panel de números salidos adaptado al formato (30/60/90). Velocidad lenta / normal / rápida y pausa. Debajo, mini-cartones de todos los jugadores con los números marcados (sin mostrar los que no tienen), para que se vea quién va bien.
- Móvil: su cartón a pantalla completa. Se marca a mano tocando el número; opción "marcado automático" (activada por defecto en el nivel niño). Botones "¡LÍNEA!" y "¡BINGO!". Aviso privado si le falta uno ("¡Te falta una!").
- El servidor comprueba cada canto; un canto falso penaliza 1 ronda (el botón se bloquea) y el presentador se ríe del jugador. Puntos para la línea y el bingo; modo "varias partidas seguidas" con marcador acumulado. Con 1 jugador: contra 1-3 cartones CPU.
- PRESENTADOR EN EL BINGO (a tope, usando el sistema de la sección C):
  · Canta cada número con voz y, a menudo, con su rima o "cante" ("¡El 15, la niña bonita!", "¡El 22, los dos patitos!"), sin repetir el mismo cante en la misma noche y solo con cantes aptos para niños.
  · Comenta la partida según cómo va cada uno: al que va mejor ("Belén va que vuela, que alguien la pare"), al que va peor ("Amets, tu cartón está más limpio que una patena"), tensión cuando a alguien le falta una ("¡Silencio en la sala… a Leire le falta UNA!"), números que no lleva nadie ("Este número no lo quiere nadie, como las acelgas"), rachas de números seguidos que le tocan a uno, y cantes falsos con burla cariñosa.
  · Suelta chistes cortos y rimas con los nombres en los momentos de calma (cada pocas bolas, según el nivel de charla), sin pisar el canto de los números.
  · Celebra la línea y el bingo con fanfarria, confeti y una rima para el ganador. Al final, "premios" de broma: el más gafe, el que más números ha llevado, el que más ha cantado en falso.
- Explicación: "¡Bolas y más bolas! Tachad los números que vayan saliendo. Si completáis una fila, gritad ¡LÍNEA!, y si completáis el cartón, ¡BINGO! Pero ojo: si cantáis en falso… ¡me reiré de vosotros toda la noche!"

QUIÉN ES QUIÉN
- Modos según la sección B.
- 24 personajes. Colección "Personajes": SVG generados combinando rasgos (pelo, color de pelo, gafas, sombrero, barba, pendientes, ojos, expresión) con nombres graciosos. Colección "Familia": fotos que sube el anfitrión (desde el móvil o /apps/quienesquien/fotos) con un nombre y rasgos opcionales (para jugar contra CPU).
- Móvil: personaje secreto propio + tablero; tocando una cara se baja o se vuelve a subir.
- Las preguntas se hacen en voz alta y se responden con los botones "SÍ" y "NO" del móvil, que se muestran en la tele. Contra CPU: el jugador elige la pregunta de una lista de rasgos y la CPU responde y pregunta sola.
- Tele: turno, última respuesta y caras levantadas de cada jugador como siluetas (sin revelar cuáles). El presentador comenta las preguntas buenas ("¡Zas! Media cara fuera de golpe") y las malas.
- "¡Ya lo sé!": eliges un personaje y el servidor comprueba. Si fallas, pierdes. El nivel niño puede activar sugerencias de preguntas.
- Explicación: "Cada uno tiene un personaje secreto. Haced preguntas de sí o no en voz alta, bajad las caras que no encajan… ¡y el primero que adivine el personaje del rival gana!"

PENALTIS (calidad alta: debe parecerse a una tanda de penaltis de un FIFA/EA FC actual, NO a un juego de NES)
Objetivo visual y de sensación: retransmisión de TV de un partido importante.
- Motor: Three.js (librería servida en local, sin CDN; dependencia justificada) con escena 3D real.
  · Estadio: gradas con público low-poly instanciado que se mueve y reacciona, césped con textura y franjas de corte, líneas, portería con red que se deforma con el balón (simulación sencilla de malla), focos, sombras y cielo nocturno o tarde.
  · Jugadores: lanzador y portero en 3D con animaciones (carrera, disparo, estirada, parada, celebración, lamento). Usa modelos glTF con licencia CC0 (por ejemplo Kenney o Quaternius) guardados en /apps/penaltis/assets con un LICENSES.md, o figuras low-poly propias bien animadas. Las equipaciones toman el color del perfil del jugador y el nombre aparece en la espalda.
  · Cámaras: plano de retransmisión detrás del lanzador, primer plano del lanzador antes de tirar, cámara que sigue al balón y repetición a cámara lenta desde un ángulo lateral en goles ajustados y paradas.
  · Física del balón: trayectoria con potencia, altura y efecto (curva), rebote en poste y larguero, balón que bota tras la parada y red que se hunde al marcar.
  · Rótulos estilo retransmisión: marcador de la tanda con círculos ✅/❌ por jugador, nombre del lanzador y del portero, "MUERTE SÚBITA" y repetición con logotipo propio de la plataforma.
  · Sonido: ambiente de estadio generado con Web Audio (murmullo, silbidos, rugido de gol, "uyyy" en el poste), silbato y golpeo. El presentador hace de COMENTARISTA de retransmisión con el sistema de la sección C ("¡GOOOL!", "¡Qué paradón!", "¡Al palo!", piques entre jugadores), con frases variadas y sin repetir.
  · Rendimiento: 60 fps a 1080p en un portátil con gráfica integrada; selector de calidad (baja / media / alta) y calidad automática si bajan los fps.
- Mecánica estilo FIFA moderno (igual para todos los jugadores: SIN ventajas por nivel en este juego, el niño juega con las mismas reglas que los adultos):
  · Lanzador (móvil): 1) apunta arrastrando el dedo sobre una portería en el móvil (punto de mira continuo, no rejilla); 2) mantiene pulsado el botón de disparo para cargar la potencia y suelta; 3) "anillo de compostura": un anillo que se cierra sobre el balón y hay que soltar justo cuando coincide. El timing y la potencia determinan la precisión: cuanto peor, más se desvía del punto apuntado. Apuntar muy cerca del palo o con mucha potencia es más arriesgado (puede ir fuera o al larguero). Opción de tiro picado (Panenka) con un gesto especial.
  · Portero (móvil): durante la carrera del lanzador elige la dirección y la altura de la estirada arrastrando el dedo y pulsa "¡TIRARSE!". Si se tira demasiado pronto, se adivina su lado en la tele (el lanzador lo ve en su móvil un instante y puede corregir un poco). Si se tira tarde, llega con menos alcance. Puede quedarse en el centro.
  · Resolución en el servidor: la trayectoria final se calcula con desviación según potencia, compostura y riesgo. La parada se calcula según la distancia entre el balón y la zona cubierta por el portero, el momento de la estirada y la velocidad del balón. Las fórmulas y parámetros van configurables y documentados en docs/PENALTIS.md.
  · Ambos deciden a la vez y en secreto (lo que hace uno no se ve en el móvil del otro).
  · Tanda: 5 lanzamientos alternos + muerte súbita, con alternancia de lanzador y portero. Con 3-5 jugadores: torneo eliminatorio o liguilla, con cuadro o clasificación en la tele. Contra CPU: portero y lanzador CPU con dificultad (fácil / normal / difícil) y tendencias que varían.
  · Celebraciones elegibles por cada perfil y lamento del que falla.
- Explicación: "Si tiras: apunta, carga la potencia y suelta justo cuando el anillo se cierre. Si eres portero: elige hacia dónde tirarte… ¡y no te adelantes, que te pillan!"

PARCHÍS
- Modos según la sección B (incluido el tablero de 6 colores para 5 jugadores).
- Reglas españolas configurables: salir con un 5; el 6 repite (y cuenta como 7 con todas fuera, opcional); tres 6 seguidos = la última ficha movida vuelve a casa; comer = 20 casillas; meta = 10 casillas; barreras; casillas seguras. Modo rápido con 2 fichas por jugador.
- Móvil: botón "TIRAR" (agitar es opcional, sin depender de ello), dado animado y fichas movibles resaltadas. Si solo hay un movimiento posible, se hace solo. Límite de tiempo por turno con movimiento automático.
- CPU con dificultad (fácil: movimientos aleatorios válidos; normal: prioriza comer y meta; difícil: evalúa riesgo y barreras).
- Tele: tablero clásico, movimiento casilla a casilla y efectos al comer y al llegar a meta. El presentador comenta las comidas, las barreras y los tres seises.
- Guardado automático en /saves/partidas para reanudar tras un corte. Tests unitarios de cada regla y de los tableros de 4 y 6.
- Explicación: "Tira el dado y mueve tus fichas hasta la meta. Saca un 5 para salir, cómete a los demás para avanzar 20… ¡y cuidado con las barreras!"

══════════════════════════════════════
F. CAMBIOS EN EL PLAN Y REPARTO
- Núcleo (fase 1): SOL añade los perfiles fijos + unirse por tarjetas, el menú de juegos, el registro de apps, el servicio de contenido + historial + perfiles de historial, el sistema de jugadores CPU (interfaz común) y el MOTOR del presentador interactivo (eventos, cola con prioridad, ritmo, reparto justo, voz y animaciones). TERRA añade las plantillas nueva-app/nuevo-minijuego, docs/NUEVA_APP.md, los manifests "próximamente", config/jugadores.json y un primer banco de frases del presentador para los eventos comunes.
- Fase 2: SOL añade el aviso de contenido bajo, la etiqueta "Sin contenido nuevo" y la lógica de "modos por número de jugadores" en Buzzi (minijuegos compatibles + relleno con CPU). TERRA añade BINGO completo con los 3 formatos (30/60/90), un cartón por jugador y sus eventos del presentador; los cantes de los 90 números y las rimas de los 5 jugadores; y amplía los bancos de "¿Quién es más probable que…?" y "¿Qué es esto?" a los nuevos mínimos. SOL revisa la integración del Bingo con el presentador.
- Fase 3: SOL añade el generador de frases por plantillas de "Teléfono escacharrado". TERRA amplía Pictionary a 300 palabras.
- Fase 4: SOL añade el modo cooperativo de Pictionary para 2 jugadores.
- Fase 5: TERRA añade la Copa de la noche y los "premios de broma" del presentador al final de cada juego.
- Fase 6: TERRA añade el banco verificado de "El mentiroso" (con "falsas_cpu"), generar-contenido + deduplicación + aprobar-contenido (también para el presentador), completa el banco del presentador hasta los mínimos y hace los tests de no repetición. README con la nueva sección "Ampliar contenido" y "copiar historial" en "Día de jugar".
- NUEVA fase 7: SOL hace el generador de personajes SVG. TERRA hace QUIÉN ES QUIÉN (incluida la CPU) sobre ese generador.
- NUEVA fase 8, PENALTIS (fase grande, con subfases en las que PARAS para que yo pruebe):
  · 8a SOL: escena 3D base (estadio, portería, red, cámaras, rendimiento) + física del balón.
  · 8b SOL: mecánica completa de lanzador y portero en móvil + resolución en servidor + CPU.
  · 8c SOL: animaciones de jugadores, repeticiones y celebraciones.
    TERRA, en paralelo: búsqueda e integración de assets CC0 con LICENSES.md, sonido de estadio, frases del comentarista (banco del presentador para Penaltis), rótulos de retransmisión y torneo/liguilla para 3-5 jugadores.
- NUEVA fase 9: SOL hace PARCHÍS (reglas, tableros de 4 y 6, CPU, tests, guardado). TERRA hace la parte visual de los tableros sobre el contrato de SOL, los eventos del presentador para Parchís y las pruebas con bots.
- En los criterios de calidad: "funcionar con 2-8 jugadores" pasa a "funcionar con 1-5 jugadores (probado con bots y CPU)".
Si ya has completado alguna fase, encaja estos cambios en la siguiente fase disponible y dime dónde los has puesto.

══════════════════════════════════════
G. BACKLOG DE LA PLATAFORMA (NO implementar; solo comprobar que la arquitectura lo permite)
Hundir la flota, cartas tipo UNO (nombre y diseño propios), rosco de palabras tipo Pasapalabra, Hombre lobo, Oca y Mus.
Todo juego o minijuego futuro debe cumplir la regla de contenido sin repeticiones, funcionar con 1-5 jugadores (con CPU si hace falta), usar los perfiles fijos y enviar sus eventos al presentador.

Confirma en una línea que lo has guardado y sigue con lo que estabas haciendo.
