# AGENTS.md — convenciones de ¡PULSA!

Juego de fiesta para la tele (/host) con los móviles como mandos (/play). Lee **docs/ARQUITECTURA.md** antes de tocar nada: es el contrato entre módulos.

## Stack

- Node.js ≥ 20, Express 5, Socket.IO 4, `qrcode`. Módulos ES (`import`), sin TypeScript, sin bundler.
- Frontend en HTML/CSS/JS vanilla. Nada de frameworks.
- 100 % offline: **prohibido** cargar nada de internet (CDN, Google Fonts...). Fuentes, sonidos e imágenes van en el repo.
- Estado en memoria. Sin base de datos.
- **No añadas dependencias.** Si crees que hace falta una, para y explícalo en tu resumen.

## Estructura

```
server/   shared/   public/{host,play,comun}/   games/<id>/   data/<id>/   scripts/   test/   docs/
```

Detalle en docs/ARQUITECTURA.md §1.

## Estilo de código

- Código sencillo, funciones cortas, **comentarios en español** explicando el porqué.
- Textos de la interfaz en español, aptos para un niño de 10 años.
- Nombres de eventos, acciones, fases y modos de mando: **siempre** desde `shared/eventos.js`, nunca como texto suelto.
- Sin sobreingeniería: nada de capas, factorías ni configuración "por si acaso".
- El servidor manda: tiempos, orden de pulsación y puntos se calculan en el servidor con `t` (hora de llegada). El cliente nunca decide.
- CSS de un minijuego siempre bajo `.juego-<id>`.

## Cómo probar

```bash
npm install
npm test                                           # node:test (test/**/*.test.js y games/**/*.test.js)
npm run validar                                    # JSON de data/ y meta.json
npm run bots -- --jugadores 4 --juego <id>         # partida simulada, sale con 0 si va bien
npm start                                          # servidor real: abre /host en el navegador
```

Prueba siempre con 3 y con 8 bots. La lógica del `server.js` de un minijuego se prueba con node:test usando un ctx falso (hora y azar controlados).

## Qué NO tocar

- Solo los archivos que tu tarea lista como permitidos. Si necesitas tocar otro, para y dilo en tu resumen.
- `docs/ARQUITECTURA.md`, `shared/eventos.js`, `server/JuegoBase.js`, `AGENTS.md`, `CLAUDE.md`, `docs/TAREAS.md`: los cambia el orquestador, salvo que tu tarea lo permita expresamente.
- `package.json` / `package-lock.json`: no añadir dependencias.
- No hagas merge, rebase de `main` ni push. No toques otras ramas ni otros worktrees.

## Cómo trabajar una tarea

1. Trabajas en tu worktree `worktrees/<tarea>` (rama `tarea/<tarea>`), que te da el orquestador. Ejecuta todo desde ahí (`npm install` la primera vez).
2. Cumple los criterios de aceptación de la tarea. Si algo del contrato no encaja, no lo inventes: dilo.
3. Antes de cerrar: `npm test`, `npm run validar` y los bots que pida la tarea deben pasar.
4. Cierra con **commits en tu rama** (Conventional Commits en español, p. ej. `feat(semaforo): rondas y puntuación`) y responde con:
   - **Resumen** de cambios (archivos y qué hacen).
   - **Cómo probarlo** (comandos exactos y qué se debe ver).
   - **Pendiente / dudas** (lo que no hiciste y por qué).
