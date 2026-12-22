# AGENTS.md — convenciones de KabiGames

Plataforma de juegos para la tele (/host) con móviles y tablets Android como mandos (/play). KabiBuzzi (concurso de minijuegos; id interno `buzzi`) es una de sus apps. Nombres visibles: **KabiGames** y **KabiBuzzi**; los ids internos no cambian. Se ejecuta en un portátil de casa, sin Internet; las versiones estables llegan por GitHub privado (docs/AMPLIACION_03.md). Lee **docs/ARQUITECTURA.md** antes de tocar nada: es el contrato entre módulos. Lo funcional está en docs/AMPLIACION_01.md y docs/AMPLIACION_02.md.

> Hasta que se integre el refactor R.1, el código sigue la estructura v1 (server/, shared/, public/, games/, data/: docs/ARQUITECTURA_v1.md).

## Stack

- Node.js ≥ 20, Express 5, Socket.IO 4, `qrcode`. Módulos ES, sin TypeScript, sin bundler. Frontend vanilla.
- 100 % offline en la LAN: **prohibido** cargar nada de internet (CDN, Google Fonts...). Fuentes, sonidos e imágenes van en el repo. Excepción explícita futura: renovación del certificado HTTPS.
- Estado en memoria; lo persistente (historial de contenido, estadísticas, partidas guardadas) en `saves/` con escritura atómica.
- **No añadas dependencias.** Si crees que hace falta una, para y explícalo en tu resumen.

## Estructura (v2)

```
config.json   config/jugadores.json   core/{servidor,presentador,entrada,compartido,cliente}/
apps/<id>/   apps/buzzi/minijuegos/<id>/   apps/buzzi/data/<id>/   saves/   scripts/   test/   docs/
```

## Reglas del proyecto

- **Perfiles fijos** (Atxitxe, Leire, Belén, Amets, Koldobika): el `jugadorId` es el id del perfil. Nada de escribir nombres para unirse.
- **2 a 5 jugadores** en todo juego principal (decisión de Koldo, 2026-12-19: siempre habrá mínimo 2), con **CPU** si hace falta. Prueba con 2, 3 y 5. Única excepción: **Karts, solo 2** (Koldo, 2026-12-22).
- **Contenido sin repeticiones**: nunca elijas contenido con `Math.random` sobre un JSON; usa `ctx.contenido.elegir` y marca con `ctx.contenido.mostrado`. Cuando se acaba lo nuevo, el núcleo vuelve a ofrecer lo más antiguo; ningún juego se bloquea ni juega menos por eso (Koldo, 2026-12-22).
- **Presentador**: no escribas frases en el juego; envía eventos con `ctx.presentador(tipo, {...})`.
- **Entrada abstracta**: el juego recibe acciones (§8 de ARQUITECTURA), nunca táctil ni sensores directamente. Todo juego se debe poder jugar con los 3 tipos de control (normal, sencillo, movimiento). No hay mandos físicos.
- **Contenido para un niño de 10 años**: toda pregunta o dato, sencillo. Temas favoritos: Harry Potter, Dragoi Bola y fútbol actual (este, más difícil).
- **Android + Chrome** únicamente. No añadas arreglos de iOS/Safari.
- **Batería**: mando ligero (sin 3D, salvo la vista propia de Karts y Huida a 15 fps, a prueba hasta medirla en casa; sin animaciones continuas, fondo oscuro), sensores solo durante el juego que los usa, movimiento ≤ 30 Hz y solo con cambios, Wake Lock solo jugando, vibración ≤ 40 ms y solo en momentos importantes.
- **Se juega sentado**: gestos pequeños de muñeca; nunca movimientos amplios.
- El servidor manda: tiempos, orden (`t` de llegada), física y puntos se calculan en el servidor. Tiempos con `performance.now()`, no `Date.now()`.
- **Sin Internet se juega igual**: nada de CDN ni llamadas externas en tiempo de juego; las llamadas a IA (NaN) solo desde el backend, asíncronas, con timeout y respaldo local.
- **Nunca se interrumpe una partida**: nada de recargas ni reinicios dentro de una partida; el estado que deba sobrevivir se guarda en los puntos seguros (checkpoint de sesión).
- **Datos persistentes** solo en el directorio de datos (env `BUZZI_DATOS`, en desarrollo `saves/`), con escritura atómica y campo `formato`.
- **Seguridad**: no confíes en el cliente; valida tamaño y forma de cada mensaje. Ningún secreto en el repo, en logs, en el navegador ni en Socket.IO (van en `.env`). Las fotos de la familia nunca salen del portátil.
- Nadie pasa más de 30 s sin poder hacer nada.
- **Ayuda del perfil `asistido`** (`apps/buzzi/ventaja.js`): todo minijuego de pulsar mucho o de hacer algo rápido se la da. **Es secreta**: no se escribe en la tele, en los móviles ni en las guías, no sale del servidor y se da dentro del juego (más margen, más tiempo), nunca con puntos que no cuadren con lo que se ve.
- **Música de fondo** (`core/cliente/host/musica.js`): un minijuego de escuchar, contar por dentro, callar o usar el micrófono se añade a `SIN_MUSICA`.

## Estilo de código

- Código sencillo, funciones cortas, una sentencia por línea, **comentarios en español** explicando el porqué. Se rechaza código compactado.
- Textos de la interfaz en español, aptos para un niño de 10 años. Humor blanco.
- Nombres de eventos, acciones, fases y modos de mando siempre desde `core/compartido/eventos.js` (v1: `shared/eventos.js`).
- Sin sobreingeniería. CSS de una app bajo `.app-<id>`, de un minijuego bajo `.juego-<id>`.

## Cómo probar

```bash
npm install
npm test                                              # node:test
npm run validar                                       # JSON de contenido, manifests y meta.json
npm run bots -- --app <id> [--minijuego <id>] --jugadores 3   # (v1: --juego <id>)
npm start                                             # abre /host en el navegador; /play en el móvil
```

Pruebas en navegador: tele a 1920x1080 y móvil Android a 412x915 (Chromium).

## Qué NO tocar

- Solo los archivos que tu tarea lista como permitidos. Si necesitas otro, para y dilo.
- `docs/ARQUITECTURA.md`, `core/compartido/eventos.js`, `core/compartido/JuegoBase.js`, `AGENTS.md`, `CLAUDE.md`, `docs/TAREAS.md`, `docs/AMPLIACION_*.md`: los cambia el orquestador salvo permiso expreso de la tarea.
- `package.json` / `package-lock.json`: no añadir dependencias.
- No hagas merge, rebase de `main`, push ni publicaciones (`npm run publicar` es del orquestador). Nunca toques el portátil de producción. No toques otras ramas ni worktrees. No crees documentos de seguimiento propios (el tablero es docs/TAREAS.md y lo lleva el orquestador).

## Cómo trabajar una tarea

1. Trabaja en el worktree `worktrees/<tarea>` (rama `tarea/<tarea>`) que te da el orquestador. `cd` ahí y `npm install` la primera vez.
2. Cumple los criterios de aceptación. Si algo del contrato no encaja, no lo inventes: dilo.
3. Antes de cerrar: `npm test`, `npm run validar` y los bots que pida la tarea (por defecto 2, 3 y 5 jugadores) en verde.
4. **No hagas commit**: tu sandbox tiene `.git` en solo lectura. Deja los cambios sin confirmar en tu worktree y responde con **Resumen**, **Cómo probarlo**, **Pendiente / dudas** y el **mensaje de commit** propuesto (Conventional Commits en español). El orquestador revisa y confirma.
