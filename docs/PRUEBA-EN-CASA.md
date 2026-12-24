# Prueba en casa: primera noche en el portátil real

Lista de comprobación para la primera sesión en el portátil de casa (Windows
11, Chrome) con los móviles y tablets Android de la familia. Nada de lo que
hay aquí se puede dar por bueno en desarrollo: hay que medirlo con los
aparatos reales y **anotar lo que se ve, no lo que se espera**.

Cómo anotar: en la columna **Resultado** pon `OK`, `REGULAR` o `MAL`; en
**Notas**, el dato medido (fps, segundos, formato) y el aparato.

## 0. Datos de la sesión

| Dato | Valor |
|---|---|
| Fecha | |
| Versión instalada (la que muestra el arranque) | |
| Portátil (modelo, gráfica) | |
| Versión de Chrome del portátil | |
| Tele y cable (resolución que da Windows) | |
| Red (wifi de casa o punto de acceso del portátil) | |
| Móvil 1 (perfil, modelo, Android, Chrome) | |
| Móvil 2 | |
| Móvil 3 | |
| Móvil 4 | |
| Móvil 5 | |

## 1. Arranque y conexión

| # | Qué probar | Cómo | Resultado | Notas |
|---|---|---|---|---|
| 1.1 | Arranca desde el escritorio | Doble clic en **KabiGames**. Apunta los segundos hasta ver el QR | | |
| 1.2 | QR legible desde el sofá | Escanear con cada móvil | | |
| 1.3 | Dirección de red correcta | Si hay desplegable «Dirección de red», anota cuál funciona | | |
| 1.4 | Perfiles | Cada móvil elige su perfil; un perfil ocupado no se puede repetir | | |
| 1.5 | Anfitrión | El primero en entrar ve el menú en su mando y puede elegir juego | | |
| 1.6 | Foto de perfil | «Hazte una foto» desde un móvil; se ve en la tele | | |
| 1.7 | Pantalla completa | La tele se ve entera, sin barras de Chrome | | |

## 2. Sonido

El audio de la tele solo arranca después de pulsar una tecla o hacer clic en
el portátil (cartel «Pulsa cualquier tecla para activar el sonido»).

| # | Qué probar | Cómo | Resultado | Notas |
|---|---|---|---|---|
| 2.1 | Desbloqueo del sonido | Pulsar una tecla; el cartel desaparece | | |
| 2.2 | Efectos | Un acierto y un fallo en cualquier minijuego suenan | | |
| 2.3 | Voz del Bingo | La tele canta los números en español (necesita una voz en español instalada en Windows; anota cuál suena) | | |
| 2.4 | ¿Qué suena? | Los sonidos se oyen las tres veces y se reconocen | | |
| 2.5 | Penaltis | Ambiente de estadio, silbato y grada | | |
| 2.6 | Barracas | Música de feria en el menú y efectos al tirar | | |
| 2.7 | Botón 🔊 | Silencia y vuelve a sonar; se recuerda al reabrir | | |
| 2.7b | Música y presentador | La música de fondo gusta y baja cuando habla el presentador; explica cada juego en voz alta | | |
| 2.8 | Volumen de sobremesa | Se entiende con la familia hablando | | |

Huida, Karts y Obstáculos no tienen sonido propio: no es un fallo.

## 3. Rendimiento del 3D (fps por juego y calidad)

Dónde cambiar la calidad:

- **Huida, Karts y Obstáculos**: botón **«Gráficos: …»** en la tele (Alta →
  Media → Baja → 2D). La elección es común a los tres. Por defecto, Media.
- **Barracas**: botón **«Gráficos: …»** o **tecla G**. Por defecto, Alta.
- **Penaltis**: lista **«Calidad de la vista»** (Alta, Media, Baja, 2D). Por
  defecto, Media.

Dónde ver los fps (abre las herramientas de Chrome con F12 → Consola):

- **Penaltis** publica sus fps en el propio lienzo. Escribe en la consola:

  ```js
  document.querySelector('canvas.penal-lienzo').dataset.fps
  ```

- **Huida, Karts, Obstáculos y Barracas** no publican los fps. Pega esto una
  vez en la consola; escribe los fps de la página cada 5 segundos:

  ```js
  (() => {
    let cuadros = 0
    let desde = performance.now()
    const medir = ahora => {
      cuadros++
      if (ahora - desde >= 5000) {
        console.log('fps', Math.round(cuadros * 1000 / (ahora - desde)))
        cuadros = 0
        desde = ahora
      }
      requestAnimationFrame(medir)
    }
    requestAnimationFrame(medir)
  })()
  ```

- Si el 3D no arranca, la consola avisa («…se usa la vista 2D…») y el botón
  pone «Gráficos: 2D (sin WebGL)». Anótalo.

Si un juego va lento unos segundos, **baja la calidad él solo**. Para medir una
calidad concreta, elígela a mano: así ya no cambia. Apunta también si ha bajado
sola y hasta cuál. Karts es solo para dos.

Mide con la partida en marcha y 5 jugadores (con CPU si hace falta). Anota
los fps y si se ve fluido a ojo.

| Juego | Alta | Media | Baja | 2D | Calidad recomendada | Notas |
|---|---|---|---|---|---|---|
| Penaltis | | | | | | |
| Barracas · menú de feria | | | | | | |
| Barracas · dardos | | | | | | |
| Barracas · camellos | | | | | | |
| Huida por carriles | | | | | | |
| Karts | | | | | | |
| Obstáculos | | | | | | |

| # | Qué probar | Cómo | Resultado | Notas |
|---|---|---|---|---|
| 3.1 | La calidad se recuerda | Cambiarla, salir al menú y volver a entrar | | |
| 3.2 | Tecla G en Barracas | Cambia la calidad sin ratón | | |
| 3.3 | Temperatura y ventilador | Tras 15 min de 3D, ¿baja el rendimiento? | | |
| 3.4 | Mando fluido | Los móviles responden sin retraso mientras la tele pinta 3D | | |

## 4. Cámara (Foto reto)

La foto se hace con la cámara del sistema (no pide permiso de cámara a
Chrome), así que debería funcionar por HTTP. Hay que comprobarlo en cada
móvil.

| # | Qué probar | Cómo | Resultado | Notas |
|---|---|---|---|---|
| 4.1 | «📷 Hacer foto» | Abre la cámara trasera, se hace la foto y vuelve al juego | | |
| 4.2 | «🤳 Cámara frontal» | Abre la frontal (anota si abre la trasera) | | |
| 4.3 | Envío | La foto aparece en la tele antes de la votación. Segundos que tarda | | |
| 4.4 | Calidad en la tele | Se reconoce lo fotografiado a 1080p | | |
| 4.5 | Tiempo | ¿Dan los 40 s para hacer la foto sin levantarse? | | |
| 4.6 | «Saltar la foto» | Quien salta puede votar después | | |
| 4.7 | Al volver de la cámara | El mando no se ha recargado ni ha perdido la sala | | |

## 5. Micrófono (Tararea y Voces locas)

Por HTTP Chrome no da el micrófono a la página: el mando muestra **«🎙️ Grabar
con tu móvil»** y abre la grabadora del propio móvil. Lo que hay que
averiguar es **qué formato produce cada móvil** y si el servidor lo acepta.

El servidor acepta webm, ogg, mp4/m4a, mp3 y wav, hasta 400 KB. Otros
formatos (por ejemplo 3gp o amr) se rechazan.

Cómo ver el formato: en el portátil, F12 → Red, filtra por `audio`. En la
petición `POST /api/audio` mira la cabecera `Content-Type`, el tamaño y el
código de respuesta (200 bien; 413 pesa demasiado; 415 formato no admitido).

| Móvil | App que se abre al grabar | Content-Type | Tamaño (KB) | Respuesta | ¿Se oye en la tele? | Notas |
|---|---|---|---|---|---|---|
| 1 | | | | | | |
| 2 | | | | | | |
| 3 | | | | | | |
| 4 | | | | | | |
| 5 | | | | | | |

| # | Qué probar | Cómo | Resultado | Notas |
|---|---|---|---|---|
| 5.1 | Tararea: grabar | Clip de unos 8 s; la tele lo reproduce | | |
| 5.2 | Tararea: tiempo | ¿Dan los 26 s para abrir la grabadora, grabar y aceptar? | | |
| 5.3 | Voces locas: grabar | Clip de unos 6 s por persona; la tele los reproduce todos | | |
| 5.4 | Voces locas: tiempo | ¿Dan los 28 s con todos grabando a la vez? | | |
| 5.5 | Móvil sin app de grabación | ¿Qué ofrece Chrome? ¿Se puede seguir con «Sin micro, solo voto»? | | |
| 5.6 | Volumen | La grabación se entiende desde el sofá | | |
| 5.7 | Al volver de la grabadora | El mando no se ha recargado ni ha perdido la sala | | |

## 6. Sensores (Equilibrio y Caja fuerte)

Los tienen todos los perfiles menos el mando sencillo, si el móvil ha entrado por
la dirección con candado (`juegos.kbika.com`, ver el LEEME del instalador). Sin
candado salen las flechas. En la tele, la sala dice «🔒 Micro y movimiento de los
móviles, listos». Anota qué móviles muestran el candado y cuáles no.

| # | Qué probar | Cómo | Resultado | Notas |
|---|---|---|---|---|
| 6.1 | Equilibrio, movimiento | ¿Sensores o aviso y flechas? | | |
| 6.2 | Equilibrio, flechas | La bolita responde bien a las 4 flechas | | |
| 6.3 | Caja fuerte, movimiento | ¿Sensores o aviso y flechas? | | |
| 6.4 | Caja fuerte, flechas | La rueda se controla bien; se puede afinar al número | | |
| 6.5 | Caja fuerte, vibración | El móvil vibra al pasar por el número bueno | | |
| 6.6 | Mando limpio | En Equilibrio y Caja fuerte **no** debe salir un botón de grabar. Ver la nota 6.6 más abajo | | |
| 6.7 | Si hay sensores | Gestos pequeños de muñeca bastan, sentado | | |

**6.6 (arreglado):** el `break` que faltaba en `MANDO.INCLINAR` ya está puesto; si aun así sale la grabadora en Equilibrio o Caja fuerte, anótalo.

## 6 bis. Calibrar cada móvil (página «Probar mi móvil»)

Cada móvil tiene un micro y unos sensores distintos. Para no tocar código ni
leer consolas hay una página de prueba **para adultos** que enseña, en grande y
con barras, lo que mide el móvil y las mismas rayas (umbrales) que usan los
minijuegos. No entra en ninguna sala y nada sale del móvil.

Cómo abrirla, en cada móvil y **antes de empezar a jugar**:

1. Escanea el QR de la tele (pantalla del mando, sin elegir perfil todavía) y
   pulsa abajo **«🔧 Probar mi móvil (para adultos)»**. También vale escribir
   la dirección del mando terminada en `/play/prueba`.
2. Mira el cartel de arriba: **🔒 Conexión segura** o **🔓 Sin HTTPS**. Sin
   HTTPS Chrome no da micro ni sensores (los juegos usan botones) y solo se
   puede probar la cámara. Anótalo.
3. Pulsa **«▶ Empezar la prueba»** y acepta el permiso del micro si lo pide.
   Cada bloque dice su estado: **✅ Funciona**, **⛔ Sin permiso** (candado de
   la barra de direcciones → Permisos), **🔓 No hay HTTPS** o **❌ No
   disponible** (el móvil no tiene ese sensor o no da lecturas).
4. Al terminar pulsa **«⏹ Parar la prueba»** o **«← Volver al mando»**. El
   micro y los sensores solo están encendidos mientras dura la prueba y se
   apagan solos al bloquear el móvil o cambiar de pestaña.

Qué mirar y qué apuntar por móvil:

| Bloque | Qué hacer | Qué debe verse | Apunta |
|---|---|---|---|
| 🎤 Micro | Callados, con el ruido normal del salón | La barra se queda **a la izquierda de la raya «empieza»** e «inflaría al 0 %» | Nivel en silencio |
| 🎤 Micro | Hablar normal a un palmo | Sigue sin pasar la raya «empieza» (si la pasa, el globo se inflará solo) | Nivel hablando |
| 🎤 Micro | «Borrar máximo» y soplar fuerte y de cerca 2 s | La barra llega a la raya «máximo» (inflaría al 100 %) | Máximo visto |
| 📱 Postura | Dejar el móvil boca arriba, boca abajo, de pie y tumbado de lado | «Tu móvil está:» dice la postura y la barra de ese eje pasa la raya de 7,5 y se pone verde | Posturas que fallan |
| ↔️ Inclinación | Sentado, sujetar cómodo, «Poner a cero» y girar la muñeca | Quieto marca «mando 0 %»; con un gesto pequeño llega al 100 % (raya de 15°) | Grados cómodos de muñeca |
| 📷 Cámara | «Hacer foto de cerca» de algo rojo, verde y azul | El cuadro y el nombre coinciden con el color; viveza y brillo pasan su raya | Color que confunde |

**Ajuste del micro de cada móvil (sin tocar código).** Si al soplar fuerte la
barra no llega a «máximo» (o se pasa con solo hablar): «Borrar máximo», sopla
fuerte y de cerca 2 segundos y pulsa **«Guardar como ajuste de este móvil»**.
El móvil guarda un multiplicador (entre ×0,25 y ×4) en su propio Chrome y
**Infla el globo** lo aplica desde la siguiente partida. Comprueba después que
en silencio y hablando la barra sigue por debajo de «empieza». «Quitar ajuste»
lo deja como estaba. El ajuste no viaja al servidor y se pierde si se borran
los datos de navegación de ese móvil.

| Móvil | HTTPS | Micro: silencio / hablando / soplando | Ajuste guardado (×) | Posturas OK | Grados cómodos | Cámara OK |
|---|---|---|---|---|---|---|
| 1 | | | | | | |
| 2 | | | | | | |
| 3 | | | | | | |
| 4 | | | | | | |
| 5 | | | | | | |

**Si hay que cambiar un valor para todos los móviles**, están todos en un
único archivo, `core/compartido/calibracion.js`. Lo leen los minijuegos y la
página de prueba, así que las rayas de la página son siempre las del juego.
Díselo al orquestador con los números apuntados arriba:

| Constante | Valor | Qué es | Quién la usa | Síntoma para cambiarla |
|---|---|---|---|---|
| `SOPLIDO.UMBRAL` | 0,12 | Volumen a partir del que empieza a inflar | Infla el globo | El globo se infla con el ruido del salón → subir; hay que soplar demasiado para que empiece → bajar |
| `SOPLIDO.TOPE` | 0,5 | Volumen que infla al máximo | Infla el globo | Ningún móvil llega al máximo → bajar |
| `POSTURA.GRAVEDAD_MINIMA` | 7,5 m/s² | Gravedad sobre un eje para dar la postura por buena (unos 40° de margen) | ¡Ponlo así! | Cuesta que reconozca la postura → bajar; la da por buena a medias → subir |
| `INCLINAR.GRADOS_MAXIMOS` | 15° | Giro de muñeca que da el 100 % | Equilibrio, Pulso firme, Caja fuerte, Brújula del tesoro, carreras | Hay que girar demasiado → bajar; va muy nervioso → subir |
| `INCLINAR.ZONA_MUERTA` | 0,12 (±1,8°) | Temblor de la mano que no cuenta | Los mismos | Se mueve solo estando quieto → subir |
| `INCLINAR.SUAVIZADO` | 0,35 | Cuánto se suaviza el movimiento (0 lento, 1 directo) | Los mismos | Responde tarde → subir; tiembla → bajar |
| `INCLINAR.UMBRAL` | 0,04 | Cambio mínimo para volver a enviar | Los mismos | Normalmente no se toca |
| `COLOR.TOLERANCIA_TONO` | 60° | Distancia en la rueda de color a la que el parecido es 0 | Caza el color | Puntúa poco con fotos buenas → subir |
| `COLOR.VIVEZA_PLENA` | 0,45 | Viveza desde la que el color vale todo | Caza el color | Las fotos salen apagadas y puntúan poco → bajar |
| `COLOR.BRILLO_PLENO` | 0,35 | Brillo desde el que el color vale todo | Caza el color | Con poca luz puntúa poco → bajar |
| `COLOR.LADO_FOTO` | 32 | Puntos a los que se reduce la foto | Caza el color | No se toca |

No hay nada que calibrar en el móvil para Ritmo loco (se juega tocando la
pantalla, no con el micro), Tararea y Voces locas (graban un clip; ver §5) ni
Brújula del tesoro (no usa la brújula del móvil, sino la inclinación). La
física de Equilibrio, Pulso firme, Caja fuerte y Brújula (velocidades,
holguras) se calcula en el servidor, en el `server.js` de cada minijuego, y no
depende del móvil.

## 7. Reconexión

| # | Qué probar | Cómo | Resultado | Notas |
|---|---|---|---|---|
| 7.1 | Bloquear el móvil | Apagar la pantalla 20 s en mitad de un minijuego y volver | | |
| 7.2 | Cambiar de app | Ir a otra app y volver a Chrome | | |
| 7.3 | Wifi | Quitar la wifi 10 s y volver a ponerla. Segundos hasta recuperar | | |
| 7.4 | Recargar el mando | Recargar la página: ofrece «Entrar» con el perfil recordado y conserva los puntos | | |
| 7.5 | Dos pestañas | Abrir el mando en otra pestaña: la antigua avisa | | |
| 7.6 | El anfitrión se cae | Otro jugador pasa a ser anfitrión y la partida sigue | | |
| 7.7 | Caída en una carrera | En Karts, el kart del desconectado sigue solo | | |
| 7.8 | Parchís guardado | Cerrar KabiGames a mitad de un Parchís, abrir y reanudar | | |
| 7.9 | Nadie se queda colgado | Ningún jugador pasa más de 30 s sin poder hacer nada | | |

## 8. Partida rápida de KabiBuzzi

La partida rápida sortea 10 minijuegos y evita los de la última vez.

| # | Qué probar | Cómo | Resultado | Notas |
|---|---|---|---|---|
| 8.1 | Duración total | Cronometra desde «Empezar» hasta el podio | | min: |
| 8.2 | Segunda partida | Los 10 minijuegos son distintos de los de la primera | | |
| 8.3 | Puntos dobles | La última ronda lo anuncia y puntúa doble | | |
| 8.4 | Explicaciones | Se entienden leídas en voz alta; anota la que no | | |
| 8.5 | «¡Entendido!» | No se queda esperando a nadie para siempre | | |
| 8.6 | Con 2 jugadores | Se puede completar una partida rápida | | |
| 8.7 | Con 5 jugadores | Igual, sin esperas largas | | |
| 8.8 | Mando sencillo (Atxitxe) | Puede jugar todos los minijuegos que salgan | | |

Minijuegos que han salido y cuánto ha durado cada uno:

| Orden | Minijuego | Duración (min:s) | ¿Gustó? | Problemas |
|---|---|---|---|---|
| 1 | | | | |
| 2 | | | | |
| 3 | | | | |
| 4 | | | | |
| 5 | | | | |
| 6 | | | | |
| 7 | | | | |
| 8 | | | | |
| 9 | | | | |
| 10 | | | | |

## 9. Juegos grandes

Una partida de cada uno, con los jugadores que haya.

| Juego | Jugadores | Duración | Resultado | Notas |
|---|---|---|---|---|
| Bingo (30 bolas) | | | | |
| Quién es quién | | | | |
| Parchís (modo rápido) | | | | |
| Penaltis | | | | |
| Huida por carriles | | | | |
| Karts | | | | |
| Obstáculos | | | | |
| Barracas (con tómbola) | | | | |

Comprobaciones sueltas:

| # | Qué probar | Resultado | Notas |
|---|---|---|---|
| 9.1 | Penaltis con 1 persona: hay que añadir una CPU a mano; sin ella se queda en «Esperando a un rival» | | |
| 9.2 | Quién es quién con 3-5: torneo de duelos cortos; los demás ven quién juega | | |
| 9.3 | Obstáculos con 3 o más: el eliminado puede usar «👻 ¡Trampa!» | | |
| 9.4 | Bingo: Atxitxe y Amets tienen el marcado automático puesto | | |
| 9.5 | El globo del presentador no tapa nada importante | | |

## 10. Batería y comodidad

| # | Qué probar | Resultado | Notas |
|---|---|---|---|
| 10.1 | Batería gastada por móvil en una hora (% al empezar y al acabar) | | |
| 10.2 | La pantalla del móvil no se apaga mientras se juega | | |
| 10.3 | Los móviles no se calientan | | |
| 10.4 | Todo se juega sentado, sin gestos amplios | | |
| 10.5 | Los textos del mando se leen sin gafas de cerca | | |

## 11. Resumen de la noche

| Pregunta | Respuesta |
|---|---|
| Lo que mejor ha funcionado | |
| Lo que hay que arreglar antes de la próxima | |
| Calidad gráfica que se queda puesta en cada juego | |
| Formatos de audio que hay que admitir | |
| ¿Hace falta HTTPS para los sensores? | |
| Minijuegos que quitar de la partida rápida | |
