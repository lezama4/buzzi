# Crear un minijuego

Un minijuego vive en `games/<id>/`. Para generar uno jugable sin sobrescribir archivos existentes:

```sh
npm run nuevo-juego mi-juego -- --nombre "Mi juego"
```

| Archivo | Qué cambiar |
|---|---|
| `meta.json` | Nombre, instrucciones, duración y opciones del juego. |
| `server.js` | Reglas, estado, puntuación y final de la partida. |
| `server.test.js` | Pruebas de las reglas con el contexto falso. |
| `host.js`, `host.css` | Vista y demostración de la tele. |
| `player.js`, `player.css` | Vista opcional y estilos del mando. |

El servidor devuelve `mando` desde `getPlayerState`. Los modos estándar los pintan el shell y los
entienden los bots; consulta [Mando en ARQUITECTURA.md §3](ARQUITECTURA.md#3-eventos-de-socketio).
Si solo usas esos modos puedes borrar `player.js`.

## Ejemplo: Pulsa el último

Este servidor espera diez segundos y premia la última pulsación recibida antes del límite:

```js
import JuegoBase from '../../server/JuegoBase.js'
import { MANDO } from '../../shared/eventos.js'

export default class Juego extends JuegoBase {
  init() {
    this.fin = this.ctx.ahora() + 10000
    this.ultimo = null
  }

  // La hora de llegada la decide el servidor, no el móvil.
  onPlayerInput(jugadorId, input, t) {
    if (input?.tipo !== 'pulsar' || t >= this.fin) return
    this.ultimo = jugadorId
    this.ctx.actualizar()
  }

  tick(ahora) {
    if (ahora < this.fin) return
    if (this.ultimo !== null) this.ctx.sumarPuntos(this.ultimo, 100)
    this.ctx.terminar()
  }

  getHostState() {
    return { ultimo: this.ultimo, fin: this.fin }
  }

  getPlayerState() {
    return { mando: { modo: MANDO.PULSADOR, texto: '¡Pulsa el último!' } }
  }
}
```

## Comprobar

```sh
npm run validar
npm test
npm run bots -- --jugadores 4 --juego mi-juego
```
