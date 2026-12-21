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

## Guías

- [Guía para la familia](docs/GUIA-FAMILIA.md): cómo empezar la noche, cómo
  se juega a cada juego y qué hacer si algo falla. Se puede leer en voz alta.
- [Prueba en casa](docs/PRUEBA-EN-CASA.md): lista de comprobación para la
  primera noche en el portátil real, con tablas para anotar resultados.

## Juegos

Apps de la plataforma (`apps/<id>/`):

| App | Id | De qué va |
|---|---|---|
| 🏆 KabiBuzzi | `buzzi` | Concurso de minijuegos cortos con marcador y podio. La última ronda vale puntos dobles |
| 🎱 Bingo | `bingo` | Cartón en el móvil y bombo en la tele; 30, 60 o 90 bolas |
| 🕵️ Quién es quién | `quien-es-quien` | Adivinar el personaje del rival con preguntas de sí o no; torneo rápido por parejas con 3-5 |
| 🎲 Parchís | `parchis` | Parchís clásico con partida guardada |
| ⚽ Penaltis | `penaltis` | Tandas de penaltis en 3D; liguilla con 3-5 |
| 🛤️ Huida por carriles | `carriles` | Carrera por tres carriles esquivando y cogiendo monedas, en 3D |
| 🏎️ Karts | `karts` | Tres vueltas con objetos, en 3D |
| 🏃 Carrera de obstáculos | `obstaculos` | Cuatro rondas con eliminados que vuelven como fantasmas, en 3D |
| 🎪 Barracas | `barracas` | Feria en 3D: dardos, camellos y tómbola |

Huida, Karts y Obstáculos comparten el motor de `apps/carreras/`. Las escenas
3D usan three.js incluido en el repo y se pueden bajar a 2D desde la tele.

Minijuegos de KabiBuzzi (`apps/buzzi/minijuegos/<id>/`), 24 en total:

- **Reflejos**: Semáforo, Machaca botón, Cazador, Simón dice, Patata caliente,
  Equilibrio, Caja fuerte.
- **Ver y oír**: ¿Qué es esto?, Zoom extremo, ¿Qué suena?, ¿Cuál es más?,
  Ordénalos, Tararea (micrófono).
- **Dibujo**: Dibuja y acierta, Garabato, Teléfono escacharrado.
- **Equipos**: Dibuja en equipo.
- **Risas**: El mentiroso, Se acerca más, Foto reto (cámara), Voces locas
  (micrófono).
- **Familia**: ¿Quién es más probable que…?, ¿Qué ha contestado…?
- **Eliminación**: Isla que se hunde.

La partida rápida sortea 10 de ellos sin repetir los de la última vez.

## Mandos

Cada perfil tiene su tipo de control, que se cambia en `config/jugadores.json`:

- **Normal**: botones en el móvil.
- **Sencillo**: botones grandes y pocos pasos; algunos juegos marcan solos.
- **Movimiento**: como el normal; en Equilibrio y Caja fuerte se inclina un
  poco el móvil. Los sensores piden HTTPS: sin él, el mando pone flechas.

## Para desarrollar

```bash
npm install
npm start                      # tele en /host, mando en /play (puerto 3000)
```

Cómo probar:

```bash
npm test                       # pruebas (node:test)
npm run validar                # contenido, manifests y meta.json
npm run bots -- --app buzzi --jugadores 3
npm run bots -- --app buzzi --minijuego semaforo --jugadores 2
npm run bots -- --app karts --jugadores 5
```

Los bots se prueban con 2, 3 y 5 jugadores. No hay un simulacro automático
de una noche completa: la comprobación con aparatos reales se hace a mano con
[docs/PRUEBA-EN-CASA.md](docs/PRUEBA-EN-CASA.md).

Para crear cosas nuevas: `npm run nueva-app` y `npm run nuevo-minijuego`
(ver [docs/NUEVO_MINIJUEGO.md](docs/NUEVO_MINIJUEGO.md) y
[docs/CONTENIDO.md](docs/CONTENIDO.md)).

Convenciones en [AGENTS.md](AGENTS.md) y contrato entre módulos en
[docs/ARQUITECTURA.md](docs/ARQUITECTURA.md). Las partidas y fotos se guardan
solo en el portátil, en la carpeta de datos (`BUZZI_DATOS`, en desarrollo
`saves/`).
