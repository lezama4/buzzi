# Tablero de tareas

Ejecutores (Herdr App, CLI `hc`): **SOL = `t2n`** (Codex GPT-6.2-Sol) · **TERRA = `t2p`** (Codex GPT-6.1 Terra).
Worktree de cada tarea: `worktrees/<tarea>`, rama `tarea/<tarea>`. Merge a `main` solo tras revisión del orquestador.

**PENDIENTE: integrar AMPLIACION_01 v3** (docs/AMPLIACION_01.md, al cerrar la fase 1)
**PENDIENTE: integrar AMPLIACION_02** (docs/AMPLIACION_02.md, después de AMPLIACION_01)

Estados: `pendiente` · `en curso` · `revisión` · `hecha` · `bloqueada`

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
| 1.7 | Bots: pulsador con paciencia aleatoria (para que los juegos de reflejos puntúen) | TERRA→SOL | 1.6 | en curso (SOL): TERRA falló 2 veces | tarea/1-7-bots-reflejos |

Paralelo: SOL 1.1 ‖ TERRA 1.4 → 1.5. Al mergear 1.1, TERRA 1.6 (prueba final contra Semáforo cuando 1.2 entre).

## Fases siguientes (orientativo, se detalla al empezar cada una)

| Fase | SOL | TERRA |
|---|---|---|
| 2 | Marcador animado entre juegos + partida rápida | "¿Quién es más probable…?" y "¿Qué es esto?" (+ contenido) |
| 3 | Motor de dibujo + "Teléfono escacharrado" | Frases iniciales, 60 palabras Pictionary, galería |
| 4 | Modo equipos + "Pictionary por equipos" | Ruleta de equipos (visual), pruebas con 3/4/6 bots |
| 5 | Modo eliminación con fantasmas + "Isla que se hunde" | Sonidos Web Audio + podio final |
| 6 | "El mentiroso" + pulido del presentador | Preguntas de "El mentiroso", jugar.bat/jugar.sh, README |

Contenido JSON (todos los formatos ya están en ARQUITECTURA.md §8): TERRA lo adelanta en los huecos libres.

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
