> **Actualizada el 16/12/2026 por la decisión D+ (docs/AMPLIACION_03.md, que prevalece):**
> - Arquitectura LAN: el servidor corre en el portátil de la casa donde se juega; nada del juego depende de Internet, de un VPS ni de servidores externos.
> - **Sin mandos físicos**: solo móviles y tablets Android con Chrome. Controles: normal, sencillo y movimiento, más el ajuste asistido.
> - HTTPS local, dominio `juegos.kbika.com` (Cloudflare), resolución DNS sin Internet, detección de capacidades, latencia y simulación a 30 Hz: ver AMPLIACION_03 §B7 y §B9. La sección D de abajo queda sustituida por B7.

AMPLIACIÓN 02: LÉELA AHORA, NO DETENGAS TU TRABAJO
Si has recibido antes cualquier documento llamado AMPLIACION_02, 03, 04, 05, 06 o 07, quedan ANULADOS: bórralos de docs/ y quédate solo con este. AMPLIACION_01 v3 sigue vigente.

Instrucciones de cómo aplicarla:
1. Ahora mismo: guarda este mensaje íntegro en docs/AMPLIACION_02.md y añade en docs/TAREAS.md la línea "PENDIENTE: integrar AMPLIACION_02". No interrumpas ni cambies las tareas en curso con SOL o TERRA.
2. Al cerrar la fase en curso (después de integrar AMPLIACION_01 si sigue pendiente), integra esta ampliación: actualiza los contratos, AGENTS.md, docs/ARQUITECTURA.md y docs/TAREAS.md, y preséntame en 5-10 líneas qué cambia en el plan y en qué fases propones meter cada cosa.
3. Al integrarla, pregúntame: a) en qué proveedor de DNS está mi dominio y qué subdominio quiero usar; b) qué tipo de control prefiere cada perfil (sección C).
4. Las reglas de asignación SOL/TERRA y de trabajo en Herdr siguen siendo las mismas. Reglas comunes de la plataforma: perfiles fijos, 1-5 jugadores (con CPU), contenido sin repeticiones, presentador interactivo, explicación + demo.

══════════════════════════════════════
A. DATOS FIJOS DEL ENTORNO Y PRINCIPIOS DE LOS MANDOS
- TODOS los móviles y tablets son ANDROID con Chrome. No hay iPhone. Elimina del proyecto todo lo específico de iOS/Safari; el criterio de calidad pasa a ser "probado en Android con Chrome". Se pueden usar APIs que Chrome Android soporta (por ejemplo, la vibración), detectando siempre si el dispositivo las tiene (no todos tienen giroscopio o vibración) y degradando a controles táctiles.
- Tengo DOMINIO PROPIO (sección D).
- SE JUEGA SENTADO, SIN MOVERSE DEL SITIO: ningún juego obliga a levantarse ni a desplazarse. Los gestos con el móvil son pequeños (muñeca y antebrazo): inclinar, girar o un golpe corto. Nada de movimientos amplios de brazo ni de golpes cerca de otras personas.
- AHORRO DE BATERÍA (obligatorio en todo el proyecto):
  · Los sensores de movimiento solo se activan durante los juegos que los usan, y se desactivan en los menús, las esperas y las explicaciones.
  · Envío de datos de movimiento a 20-30 Hz como máximo, solo cuando cambian (con umbral), nunca en continuo sin necesidad.
  · El mando del móvil es ligero: nada de 3D ni animaciones pesadas en el móvil (todo lo pesado va en la tele). Fondo oscuro y pocos elementos animados.
  · Wake Lock solo mientras el jugador está jugando; en las esperas largas se libera y la pantalla puede atenuarse (el socket se mantiene y reconecta al volver).
  · Vibración moderada: pulsos cortos solo en momentos importantes (no vibraciones largas ni continuas).
  · Indicador de batería baja en la tele si un móvil baja del 15% (Battery API si está disponible), con aviso del presentador ("¡Leire, enchufa ese móvil!").

══════════════════════════════════════
B. CAPA DE ENTRADA COMÚN (/core/entrada)
- Los juegos NO leen el táctil ni los sensores directamente. Reciben ACCIONES abstractas (mover, girar: -1..1, saltar, acción, confirmar, apuntar X/Y, lanzar con intensidad…) desde la capa de entrada.
- Cada app declara en su manifest qué acciones necesita y cómo se resuelven en cada tipo de control (sección C).
- Teclado como respaldo para pruebas.

══════════════════════════════════════
C. TIPOS DE CONTROL POR PERFIL
Ajuste "Tipo de control" en config/jugadores.json, editable desde "Mi perfil" o por el anfitrión, y ajustable por juego:
1. NORMAL: controles táctiles completos (joystick virtual, botones y deslizamientos).
2. SENCILLO: para personas que no se manejan con pantallas táctiles. Mando reducido a 1 o 2 botones enormes que ocupan toda la pantalla, sin gestos (ni arrastrar, ni mantener, ni deslizar), texto grande y confirmación con vibración.
3. MOVIMIENTO: inclinar, girar y gestos pequeños con el móvil (sección E).
(Eliminado por decisión del propietario: NO hay mandos físicos.)
Además, ajuste "ASISTIDO" por perfil y por juego, independiente del nivel niño/adulto: ayudas discretas definidas por cada juego (más margen, esquivas automáticas, recuperación). En la tele no se marca a nadie como asistido.
TODO juego debe poder jugarse con los tres tipos de control.

══════════════════════════════════════
D. HTTPS EN LA RED LOCAL — SUSTITUIDA por AMPLIACION_03 §B7 (texto original conservado como referencia; descartados: CA local mkcert, DNS privado fijado a dns.google)
Chrome solo da acceso a los sensores de orientación y movimiento en HTTPS.
MODO PRINCIPAL – DOMINIO PROPIO + CERTIFICADO REAL
- Subdominio (por ejemplo juegos.<midominio>) con un registro A que apunta a la IP LAN del equipo servidor.
- Certificado de Let's Encrypt por validación DNS-01 (sin abrir puertos ni exponer nada a internet), con renovación automática. Token del proveedor DNS con permisos mínimos (solo edición DNS de esa zona) en .env (en .gitignore).
- Al arrancar: detectar la IP LAN y actualizar el registro A si ha cambiado (TTL bajo, por ejemplo 60 s), para que funcione también en otra casa.
- Comprobar que el subdominio resuelve a la IP LAN actual. Si el router bloquea respuestas DNS con IPs privadas (protección contra DNS rebinding), avisar en la tele con la solución: activar "DNS privado" en los Android (Ajustes > Red > DNS privado, por ejemplo dns.google) o añadir una excepción en el router.
- Documenta cómo tener el certificado tanto en el PC como en el portátil.
MODO DE RESPALDO – SIN INTERNET
- CA local con mkcert + página /instalar-certificado con instrucciones para Android. Verifica en un móvil real que Chrome Android acepta la CA instalada por el usuario y documenta el resultado.
- Si no hay HTTPS, los juegos con movimiento usan automáticamente su control alternativo.
COMÚN
- HTTPS para todo; HTTP solo redirige y sirve la página del certificado. QR y URL de la sala con el subdominio.
- Indicador en la sala: "🔒 Movimiento disponible" / "⚠ Movimiento no disponible".
- README: "Activar el control por movimiento".

══════════════════════════════════════
E. CONTROL POR MOVIMIENTO
- Botón "Activar movimiento" que comprueba que los sensores dan datos; si Chrome los bloquea, explica cómo permitirlos (Configuración del sitio > Sensores de movimiento).
- Calibración antes de cada juego que lo use ("Sujeta el móvil como el presentador y pulsa OK").
- Lecturas filtradas en el móvil:
  · inclinación → volante (-1..1) e inclinación X/Y,
  · gestos pequeños detectados en el móvil (golpe corto de muñeca hacia delante, giro de muñeca hacia arriba, pequeño balanceo desde abajo) con intensidad limitada por un tope,
  · puntero relativo a la calibración → posición en la tele.
- Ajustes por perfil: sensibilidad, invertir ejes y zona muerta.
- El presentador recuerda sujetar bien el móvil antes de los juegos con gestos.
- Página /test-movimiento y simulador de movimiento para los bots.

══════════════════════════════════════
F. JUEGOS NUEVOS EN EL MENÚ PRINCIPAL
Aparecen como "Próximamente" hasta que estén hechos.

REGLAS COMUNES DE LAS CARRERAS (Huida, Karts y Carrera de obstáculos)
- Todos corren A LA VEZ en la tele.
- Avance automático: nadie tiene que acelerar.
- Como mucho dos controles (girar o cambiar de carril + una acción).
- Los obstáculos FRENAN, no eliminan (salvo las rondas eliminatorias de la Carrera de obstáculos).
- Empujón suave a quien va muy atrás para que nadie se descuelgue, sin que se note.
- Motor común: bucle de juego en tiempo real en el servidor (tick fijo, por ejemplo a 30 Hz) con física simplificada autoritativa e interpolación en la tele. Lo comparten las tres carreras.
- 3D con Three.js en la tele (reutilizando lo de Penaltis), a 60 fps a 1080p en un portátil con gráfica integrada, con selector de calidad.
- Circuitos y recorridos GENERADOS a partir de piezas, sin repetir combinaciones (regla de contenido).
- CPU con dificultad para completar hasta 5.
- El presentador narra como un comentarista de carreras: adelantamientos, choques y remontadas.

1. HUIDA POR CARRILES (inspirado en los juegos de correr esquivando por carriles, con diseño y nombre propios)
- Todos corren por la misma pista con 3 carriles, con trenes, vallas, barreras, túneles y monedas.
- Controles: cambiar de carril (inclinar o tocar el lado izquierdo o derecho) + saltar (toque o pequeño giro de muñeca hacia arriba).
- Sencillo: dos mitades de pantalla para los carriles y salto automático.
- Al chocar te frenas y pierdes monedas. Gana quien llega antes a la meta o quien tiene más monedas al final del tiempo (modo elegible).

2. KARTS SENCILLOS (diseño y nombre propios)
- El kart acelera solo y el jugador solo gira, inclinando el móvil como un volante o con los botones izquierda y derecha.
- Circuitos con rampas, charcos, curvas y cajas de objetos (plátano, turbo, escudo, bola de nieve…); el objeto se usa con un toque.
- Sencillo: el kart sigue la trazada de forma aproximada y el jugador solo usa el objeto con el botón grande.
- 3 vueltas, con posiciones en directo en la tele.

3. CARRERA DE OBSTÁCULOS ELIMINATORIA (inspirado en los juegos de carreras locas con muñecos, con nombre, personajes, circuitos y música propios)
- Muñecos blanditos con física divertida y los colores de los perfiles.
- Rondas: carrera de obstáculos, supervivencia en plataformas que caen, ronda por equipos y FINAL por la corona. En cada ronda se eliminan los últimos, y los eliminados pasan a fantasmas que activan trampas con un único botón.
- Piezas de circuito: rodillos, martillos, puertas falsas, cintas, plataformas que giran, rampas y toboganes.
- Controles: moverse (inclinar o joystick) + saltar.
- Sencillo (1 botón): el muñeco avanza y gira solo siguiendo la ruta, a la misma velocidad base que un jugador medio y sin atajos, y el jugador solo pulsa un botón enorme para saltar cuando su color brilla en la tele (con aviso por vibración).
- Asistido: puntos de control más frecuentes, caídas más cortas, algunas esquivas automáticas y protección de eliminación en la primera ronda. Parámetros configurables y documentados en docs/CARRERA.md, ajustados para que un jugador asistido compita con uno medio sin ganar siempre.

4. BARRACAS (la feria en casa)
- Recinto ferial nocturno en la tele (Three.js) con bombillas de colores, música de feria original (Web Audio) y el presentador haciendo de feriante ("¡Pasen y vean!").
- Cada atracción es un módulo en /apps/barracas/atracciones/<id>/ con registro automático. Se ganan tickets en cada atracción y al final se canjean en la tómbola por premios de broma.
- Disposiciones (globos, dianas, premios) generadas, sin repetirse.
- Atracciones iniciales:
  · DARDOS: variantes "Globos" (reventar globos premiados) y "Diana" (sectores, dobles, triples y centro). Movimiento: apuntar con el móvil como puntero y lanzar con un golpe corto de muñeca hacia delante (la intensidad, con tope, decide si el dardo llega recto o cae). Normal: arrastrar para apuntar y deslizar hacia arriba para lanzar. Sencillo: el punto de mira hace un barrido horizontal y luego vertical, y se fija con dos toques del botón. 3 dardos por turno, o todos a la vez en dianas paralelas.
  · CARRERA DE CAMELLOS: cada jugador tiene su calle con una rampa y agujeros de distintos valores (por ejemplo +1, +2 y +3, configurable). Todos lanzan a la vez y sin turnos, con bolas ilimitadas, y el panel de camellos de la tele avanza según los agujeros. Gana el primer camello en llegar. Movimiento: pequeño balanceo de muñeca desde abajo (la dirección con la inclinación lateral y la fuerza con tope). Normal: deslizar el dedo hacia arriba. Sencillo: mantener pulsado mientras la barra de fuerza sube y baja, y soltar en el color deseado. El presentador narra como un locutor hípico. Habilidad y azar equilibrados para que nadie gane siempre.
- Backlog de atracciones de Barracas (NO implementar ahora): coches de choque (volante), toro mecánico (equilibrio con el móvil), escopeta de corcho (puntero), pesca de patitos, derribar latas, máquina de gancho, martillo de fuerza (por timing, no por fuerza) y tómbola completa.

══════════════════════════════════════
G. ORDEN Y REPARTO SUGERIDOS
- Núcleo de mandos: capa de entrada + tipos de control + HTTPS con dominio + movimiento + ahorro de batería. Mi sugerencia es hacerlo antes de Penaltis, para que Penaltis nazca ya con los tres tipos de control.
- Después de Penaltis:
  1) motor común de carreras + HUIDA POR CARRILES (la más sencilla, valida el motor),
  2) KARTS SENCILLOS,
  3) CARRERA DE OBSTÁCULOS,
  4) BARRACAS con Dardos y Camellos.
- SOL: capa de entrada, HTTPS con dominio (DNS-01, actualización del registro A, detección de DNS rebinding, modo de respaldo), capa de movimiento (filtros, gestos, puntero, calibración), motor común de carreras, físicas de los cuatro juegos y resolución en servidor.
- TERRA: páginas /instalar-certificado y /test-movimiento, simulador de movimiento para bots, ajustes de perfil (tipo de control, sensibilidad, asistido), piezas de circuito y generadores de recorridos sobre los contratos de SOL, ambientación de Barracas (música, bombillas, frases del feriante), frases del presentador para las carreras, y README de mandos y movimiento.
Ajusta este orden si ves algo mejor, pero explícame por qué.

Confirma en una línea que lo has guardado y sigue con lo que estabas haciendo.
