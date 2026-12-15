# CLAUDE.md

Convenciones del proyecto: @AGENTS.md · Contratos: docs/ARQUITECTURA.md · Tablero: docs/TAREAS.md

## Notas del orquestador

- Rol: orquestador. Planifico, reparto, reviso e integro; los ejecutores escriben casi todo el código.
- Equipo en la Herdr App (CLI `hc`, no `herdr`): **SOL = `t2n`** (Codex, GPT-6.2-Sol), **TERRA = `t2p`** (Codex, GPT-6.1 Terra). Ambos arrancados en la raíz del repo.
- Enviar tarea: `hc send <t> "<prompt>"`. Esperar: `hc wait <t>`. Leer: `hc read <t>`. Estado: `hc ls`.
- Worktrees dentro del repo, en `worktrees/<tarea>` (ignorado por git) para que el sandbox de Codex pueda escribir: `git worktree add worktrees/<tarea> -b tarea/<tarea>`.
- Cada prompt es autocontenido: objetivo, archivos permitidos/prohibidos, contrato, criterios, cómo probar (con bots). Con TERRA, ejemplos y estructura exacta.
- Cerrar tarea: revisar diff, `npm test`, `npm run validar`, bots con 3 y 8 jugadores, merge `--no-ff` a `main`, actualizar TAREAS.md.
- TERRA falla 2 veces → SOL con el contexto. SOL falla 2 veces → dividir o hacerlo yo.
- Al final de cada fase: PARAR y dar a Koldo resumen, pasos para la tele y los móviles, y decisiones pendientes.
