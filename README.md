# KabiGames

Juegos en familia para la tele. La tele muestra el juego y cada móvil o tablet
Android hace de mando. Funciona sin Internet, dentro de la red de casa.

## Para jugar (portátil de casa)

1. Abre **KabiGames** desde el escritorio. Se abre Chrome a pantalla completa
   con la pantalla de la tele.
2. En cada móvil, escanea el código QR de la tele con la cámara o abre la
   dirección que aparece, y elige tu perfil.
3. El primero que entra hace de anfitrión: elige el juego y los jugadores.
4. Para terminar, cierra Chrome.

Hacen falta al menos 2 jugadores. Si falta gente, la CPU rellena huecos.

La instalación en el portátil Windows está en [instalador/LEEME.md](instalador/LEEME.md).

## Juegos

- **KabiBuzzi**: concurso de minijuegos cortos con marcador y podio. La última
  ronda vale puntos dobles.
- **Bingo**: cartón en el móvil, bombo en la tele; se puede marcar solo.
- Otros juegos de la plataforma están en `apps/`; algunos siguen en desarrollo.

## Mandos

Cada perfil tiene su tipo de control, que se cambia en `config/jugadores.json`:

- **Normal**: botones en el móvil.
- **Sencillo**: botones grandes y pocos pasos; algunos juegos marcan solos.
- **Movimiento**: pequeños gestos de muñeca. Se juega sentado.

## Para desarrollar

```bash
npm install
npm start                      # tele en /host, mando en /play
npm test                       # pruebas
npm run validar                # contenido, manifests y meta.json
npm run bots -- --app buzzi --jugadores 3
```

Convenciones en [AGENTS.md](AGENTS.md) y contrato entre módulos en
[docs/ARQUITECTURA.md](docs/ARQUITECTURA.md). Las partidas y fotos se guardan
solo en el portátil, en la carpeta de datos (`BUZZI_DATOS`, en desarrollo
`saves/`).
