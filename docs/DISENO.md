# Dirección visual de "Juegos en Casa" / BUZZI

Estado: **dirección aprobada; fase B (CSS) aplicada**. Capturas de la app real en `diseno/capturas/final-*`. Maquetas en `diseno/maquetas/`, capturas en `diseno/capturas/` (`actual-*` = cómo está hoy, `nuevo-*` = propuesta).

Registro de decisiones de Koldo:

- **Dirección "Plató de noche": APROBADA** (vía orquestador).
- Color de perfil como franja en el mando y emoji como avatares: se usa la propuesta por defecto; **se revisarán más adelante**.

## 1. Diagnóstico de lo actual

Capturado con `npm start` (tele 1920×1080, móvil 412×915). Lo que funciona: Fredoka (redondeada, legible), el micrófono presentador, el código de sala enorme, los atriles con color por jugador. Lo que cambiaría:

| Problema visto | Dónde | Efecto a 3 m |
|---|---|---|
| Fondo con 3 haces de luz animados + aurora: compite con el texto y cambia el contraste de un fotograma a otro | `host.css` `.focos` | Texto sobre zonas claras pierde contraste |
| Presentador: en la captura de la sala salía casi transparente, pero era la animación de entrada a medias (no un fallo de estilo); lo que sí hay es que ocupa sitio junto al texto | sala, preparar | Estorba si crece |
| Botón "Ir al menú" deshabilitado se ve como sombra (texto violeta sobre violeta) | sala | Nadie sabe que es el siguiente paso |
| Etiquetas y pie en 20–24 px (`.rotulo`, "Pulsa la barra espaciadora…") | todas | Ilegible a 3 m |
| El juego, protagonista, ocupa poco: el semáforo mide ~320 px de 1080 | Semáforo | El niño y Atxitxe no ven bien el estado |
| Casillas de "Quién juega" diminutas (checkbox nativo ≈ 14 px) | preparar | Imposible de ver desde el sofá |
| Menú: una sola tarjeta enorme vacía, flechas pequeñas | menú | Sin sensación de "elegir" |
| Atriles 0 pts en degradado de color + texto blanco: contraste variable (p. ej. naranja) | atriles | Nombre poco legible según perfil |
| Mando: cabecera "MANDO" gris pequeña, botón de espera con texto **oscuro sobre rojo apagado** (contraste bajo a simple vista, no medido), botones del anfitrión (Saltar ronda, Terminar partida) con el mismo peso que el juego | play | Confunde a Atxitxe; riesgo de pulsar "Terminar partida" |
| Mando: 70 % de la pantalla vacío en perfiles y espera, sin estado claro (conectado / tu turno / error) | play | "¿Funciona?" |
| Botones del mando con degradado brillante tipo plástico | play | Coste de pintado y de batería sin aportar |

## 2. Concepto: "Plató de noche"

El salón se convierte en plató de concurso, pero **más sobrio**: un fondo azul noche casi plano con un único foco quieto, y sobre él, color solo donde significa algo. Cuatro ideas:

1. **El juego es lo grande.** El elemento jugable (semáforo, pregunta, podio) ocupa al menos la mitad de la pantalla; todo lo demás se aparta a los bordes.
2. **Un color = un significado.** Oro = lo importante / lo que puedes pulsar. Cada jugador = su color (siempre con avatar y nombre, nunca solo color). Verde/rojo solo para "ya / espera".
3. **Siempre sabes quién eres y qué toca.** Atriles abajo en la tele, barra "yo" arriba en el móvil, mismo orden y mismos colores.
4. **El móvil es un pulsador, no una app.** Fondo negro-azulado, botones grandes y planos, nada se mueve.

No se propone una segunda dirección: la actual ya va por el plató; se trata de pulirla, no de cambiar de género. Si Koldo quiere ver una alternativa (p. ej. más "dibujo animado", colores más vivos y fondo claro), se prepara después.

## 3. Paleta (contraste calculado, WCAG)

Ratios calculados con la fórmula WCAG 2.x. AA = ≥ 4,5:1 texto normal, ≥ 3:1 texto grande (≥ 24 px negrita). Todo lo de abajo pasa AA; lo marcado ★ pasa AAA.

**Tele (fondo)**

| Rol | Valor | Uso | Contraste |
|---|---|---|---|
| `--noche` | `#0b1030` | fondo | — |
| `--panel` | `#161d4a` | atriles, tarjetas | — |
| `--panel-alto` | `#232c6b` | tarjeta seleccionada | — |
| `--tinta` | `#fdfbff` | texto principal | 18,0 ★ sobre noche · 15,6 ★ sobre panel |
| `--suave` | `#c9d1ff` | texto secundario | 12,4 ★ noche · 10,7 ★ panel |
| `--oro` | `#ffd447` | títulos, código, foco, botón principal | 13,0 ★ noche · 11,3 ★ panel |
| `--cian` | `#5fe3f0` | direcciones web | 10,5 ★ panel |
| `--rosa` | `#ff7ab6` | detalles/celebración | 6,7 panel |
| `--ok` | `#43c463` | conectado, verde del semáforo | texto oscuro encima: 8,2 ★ |
| `--stop` | `#e5453d` | rojo del semáforo | — (siempre con texto/forma) |

**Color de cada jugador** (el id y el color están en `config/jugadores.json`; la tele usa un tono ajustado para llevar texto):

| Perfil | Color actual | Relleno TV propuesto | Texto sobre el relleno | Contraste |
|---|---|---|---|---|
| Atxitxe 🦉 | `#8e24aa` | `#a73bc4` | blanco | 5,0 |
| Leire 🦊 | `#e53935` | `#c62828` | blanco | 5,5 |
| Belén 🐱 | `#fb8c00` | `#ffa726` | noche | 9,6 ★ |
| Amets 🐉 | `#43a047` | `#43c463` | noche | 8,2 ★ |
| Koldobika 🐻 | `#1e88e5` | `#42a5f5` | noche | 7,0 |

Los colores actuales, usados como **texto** sobre fondo oscuro, no sirven: `#8e24aa` da 2,6:1 y `#e53935` 4,4:1. Por eso el color del jugador va como **franja/relleno**, no como letra, salvo en el móvil, donde se usa una versión clara (ver abajo).

**Móvil**

| Rol | Valor | Contraste |
|---|---|---|
| fondo `#0e111b` | casi negro (ahorra batería en OLED) | — |
| tinta `#f2f4ff` | 17,2 ★ | |
| suave `#aab4d4` | 9,1 ★ | |
| oro `#ffc533` (botón principal, texto `#0b1030` encima) | 11,8 ★ | |
| verde `#46d369` / rojo `#ff5a52` (texto `#0b1030`) | 9,5 ★ / 6,0 | |
| azul `#2f56d6` (texto blanco) | 6,0 | |
| error `#ff6b63` sobre fondo | ≥ 6 | |
| nombre del jugador en el móvil: Atxitxe `#c77ddf`, Leire `#ff6b63`, Belén `#ffa726`, Amets `#4cc35b`, Koldobika `#4aa3ff` | ≥ 6,5 sobre fondo | |

**Daltonismo:** el color nunca va solo. Cada jugador lleva avatar (animal) + nombre + franja; el semáforo lleva texto (**¡YA!** / **ESPERA**) y los estados llevan texto + icono.

## 4. Tipografía

- **Fredoka** (500/600/700), la que ya está en `core/cliente/comun/fuentes/` (licencia OFL, incluida). Sin fuentes nuevas ni dependencias.
- Solo se usan 700 para títulos y números, 600 para texto normal, 500 casi nunca (letra pequeña).
- Sin trazo exterior grueso en el texto (hoy `-webkit-text-stroke` en h1/h2): se sustituye por una sombra dura corta (`0 6px 0 #05081c`), más limpia a 3 m.
- Emoji: se mantienen para avatares e iconos (cero recursos que descargar). Limitación conocida: se pintan con la fuente de emoji de cada sistema; si se quiere un conjunto propio, sería un trabajo aparte (SVG en el repo).

### Reglas de legibilidad a 3 m (tele 1920×1080)

A 3 m una letra de 40 px ocupa unos 0,9° de visión: es el mínimo cómodo para leer sentado. Se fija:

| Elemento | Mínimo | Propuesto |
|---|---|---|
| Número/código principal (código de sala, tiempo, "¡YA!") | 160 px | 190–220 px |
| Título de pantalla (h2) | 88 px | 104 px |
| Pregunta/consigna | 52 px | 52–64 px |
| Texto normal (ayudas, opciones) | 40 px | 40 px |
| Nombre en atril | 36 px | 38 px |
| Puntos en atril | 34 px | 36 px |
| Texto "de letra pequeña" (pie, rótulos) | **32 px** (nunca menos) | 32–36 px |
| Botón de la tele | alto 80 px, texto 44 px | 48 px |

Otras reglas: máximo **dos líneas** de texto por bloque; frases de ≤ 8 palabras en consignas; nada de texto sobre imágenes con zona clara; márgenes de seguridad de 64 px (las teles recortan); un solo foco de atención por pantalla; la información importante, en el 70 % central.

En el código esto se traduce a `clamp()` con base 1920 (p. ej. 40 px = `2.08vw`) y mínimos para que una tele de 1366 o un monitor también funcionen.

## 5. Iconografía

- Avatares: los emoji de animal de cada perfil (ya existen), a 72 px en atril, 150 px en podio.
- Iconos de estado, siempre acompañados de palabra: ✔ listo, ⚡ tiempo, ⏳ espera, 📺 mira la tele, 📡 sin conexión, ⚠ error.
- Teclas de ayuda dibujadas (`◀ ▶ OK`) en recuadro, para que se vea qué se pulsa.
- El presentador (`presentador.svg`) se mantiene tal cual, con presencia clara: 210–300 px, abajo a la derecha, **nunca tapando texto ni tarjetas**. En pantallas llenas (menú, juego) se oculta y solo sale con su bocadillo.

## 6. Movimiento

**Tele** (se puede animar, pero poco): transiciones de entrada de 250–400 ms; un destello breve en el que gana; confeti del podio (único movimiento largo, ~4 s); el foco del fondo **quieto**. Respetar `prefers-reduced-motion`: sin confeti ni destellos.

**Móvil** (batería): **cero animaciones continuas**. Solo la pulsación del botón (desplazamiento de 4 px, sin `transition` larga) y la vibración ≤ 40 ms en momentos importantes (empieza tu turno, resultado). Sin gradientes grandes ni sombras difusas: se pintan una vez.

## 7. La tele: pantallas propuestas

Maquetas a tamaño real: `tele-1-sala`, `tele-2-menu`, `tele-3-semaforo`, `tele-4-podio` (`diseno/maquetas/`).

1. **Sala:** QR 480 px con marco dorado; código en una **placa** oscura con borde oro; la dirección en cian (sin subrayado) y una sola ayuda de dos líneas. Abajo, los 5 atriles ya como "quién se ha conectado": con color y ✔ los conectados, punteados los libres. Así se ve de un vistazo a quién esperamos.
2. **Menú:** tarjetas de juego grandes (340 px); la elegida con borde oro de 10 px y ligeramente mayor; las no disponibles apagadas con "Próximamente". Ayuda con las teclas dibujadas.
3. **Semáforo (ejemplo de juego):** la luz ocupa ~45 % del alto, con la palabra dentro (**¡YA!** / **ESPERA**). La ronda pasa a una fila de puntos arriba a la derecha. Los resultados aparecen en los atriles (⚡ 0,31 s) y el más rápido se resalta en dorado.
4. **Podio:** tres escalones grandes con avatar de 150 px, nombre y puntos; 4.º y 5.º en una lista lateral; presentador a la derecha; botones principal (oro, relleno) y secundario (contorno).

Los atriles son la pieza común: franja de color arriba, avatar, nombre, estado/puntos. Con 5 jugadores caben a 38 px de nombre ("Koldobika" entra entero).

## 8. El mando: pantallas y los 3 controles

Maquetas a 412×915: `mando-1-perfiles`, `mando-2-controles` (los tres controles en fila), `mando-3-estados` (cuatro estados en fila), `mando-4-resultados`.

**Estructura común (de arriba abajo):** barra "yo" (avatar, nombre en su color, puntos, estado) · título/consigna · zona de juego (ocupa todo lo que queda) · pie con acciones secundarias. Desaparece la cabecera "MANDO" y el marco redondeado de 2 rem (gastan alto sin aportar).

**Botones:** planos, borde inferior grueso (efecto "pulsador" sin degradado), mínimo 64 px de alto; secundarios solo con contorno. Los botones del anfitrión (**Saltar ronda, Terminar partida, Volver al menú**) quedan en el pie, pequeños y de contorno, y solo en el móvil del anfitrión (a comprobar en fase B si hoy ya es así: en las capturas los veía el primer jugador conectado).

| Control | Quién | Qué cambia |
|---|---|---|
| **Normal** | Leire, Belén, Koldobika, Amets | Botón principal grande + rejilla de 2×2 para opciones; todo a 24 px o más. |
| **Sencillo** | Atxitxe | **1 o 2 botones que llenan la pantalla** (≥ 330 px de alto cada uno), texto 56 px + emoji, sin texto de ayuda largo, sin acciones secundarias cerca del pulgar. Nunca más de 2 opciones: si el juego tiene más, se reducen (ya lo hace `mando.js`). |
| **Movimiento** | cualquiera que lo active | Zona circular punteada con el punto que se mueve (solo cuando hay datos del sensor); botón de acción grande debajo; botón "Usar botones en vez de inclinar" siempre a mano. Aviso de que el sensor solo está activo en este juego. |

**Estados** (todos con texto + icono + color, y la barra "yo" siempre visible):

| Estado | Qué se ve | Vibración |
|---|---|---|
| Conectado | 📺 "¡Estás dentro! Mira la tele." | — |
| Esperando | ⏳ "Espera tu turno. Ahora juega Amets." | — |
| Tu turno | borde dorado de 8 px, "¡Es tu turno!", botón oro enorme | 1 × 40 ms |
| Error / sin conexión | banda roja con ⚠, "Reconectando… No cierres el navegador", botón "Probar otra vez" | — |

Regla de las 30 s (AGENTS.md): ninguna pantalla de espera dura sin decir **qué pasa y qué se espera de ti**; el mando nunca queda en blanco.

## 9. Accesibilidad

- Contraste AA en todo el texto; AAA en el texto principal (§3).
- Color nunca como único canal (avatar + nombre + forma + texto).
- Objetivos táctiles ≥ 64 px (≥ 330 px en control sencillo); separación ≥ 12 px.
- Tele: foco visible de 4 px dorado en cualquier elemento enfocable; todo usable con las flechas y OK/Intro.
- `prefers-reduced-motion` respetado en la tele.
- Idioma `es`; textos para un niño de 10 años; frases cortas, verbos de acción ("Pulsa", "Mira", "Espera").
- Sonido: el aviso de activar sonido pasa a ser un icono con texto de 32 px, no una línea de letra pequeña.
- Sin parpadeos rápidos (< 3 por segundo).

## 10. Qué cambiaría en el código (fase B, solo si se aprueba)

Solo `core/cliente/**/*.css`, `core/cliente/comun/**` (SVG, fuentes) y, si hace falta, clases en los `index.html`. Sin tocar `host.js`, `play.js` ni `mando.js` (si algo no se puede con CSS, se pide).

1. `estilo.css`: variables de paleta del §3 y utilidades comunes (`--noche`, `--oro`, colores de jugador); quitar las variables sueltas que no se usan.
2. `host.css`: fondo de un solo foco quieto; tamaños de texto del §4 con `clamp()`; atriles con franja de color; botones oro/contorno; placa del código; tarjetas del menú; podio y confeti con `prefers-reduced-motion`.
3. `play.css`: barra "yo", botones planos, estados, control sencillo a pantalla completa; quitar degradado del `button` y la `transition` larga.
4. `presentador.svg`: sin cambios; solo ajuste de tamaño/posición por CSS.
5. Esperar a los 3 mandos reales: con la tele y 3 móviles se valida legibilidad a 3 m y batería. **Nada se da por bueno sin dispositivos reales.**

## 11. Límites de esta propuesta

- Las maquetas son HTML/CSS estático; no se han visto en la tele real ni en móviles Android reales. El tamaño de letra a 3 m es un cálculo, no una medición.
- Del "como está hoy" no se pudo capturar el podio ni la pantalla de resultados del mando (la partida completa dura varios minutos); sí sala, menú, preparación, explicación, Semáforo, marcador y los estados del mando.
- Las maquetas muestran el Semáforo como ejemplo; los demás minijuegos heredarán el sistema, pero cada uno tendrá que revisarse.

## 12. Decisiones pendientes de Koldo

1. ¿Se aprueba la dirección "Plató de noche" (fondo azul noche sobrio, oro como acento)? ¿O quieres ver una segunda opción más alegre/clara?
2. ¿El móvil de cada persona lleva su color de perfil como franja (propuesto) o prefieres un color por juego?
3. ¿Mantenemos los emoji como avatares o los sustituimos más adelante por dibujos propios?

## 13. Fase B: lo aplicado y lo que queda

Aplicado solo en `core/cliente/**/*.css` (y variables en `comun/estilo.css`); no se tocó ningún `.js`, ni `index.html`, ni los ids/clases que usa el JS.

- `estilo.css`: variables de paleta; foco de teclado dorado de 4 px.
- `host.css`: fondo de un foco quieto (se quitan los 3 haces animados); tipografía a escala 1920 (40/32/104 px); sin trazo exterior en títulos; placa del código de sala y QR con marco oro; atriles con franja de color y panel azul fijo; botón principal oro / secundario contorno; casillas grandes en "Quién juega"; tarjetas de menú con selección oro; marcador, podio y bocadillo sin degradados.
- `play.css`: sin marco ni cabecera "Mando" visible (queda para lectores de pantalla); botones planos con borde inferior; ficha de jugador compacta; pulsador a todo el ancho (texto oscuro sobre rojo 6,0:1); control sencillo con botones que llenan la pantalla; botones de anfitrión de contorno y más pequeños; estado de conexión (`#aviso`) como banda.
- Semáforo: se agrandan y aplanan las luces desde `host.css` con más especificidad, porque su CSS está en `apps/buzzi/minijuegos/semaforo/` (fuera de esta tarea). Se puede borrar ese bloque cuando la app adopte el sistema.

**Queda / no hecho:**
- Los minijuegos con CSS propio (`apps/**`) siguen con su estilo; cada uno hay que revisarlo.
- En el Semáforo, el pulsador del mando es rojo siempre (también en verde): ese color lo decide el juego, no el CSS del núcleo.
- Los estados "tu turno" (borde dorado) y "error de conexión" (banda roja) de las maquetas necesitan que `play.js` ponga clases/atributos; no se tocó `play.js`. Hoy solo se estiliza `#aviso`.
- `presentador.svg` sin cambios.
- Todo validado solo en Chromium de escritorio; falta verlo en la tele y en móviles Android reales.

## 14. Plató con atriles, avatar-retrato y movimiento (ampliación de Koldo)

Mismo "Plató de noche"; estilo de concurso **genérico y propio** (sin imitar el aspecto, personajes, logos ni escenarios de ningún juego comercial).

### Atriles
Cada jugador (1 a 5) está "de pie" tras su atril, abajo en la tele: **avatar en marco circular que sobresale por arriba**, nombre y puntos en el frontal, franja superior con el **color del perfil**, zócalo oscuro. Se ve en sala, menú, explicación y partida (`.atril`), y en marcador (`#clasificacion .avatar`) y podio (`#clasificacion-final .escalon .avatar`). En la preparación el avatar sigue siendo texto dentro de la casilla (lo pinta `host.js` sin la clase `.avatar`).

### Hueco para la foto caricaturizada (F2.2)
- Contrato: `<span class="avatar">` que contiene **texto (emoji)** hoy o **`<img src alt="">`** mañana. No hace falta cambiar CSS.
- Forma: círculo con borde del color del perfil (`--color-jugador`), fondo `--noche`, `overflow: hidden`; la imagen se recorta con `object-fit: cover`.
- Tamaño: el marco mide **1,3 × `--emoji`**, y `--emoji` lo fija cada sitio. A 1920×1080: atril ≈ 104 px (`--emoji: 2.1em` de 38 px), marcador ≈ 57 px, podio ≈ 125 px.
- Recomendación para F2.2: servir la imagen **cuadrada, ≥ 256×256 px** (se ve a ≤ 125 px, pero la tele puede ser 4K), con la cara centrada y algo de margen arriba.

### Movimiento (solo `transform`/`opacity`/`translate`, sin librerías; `prefers-reduced-motion` lo desactiva)
| Efecto | Cómo se activa | Estado |
|---|---|---|
| Atril se ilumina (oro, crece 7 %) | `data-efecto="iluminar"` (ya lo pone `host.js`) | hecho |
| Atril rebota al puntuar / al entrar | `data-efecto="saltar"` (ya existe) | hecho, rebote con 3 botes |
| Atril se apaga | `data-efecto="apagar"` (ya existe) | sin cambios |
| **Foco en el que va ganando**: corona 👑, marco oro, sube un poco | `data-lider="true"` en el atril | CSS hecho; **falta que `host.js` lo ponga** |
| Entrada de cada pantalla (fundido + subida de 2,5 % en 420 ms) | automática al quitar `hidden` | hecho |
| Podio que se descubre: 3.º, 2.º, campeón (retardos 0,2 / 0,9 / 1,8 s) | automática | hecho |
| Objeto que viaja de atril en atril ("pasa la bomba") | clase `.objeto-pasa` + `--dx`/`--dy` | utilidad hecha (ver abajo) |
| Marcador: reordenar filas y crecer barras; confeti; micro | ya existían | sin cambios |

**Objeto que pasa de atril en atril:** el juego (su `host.js`) coloca un elemento absoluto sobre el atril de origen y le añade `.objeto-pasa`; para cada pase cambia `--dx`/`--dy` (distancia en px al atril destino, p. ej. `el.style.setProperty('--dx', destino.x - origen.x + 'px')`). `translate` tiene transición de 450 ms con rebote; no hace falta nada más. El atril receptor puede recibir `data-efecto="saltar"`.

### Lo que necesito de `host.js` (no lo he tocado)
1. **Líder:** poner `atril.dataset.lider = 'true'` al/los jugadores con más puntos (y `'false'` al resto) en el mismo bucle que ya pinta los atriles. Una línea tras `atril.dataset.espectador = …`. Sin esto, el foco del ganador no se ve.
2. (Opcional) que `host.js` envíe `data-efecto="saltar"` a quien puntúa en el marcador — hoy lo recibe quien lo pida el juego vía `atril`.

El mando no cambia: sigue sin animaciones continuas.

## 15. El juego manda (2026-12-22)

- **Jugando, cabecera de una línea:** el título del minijuego sube a la cabecera (`#titulo-partida` queda para lectores de pantalla) y la ayuda de teclado se oculta.
- **La escena crece:** `ajustarEscena()` (host.js) amplía con `zoom` hasta 1,8× en KabiBuzzi, Bingo, Parchís y Quién es quién. Los juegos 3D no se amplían. Al ampliar, el ancho útil baja: un juego nuevo no debe dar por hecho que caben anchos fijos en `vh` y hay que mirarlo con 5 jugadores a 1920×1080 y 1366×768.
- **Escenarios:** el decorado es un SVG fijo dentro del `host.js` del juego y todo mide en `cqw` sobre una caja `container-type: inline-size` de proporción 1,95. Así vale igual para la tele que para la demostración. Muestras: `infla-el-globo` (feria al anochecer) y `machaca-boton` (sala de recreativas).
- **Podio:** altura y metal del escalón salen de `data-puesto`; los empates quedan a la misma altura.

## 16. Escenarios, lectura y narrador (2026-12-22)

- **Base común `.decorado`** (`apps/buzzi/host.css`): SVG fijo de fondo y todo en `cqw`; el texto en múltiplos de `--letra`, que crece sola en la demostración. Ocho juegos: Infla el globo (feria), Machaca botón (recreativas), Ritmo loco (concierto), Simón dice (robot), Cazador (bosque de luciérnagas), Teléfono escacharrado (desván de las latas), Caja fuerte (cámara acorazada) y Equilibrio (circo).
- **Lo que hay que leer, muy grande o repetido en el móvil** (Koldo). En la tele, preguntas y respuestas por encima de 45 px y nada por debajo de unos 28 px; el nombre del juego solo en la cabecera. Al cambiar de fase, la escena vuelve a medirse desde el máximo.
- **El presentador explica cada juego en voz alta y la partida lo espera**: la tele envía `ACCION.NARRANDO { activo }`; con todos listos y el presentador hablando no se empieza. «Saltar» y la barra espaciadora no esperan. Sin voz local en español o en silencio no hay espera y, si falta la voz, la tele lo avisa en el pie.
- **Música**: `temaPara()` decide qué suena en cada pantalla; volumen 0,32 y 0,07 mientras habla el presentador (constantes arriba de `musica.js`).
- **Efectos** (`efectos.js`): `PROPIOS` da a cada juego su versión de lo que manda el servidor («acierto», «fallo»…) y `efectosDelCambio` hace sonar lo que cambia en la tele. Un sonido nunca cuenta nada que la tele no enseñe ya. Un juego nuevo suena sin hacer nada (gente que contesta, votar, resultado y últimos 3 s); si pide silencio, se añade a `CALLADOS`.

## 17. Presentador vivo y carátulas (2026-12-22)

- **Presentador** (`core/cliente/host/personaje.js`): el mismo micrófono por piezas. Mueve la boca mientras suena la voz o, si solo hay globo, lo que se tarda en leerlo. Cinco caras (`normal`, `contento`, `guasa`, `sorpresa`, `pena`): las manda el servidor en `cara` según lo que cuenta, o salen de la animación. Callado, hace un gesto cada 9 s. Con `prefers-reduced-motion` no gesticula.
- **Carátulas** (`core/cliente/host/caratulas.js`): un SVG propio por juego del menú. Un juego nuevo sin dibujo enseña su icono; `test/unit/personaje.test.js` pide uno para cada app.

## 18. Elegir minijuegos (2026-12-22)

- Fichas con dibujo propio (`core/cliente/host/fichas.js`) en cuatro grupos de 12 como mucho: todo lo que se ve se lee desde el sofá. Una prueba exige dibujo y grupo a cada minijuego.
- Con el teclado, las flechas siguen la rejilla; por los lados se pasa de grupo, por arriba a las pestañas y por abajo a «Continuar». Intro marca.
- En esta pantalla se ocultan el presentador y el título para dar sitio.
