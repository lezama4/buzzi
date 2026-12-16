# CLAUDE.md

Convenciones del proyecto: @AGENTS.md · Contratos: docs/ARQUITECTURA.md · Tablero: docs/TAREAS.md

## Notas del orquestador

- **Único orquestador titular: GPT-6.3 Astra (`t2r`)**. Planifica, reparte, revisa e integra; los ejecutores escriben casi todo el código. **Claude Opus (`t2m`)** queda como consultor en espera, sin funciones de orquestación.
- Equipo en la Herdr App (CLI `hc`, no `herdr`): **SOL = `t2n`** (Codex, GPT-6.2-Sol), **TERRA = `t2p`** (Codex, GPT-6.1 Terra). **DISEÑO = `t2q`** (Claude Code, Sonnet): diseño visual de tele y mando; Koldo le habla directamente. Todos arrancados en la raíz del repo.
- Enviar tarea: `hc send <t> "<prompt>"`. Esperar: `hc wait <t>`. Leer: `hc read <t>`. Estado: `hc ls`.
- Worktrees dentro del repo, en `worktrees/<tarea>` (ignorado por git) para que el sandbox de Codex pueda escribir: `git worktree add worktrees/<tarea> -b tarea/<tarea>`.
- Cada prompt es autocontenido: objetivo, archivos permitidos/prohibidos, contrato, criterios, cómo probar (con bots). Con TERRA, ejemplos y estructura exacta.
- Cerrar tarea: revisar diff, `npm test`, `npm run validar`, bots con 1, 3 y 5 jugadores, navegador si toca interfaz, merge `--no-ff` a `main`, actualizar TAREAS.md.
- TERRA falla 2 veces → SOL con el contexto. SOL falla 2 veces → dividir la tarea o resolverla el orquestador.

## Infraestructura D+ (docs/AMPLIACION_03.md)

- Peticiones de Koldo: llegan al panel del orquestador (`t2r`), también durante una noche de juegos. Flujo: "Empiezo: …" → delegar (o hacerlo si es mínimo) → probar → revisar → merge → `npm run publicar` → avisos breves en ese panel (empiezo, bloqueo, validado, publicada vX, aplicada o "se aplicará en el próximo punto seguro", rollback) → resumen final de 3-5 líneas copiable. Nada de canales nuevos.
- Publicar = solo el orquestador (`t2r`), solo desde `main` limpio, solo con las validaciones de §B3 en verde. Un merge a `main` no es una release.
- Nunca usar infraestructura ni cuentas de Berritzen, ni el VPS. GitHub: cuenta personal de Koldo, `lezama4` (repo privado `lezama4/buzzi`, remoto por el host SSH `github-buzzi`).
- Nunca dar por bueno HTTPS local ni rendimiento sin dispositivos reales. Nunca inventar resultados.

## Cierre de fases

- Al final de cada fase: PARAR y dar a Koldo resumen, pasos para la tele y los móviles, y decisiones pendientes.
