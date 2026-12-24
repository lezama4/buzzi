# Arquitectura de "Juegos en Casa"

Contrato entre módulos (v2: integra AMPLIACION_01 v3 y AMPLIACION_02). Si una tarea necesita cambiar algo de aquí, **lo cambia el orquestador** (o la tarea lo dice explícitamente) y se actualiza este documento en el mismo commit. Las marcas **[Fn]** dicen en qué fase se construye cada pieza; lo que no lleva marca ya existe.

## 0. Qué es

**Infraestructura (D+):** el servidor corre en el portátil de la casa donde se juega (tele por HDMI), se desarrolla en el PC de Desarrollo y las versiones estables llegan por GitHub privado. Contrato completo en **docs/AMPLIACION_03.md**; aquí solo lo que toca al código.

Plataforma de juegos para la tele con los móviles Android (Chrome) como mandos. Los jugadores eligen su **perfil fijo** una vez y juegan varios juegos seguidos desde un **menú**. BUZZI (el concurso de minijuegos) es una app más del menú, junto a BINGO, QUIÉN ES QUIÉN, PENALTIS, PARCHÍS y las carreras y Barracas de AMPLIACION_02. Detalle funcional: docs/AMPLIACION_01.md y docs/AMPLIACION_02.md.

## 1. Piezas

```
config.json                 { plataforma: "Juegos en Casa", puerto, https: {...} }
config/jugadores.json       5 perfiles fijos (§4)                                    [F2]
core/servidor/              index.js (Express + Socket.IO), red.js, sala.js, sesion.js (§6),
                            registro.js (apps), perfiles.js, cpu.js, ctx.js (§5)
core/servidor/contenido/    servicio de contenido sin repeticiones + historial (§9)   [F2]
core/presentador/           motor (cola, prioridad, ritmo, reparto) + frases/*.json (§10) [F2]
core/entrada/               capa de entrada: acciones abstractas por tipo de control (§8) [F2 contrato, F9 resto]
core/compartido/eventos.js  nombres de eventos, acciones, fases, modos de mando (contrato en código)
core/compartido/JuegoBase.js clase base de apps y minijuegos
core/cliente/host/          shell de la tele: plató, menú, atriles, presentador, cortinillas, explicación, marcador, sonidos
core/cliente/play/          shell del mando: tarjetas de perfil, componentes del mando, Wake Lock, vibración
core/cliente/comun/         estilo.css, fuentes, presentador.svg, utilidades
apps/<id>/                  una app del menú (§7)
apps/buzzi/minijuegos/<id>/ minijuegos de BUZZI (§7.3)
apps/buzzi/data/<id>/       contenido de cada minijuego
saves/                      datos persistentes en desarrollo (ignorado). En el portátil: datos/ fuera del código (env BUZZI_DATOS) [D1]
supervisor/                 supervisor + actualizador del portátil (AMPLIACION_03 §B4) [D3]
release.json                solo en la rama estable: versión, commit, protocolo, formatoDatos, checksums [D2]
scripts/                    bots.js, validar.js, nueva-app.js, nuevo-minijuego.js, generar-contenido.js [F7], aprobar-contenido.js [F7]
test/                       node:test (ayudas/ctx-falso.js)
```

Rutas HTTP: `/host`, `/play?sala=XXXX`, `/core/compartido/*`, `/core/cliente/*`, `/apps/<id>/{host.js,host.css,player.js,player.css,manifest.json}`, `/apps/buzzi/minijuegos/<id>/{host.js,host.css,player.js,player.css,meta.json}`, `GET /api/apps`, `GET /qr.svg?texto=`, `GET /salud` (`{ ok }`), `GET /version` (`{ version, protocolo }`), `/admin` (solo localhost o PIN) [D1]. HTTPS con dominio propio (§11). Módulos ES, sin bundler. Dependencias nuevas solo justificadas (Three.js en F10).

## 2. Reglas de oro

- El servidor es la **única fuente de verdad** (tiempos, orden con `t` de llegada, física, puntos). El cliente pinta y envía acciones.
- **Instantáneas completas** servidor→cliente. Excepciones: trazos de dibujo, efectos puntuales (`*:evento`) y, en tiempo real (carreras), estados a tick fijo que la tele interpola.
- **1 a 5 jugadores** en todos los juegos principales, con **CPU** cuando haga falta.
- **Contenido sin repeticiones** entre partidas y días: ningún juego elige contenido por su cuenta; usa `ctx.contenido` (§9).
- **Presentador**: los juegos no escriben frases, envían **eventos** a `ctx.presentador` (§10).
- **Entrada abstracta**: los juegos reciben acciones (§8), nunca táctil, sensores ni mando directamente. Todo juego se juega con los 3 tipos de control (normal, sencillo, movimiento). **No hay mandos físicos.**
- **Android + Chrome** únicamente. Nada específico de iOS/Safari.
- **Batería**: mando ligero (sin 3D ni animaciones continuas), sensores solo durante juegos que los usan, movimiento ≤ 30 Hz y solo con cambios, Wake Lock solo jugando, vibración en pulsos cortos.
- **Se juega sentado**: gestos pequeños de muñeca, nunca amplios.
- Nadie pasa más de 30 s sin poder hacer nada (los que esperan miran y lanzan reacciones).
- **Sin Internet se juega igual**: nada en tiempo de juego depende de Internet, GitHub, Cloudflare ni NaN. Todo recurso va en el repo.
- **Nunca se reinicia ni actualiza durante una partida**: el servidor informa al supervisor de si está en punto seguro (menú, resultados, descanso) y guarda el checkpoint de sesión (AMPLIACION_03 §B6) en esos puntos.
- **Tiempos con reloj monotónico** (`performance.now()`), no `Date.now()`, para `t` y temporizadores (§B9).
- **Seguridad LAN** (§B8): tele solo desde localhost (o `tokenTele`), mandos con `tokenDispositivo` emitido por el servidor, validación y límites de cada mensaje.
- Un juego que lanza una excepción nunca tumba el servidor: la sesión lo registra y vuelve a resultados/menú.

## 3. Eventos de Socket.IO

Nombres exactos en `core/compartido/eventos.js` (`EV`). Con respuesta = *ack*.

| Evento | Dirección | Datos | Respuesta |
|---|---|---|---|
| `host:crear-sala` | tele → srv | `{ sala? }` (recupera su sala al recargar) | `{ ok, sala, urls, ips, ipElegida }` |
| `host:elegir-ip` | tele → srv | `{ ip }` | `{ ok, urls }` |
| `host:accion` | tele → srv | `{ accion, datos? }` (teclado; mismas acciones que el anfitrión, más `narrando { activo }` mientras lee la explicación en voz alta). `opciones-app { minijuego, veces }` (1 a 5) guarda cuántas partidas seguidas se juegan de un minijuego | – |
| `jugador:perfiles` | mando → srv | `{ sala }` | `{ ok, perfiles: [TarjetaPerfil] }` [F2] |
| `jugador:unirse` | mando → srv | `{ sala, perfilId, dispositivoId }` [F2] | `{ ok }` o `{ ok:false, error: 'sala-no-existe'|'perfil-ocupado' }` |
| `jugador:foto` | mando → srv | `{ datos }` (JPEG base64, ≤ 256 px, ≤ 60 KB) [F2] | `{ ok }` |
| `jugador:mi-foto` | mando → srv | — (cada mando solo recibe la foto de su propio perfil) | `{ ok, datos? }` |
| `jugador:salir` | mando → srv | `{}` ("cambiar de jugador") [F2] | – |
| `jugador:entendido` | mando → srv | `{}` | – |
| `jugador:input` | mando → srv | `Accion` (§8) | – |
| `jugador:reaccion` | mando → srv | `{ emoji }` (sale en la tele; limitado a 1 cada 2 s) [F2] | – |
| `jugador:bateria` | mando → srv | `{ nivel, cargando }` (Battery API, si existe) [F9] | – |
| `anfitrion:accion` | mando → srv | `{ accion, datos? }` (solo el anfitrión) | – |
| `dibujo:trazos` | mando → srv | `{ ronda, seq, trazos: [{ id, puntos: [{ x, y }] }] }` [F4] | – |
| `host:estado` / `host:evento` | srv → tele | `EstadoHost` / `{ tipo, datos }` | – |
| `jugador:estado` / `jugador:evento` | srv → mando | `EstadoJugador` / `{ tipo, datos }` | – |
| `familia:lista` / `guardar` / `editar` / `borrar` | tele o anfitrión → srv | ver `core/compartido/eventos.js` (solo en sala, menú o preparar) | `{ ok, … }` |
| `familia:foto` | tele o mando unido → srv | `{ id }` (solo ids que la partida en curso le enseña: `juego.fotosFamilia(jugadorId)`) | `{ ok, datos? }` |

Fotos de familia [H22]: solo en `<BUZZI_DATOS>/familia/` (JPEG ≤ 256 px, máx. 40, `indice.json` con `formato`); nunca en git, logs ni checkpoint. Página `/familia` y `/api/familia*` solo desde el propio portátil (loopback + Host local; escrituras con cabecera `X-KabiGames-Familia`). Las apps las ven como colecciones dinámicas (`ctx.contenido.todos`). Desde el móvil el anfitrión solo sube (`MOVIL_GESTIONA_FAMILIA = false` en index.js, provisional); listar, editar y borrar, en la tele o /familia.

Red [H25]: Socket.IO exige `Host` local o una IP del portátil (contra DNS rebinding); 3 conexiones por IP y 10 en total desde la LAN; 5 códigos de sala erróneos en 10 s frenan esa IP 30 s; las reservas de perfil de quien nunca jugó caducan a los 10 min (el resto, 7 días).

Acciones del anfitrión (`ACCION`): navegación de menú (`menu-mover {dx,dy}`, `menu-ok`, `volver-menu` (con confirmación en el mando)), `elegir-jugadores {perfiles, cpu: [{dificultad}]}`, `opciones-app {…}`, `siguiente`, `saltar`, `ronda-prueba`, `repetir-explicacion`, `terminar`, `liberar-perfil {perfilId}`, `charla {nivel: 'callado'|'normal'|'pesado'}`, `perfil-historial {id}`, `reiniciar-historial {appId|'todo'}`. Teclado de la tele: flechas + Enter (menú), espacio = siguiente, Esc = volver al menú (confirmación).

## 4. Perfiles y jugadores [F2]

`config/jugadores.json` (editable a mano):

```json
[{ "id": "leire", "nombre": "Leire", "apodo": null, "avatar": "🦊", "color": "#e53935",
   "nivel": "adulto", "control": "normal", "asistido": false,
   "movimiento": { "sensibilidad": 1, "invertirX": false, "invertirY": false, "zonaMuerta": 0.08 } }]
```

Ids fijos: `atxitxe`, `leire`, `belen`, `amets`, `koldobika`. Perfiles iniciales: `amets` nivel `nino`; `atxitxe` (el mayor, no maneja bien el móvil) `adulto` con `control: "sencillo"`; `leire`, `belen`, `koldobika` `adulto` con `control: "normal"`. Todo configurable en `config/jugadores.json` y desde los ajustes del perfil.

**Foto de avatar** [F2]: al entrar en la sesión el mando ofrece "Hazte una foto" con `<input type="file" accept="image/*" capture="user">` (usa la cámara de Android y funciona sin HTTPS). El móvil la reduce a 256 px (JPEG) y la envía con `jugador:foto { datos }`; el servidor la guarda en memoria y en `saves/fotos/<perfilId>.jpg` (no va a git). La tele la pinta deformada (caricatura: ojos/boca agrandados, estirados, ondas) con canvas 2D; nunca se envía fuera de la LAN. Sin foto, emoji provisional.

`control`: `normal | sencillo | movimiento`. Récords y estadísticas (victorias, rachas, cantes falsos…) en `saves/perfiles.json` (no en config).

**Jugador** en una sesión = perfil conectado (o CPU):

```js
{ id: 'leire', nombre, apodo, avatar, color, nivel, control, asistido,
  conectado: true, cpu: false, dificultad: null,   // CPU: id 'cpu-1'.., avatar 🤖, dificultad 'facil'|'normal'|'dificil'
  puntos: 0 }                                       // puntos dentro del juego actual
```

- El `jugadorId` **es el id del perfil**: reconexión trivial. El móvil guarda `perfilId` y `dispositivoId` en localStorage y ofrece "¿Eres Leire? → Entrar".
- Un perfil solo puede estar en un dispositivo; las tarjetas ocupadas salen en gris. El anfitrión puede `liberar-perfil`.
- Anfitrión: el primero que entra; si se desconecta, pasa al siguiente conectado.

## 5. ctx: lo que el núcleo da a cada app y minijuego

```js
ctx.id, ctx.meta                 // id y manifest/meta
ctx.memoria                      // Map privado por app y sesión (clave → Set de textos o números); va en el checkpoint. P. ej., cartones de Bingo ya repartidos, minijuegos de KabiBuzzi ya explicados
ctx.opciones                     // { prueba, rondaFinal, modo, numJugadores, ...opciones elegidas por el anfitrión }
ctx.jugadores()                  // [Jugador] que juegan (copia), incluidas CPU
ctx.sumarPuntos(id, puntos, motivo?)   // x2 en ronda final, 0 en prueba
ctx.ahora(), ctx.aleatorio()     // hora del servidor y azar (sembrado; falseables en tests)
ctx.actualizar()                 // reenviar instantáneas
ctx.eventoHost(tipo, datos), ctx.eventoJugador(id, tipo, datos)
ctx.terminar(resultados?)        // fin; resultados = [{ jugadorId, puesto, puntos }] para la Copa de la noche
ctx.contenido.elegir(coleccion, n, { nivel, filtro }) -> [Elemento]   // §9  [F2]
ctx.contenido.mostrado(coleccion, elementoId)                         // marcar al MOSTRAR  [F2]
ctx.presentador(tipo, { jugadorId?, datos?, prioridad? })             // §10 [F2]
ctx.perfil(jugadorId)            // estadísticas del perfil para el presentador (solo lectura) [F2]
ctx.explicar(meta) -> Promise    // (solo apps contenedoras como BUZZI) explicación + demo + "¡Entendido!" de un minijuego [F2]
```

Tests: `crearCtxFalso({ jugadores, opciones, contenido, ahora, aleatorio })` → `{ ctx, registro }`; `registro` guarda `puntos`, `eventosHost`, `eventosJugador`, `actualizaciones`, `terminado` (y en F2 `presentador`, `contenidoMostrado`).

## 6. Sesión (fases del núcleo) [F2]

```
sala -> menu -> preparar (anfitrión elige jugadores, CPU, opciones de la app)
     -> explicacion (cortinilla + presentador + demo + "¡Entendido!"; si ya se jugó esta noche, versión corta)
     -> jugando (manda la app)
     -> resultados (podio del juego + Copa de la noche) -> menu
```

`volver-menu` desde cualquier fase (anfitrión, con confirmación). Los perfiles conectados que no juegan son **espectadores**: ven el estado y lanzan reacciones.

**BUZZI** es una app contenedora: dentro de su fase `jugando` lleva su propia secuencia (lo que hoy hace `partida.js`): por cada minijuego cortinilla → `ctx.explicar(meta)` → minijuego → marcador; al final, podio de BUZZI. Partida rápida = secuencia recomendada filtrada por `jugadores_min`, `admite_cpu` y número de jugadores (1 = modo reto, 2 = duelo, 3-5 = normal). La última ronda da puntos dobles.

### 6.1 Equipos de KabiBuzzi [F5]

En preparación, la tele o el anfitrión pueden enviar `opciones-app { porEquipos: boolean }`. Se conserva la selección rápida o manual. El cliente no elige los integrantes. El modo por equipos requiere al menos dos participantes y filtra por `admite_equipos`. El servidor distingue el aforo total del mínimo de personas (`humanos_min`); una CPU nunca ocupa una plaza humana.

La primera cortinilla que requiere equipos muestra la ruleta durante seis segundos. El servidor calcula una sola vez el reparto Sol/Luna con el azar de la partida. Los tamaños difieren como máximo en uno; se equilibran primero las personas, después las CPU y los niveles. Las instantáneas y las reconexiones no repiten el sorteo.

- `juego.equipos` en la tele contiene los miembros y la media de puntos de cada equipo. El servidor marca al líder solo si la media es mayor. El mando recibe su equipo en `juego.equipo`. La puntuación por equipos no sustituye los puntos individuales de la noche.
- En modo por equipos, la media es acumulada. En una partida clásica, Dibuja en equipo usa solo los puntos de su ronda para la comparación. Con dos personas sin CPU se alternan los roles y aparece un resultado cooperativo único.
- El marcador colectivo y el podio individual son pantallas diferentes. El podio individual todavía numera por posición a quienes empatan; no hay una regla de desempate aprobada (véase F5.4).

## 7. Apps y minijuegos

### 7.1 apps/<id>/manifest.json

```json
{ "id": "bingo", "nombre": "Bingo", "icono": "🎱", "descripcion_corta": "…",
  "estado": "disponible", "jugadores_min": 1, "jugadores_max": 5, "admite_cpu": true,
  "modos_por_numero_de_jugadores": { "1": "contra 1-3 cartones CPU", "2-5": "normal" },
  "duracion_aprox": 600, "admite_equipos": false, "usa_contenido": false,
  "acciones": { "accion": { "normal": "boton", "sencillo": "boton", "movimiento": "boton" } },
  "explicacion": ["…", "…", "…"], "frase_mando": "…", "demo": { "segundos": 8 } }
```

`estado: "proximamente"` = aparece atenuado en el menú. `acciones`: qué acciones de §8 usa y cómo se resuelven en cada tipo de control.

### 7.2 Archivos de una app

| Archivo | Qué es |
|---|---|
| `manifest.json` | ficha |
| `server.js` | `export default class extends JuegoBase`: `init`, `onPlayerInput(id, accion, t)`, `tick(ahora)`, `end`, `getHostState`, `getPlayerState(id)` (con `mando`), `resultados()`; opcional `turnoCpu(id, dificultad)` → `Accion|null` (el núcleo lo llama en cada tick para las CPU) |
| `host.js` + `host.css` | vista de la tele: `montar(contenedor, api)` → `{ actualizar, evento, desmontar }`; `demo(contenedor, api)` |
| `player.js` + `player.css` | vista del mando (opcional si usa componentes estándar) |
| `data/` | contenido propio (si `usa_contenido`) |
| `presentador/*.json` | frases propias por evento (§10) |

CSS de cada app bajo `.app-<id>`; de cada minijuego bajo `.juego-<id>`. Cada app puede traer su decorado, manteniendo tipografía, presentador y atriles comunes (salvo Penaltis: retransmisión propia).

### 7.3 Minijuegos de BUZZI: apps/buzzi/minijuegos/<id>/

Igual que hasta ahora (`meta.json`, `server.js`, `host.*`, `player.*`), con estos campos nuevos en `meta.json`: `jugadores_min` (1-5), `jugadores_max` (5), `admite_cpu`, `usa_contenido`, `acciones`. Opcional en el manifest de una app: `acumula_noche: false` (sus puntos no suman a `puntosNoche`; Parchís). Contenido en `apps/buzzi/data/<id>/`.

## 8. Entrada: acciones abstractas y mando

En Bingo, el anfitrión elige mediante `opciones-app` el formato (`bolas`: 30, 60 o 90) y la serie (`partidas`: 1 o 3). Durante el juego puede enviar `{ pausa }` o `{ velocidad }` (lenta, normal, rapida). El mando `carton` envía `elegir` con un número o con `auto`, `linea` o `bingo`. Cada nuevo sorteo cambia la ronda y conserva los puntos de la serie. La tele recibe solo los números marcados de cada cartón. El evento del presentador de tipo `numero` lleva el cante en `voz` para la síntesis local y la vista de la bola.

Los juegos reciben **acciones**, nunca eventos crudos. Hoy (`jugador:input`):

```js
{ tipo: 'pulsar' } | { tipo: 'color', valor: 0..3 } | { tipo: 'texto', valor } | { tipo: 'voto', valor } | { tipo: 'sabotaje', valor }
```

Se amplían [F2 contrato / F9 implementación] con: `confirmar`, `accion`, `secundaria`, `mover {x:-1..1, y:-1..1}`, `girar {valor:-1..1}`, `saltar`, `apuntar {x:0..1, y:0..1}`, `lanzar {intensidad:0..1}`, `cargar {fase:'inicio'|'fin'}`, `elegir {valor}` (rejilla, ficha, número del cartón). La capa `core/entrada` traduce cada tipo de control (normal, sencillo, movimiento, y teclado de pruebas) a estas acciones; el juego no sabe cuál usó el jugador. `ctx.opciones.asistido[id]` le permite aplicar ayudas discretas.

**Mando** (lo que pinta el móvil, siempre en `EstadoJugador.mando`): `espera`, `pulsador`, `colores {etiquetas?, deshabilitados?, orden?}` (`orden`: permutación de [0,1,2,3] que solo recoloca los botones; el valor enviado no cambia), `escribir {maxLength, sugerencias?}`, `votar {opciones}`, `dibujar`, `bloqueado`, `fantasma {sabotajes?}`, `entendido {texto, icono}`, y nuevos [F2+]: `cruceta`, `rejilla {opciones}`, `apuntar`, `potencia`, `dado`, `carton {…}`, `tablero {…}`, `reacciones`. Campos comunes: `titulo`, `texto`, `hecho`. El modo `sencillo` reduce cualquier mando a 1-2 botones enormes sin gestos.

### 8.1 Dibujo [F4]

El mando `dibujar` usa el lienzo común de `core/cliente/comun/dibujo.js`. Para que el trazo siga al dedo, lo pinta localmente y agrupa los puntos unos 55 ms. Al servidor llegan coordenadas normalizadas entre 0 y 1, con un identificador por gesto. Los lotes posteriores con el mismo identificador continúan el trazo.

El servidor limita cada lote a 8 trazos y 48 puntos, y cada dibujo a 16 trazos y 256 puntos. Comprueba identidad, ronda, secuencia y mando activo antes de llamar a `trazos(jugadorId, trazos, t)`. Cada juego aplica sus reglas de turno y guarda el resultado de `acumularTrazos`. Al cambiar de dibujante o paso incrementa `this.ronda`.

El trazo no se difunde por defecto. El autor recupera su estado en `mando.dibujo` al reconectar. Dibuja y acierta publica el dibujo pero no la solución. Teléfono escacharrado solo envía el dibujo previo al siguiente participante en `mando.dibujoPrevio` y muestra las cadenas al final. No se guardan dibujos en disco.

## 9. Contenido sin repeticiones [F2]

- Cada elemento de un banco tiene `id` = hash (sha1, 12 caracteres) del contenido normalizado (minúsculas, sin tildes ni signos, espacios colapsados); en plantillas, de la plantilla.
- `saves/historial-<perfilHistorial>.json`: `{ [coleccion]: { [id]: fechaISO } }`. Escritura atómica (tmp + rename). Perfil de historial por defecto `familia`.
- `ctx.contenido.elegir(coleccion, n, { nivel, filtro })` devuelve solo no usados; `mostrado()` los marca. Demo y ronda de prueba usan `apps/<id>/data/demo.json`, que nunca sale en partida.
- `contenidoRestante(coleccion)` en partidas aproximadas → aviso si < 2, "Sin contenido nuevo" si 0 (solo jugable si el anfitrión acepta repetir).
- Juegos de mecánica pura (Semáforo, Isla, Penaltis, Bingo, Parchís, carreras) no usan historial salvo para sus frases del presentador; sí aleatoriedad sembrada.
- **Todo contenido con preguntas o datos debe ser sencillo para un niño de 10 años.** Temas favoritos para colecciones propias: Harry Potter, Dragoi Bola y fútbol actual (en fútbol puede ser más difícil: el niño sabe mucho).
- Datos con respuesta real llevan `fuente` y `verificado`; solo entran los verificados. Mínimos por banco en docs/CONTENIDO.md [F2].

## 10. Presentador interactivo [F2 motor]

`ctx.presentador(tipo, { jugadorId, datos, prioridad })`. Tipos comunes: `inicio`, `va-ganando`, `va-perdiendo`, `remontada`, `racha-buena`, `racha-mala`, `casi`, `fallo-tonto`, `acierto-espectacular`, `empate`, `tension`, `aburrimiento`, `final`, `podio`, `bateria-baja`; cada app añade los suyos en `apps/<id>/presentador/`. El motor decide si habla (cola con prioridad, nivel de charla, nunca encima de lo importante, reparto justo, sin repetir frases en la noche) y emite `host:evento` `presentador {animacion, texto, voz, jugadorId}` y, si toca, `jugador:evento` `susurro {texto}`. Frases en `core/presentador/frases/<tipo>.json`: `[{ "texto": "{nombre}, …", "tono": "burla|animo|chiste|rima|dato" }]`. Humor blanco, nunca sobre físico, edad ni temas delicados.

**Generador local** (`core/presentador/generador.js`). Además del banco fijo, el presentador compone frases nuevas: `[arranque] + núcleo + [remate]`. Las piezas están en `core/presentador/piezas.json`: `nucleos.<tipo>` = `[{ "texto", "tono", "si"?: [marcadores exigidos] }]` (mínimo 10 por tipo y al menos uno sin `{nombre}`), y `arranques`/`remates` por ambiente (`bueno`, `malo`, `tenso`, `neutro`). Un núcleo solo se usa si todos sus marcadores tienen valor, así nunca se dice algo que no ha ocurrido. Marcadores: `{nombre}`, `{puntos}`, `{lider}`, `{margen}`, `{ventaja}`, `{perseguidor}`, `{distancia}`, `{igualados}` (marcador); `{racha}`, `{malas}`, `{rota}`, `{aciertos}`, `{victorias}`, `{desde}`, `{campeon}`, `{partida}`, `{empates}` (memoria de la noche); `{juego}`, `{ronda}`, `{restan}`, `{ultima}` (partida); `{bolas}`, `{llevados}`, `{faltan}` (Bingo). Cuanto más avanza la noche, más frases compuestas y menos del banco. Las piezas son neutras en género (los perfiles no lo guardan). Las frases compuestas comparten el historial de la noche: no se repite una frase exacta.

**`datos` que entiende el generador** (todos opcionales; lo que falta descarta los núcleos que lo piden):

| Campo | Significado |
|---|---|
| `datos.juego` | Nombre corto del juego o minijuego (≤ 30 caracteres). Si falta, el nombre de la app. |
| `datos.ronda`, `datos.rondas` | Por dónde va (desde 1) y el total. Dan `{ronda}`, `{restan}` ("quedan 2 rondas") y `{ultima}` ("la última ronda"). |
| `datos.unidad` | En qué se cuenta lo que queda: `ronda` (por defecto), `vuelta`, `bola`, `ficha` o `tiro`. `{ronda}` ("Ronda 3") solo se rellena con rondas. |
| `datos.bolas`, `datos.llevados`, `datos.faltan` | Bingo: bolas salidas y números llevados/pendientes del cartón aludido. |

Quién lo envía: KabiBuzzi añade `juego`, `ronda` y `rondas` a todos los eventos de sus minijuegos; Bingo (`unidad: 'bola'`, salidas de total) y Parchís (`'ficha'`, fichas en casa del jugador del turno). Las unidades `vuelta` y `tiro` están listas para las carreras y los Penaltis, que todavía no las envían. Con `ronda > rondas` (muerte súbita) no se dice cuánto queda.

**Comentarista del núcleo** (`core/servidor/comentarista.js`). Los juegos no tienen que emitir los comentarios de marcador: la sesión observa en cada tick los puntos de la partida y el reloj, y emite ella sola `va-ganando` (líder con ≥ 25 % de ventaja sobre sus puntos), `va-perdiendo` (último en solitario, a ≥ 50 % del líder), `remontada` (manda alguien distinto del último líder), `racha-buena` / `racha-mala` (3 seguidas y después cada vez que se dobla: con los `acierto-espectacular` / `fallo-tonto` que envía el juego o, si no los envía, por puntos: suma cuando no suman todos / no suma cuando sí la mayoría de sus rivales), `tension` (los dos primeros a ≤ 10 % con una ronda o ninguna por delante; una vez por ronda) y `aburrimiento` (40 s sin que el presentador diga nada mientras se juega). Reglas de ritmo: como mucho un comentario de marcador cada 20 s; los de prioridad `baja` (todos menos `remontada` y `tension`, que van con `normal`) solo si el presentador lleva 6 s callado; nunca durante una explicación (`juego.fase === 'explicacion'`); nunca el mismo tipo sobre la misma persona dos veces seguidas; `va-perdiendo` y `racha-mala` nunca dos veces seguidas para la misma persona. Si el juego ya comenta su marcador (un tipo que contenga `va-ganando`, `va-perdiendo`, `remontada`, `racha`, `tension` o `falta-una`, como los `bingo-*`), ese comentario cuenta para los 20 s y el núcleo no lo duplica. Para la tensión hace falta saber cuánto queda: la app puede exponer `progreso()` → `{ ronda, rondas, unidad? }` (o `null` si ahora no toca; KabiBuzzi lo hace, también entre minijuegos); si no, vale el último `datos.ronda`/`datos.rondas` que haya enviado. `presentador.decir()` devuelve `false` cuando descarta un aviso de prioridad baja por el nivel de charla; el comentarista lo reintenta a los 10 s. `bateria-baja` no lo emite nadie: el mando todavía no informa de su batería.

**Frases externas (IA de NaN).** `core/servidor/nan.js` pide frases de fondo (como mucho una petición por minuto de juego, 25 s de plazo, 5 min de descanso tras un fallo) a `config.json → nan.url` con `NAN_API_KEY` de `config/.env`; usa el primero de `nan.modelos` que esté en `/models` y, si no hay ninguno, no pide nada (otro modelo podría gastar muchos créditos). Fuera van solo el juego, el puesto y la racha, con los jugadores como J1, J2…: el nombre se pone al recibir la frase. Estado en `/admin`. `presentador.contexto()` devuelve el resumen de la noche para pedir frases fuera: `{ partidas, eventos, empates, campeon, jugadores: [{ id, nombre, puntos, puesto, racha, aciertos, victorias }] }` (solo nombres y marcador; nunca fotos ni audio). `presentador.aportar({ tipo, texto, jugadorId?, tono? })` entrega una frase: se valida (≤ 110 caracteres y menos de 20 palabras, como toda frase compuesta; sin `{}<>`), se guardan como mucho 20 y la siguiente frase generada de ese tipo (y de ese jugador, si lo trae) la usa; caduca a los 3 eventos. Si no llega nada, compone el generador local: es el respaldo. Nada de esto bloquea el bucle.

**Memoria de la noche y checkpoint.** El generador recuerda rachas, aciertos, victorias, número de partida, empates y quién ganó la anterior; el motor, cuántas veces ha nombrado a cada uno. `presentador.memoria()` lo exporta y `presentador.restaurar()` lo recupera. `Sesion.memoria()` → `{ copa: { appsJugadas, apps: { <appId>: { <clave>: [valores] } } }, presentador }` va en `sesion.json` (AMPLIACION_03 §B6) en cada punto seguro; al arrancar, `Sesion.restaurarMemoria(checkpoint)` lo valida (apps conocidas, tamaños acotados, solo textos y números) y tolera checkpoints antiguos sin esos campos. Así, tras un reinicio no vuelven las explicaciones largas ya vistas, el Bingo no repite cartones y el presentador sigue la noche.

**Voz de la tele** (`core/cliente/host/voz.js`). Una sola voz local en español (`speechSynthesis`, `localService`); sin ella, solo texto. Dos clases de frase: **anuncio** (explicación de un juego, canto de una bola: `presentador {voz, numero, siguiente}`), que no espera y solo guarda el último, y **comentario** (el `texto` del globo), que va detrás, no empieza si no cabe antes de la siguiente bola (`siguiente` = ms que faltan) y caduca a los 6 s. Un comentario que ya suena no se corta en seco: el anuncio le espera hasta 3 s. Un anuncio que ha esperado se dice en su forma breve (la bola sin su cante). Los comentarios del Bingo se componen sin arranque ni remate para que quepan entre bola y bola.

## 11. Red, HTTPS y mandos [D5 HTTPS · F9 movimiento y batería]

Dominio **`juegos.kbika.com`** (Cloudflare). Diseño en AMPLIACION_03 §B7: certificado Let's Encrypt DNS-01 en el portátil, entrada DNS local en el router + registro A público, vía HTTP por IP como recuperación automática (el QR usa la vía que funcione). La tele usa `http://localhost:3000/host`. El mando detecta capacidades (contexto seguro, sensores, vibración, Wake Lock) y degrada a táctil; la sala muestra "🔒 Movimiento disponible" / "⚠ Movimiento no disponible". Sin mkcert ni certificados manuales en los móviles.

## 12. Bots

Para una partida rápida por equipos: `npm run bots -- --app buzzi --equipos --jugadores 4`. Con rivales automáticos: `--jugadores 2 --cpu 3`. Para probar el cooperativo de dos: `npm run bots -- --app buzzi --minijuego pictionary-equipos --jugadores 2`.

`npm run bots -- --app <id> [--minijuego <id>] --jugadores 1..5 [--cpu N] [--semilla N] [--prueba] [--lento] [--url <url>]`. Hacen de tele y de mandos, juegan según `mando.modo` y verifican el regreso al menú desde resultados. Para Bingo, `--bolas 30`, `--bolas 60` o `--bolas 90`.

## 13. Previsto para el backlog

Apps nuevas = carpeta en `apps/` + `npm run nueva-app`; minijuegos de BUZZI = `npm run nuevo-minijuego`; atracciones de Barracas = `apps/barracas/atracciones/<id>/` con el mismo patrón. Todo juego futuro: 1-5 jugadores (con CPU), perfiles fijos, contenido sin repeticiones, eventos al presentador, 3 tipos de control.

**Plató de KabiBuzzi (3D).** `core/cliente/host/plato3d.js` dibuja con WebGL 2 propio (sin three.js) el público, la escalera, los atriles y un concursante por jugador, a 30 fps, en `#plato-3d`, detrás de toda la página. Solo con la app `buzzi`. No decide nada: lee `jugadores` (color, puntos, conectado), el atril de cada uno (listo, líder) y los eventos `atril` (`apagar` = cara de pena; los demás, celebración). Cada figura se coloca encima de la placa de su jugador. Los minijuegos no cambian: salen en la pantalla gigante. Sin WebGL 2 quedan los atriles planos. El aspecto de cada perfil está en `ASPECTOS`.

**Fotos de ¿Qué es esto? y Zoom extremo.** En `apps/buzzi/data/<juego>/fotos/*.jpg`, de Wikimedia Commons, dentro del repo (sin Internet en juego). Cada elemento lleva `foto`, `credito` (autor · licencia; sale en pequeño bajo la foto y nunca contiene la respuesta) y, en Zoom, `foco` [x %, y %], la zona con más detalle. El `emoji` queda de respaldo. Lista completa con enlaces en `apps/buzzi/data/CREDITOS-FOTOS.md`.
