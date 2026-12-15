# Arquitectura de ¡PULSA!

Contrato entre módulos. Si una tarea necesita cambiar algo de aquí, **lo cambia el orquestador** (o la tarea lo dice explícitamente) y se actualiza este documento en el mismo commit.

## 1. Piezas

```
config.json              nombre del juego, puerto por defecto
server/index.js          Express + Socket.IO, 0.0.0.0, imprime URLs /host y /play con la IP LAN
server/red.js            detecta IPs LAN (ignora docker*, br-*, veth*, virbr*, tun*, tap*, wg*, tailscale*, vEthernet/WSL)
server/salas.js          salas (código de 4 letras), jugadores, reconexión, anfitrión
server/partida.js        máquina de fases (§6), crea el ctx (§5), puntos, ronda final x2
server/registro.js       escanea games/*/ al arrancar: carpeta con meta.json + server.js = minijuego disponible
server/JuegoBase.js      clase base de los minijuegos (contrato)
shared/eventos.js        nombres de eventos, acciones, fases y modos de mando (contrato en código)
public/host/             shell de la tele (plató, atriles, presentador, cortinillas, cuenta atrás, sonidos)
public/play/             shell del mando (unirse, modos estándar del mando, Wake Lock, vibración)
public/comun/            fuente local, SVG del presentador, utilidades compartidas
games/<id>/              un minijuego (§7)
data/<id>/*.json         contenido de cada minijuego (§8)
scripts/                 bots.js, validar.js, nuevo-juego.js
test/                    node:test
```

Rutas HTTP: `/host`, `/play?sala=XXXX`, `/shared/*`, `/comun/*`, `/games/<id>/{host.js,host.css,player.js,player.css,meta.json}`, `GET /api/juegos` (lista de meta.json disponibles), `GET /qr.svg?texto=...` (QR generado con `qrcode`, offline). El cliente de Socket.IO se sirve en `/socket.io/socket.io.js` (lo pone Socket.IO, sin CDN).

Módulos ES (`"type": "module"`) en servidor y navegador. Sin bundler.

## 2. Reglas de oro

- El servidor es la **única fuente de verdad**: tiempos, orden de pulsación (hora de llegada `t`) y puntos se calculan en el servidor. El cliente solo pinta y envía inputs.
- El servidor envía **instantáneas completas** (no diferencias). Reconectar = volver a recibir la instantánea.
- Única excepción a la instantánea: los trazos de dibujo (`dibujo:trazos`, fase 3) y los efectos puntuales (`host:evento`, `jugador:evento`).
- Nadie pasa más de 30 s sin poder hacer nada: si un juego deja a alguien esperando, que tenga algo que mirar o hacer (votar, sabotear, animar).

## 3. Eventos de Socket.IO

Nombres exactos en `shared/eventos.js` (`EV`). Todos los que tienen respuesta usan el *ack* de Socket.IO.

| Evento | Dirección | Datos | Respuesta (ack) |
|---|---|---|---|
| `host:crear-sala` | tele → srv | `{ sala? }` (si la tele se recarga, recupera su sala; si no existe, crea otra) | `{ ok, sala, urls: { host, play }, ips: [..], ipElegida }` |
| `host:elegir-ip` | tele → srv | `{ ip }` | `{ ok, urls }` |
| `host:accion` | tele → srv | `{ accion, datos? }` | – |
| `jugador:unirse` | mando → srv | `{ sala, jugadorId?, nombre, avatar, nivel }` | `{ ok, jugadorId }` o `{ ok:false, error }` |
| `jugador:entendido` | mando → srv | `{}` | – |
| `jugador:input` | mando → srv | `Input` (§4) | – |
| `anfitrion:accion` | mando → srv | `{ accion, datos? }` | – (se ignora si no es el anfitrión) |
| `dibujo:trazos` | mando → srv → tele | `{ trazos }` | – (fase 3) |
| `host:estado` | srv → tele | `EstadoHost` | – |
| `host:evento` | srv → tele | `{ tipo, datos }` | – |
| `jugador:estado` | srv → mando | `EstadoJugador` | – |
| `jugador:evento` | srv → mando | `{ tipo, datos }` | – |

Acciones (`ACCION`): `empezar` (`{ modo:'rapida' }` o `{ modo:'manual', juegos:[ids] }`), `siguiente`, `saltar`, `ronda-prueba`, `repetir-explicacion`, `terminar`. Teclado de la tele: espacio = `siguiente`.

Errores de `jugador:unirse`: `'sala-no-existe'`, `'nombre-repetido'`, `'sala-llena'` (máx. 8), `'partida-empezada'` (solo jugadores nuevos; un `jugadorId` conocido siempre puede volver).

### EstadoHost

```js
{
  sala: 'ABCD',
  urls: { host, play },           // play incluye ?sala=ABCD
  ips: ['192.168.1.20'], ipElegida: '192.168.1.20',
  nombreJuego: '¡PULSA!',
  fase: 'sala'|'cortinilla'|'explicacion'|'jugando'|'marcador'|'podio',
  jugadores: [Jugador],           // ordenados por orden de llegada
  anfitrionId: 'uuid' | null,
  juego: null | {
    id, meta,                     // meta.json completo
    numero, total,                // 2 de 5
    rondaFinal: false,            // puntos dobles
    prueba: false,                // ronda de prueba (no puntúa)
    yaJugado: false,              // explicación corta
    entendidos: ['uuid', ...],    // durante 'explicacion'
    estado: {}                    // getHostState() del minijuego (solo en 'jugando')
  },
  marcador: [{ jugadorId, puntos, puntosAntes }]   // en 'marcador' y 'podio'
}
```

### Jugador

```js
{ id: 'uuid', nombre: 'Ane', avatar: '🦊', nivel: 'nino'|'adulto', color: '#hex',
  puntos: 0, conectado: true, equipo: null, fantasma: false }
```

### EstadoJugador

```js
{
  yo: Jugador,
  esAnfitrion: true,
  fase,                         // igual que en la tele
  juego: null | { id, nombre, numero, total, prueba },
  mando: Mando,                 // qué pinta el mando AHORA (siempre presente)
  estado: {}                    // getPlayerState(id) del minijuego, sin el campo mando (solo en 'jugando')
}
```

### Mando (modos estándar)

El shell de `/play` sabe pintar todos los modos y **los bots saben jugarlos**. Un minijuego solo necesita lógica propia en `player.js` si quiere algo que estos modos no cubren.

```js
{ modo: 'espera',    texto?: '¡Espera!' }
{ modo: 'pulsador',  texto?: '¡PULSA!' }                       // input { tipo:'pulsar' }
{ modo: 'colores',   texto?, etiquetas?: ['A','B','C','D'], deshabilitados?: [2] }   // input { tipo:'color', valor:0..3 }
{ modo: 'escribir',  texto, maxLength: 60, sugerencias?: ['...'] }                 // input { tipo:'texto', valor }
{ modo: 'votar',     texto, opciones: [{ valor, etiqueta, avatar? }] }             // input { tipo:'voto', valor }
{ modo: 'dibujar',   texto, segundos }                                             // fase 3: trazos por dibujo:trazos
{ modo: 'bloqueado', texto?: 'Bloqueado' }
{ modo: 'fantasma',  texto?, sabotajes?: [{ valor, etiqueta }] }                   // fase 5, input { tipo:'sabotaje', valor }
{ modo: 'entendido', texto: frase_mando, icono }                                   // lo pone la partida, no el juego
```

Campos comunes opcionales: `titulo` (texto grande arriba), `hecho: true` (ya respondió: mostrar "¡Hecho!" y no dejar repetir).

## 4. Input

```js
{ tipo: 'pulsar' }
{ tipo: 'color', valor: 0 }          // 0 azul, 1 naranja, 2 verde, 3 amarillo
{ tipo: 'texto', valor: 'string' }   // el servidor recorta a maxLength
{ tipo: 'voto', valor: any }         // uno de opciones[].valor
{ tipo: 'sabotaje', valor: any }
```

La partida añade la hora de llegada: `juego.onPlayerInput(jugadorId, input, t)`. El minijuego **valida** el input (tipo esperado en su fase, jugador vivo, no repetido) y lo ignora si no vale.

## 5. ctx: lo que la partida da a cada minijuego

```js
ctx.id                       // id del minijuego
ctx.meta                     // su meta.json
ctx.opciones                 // { prueba, rondaFinal, modo: 'normal'|'equipos'|'eliminacion' }
ctx.jugadores()              // [Jugador] conectados o no (copia)
ctx.contenido(nombre)        // lee data/<id>/<nombre>.json (cacheado)
ctx.sumarPuntos(jugadorId, puntos, motivo?)   // aplica x2 en ronda final y 0 en prueba
ctx.ahora()                  // hora del servidor en ms (en tests se falsea)
ctx.aleatorio()              // número en [0,1) (en tests se fija)
ctx.actualizar()             // pide reenviar estados a tele y mandos (llámalo tras cada cambio)
ctx.eventoHost(tipo, datos)  // efecto puntual en la tele: 'sonido', 'presentador', 'confeti'...
ctx.eventoJugador(jugadorId, tipo, datos)     // efecto puntual en un mando: 'vibrar', ...
ctx.terminar()               // el minijuego ha acabado -> la partida pasa al marcador
```

Tests: `crearCtxFalso({ jugadores, opciones, contenido, ahora, aleatorio })` de `test/ayudas/ctx-falso.js` devuelve `{ ctx, registro }`; `registro` guarda `puntos` (lista de `{ jugadorId, puntos, motivo }`), `eventosHost`, `eventosJugador`, `actualizaciones` y `terminado`. La hora se controla pasando `ahora`.

Si un minijuego lanza una excepción en cualquier método, la partida lo registra y cierra la ronda (al marcador, o a la explicación si era de prueba): un juego roto nunca tumba el servidor.

Se ampliará (lo añade SOL en su fase y lo documenta aquí): fase 3 `ctx.guardarDibujo()`, fase 4 equipos, fase 5 `ctx.eliminar(jugadorId)`.

Tipos de `eventoHost` comunes: `sonido` `{ nombre: 'pulsar'|'acierto'|'fallo'|'tic'|'eliminacion'|'fanfarria' }`, `presentador` `{ animacion: 'entrar'|'hablar'|'celebrar'|'burlarse', texto? }`, `confeti` `{}`, `atril` `{ jugadorId, efecto: 'iluminar'|'saltar'|'apagar' }`.

## 6. Partida (fases)

```
sala --empezar--> [por cada juego]
   cortinilla (nombre + fanfarria, ~2 s, o siguiente)
   -> explicacion   (bocadillo + voz + demo en la tele; mando 'entendido')
        sale cuando todos los conectados pulsan "¡Entendido!" o el anfitrión hace 'saltar'
        'ronda-prueba' -> jugando con opciones.prueba = true -> vuelve a explicacion
        si yaJugado: solo cortinilla + una frase (el anfitrión puede 'repetir-explicacion')
   -> jugando       (el minijuego manda; acaba con ctx.terminar() o 'saltar')
   -> marcador      (barras animadas; 'siguiente')
-> podio (tras el último juego o 'terminar')
```

- El último juego de la partida es la **ronda final**: `opciones.rondaFinal = true` y `sumarPuntos` duplica.
- **Partida rápida**: secuencia recomendada fija en `config.json` (`partidaRapida: [ids]`), filtrada por los juegos disponibles y por `jugadores_min/max`.
- Anfitrión: el primer jugador que se une. Si se desconecta, pasa al siguiente conectado; si vuelve, no lo recupera (sin peleas).
- Reconexión: el mando guarda `jugadorId` y `sala` en `localStorage` (`pulsa:jugadorId`, `pulsa:sala`). Al volver conserva nombre, avatar y puntos. Un jugador desconectado sigue en la partida; los juegos no le esperan.

## 7. Un minijuego: games/<id>/

`<id>`: minúsculas, números y guiones (`semaforo`, `que-es-esto`).

| Archivo | Qué es |
|---|---|
| `meta.json` | ficha (abajo) |
| `server.js` | `export default class extends JuegoBase` (ver `server/JuegoBase.js`) |
| `host.js` | vista de la tele (módulo ES, abajo) |
| `host.css` | estilos de la tele, todos bajo `.juego-<id>` |
| `player.js` | vista del mando (opcional si solo usa modos estándar) |
| `player.css` | estilos del mando, bajo `.juego-<id>` |

El registro solo carga carpetas con `meta.json` **y** `server.js`; las que solo tienen `meta.json` son minijuegos planificados y se ignoran (con aviso en consola).

### meta.json

```json
{
  "id": "semaforo",
  "nombre": "Semáforo",
  "tipo": "reflejos",
  "jugadores_min": 2,
  "jugadores_max": 8,
  "duracion_aprox": 90,
  "admite_equipos": false,
  "admite_eliminacion": false,
  "icono": "🚦",
  "frase_mando": "Pulsa el botón rojo cuando el semáforo se ponga VERDE.",
  "explicacion": ["frase 1", "frase 2", "frase 3"],
  "explicacion_corta": "¡Otra vez el semáforo! Verde = pulsar.",
  "consejo_nino": "No te precipites: espera a ver el verde.",
  "demo": { "segundos": 8 }
}
```

`tipo`: `reflejos | ver-oir | risas | familia | dibujo | equipos | eliminacion`. `duracion_aprox` en segundos. `icono` y `explicacion_corta` amplían la ficha original (icono para el mando; frase única cuando el juego ya se jugó). `explicacion`: 2 o 3 frases.

### host.js y player.js

```js
// host.js
export function montar(contenedor, api) {
  // contenedor: <div class="juego-<id>"> ya vacío
  // api: { enviarAccion(accion, datos), sonido(nombre), presentador(animacion, texto), cuentaAtras(el, segundos), atriles }
  return {
    actualizar(estado) {},   // estado = EstadoHost.juego.estado
    evento(tipo, datos) {},  // host:evento que el shell no ha consumido
    desmontar() {},
  }
}
// Demo animada (5-10 s) con jugadores ficticios, durante la explicación. Sin servidor.
export function demo(contenedor, api) { return { desmontar() {} } }

// player.js (opcional)
export function montar(contenedor, api) {
  // api: { enviar(input), mando(objetoMando) /* pinta un modo estándar */, vibrar(ms) }
  return { actualizar(estadoJugador) {}, desmontar() {} }
}
```

Si un minijuego no tiene `player.js`, el shell pinta `estadoJugador.mando` con los modos estándar.

## 8. Formatos de /data

`npm run validar` comprueba todos. Todos son arrays JSON. `nivel` de contenido: `facil` (para nivel niño) o `normal`.

```js
// data/que-es-esto/elementos.json  (20: 10 facil + 10 normal)
[{ "id": "jirafa", "nivel": "facil", "emoji": "🦒", "respuesta": "Jirafa",
   "opciones": ["Jirafa", "Caballo", "Camello", "Ciervo"] }]          // 4 opciones, sin repetir, incluye la respuesta
   // en vez de "emoji" puede llevar "svg": "nombre.svg" (servido desde data/que-es-esto/svg/)

// data/quien-es-mas-probable/frases.json  (25)
[{ "texto": "...se quede dormido en el sofá viendo una película?" }]

// data/el-mentiroso/preguntas.json  (20)
[{ "pregunta": "¿Cuántos corazones tiene un pulpo?", "respuesta": "Tres",
   "sugerencias_nino": ["Cinco", "Uno muy grande", "Ninguno"], "fuente": "url o referencia" }]

// data/telefono-escacharrado/frases.json  (20)
[{ "texto": "Un pingüino haciendo surf en una sopa" }]

// data/pictionary-equipos/palabras.json  (60: 30 facil + 30 normal)
[{ "palabra": "Perro", "nivel": "facil" }]
```

Reglas comunes: textos no vacíos, sin duplicados (misma clave principal), aptos para un niño de 10 años.

## 9. Bots

`npm run bots -- --jugadores 4 --juego semaforo [--url http://localhost:3000] [--rondas-prueba] [--semilla 42]`

- Sin `--url`, arrancan el servidor en un puerto libre dentro del mismo proceso.
- Hacen de tele (crean la sala) y de N mandos. El primero es el anfitrión y manda `empezar` con `{ modo:'manual', juegos:[<id>] }` (o `rapida` si `--juego rapida`).
- Pulsan "¡Entendido!" y responden al azar según `mando.modo` (pulsar con retardo aleatorio, color 0..3, texto aleatorio, votar una opción, dibujar trazos al azar), respetando `hecho` y `deshabilitados`. En `marcador` el anfitrión manda `siguiente`.
- Terminan al llegar al `podio`: imprimen la clasificación y salen con código 0. Salen con 1 si hay error, si un estado no cumple el contrato (p. ej. falta `mando`) o si pasan 30 s sin cambio de estado.
- `--jugadores` entre 1 y 8. `--ninos N`: los N últimos bots tienen nivel `nino` (por defecto 1).

## 10. Previsto para el backlog

- Minijuego nuevo = carpeta nueva + `npm run nuevo-juego <id>`; la partida no cambia.
- Modos de mando estándar cubren reflejos, votos, texto y dibujo; casos raros (Tira y afloja, Machaca botón) usan `pulsador` con muchos inputs, ya soportado.
- Fotos subidas (¿Quién es el bebé?) necesitarán una ruta de subida: se añadirá cuando toque, no ahora.
