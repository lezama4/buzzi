# Tablero de tareas

**Único orquestador titular: GPT-6.3 Astra (`t2r`)**. Claude Opus (`t2m`) queda como consultor en espera.

Ejecutores (Herdr App, CLI `hc`): **SOL = `t2n`** (Codex GPT-6.2-Sol) · **TERRA = `t2p`** (Codex GPT-6.1 Terra) · **DISEÑO = `t2q`** (Claude Code, Sonnet).
Worktree de cada tarea: `worktrees/<tarea>`, rama `tarea/<tarea>`. Merge a `main` solo tras revisión del orquestador.

**F5 cerrada en desarrollo local** (`fase-5`). [Galería F5](../diseno/f5/galeria.html) · [Galería F4](../diseno/f4/galeria.html) · [Galería F3](../diseno/f3/galeria.html). Solo está aprobada la cabecera B de DISEÑO 2. El nuevo podio se mantiene fuera de `main` y en pausa. F6 no iniciada.

Integración de AMPLIACION_01 v3 y AMPLIACION_02: contratos y R.1 hechos. Plan v2 aprobado; perfiles y DNS decididos. D+ integrada en documentación (D0) y plan de infraestructura aprobado.

Estados: `pendiente` · `en curso` · `revisión` · `hecha` · `bloqueada`

## Decisiones de Koldo

- 2026-12-17 — Koldo autoriza iniciar F5 sin esperar la aprobación del podio. No se activa DISEÑO ni se modifican el podio o los atriles. Revisar la regla de empate por separado. Sin publicación ni avance a F6.

- 2026-12-16 — Tras comparar A/B, se aprueba la cabecera B: KABIGAMES espaciado sobre KabiBuzzi en oro. DISEÑO puede preparar solo el paso 2 (podio escalonado animado) y parar con capturas antes/después para Koldo. Avisos a Astra (`t2r`); el bocadillo sobre las demos sigue en cola.
- 2026-12-16 — F4 autorizada en paralelo, sin publicación, infraestructura ni F5. La aprobación no se extiende a las demás vistas de F3.

- 2026-12-16 — Plan v2 aprobado.
- 2026-12-16 — Perfiles: **Amets** niño; **Atxitxe** (el mayor) adulto con control `sencillo`; **Leire, Belén, Koldobika** adultos con control normal. Configurable.
- 2026-12-16 — **No habrá mandos físicos** (se quita el Gamepad de AMPLIACION_02).
- 2026-12-16 — Contenido: los minijuegos pueden preguntar o usar datos, pero **sencillos para un niño de 10 años**. Temas favoritos: Harry Potter, Dragoi Bola y fútbol actual (este puede ser más difícil).
- 2026-12-16 — HTTPS (F3): dominio `kbika.com` en **Cloudflare**; subdominio **`juegos.kbika.com`**. Token de API de Cloudflare con permiso mínimo (Zone.DNS:Edit solo de esa zona) en `.env` (ignorado por git).
- 2026-12-16 — Avatares: **foto** tomada con el móvil o la tablet al empezar la partida; el juego la **deforma** (caricatura). Sin foto, emoji provisional.
- 2026-12-16 — Portátil de producción: **Windows 11**, Dell Vostro 15 3530, i7-1355U, 16 GB. D4 se hace para Windows.
- 2026-12-16 — **Nada al arrancar el portátil**: BUZZI se abre a mano con un acceso directo. El router se deja para probarlo en la casa; hasta entonces se juega por `http://IP:3000` (sin control por movimiento).
- 2026-12-16 — **Validación visual**: diseño avanza en pasos pequeños; tras cada paso, capturas (tele y mando) en `diseno/galeria.html` y espera el OK de Koldo. Cada juego o minijuego nuevo que entre en `main` se captura entero para que Koldo lo valide.
- 2026-12-16 — **Nombres**: la plataforma se llama **KabiGames** (antes "Juegos en Casa") y BUZZI pasa a **KabiBuzzi**. Solo cambian los nombres visibles; los ids internos (`buzzi`, `apps/buzzi`, `BUZZI_DATOS`, repo `lezama4/buzzi`) se mantienen.
- 2026-12-16 — Minijuegos sin fase repartidos entre F3 y F7 por motor común; "Pasa la bomba" es minijuego de KabiBuzzi (F3).
- 2026-12-16 — Plató de la tele: jugadores en **atriles** con su **foto caricaturizada**, y **movimiento** en la tele durante los juegos (atriles que se iluminan, rebotes, foco, transiciones; p. ej. un objeto que pasa de atril en atril). Estilo de concurso propio, sin copiar ningún juego comercial. Idea de minijuego: **"Pasa la bomba"** (patata caliente), a diseñar.
- 2026-12-16 — Diseño visual: aprobada la dirección **"Plató de noche"** (docs/DISENO.md en tarea/diseno-visual). Franja de color y emoji por defecto, a revisar más adelante.
- 2026-12-16 — **Plan de infraestructura D+ aprobado.**
- 2026-12-16 — GitHub: cuenta personal **lezama4**, repo privado `lezama4/buzzi`. Este PC publica con una deploy key de escritura solo de ese repo (`~/.ssh/buzzi_github`, host `github-buzzi`); identidad local del repo `lezama4 <lezama4@users.noreply.github.com>`. Koldo pidió cambiar el autor: todo el historial (ramas y tags) reescrito a `lezama4` antes del primer push.

## Catálogo aprobado por Koldo (fijo)

**Juegos del menú** (1-5 jugadores, con CPU si hace falta):

| Juego | Fase |
|---|---|
| KabiBuzzi (fiesta de minijuegos; antes BUZZI) | F2-F7 |
| BINGO (30/60/90 bolas, un cartón por jugador, presentador que vacila, chistes y rimas) | F3 |
| QUIÉN ES QUIÉN | F8 |
| PENALTIS (elegir sitio y fuerza; el niño juega al mismo nivel) | F10 |
| PARCHÍS | F11 |
| CARRERA DE OBSTÁCULOS (controles fáciles) | Retirada el 2026-12-24: se une a Huida |
| HUIDA POR CARRILES | F12-F15 |
| KARTS SENCILLOS (aceleración automática, girar y objetos) | F12-F15 |
| BARRACAS (Dardos, Carrera de camellos) | F12-F15 |

**Minijuegos de BUZZI:**

| Grupo | Minijuego | Fase |
|---|---|---|
| Reflejos | Semáforo | hecho (F1) |
| Reflejos | Machaca botón · Simón dice · Cazador | F3 |
| Reflejos | Pasa la bomba (patata caliente; usa `.objeto-pasa`) | F3 |
| Ver y oír | ¿Qué es esto? | F3 |
| Ver y oír | Zoom extremo · ¿Qué suena? | F4 |
| Ver y oír | ¿Cuál es más? · Ordénalos | F5 |
| Risas y creatividad | Pictionary | F4 |
| Risas y creatividad | El mentiroso | F7 |
| Risas y creatividad | Se acerca más | F7 |
| Familia | ¿Quién es más probable que…? | F3 |
| Familia | ¿Quién es el bebé? (necesita fotos, F2.2) | F6 |
| Familia | ¿Qué ha contestado…? | F7 |
| Dibujo, equipos y eliminación | Teléfono escacharrado | F4 |
| Dibujo, equipos y eliminación | Pictionary por equipos | F5 |
| Dibujo, equipos y eliminación | Isla que se hunde | F6 |
| Finales con suerte | La bomba · puntos dobles | F6 |
| Equilibrio | Dificultad por jugador (niño/adulto) | F7 (nivel en perfiles desde F2.1; aplicarlo en cada juego) |
| Equilibrio | Equipos mixtos | F5 |

## Catálogo adicional aprobado por Koldo en ChatGPT — pendiente de planificación

Se conserva el catálogo anterior y su reparto por fases. Al planificar, se conciliarán las coincidencias sin sustituir ni eliminar juegos.

- **Juegos del menú:** Bingo configurable (30, 60 o 90 bolas), Parchís, Quién es quién y Penaltis (elección de dirección y potencia según la duración de la pulsación).
- **Minijuegos de KabiBuzzi:** El precio justo (productos modernos y antiguos, precios verificados en euros y pesetas), ¿Qué pesa más?, Ruleta de palabras y Patata caliente (por casillas, sin cronómetro).

## Fase 0 — Preparación (orquestador)

| Id | Tarea | Quién | Estado | Rama |
|---|---|---|---|---|
| 0.1 | CLI de Herdr App (`hc`), identificar paneles | Orquestador | hecha | main |
| 0.2 | AGENTS.md, CLAUDE.md, ARQUITECTURA.md, TAREAS.md | Orquestador | hecha | main |
| 0.3 | Esqueleto: package.json + deps, config.json, `shared/eventos.js`, `server/JuegoBase.js`, 7 `meta.json` | Orquestador | hecha | main |

## Fase 1 — Base + Semáforo

| Id | Tarea | Quién | Depende de | Estado | Rama |
|---|---|---|---|---|---|
| 1.1 | Núcleo: servidor, IP LAN, salas, QR, unirse, reconexión, anfitrión, registro, partida (fases + explicación + entendido + prueba + marcador + podio sencillos), shells mínimos de /host y /play con los modos estándar del mando, ctx falso para tests | SOL | 0.x | hecha | tarea/1-1-nucleo |
| 1.2 | Semáforo completo (server, host con demo, tests) | SOL | 1.1 | hecha | tarea/1-2-semaforo |
| 1.3 | Estilo visual base: plató, focos, atriles, mando estilo pulsador de plástico, presentador SVG (entrar/hablar/celebrar/burlarse), cortinillas, cuenta atrás circular, fuente local, Wake Lock, pantalla completa, voz es-ES | SOL | 1.2 | hecha | tarea/1-3-estilo |
| 1.4 | `npm run validar` (data/ + meta.json) con tests | TERRA | 0.x | hecha | tarea/1-4-validar |
| 1.5 | `npm run nuevo-juego <id>` + plantilla + docs/NUEVO_MINIJUEGO.md | TERRA | 0.x | hecha | tarea/1-5-nuevo-juego |
| 1.6 | Simulador de bots (`npm run bots`) | TERRA | 1.1 (para probar: 1.2) | hecha | tarea/1-6-bots |
| C.1 | Contenido: que-es-esto (20), quien-es-mas-probable (25), telefono (20), pictionary (60) | TERRA | 1.4 | hecha | tarea/c-1-contenido |
| C.2 | Contenido: 20 preguntas de El mentiroso | TERRA | 1.4 | hecha | tarea/c-2-mentiroso |
| 1.7 | Bots: pulsador con paciencia aleatoria (para que los juegos de reflejos puntúen) | TERRA→SOL | 1.6 | hecha (SOL, tras 2 fallos de TERRA) | tarea/1-7-bots-reflejos |

Paralelo: SOL 1.1 ‖ TERRA 1.4 → 1.5. Al mergear 1.1, TERRA 1.6 (prueba final contra Semáforo cuando 1.2 entre).

## Cierre de fase 1 — Integración de AMPLIACION_01 v3 y AMPLIACION_02

| Id | Tarea | Quién | Depende de | Estado | Rama |
|---|---|---|---|---|---|
| I.1 | Contratos v2: ARQUITECTURA.md (v1 en ARQUITECTURA_v1.md), AGENTS.md, plan de fases | Orquestador | – | hecha | main |
| R.1 | Refactor estructural sin funciones nuevas: server/shared/public → core/, games/data → apps/buzzi/, nombres "Juegos en Casa" y "BUZZI", quitar lo específico de iOS | SOL | 1.7 | hecha | tarea/r-1-estructura |

## Fase 2 — Plataforma

| Id | Tarea | Quién | Depende de | Estado | Rama |
|---|---|---|---|---|---|
| F2.1 | Perfiles fijos + sesión + menú + registro de apps + BUZZI contenedora + control sencillo + bots --app | SOL | R.1 | hecha | tarea/f2-1-sesion |
| F2.T1 | Servicio de contenido sin repeticiones (core/servidor/contenido) | TERRA | R.1 | hecha | tarea/f2-t1-contenido |
| F2.2 | Foto de avatar + caricatura en la tele | SOL | F2.1 | hecha | tarea/f2-2-foto |
| F2.3 | CPU + elegir jugadores (1-5) | SOL | F2.1 | hecha | tarea/f2-3-cpu |
| F2.4 | Motor del presentador + banco local de frases | SOL | F2.1 | hecha | tarea/f2-t2-frases |
| F2.5 | Contrato de acciones (§8) + ctx.contenido conectado | SOL | F2.1, F2.T1 | hecha | tarea/f2-5-acciones |
| F2.6 | Manifests "próximamente", nueva-app/nuevo-minijuego, docs/CONTENIDO.md | TERRA | F2.1 | hecha | tarea/f2-6-apps |

## Fase 3 — KabiBuzzi y Bingo

| Id | Objetivo | Responsable | Estado | Rama |
|---|---|---|---|---|
| F3.1 | Primera partida de Bingo 30/60/90: cartones, bombo, marcado y cantos | TERRA + orquestador | hecha | tarea/f3-bingo → tarea/f3-integracion (`3cc12bc`) |
| F3.2 | Partida rápida (reto, duelo, normal), marcador animado y aviso de contenido bajo | SOL | hecha | tarea/f3-plataforma (`3e41410`) |
| F3.3 | Integración y verificación visual de Bingo, CPU, ritmo, partidas encadenadas y presentador | Orquestador + TERRA | hecha | tarea/f3-cantes, tarea/f3-series y tarea/f3-integracion (`bdcdbd7`, `4c7651b`, `bf21c2d`) |
| F3.4 | ¿Qué es esto? y ¿Quién es más probable que…? con bancos de 120 elementos cada uno | TERRA | hecha | tarea/f3-contenido (`5e5990d`) |
| F3.5 | Machaca botón, Simón dice, Cazador y Pasa la bomba por casillas, sin cronómetro de explosión | SOL | hecha | tarea/f3-reflejos (`139b93f`, `f0a9bef`) |
| F3.6 | Verificación conjunta y galería de cierre para Koldo | Orquestador | hecha | tarea/f3-integracion (`21fb7f6`) |

Trabajo en paralelo por módulos, sin tocar DISEÑO 2. Por entrega: revisar cambios, `npm test`, `npm run validar`, bots 1/3/5 y 1 + 2 CPU cuando corresponda. En cada hito visual, capturas reales anónimas de tele 1920×1080 y mando 412×915 en `diseno/f3/`, con cambios y decisión pendiente. Sin publicación ni avance a F4.

## Fase 4 — Dibujo, imágenes y sonido

| Id | Objetivo | Responsable | Estado | Rama |
|---|---|---|---|---|
| D2.1 visual | Integrar solo la cabecera B sobre F3 | Astra | hecha | tarea/f4-integracion (`2e7ca9a`) |
| D2.2 visual | Podio con escalones y animación, antes/después sin integrar | DISEÑO | revisión de Koldo | tarea/f4-podio |
| F4.1 | Lienzo y transporte validado de trazos, mando sencillo y bots | SOL | hecha | tarea/f4-motor (`fd8bf3a`) |
| F4.2 | Dibuja y acierta, 300 palabras y galería de dibujos, sin equipos | TERRA | hecha | tarea/f4-dibuja (`c7ab618`) |
| F4.3 | Teléfono escacharrado: cadenas, 60 frases y 81 combinaciones | SOL | hecha | tarea/f4-telefono (`e89993c`) |
| F4.4 | Zoom extremo: 60 imágenes distintas de las de ¿Qué es esto? | TERRA | hecha | tarea/f4-zoom (`cc60d68`) |
| F4.5 | ¿Qué suena? con audio local | Astra | hecha | tarea/f4-integracion (`63a1f12`) |
| F4.6 | Integración, pruebas y galería local para Koldo | Astra | hecha | tarea/f4-integracion (`5cc41a8`, `4189f85`, `1e9ac59`, `b504d33`) |

Verificación por módulo y al cierre: `npm test`, `npm run validar`, bots según aforo (1/3/5 y 1 + 2 CPU cuando proceda), tele 1920×1080 y mando 412×915 con perfiles de prueba sin fotos ni datos de conexión. Galería de desarrollo en `diseno/f4/galeria.html`. La revisión del podio no bloquea la fase.

## Fase 5 — Equipos y cooperativos

| Id | Objetivo | Responsable | Estado | Rama |
|---|---|---|---|---|
| F5.1 | Reparto equilibrado y mixto, Dibuja en equipo y cooperativo de dos | SOL | hecha | tarea/f5-equipos (`37198d6`, `49fb073`) |
| F5.2 | ¿Cuál es más? y Ordénalos con 40 combinaciones verificadas por juego | TERRA | hecha | tarea/f5-comparar (`c348c86`) |
| F5.3 | Ruleta de equipos, controles e integración en partida rápida | Astra | hecha | tarea/f5-integracion (`b162cec`) |
| F5.4 | Contrastar el empate de 390 puntos con reglas y presentación, sin modificar el podio | Astra | hecha (puesto compartido en el marcador) | main |
| F5.5 | Comprobación conjunta y galería local para Koldo | Astra | hecha | tarea/f5-integracion (`641e60f`) |

Comprobar `npm test`, `npm run validar`, bots con 1, 2, 3, 4 y 5 participantes y CPU según compatibilidad. Verificar control sencillo y privacidad de cada turno. Capturas reales con perfiles ficticios de tele 1920×1080 y mando 412×915 en `diseno/f5/galeria.html`, sin fotos, códigos ni datos de conexión. El podio sigue pendiente en su propio worktree.

**F5.4 — Empate individual reproducido.** Con A, B y C a 390 puntos, invertir la lista cambia el primer puesto de A a C. `Partida.getHostState` ordena solo por puntos; `ganadorDelPodio` en `core/servidor/sesion.js` no reconoce un ganador único, pero `pintarMarcador` en `core/cliente/host/plato.js` numera por índice. No existe un criterio documentado que justifique esos puestos. Fallo de presentación pendiente: se recomienda compartir puesto a igualdad de puntos. El nuevo marcador colectivo muestra el empate sin elegir ganador. Ni el podio ni los atriles se han modificado en F5.

## Infraestructura D+ (docs/AMPLIACION_03.md) — plan aprobado

| Id | Bloque | Quién | Depende de | Estado | Acepta (punto 17) |
|---|---|---|---|---|---|
| D0 | Documentación D+: AMPLIACION_03, AMPLIACION_02 sin mandos físicos, ARQUITECTURA, AGENTS, CLAUDE, maxJugadores 5 | Orquestador | – | hecha | – |
| D1 | Seguridad y continuidad en el servidor: tele solo localhost/tokenTele, tokenDispositivo, validación y límites, checkpoint `sesion.json` + restaurar, BUZZI_DATOS, `/salud` `/version`, punto seguro por IPC, reloj monotónico | SOL | F2.1 | hecha | Seguridad 1-3, conservación de sala/perfiles/puntos |
| D2 | `npm run publicar`: puertas (test, validar, bots 1/3/5), árbol de release con node_modules de producción, `release.json` con checksums, commit+tag en `estable` (sin push hasta tener repo) | TERRA | – | hecha | Releases identificadas |
| D3 | Supervisor + actualizador: ls-remote 10 s, fetch, verificar, preparar, activar en punto seguro, salud, rollback, `fallidas.json`, limpieza; pantalla "¡BUZZI mejora!" e indicador discreto; pruebas con repo git local como "GitHub" | SOL | D1, D2 | hecha | Actualizaciones 1-14 |
| D4 | Instalador para Windows 11: acceso directo (supervisor + Chrome quiosco, sin autoarranque), sin suspensión mientras está abierto, cortafuegos LAN, directorios, deploy key de solo lectura, copia diaria al abrir, `/admin` | SOL + TERRA | D3 | hecha (D4.b `/admin` integrada por TERRA; sin probar en Windows) | Arranque manual, independencia |
| D5 | HTTPS local: lego + Cloudflare DNS-01, registro A, comprobación de resolución, vía HTTP automática en el QR, detección de capacidades en el mando | SOL (+TERRA página de estado) | D4 | router aplazado por Koldo (se prueba en la casa); falta autorizar lego | HTTPS, tablet sin giroscopio, sin vibración |
| D6 | Medición de RTT/jitter por dispositivo + empate técnico en Semáforo | TERRA | D1 | hecha | Rendimiento 1-4 |
| D7 | Repo privado + primera release + instalación presencial + simulacro completo midiendo tiempos | Orquestador | D1-D5, repo `lezama4/buzzi` | pendiente (repo creado y deploy key probada) | Simulacro |

Al cierre de F2: D0-D4 y D6 integradas. Quedan D5 (HTTPS, trasladado desde F3; prueba del router en la casa) y D7.

## Plan de fases (v2, aprobado)

| Fase | SOL | TERRA |
|---|---|---|
| F2 Plataforma | Sesión + menú + registro de apps + BUZZI como app contenedora; perfiles fijos + tarjetas + reconexión por perfil; elegir jugadores + interfaz CPU; servicio de contenido + historial; motor del presentador; contrato de acciones (§8) | config/jugadores.json, manifests "próximamente", nueva-app/nuevo-minijuego + NUEVA_APP.md, banco inicial de frases del presentador, bots con --app y 1-5, docs/CONTENIDO.md |
| F3 Buzzi 2 y BINGO (app global, no minijuego de Buzzi) | Marcador animado + partida rápida por nº de jugadores (reto/duelo/normal) + aviso de contenido bajo (el HTTPS pasa a D5) | "¿Qué es esto?" y "¿Quién es más probable…?" (bancos a mínimos); BINGO completo + cantes 1-90 + rimas | · **+ Machaca botón, Simón dice, Cazador, Pasa la bomba**
| F4 Dibujo | Motor de dibujo + Teléfono escacharrado + generador por plantillas | Pictionary a 300 palabras, galería | · **+ Zoom extremo, ¿Qué suena?**
| F5 Equipos | Modo equipos + Pictionary por equipos + cooperativo de 2 | Ruleta de equipos, pruebas 1-5 con CPU | · **+ ¿Cuál es más?, Ordénalos, equipos mixtos**
| F6 Eliminación | Modo fantasmas + Isla que se hunde | Sonidos, podio, Copa de la noche, premios de broma | · **+ La bomba, puntos dobles, ¿Quién es el bebé?**
| F7 Mentiroso + contenido | El mentiroso (falsas_cpu) + pulido del presentador | 80 preguntas verificadas, generar/aprobar contenido, presentador a mínimos, tests de no repetición, jugar.bat/sh, README | · **+ Se acerca más, ¿Qué ha contestado…?, dificultad por jugador**
| F8 Quién es quién | Generador de personajes SVG | QUIÉN ES QUIÉN + CPU |
| F9 Mandos | Capa de entrada completa, movimiento (filtros, gestos, puntero, calibración), batería | /test-movimiento, simulador de movimiento para bots, ajustes de perfil, README de mandos |
| F10 Penaltis | 8a escena 3D + física · 8b mecánica + servidor + CPU · 8c animaciones (se para en cada subfase) | Assets CC0 + LICENSES.md, sonido de estadio, comentarista, rótulos, torneo/liguilla |
| F11 Parchís | Reglas, tableros 4 y 6, CPU, guardado, tests | Tableros visuales, eventos del presentador, bots |
| F12-F15 | Motor de carreras + Huida → Karts → Carrera de obstáculos → Barracas (Dardos, Camellos) | Piezas y generadores de recorridos, ambientación, frases, README |

## Registro

- 2026-12-15 — Fase 0 completada. Pendiente de aprobación del plan antes de repartir.
- 2026-12-15 — Plan aprobado. Enviadas 1.1 (SOL, t2n) y 1.4 (TERRA, t2p).
- 2026-12-15 — 1.4 integrada (1 corrección de legibilidad). Enviada 1.5 a TERRA.
- 2026-12-15 — 1.5 integrada a la primera. El test de la plantilla usa test/ayudas/ctx-falso.js (API de 1.1): verificar al integrar 1.1.
- 2026-12-15 — C.1 integrada (1 corrección por error del orquestador: subjuntivo en las frases).
- 2026-12-15 — C.2 integrada (1 corrección: 7 preguntas demasiado conocidas sustituidas).
- 2026-12-15 — 1.1 entregada; revisión con 1 tanda de correcciones (aislar fallos de juegos, pointerdown, iOS, sonido/voz). Codex de SOL perdió conexión y se reanudó la sesión. 1.6 enviada a TERRA sobre la rama de 1.1.
- 2026-12-16 — 1.1 integrada tras 1 corrección (49 tests, bots 3 y 8 OK). 1.6 integrada. Plantilla adaptada a ctx-falso. AMPLIACION_01 v3 y 02 guardadas, pendientes al cerrar fase 1.
- 2026-12-16 — 1.2 integrada a la primera (59 tests). Puntuación verificada con jugadores que pulsan en verde; los bots pulsaban siempre en rojo → 1.7 para TERRA.
- 2026-12-16 — 1.7: TERRA 2 intentos, con 3 bots y semilla 3 nadie puntúa. Pasa a SOL tras 1.3 (regla de reparto). La puntuación de Semáforo está verificada aparte.
- 2026-12-16 — 1.3 integrada a la primera. 1.7 enviada a SOL.
- 2026-12-16 — 1.7 integrada (SOL). FASE 1 COMPLETA: etiqueta git `fase-1`. Contratos v2 escritos. R.1 enviada a SOL.
- 2026-12-16 — R.1 integrada (62 tests). Fase 1 cerrada; esperando aprobación del plan v2.
- 2026-12-16 — F2.T1 integrada (69 tests). D+ recibida: D0 hecha. `.env.example` no creado: una regla de permisos del entorno bloquea escribir archivos .env*.
- 2026-12-16 — F2.1 integrada (SOL; 75 tests, bots 1/3/5 vuelven al menú; revisión sin bloqueantes: robo de tele por código y `Date.now` en `JUGADOR_INPUT` van a D1). Autor reescrito a lezama4 y primer push de `main` y `fase-1` a `lezama4/buzzi`. F2.T2 pasa a SOL.
- 2026-12-16 — Plan D+ aprobado. D2 enviada a TERRA. F2.T2 en SOL; D1 a SOL después.
- 2026-12-16 — Diseño visual de tele y mando en paralelo: DISEÑO (t2q, Sonnet), rama tarea/diseno-visual. Fase A: propuesta (docs/DISENO.md + maquetas + capturas); fase B tras aprobación.
- 2026-12-16 — F2.T2 integrada (SOL): 400 frases locales, 76 tests. Codex pasa a lanzarse con `codex-buzzi` (sin confirmaciones, escritura solo en el repo, red permitida). D1 a SOL.
- 2026-12-16 — Diseño fase A aprobada; DISEÑO (t2q) pasa a fase B.
- 2026-12-16 — D2 integrada (TERRA + arreglo del orquestador: restaurar `estable` tras un fallo o "Nada que publicar"). 81 tests.
- 2026-12-16 — D1 integrada (SOL; 88 tests, bots 1/3/5; revisión sin bloqueantes). Deuda menor: tope de 10 conexiones cuenta sockets ociosos (exentar loopback), sin comprobar Origin en Socket.IO, `unirse` sin límite de frecuencia, aviso "perfil ocupado" confuso tras caducar el token. Los ejecutores Codex ya no hacen commit (`.git` en solo lectura en su sandbox): confirma el orquestador.
- 2026-12-16 — Diseño fases A y B integradas (DISEÑO): atriles con avatar circular listo para foto, animaciones de tele, podio que se descubre, `.objeto-pasa`. Orquestador: `data-lider` en host.js. Pendiente de diseño: estados del mando (requiere play.js, tras D6), CSS propio de apps, podio con escalones de distinta altura.
- 2026-12-16 — D6 integrada (TERRA; 95 tests, bots 1/3/5). Empate técnico anunciado por Semáforo. D3 en revisión: 5 arreglos (remoto por defecto, cierre limpio en Windows, servidor huérfano, rollback bloqueado, versión dañada) → D3.b a TERRA.
- 2026-12-16 — F2.4 (presentador) y D3 (supervisor + D3.b) integradas; 121 tests, bots 1/3/5. En curso: F2.2 foto (SOL), F2.6 apps próximamente (TERRA), diseño paso 1 esperando OK de Koldo.
- 2026-12-16 — F2.2 (foto) y F2.6 (catálogo) integradas; 130 tests, bots 1/3/5. F2.3 CPU a SOL, D4 instalador Windows a TERRA. Falta probar la cámara en un Android real.
- 2026-12-16 — F2.3 integrada (137 tests; bots 1/3/5 y 1+2 CPU). Conflicto foto/CPU en play.js resuelto conservando ambos; falta mirar en navegador el panel del anfitrión con los dos bloques.
- 2026-12-16 — F2.5 (acciones + ctx.contenido; CPU pasan por el mismo validador) y D4 (instalador, lanzador, copias diarias; supervisor/ e instalador/ van en la release) integradas; 162 tests, bots 1/3/5 y 1+2 CPU. D4.b /admin a TERRA; verificación en navegador del cierre de F2 a SOL.
- 2026-12-16 — D4.b /admin integrada (167 tests). Verificación F2 en navegador (SOL): catálogo no se desplaza, CPU que se pierde con cambios rápidos, "Saltar foto" ambiguo → F2.F (SOL); bocadillo tapa la demo en la explicación → cola de DISEÑO.
- 2026-12-16 — F2.F (catálogo, CPU, "Seguir" foto) y D1.b (conexiones, Origin, límite unirse) integradas; 172 tests, bots 1/3/5 y 1+2 CPU; Origin comprobado con curl (mismo host 200, ajeno 403). Fase 2 lista para cierre.
- 2026-12-16 — Fase 2 cerrada (`fase-2`, `4c4735e`). Por decisión de Koldo, GPT-6.3 Astra (`t2r`) asume la orquestación en exclusiva y Claude Opus (`t2m`) queda como consultor en espera.
- 2026-12-16 — Koldo autoriza F3 local. Se priorizan Bingo y plataforma en paralelo. D5 y D7 no bloquean esta fase.
- 2026-12-16 — Integración local de F3 (`e2735a2`). Bingo 30/60/90 y partida rápida completados con bots 1/3/5 y 1 + 2 CPU. Chromium: 33 pares de capturas con alias, incluidos canto falso, línea, bingo y podio. Pendientes: revisión visual de Koldo, bocadillo que se superpone temporalmente a las demos (cola de DISEÑO), voz local y pruebas en dispositivos reales. Sin publicación ni avance a F4.
- 2026-12-16 — Cierre técnico F3 sobre `main`: 208 pruebas superadas, 0 fallos, 1 omitida (sin `pwsh`); 27 archivos validados sin errores ni avisos. Etiqueta local `fase-3`; no implica aprobación visual ni despliegue.
- 2026-12-16 — Cabecera B integrada sobre F3 (`bef10cc`), preservando el resto del CSS. Podio detenido para revisión en `worktrees/f4-podio/diseno/podio-f4/galeria.html`: antes/después con tres jugadores y propuesta con uno y cinco. No se integra sin aprobación. El bocadillo sobre las demos sigue en cola.
- 2026-12-16 — F4 cerrada en local. 236 pruebas superadas, ninguna fallida y una omitida (sin `pwsh`). Validación: 37 archivos, sin errores ni avisos. Partida rápida con bots 1/3/5 y 1 + 2 CPU hasta el menú; se repitieron los recorridos interrumpidos por señal 143. Dibuja y acierta: 2/3/5 humanos. Teléfono: 3/4/5 humanos. Zoom y sonido: 1/3/5 y 1 + 2 CPU. El juego por equipos y el modo cooperativo quedan para F5.
- 2026-12-16 — Galería F4: 24 pares reales de Chromium con perfiles ficticios. Se corrigieron los recortes del lienzo, del selector manual y del botón «Otra opción». Verificados 30 motivos de audio y una demo con síntesis local. Queda valorar la experiencia en la tele y los móviles Android reales, sin dar por aprobadas las pantallas.
- 2026-12-17 — F5 autorizada en local. SOL y TERRA trabajan en paralelo en ramas separadas. DISEÑO no interviene.
- 2026-12-17 — Cierre técnico F5 desde `fase-4`: 252 pruebas superadas, 0 fallos y 1 omitida (sin `pwsh`). 42 archivos validados sin errores ni avisos. Partida rápida hasta el menú con 1/2/3/4/5 y 1 + 2 CPU; modo equipos con 2/3/4/5 y 1 + 2, 2 + 1 y 2 + 3 CPU. Chromium: 26 pares de capturas, incluidos mando sencillo, sorteo, robo y marcador cooperativo. No equivale a aprobación visual ni a prueba con dispositivos físicos. Sin publicación ni avance a F6.
- 2026-12-19 — Koldo recupera el control: orquesta Claude y no se usan modelos OpenAI de momento (t2n, t2p y t2r quedan sin uso). Roadmap por hitos H0-H5 aprobado; prioridad Bingo y Buzzi. BINGO es una app global, no un minijuego de Buzzi.
- 2026-12-19 — H0: 14 worktrees limpios e integrados retirados (153 → 139; las ramas se conservan). Empate individual F5.4 corregido: los empatados comparten puesto en el marcador (`puestoDe`, test nuevo); el podio no se toca.
- 2026-12-19 — H1 Bingo validado por Koldo y integrado en main (botones grandes, minicartones legibles en tele, globo del presentador acotado, test de recuperación de línea, galería en diseno/h1-bingo). 256 pruebas OK, 0 fallos. Pendiente en core: hueco vertical del mando sobre "TU CARTÓN". Cartón de papel fuera de H1. H2 (Buzzi, 16 minijuegos) en curso en 4 worktrees tarea/h2-*; El mentiroso e Isla no están en main (código en tarea/juego-mentiroso, tarea/mentiroso-envio, tarea/f6-isla). H4: sin preguntas directas de conocimiento (ni de mayor ni de pequeño).
- 2026-12-19 — H2 Buzzi integrado en main: arreglo del hueco vertical del mando en core (play.css) y 4 ramas tarea/h2-* (reflejos, dibujo, contenido, eliminación) con 14 de 16 minijuegos revisados y pulidos. Las capturas quedan fuera de main (en disco, en cada worktree diseno/h2-*). Decisión de Koldo: siempre habrá mínimo 2 jugadores (AGENTS.md y CLAUDE.md pasan a 2-5 y bots 2/3/5). Pendiente: El mentiroso e Isla no están en main; quien-es-mas-probable y telefono-escacharrado piden mínimo 3 y sin CPU; globo del presentador tapa la demo de la explicación y atril cortado con 3 jugadores (core); contenido de que-es-esto/que-suena/comparaciones que no cumple la regla H4.
- 2026-12-19 — H3 integrado: Isla que se hunde con modo fantasma (de tarea/f6-isla, aplastado sin capturas), puntos dobles visibles (activado) y La bomba (+15 al azar al final, desactivada; mecánica pendiente de validar por Koldo). H4 integrado: El mentiroso (16 curiosidades verificadas, sin acertijos de cálculo; 7 fuentes puestas de memoria a revisar) y Se acerca más (18 cifras con fuente; dudas: 6 de Dragon Ball y 5 de monumentos podrían saberlas más el pequeño o el mayor). README raíz. Pendiente de Koldo: ¿Quién es el bebé? (fotos), ¿Qué ha contestado…? (sin mecánica), ampliar bancos con fuentes reales, interruptor de finales en preparar, H5 (casa/portátil).
- 2026-12-19 — Koldo define hitos para 8 h autónomas: H5 Quién es quién, H6 Parchís, H7 Penaltis, H8 Carreras (Karts, Obstáculos, Huida), H9 Barracas (Dardos, Camellos), H10 cierre. Cada juego se rescata de sus ramas tarea/* aparcadas (selectivo, aplastado, sin capturas ni docs), mínimo 2 jugadores con CPU, bots 2/3/5, y se integra en main sin esperar validación (Koldo valida las galerías después). ¿Qué ha contestado…?: mecánica sencilla inventada, a validar. Push de main al final, sin publicar release.
- 2026-12-19 — Integrados en main (bots 2/3/5 y tests en verde): H5 Quién es quién, H6 Parchís, H7 Penaltis (tele 2D), H8 Carreras: Huida, Karts y Obstáculos (tele 2D, motor común), H9 Barracas (Globos, Diana, Camellos; sin tómbola). Minijuegos nuevos de Buzzi: ¿Qué ha contestado… (mecánica a validar), Foto reto (cámara por input capture), Garabato (dibujo), Equilibrio y Caja fuerte (sensores con caída a flechas sin HTTPS), Tararea y Voces locas (micrófono, POST /api/audio en memoria). Pendiente: probar cámara/micro/sensores en móviles reales (sensores y MediaRecorder necesitan HTTPS, D5), 3D de carreras/penaltis, tómbola de Barracas, y decidir cómo se elige la partida rápida (con 24 minijuegos pasa de 10 min; los nuevos solo en manual salvo garabato, equilibrio y caja-fuerte).
- 2026-12-19 — Integrados H13 (Barracas: varias atracciones + tómbola), H14 (globo del presentador en columna propia, isla/quién es más probable/teléfono con 2, penaltis 4-5 jugadores ≤ 3 min) y H15 3D con three.js r187 vendorizado (core/cliente/vendor/three, MIT, autorizado por Koldo): Penaltis, Huida, Karts, Obstáculos y Barracas con selector Alta/Media/Baja/2D y caída automática a 2D. Partida rápida: 10 minijuegos al azar sin repetir la última (recuerdos.json). Pendiente: medir fps en el portátil real, probar cámara/micro/sensores en móviles, HTTPS (D5), fotos para ¿Quién es el bebé?.
- 2026-12-19 (noche) — H16 integrada: QA visual (tele sin scroll, carreras/barracas/quién es quién/isla), contenido verificado en web, revisión de código (6 bugs), simulacro de noche completa (scripts/simulacro.js, 4 bugs). H17: 6 minijuegos nuevos en la rápida (ritmo-loco, cuenta-a-ciegas, pulso-firme, brujula-del-tesoro, dibujo-a-ciegas, calca-la-forma), docs/GUIA-FAMILIA.md y docs/PRUEBA-EN-CASA.md. Pendiente Koldo: canciones de Tararea, tono burla del presentador, espera en Voces locas, checkpoint sin apps jugadas, scroll en algunos mandos, pruebas en dispositivos reales.
- 2026-12-20 — Reparto aprobado por Koldo: Astra lleva los juegos 3D (Penaltis, Huida/carriles, Karts, Obstáculos, Barracas: 3D y lógica). Claude y sus agentes llevan KabiBuzzi y minijuegos, Bingo, Quién es quién, Parchís y el core no 3D. Archivos comunes (core/cliente/host/host.js, core/cliente/play/{mando.js,play.css}, core/servidor/sesion.js, core/compartido/eventos.js, scripts/bots.js): Astra no los toca sin avisar; pide el cambio o lo deja en su rama y lo integra Claude.
- 2026-12-20 — Nota para Astra (3D), ideas probadas y revertidas en tarea/h20-globales: Barracas, plazo de 25 s en la feria (si el director no elige se abre sola una atracción no visitada y al final la tómbola); Penaltis, regla 4-5 en la explicación + evento empate al cerrar tanda igualada, y una parada se comenta como acierto del portero (hoy fallo-tonto del tirador), el palo como casi; Carreras y Camellos, un narrador común con va-ganando/remontada/tension por posiciones (Obstáculos no envía eventos al presentador).
- 2026-12-20 — Para Astra: parche ya probado (selector 3D unificado con tecla G y fps en todos, activar3d doble de Penaltis, rAF del mando de Penaltis, rótulos de Karts) en worktrees/para-astra/descartado-3d.patch (fuera de git). Las reacciones están apagadas en los 5 juegos 3D: quitar su id de APPS_SIN_REACCIONES en core/compartido/reacciones.js.
- 2026-12-20 — H22 integrado: fotos de familia (solo en el portátil, /familia y mando del anfitrión), colección Familia en Quién es quién (≥ 8 fotos) y minijuego ¿Quién es el bebé? (≥ 3 fotos de bebé de 2 personas). Decisión de Koldo: Quién es quién con 3-5 jugadores = torneo rápido por parejas (H23).
- 2026-12-20 — Decisiones de Koldo: Parchís vale por partida y no suma a la noche (acumula_noche: false, hecho); Bingo: línea una vez por jugador y partida (ya era así, confirmado).
- 2026-12-20 — Koldo: Isla con 2 se queda así (2 vidas + trampa). Pide 12 h de trabajo autónomo sin parar (H24+).
- 2026-12-20/21 — Bloque autónomo H24-H29 integrado (876 pruebas, simulacros sim5-sim8 sin incidencias): contenido ampliado y verificado, 6 minijuegos nuevos (Infla el globo, ¡Ponlo así!, Caza el color, Cosquillas, Torre de tortitas, El chivatazo), presentador con 893 frases y comentarista de marcador, /play/prueba para calibrar, seguridad de red y fotos, textos más claros, formas comunes ● ▲ ■ ◆ para no depender del color, Parchís con atril del color de sus fichas, Bingo/Parchís/Quién es quién revisados a velocidad normal (bombo y CPU esperan al comentario), globo según longitud. Bots: tope 20 min por partida.
- 2026-12-21 — Decisiones de Koldo: Bingo sin comentarios de racha (hecho); espectadores del torneo de Quién es quién se quedan como están; no usar Fable salvo obligatorio. Pendiente de Koldo: gestión de fotos desde el móvil (hoy solo subir), firma de releases, nombre de «Pasa la bomba»; pruebas en móviles reales (calibración, ¿Qué suena?, voz del Bingo, Torre de tortitas, HTTPS D5).
- 2026-12-22 — Mejora visual, bloque 1 (aprobado por Koldo): juego a pantalla grande en la tele, podio con escalones, marcador sin filas pisadas, mando de colores en 2×2 y escenarios de muestra en Infla el globo y Machaca botón (docs/DISENO.md §15). Pendiente: visto bueno de Koldo al estilo para extender escenarios; después, presentador animado, carátulas del menú y selector de minijuegos con fichas. Falta verlo en la tele y los móviles reales.
- 2026-12-22 — Koldo aprueba el estilo: escenarios en Ritmo loco, Simón dice, Cazador, Teléfono escacharrado, Caja fuerte y Equilibrio; textos de leer muy grandes o repetidos en el móvil; el presentador explica cada juego en voz alta y la partida lo espera; ventaja de Atxitxe (`asistido`) en los juegos de apretar rápido: Machaca botón (cada toque vale 2), Semáforo (−350 ms) y Cazador (−1 s). Koldo dirá en qué otros juegos. Pendiente en casa: oír la voz en el portátil. Idea en estudio: música de fondo.
- 2026-12-22 — Koldo: ventaja de Atxitxe en todos los juegos de pulsar mucho o hacer algo rápido. Hecho en 16 minijuegos, con todas las cifras en `apps/buzzi/ventaja.js`. Los juegos 3D (Astra) ya ayudan al mando sencillo o al perfil asistido; no se han tocado. Pendiente: ajustar las cifras tras probar en casa.
- 2026-12-22 — Koldo: la ayuda del perfil asistido es secreta. Rehecha para que no se note: ya no cambia los puntos por puesto, sino el margen dentro del juego; `asistido` no sale del servidor (prueba en `test/ventaja.test.js`).
- 2026-12-22 — Música de fondo compuesta con Web Audio, sin archivos: temas de sala, tranquilo, movido y final; baja cuando habla el presentador, calla en los juegos de escuchar y en Bingo, y tiene su botón 🎵 en la tele. Sin música en los juegos 3D (Astra). Pendiente: que Koldo la oiga en casa.
- 2026-12-22 — Koldo aprueba la música y pide variedad y efectos. Hecho: cada juego toca el tema a su manera (tono, aire e instrumentos), tres vueltas distintas y más prisa en los últimos 5 s; unos 40 efectos propios por juego y acción (`core/cliente/host/efectos.js`). Los juegos de escuchar, contar o usar el micro siguen en calma. Juegos 3D sin tocar.
- 2026-12-22 — Presentador animado (boca, brazos, cinco caras y gestos) y carátulas dibujadas para los nueve juegos del menú (docs/DISENO.md §17). Queda de la revisión visual: selector de minijuegos con fichas.
- 2026-12-22 — Selector de minijuegos con 37 fichas dibujadas en cuatro grupos (docs/DISENO.md §18). Cierra la revisión visual del 2026-12-22, salvo los juegos 3D (Astra) y verlo en la tele de casa.
- 2026-12-22 — Koldo: configurar cuántas partidas se juegan de cada minijuego. Hecho: ×1 a ×5 en cada ficha, guardado en recuerdos.json (`vecesMinijuegos`); van seguidas y solo se explica la primera. En la rápida gastan de las 10 partidas.
- 2026-12-22 — Koldo: «No quiero limitar nada» en las partidas por minijuego. Quitados los topes: la rápida son 10 juegos distintos por sus veces, hasta ×9, y ningún juego se bloquea por contenido gastado: cuando se acaba lo nuevo vuelve lo que hace más que salió (cambia la regla de no repetir nunca).
- 2026-12-22 — Integrados los juegos 3D de Astra y SOL tras el sí de Koldo: Huida, Obstáculos y Camellos (2 a 5) y Karts (solo 2, decisión de Koldo), con una vista por jugador en la tele. La escena de cada juego vive ahora en `apps/<id>/escena3d.js`; se retiran las tres antiguas de `core/cliente/comun/`. Pendiente en casa: fluidez en la tele y batería del 3D en el móvil (Karts y Huida).
- 2026-12-22 — Penaltis nuevo, con el sí de Koldo: San Mamés en 3D y elección de futbolista (Astra y TERRA), de 2 a 5 con «el ganador se queda» (1 contra 1, cinco tiros, desempate, orden sorteado). Puntos como en las carreras: 100, 80, 60, 40 y 20. Se retira la escena antigua de `core/cliente/comun/`.
- 2026-12-22 — Mejora visual 3D de Astra (Koldo: «sigue mejorando visualmente el 3D con Astra»): Huida en un puerto con personajes propios, Obstáculos con corredores y pista al aire libre, Karts con el color de cada jugador y Barracas de feria. Arreglado de paso que Barracas se encogiera al mínimo en la tele: el lienzo 3D llevaba medidas fijas y «se salía» al volver a medir; ahora manda el CSS. Regla para todo lienzo: `setSize(ancho, alto, false)` y `width/height: 100%`.
- 2026-12-23 — Segunda ronda de arte 3D de Astra integrada: Karts en una costa con público, faro y casas; Huida con cinco zonas y el mismo mundo en el móvil; Obstáculos sin franja vacía y con celebración; cifras de Dardos completas, Feria y Tómbola nuevas. Pendiente: en Obstáculos otro corredor puede tapar la cámara propia; retoques de Penaltis en marcha.
- 2026-12-23 — Tercera ronda de arte 3D integrada: en Obstáculos nadie tapa la cámara propia y el móvil dibuja tu corredor; costa de Karts en el móvil; en Penaltis se ve entrar el balón, el portero no sale del poste y vuelven las rayas del Athletic.
- 2026-12-23 — Fluidez 3D (Astra): los cinco juegos bajan solos un escalón de calidad tras 3 s seguidos por debajo de 20 fps (Alta → Media → Baja → 2D); no suben en esa partida y manda la elección manual. Mecanismo común en `core/cliente/comun/carreras-vista.js`. Penaltis, Karts y Obstáculos dibujan menos. Sin medir en el portátil de casa.
- 2026-12-23 — Vistas 2D de reserva y demostraciones de los cinco juegos 3D renovadas (Astra, SOL y TERRA), sin abrir WebGL. Noche larga de Astra: 10 partidas seguidas, 10 reconexiones y 2 recargas de la tele sin errores de consola ni partidas perdidas. Carátulas del menú de esos cinco juegos, en marcha.
- 2026-12-23 — Carátulas del menú de los cinco juegos 3D con el arte nuevo y cifras de Dardos a 30 px o más (Astra y TERRA). Cierra la mejora visual del 3D; queda verla y medirla en casa.
- 2026-12-23 — **Primera versión publicada: `v2026.12.23-1`** (sí de Koldo), rama `estable`, firmada, 4 MB de descarga. Arreglado antes de publicar: el instalador no copiaba la clave pública (la primera instalación fallaba al comprobar la firma) y el publicador tropezaba con los enlaces de `node_modules/.bin`. Ensayada la primera instalación desde GitHub en Linux; sin probar en Windows. Instalador: `git archive --prefix=KabiGames-instalador/ estable instalador supervisor`. Astra: salto de calidad de Karts y Penaltis, a petición de Koldo.
- 2026-12-23 — Salto de calidad de Karts y Penaltis (Koldo: «que mejore, y mucho»), de Astra y SOL: Karts con carrocería, pilotos, semáforo, humo, derrape, puente y pueblo costero; Penaltis con cámaras de retransmisión, caras, estirada, red y repetición desde la portería. En Penaltis el rótulo, el marcador, el sonido y el presentador esperan a que llegue el balón (1,11 s). Simulacro de noche entera: 30 min, unos 280 cortes, sin puntos perdidos.
- 2026-12-23 — Publicada `v2026.12.23-2` (Karts y Penaltis nuevos). Ensayada la actualización automática de la -1 a la -2 en Linux: 13 s, sin tocar nada. El instalador no cambia.
- 2026-12-24 — **D5, HTTPS local** (Koldo: «usa lego y prepara el HTTPS, es imperativo que funcione»): certificado de Let's Encrypt con lego 5.10.3, `juegos.kbika.com` apuntado a la IP del portátil y elección de dirección en cada móvil, con vuelta a HTTP si algo falla. Probado con Chrome como móvil y un certificado de prueba: inclinar, postura, micro, corte a mitad y router que esconde el nombre. Pendiente: clave de Cloudflare (Koldo), certificado de verdad y móviles reales.
- 2026-12-24 — HTTPS probado con la clave de Koldo en el PC de desarrollo: certificado real de Let's Encrypt (hasta 2027-03-24) y sensores funcionando en Chrome con él. Encontrado y resuelto: el router de esta red intercepta el DNS y contesta con datos viejos (ahora se pregunta por HTTPS y no se comprueba la propagación desde aquí), retos a medias en Cloudflare y tropiezos pasajeros de Let's Encrypt. Pendiente: móviles reales y el router de casa.
- 2026-12-24 — Publicada `v2026.12.24-1` con el HTTPS (sí de Koldo). Ensayada la actualización desde la 12.23-2 en Linux: 13 s y puerta segura abierta. Los móviles de Koldo están en otra red que el PC de desarrollo: la prueba real es en casa, con el portátil, tras ejecutar `instalador/https.ps1`.

- 2026-12-24 — Primera prueba de Koldo en casa. El plató 3D («DV1», 17-18 dic) se había quedado sin integrar: ya es el escenario de KabiBuzzi. Hecho: ratón, panel de jugadores, foto, muñecos de Penaltis, tablero de Parchís, recarga al actualizar, pestaña «Todos». En marcha: rondas, Patata caliente nueva. Pendiente: imágenes de ¿Qué es esto? y Zoom, NaN.
- 2026-12-24 — Correcciones de Koldo jugando en casa: Quién es quién sin tiempo y las caras caen solas; Huida con cinco niveles, el doble de larga y empujones, y se retira la Carrera de obstáculos (era casi lo mismo); la mira de los dardos tiembla y se tira al tocar; camellos con el gesto de lanzar y 30 pasos; KabiBuzzi al azar no repite hasta jugarlos todos; 43 sonidos reales. Pendiente de Koldo: probar el gesto en un móvil, decir qué sonidos no gustan y cómo quiere los Karts.
