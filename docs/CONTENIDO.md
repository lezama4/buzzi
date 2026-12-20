# Guía de contenido

## Dónde guardar los bancos

Cada minijuego de KabiBuzzi guarda sus archivos JSON en `apps/buzzi/data/<id>/`.
Consulta un banco existente del mismo minijuego para usar sus campos y niveles.
Las frases compartidas del presentador van en `core/presentador/frases/<tipo>.json`.

## Formato

Los bancos son arrays JSON de objetos; los campos concretos dependen del juego.
Por ejemplo, una frase del presentador usa:

```json
[
  { "texto": "¡Qué gran jugada, {nombre}!", "tono": "animo" }
]
```

Para preguntas o datos con respuesta real, añade `fuente` y `verificado`:

```json
[
  { "pregunta": "¿Cuál es la capital de Francia?", "respuesta": "París", "fuente": "Fuente consultada", "verificado": true }
]
```

Comprueba la respuesta y su fuente antes de marcar `verificado: true`; solo deben
entrar en partida datos verificados. El validador actual no comprueba por sí solo
la veracidad ni todos los campos de los bancos nuevos: revísalos manualmente.

## Qué contenido elegir

- Preguntas y datos sencillos para un niño de 10 años. Temas favoritos: Harry Potter,
  Dragoi Bola y fútbol actual; en fútbol se permite algo más de dificultad.
- Humor blanco; nunca bromas sobre el físico, la edad o temas delicados.
- Sin recursos ni peticiones externas durante el juego.

## Sin repeticiones

El servicio de contenido registra colecciones y calcula un id estable a partir del
texto normalizado cuando el elemento no trae uno. El juego pide elementos no usados
con `ctx.contenido.elegir(coleccion, cantidad, opciones)` y llama a
`ctx.contenido.mostrado(coleccion, id)` **cuando los muestra**, no al elegirlos.
El historial se guarda por perfil, entre sesiones. No elijas directamente del JSON
con `Math.random`. La demo y la ronda de prueba usan contenido de demostración.

## Bancos de F3

- **¿Qué es esto?**: 120 imágenes (60 fáciles y 60 normales). Cinco por partida,
  alternando niveles y usando el otro si se agota uno. Hay 24 partidas completas.
- **¿Quién es más probable que…?**: 120 frases, cinco por partida, para 24 partidas
  con un mínimo de tres participantes humanos.
- **Bingo**: `apps/bingo/presentador/cantes.json` es una lista de 90 listas, una por
  bola (la posición 0 es la bola 1), con **al menos 3 cantes** cada una: remates
  cortos (menos de 60 caracteres), con rima o chiste blanco, y ninguno repetido en
  todo el archivo (`npm run validar` lo comprueba). La tele dice "¡El N!" y el cante.
  Primero salen los que no se han oído esa noche; agotados los de una bola, vuelve
  el más antiguo, así que nunca sale una bola sin cante. La voz depende de que haya
  una voz española local; el texto de la bola no necesita conexión.
  Los comentarios entre bola y bola salen de `core/presentador/frases/bingo-*.json`
  y de los núcleos `bingo-*` de `core/presentador/piezas.json` (ARQUITECTURA §10).

Cada minijuego con banco declara `elementosPorPartida`. La preparación avisa
cuando quedan menos de dos partidas completas. Si se agota, la partida rápida
lo omite y la selección manual pide cambiarlo. Las rondas de prueba usan
`demo.json` sin consumir el banco real.

Antes de entregar, ejecuta `npm run validar` y corrige los errores; revisa también
los avisos y el contenido manualmente.

## Bancos de F4

- **Dibuja y acierta:** el banco `pictionary-equipos/palabras.json` contiene 150 palabras fáciles y 150 normales. Las dos modalidades comparten historial, no demos. Cada turno elige cuatro candidatas y marca solo la palabra que ve el dibujante. Los perfiles infantiles y de control sencillo reciben palabras fáciles mientras haya cuatro disponibles. La variante por equipos no se activa en F4.
- **Zoom extremo:** 60 imágenes (30 por nivel), distintas de las de ¿Qué es esto? y de las demos. Tres por partida, hasta 20 partidas sin repetir.
- **Teléfono escacharrado:** 60 frases manuales y 81 combinaciones de sujeto, acción, lugar y giro. Cada jugador recibe una sugerencia de cada banco disponible. Con cinco jugadores hay 12 partidas completas con las dos fuentes. Las sugerencias consumen historial al mostrarse, no al elegirlas. Para regenerar las combinaciones, ejecutar `node apps/buzzi/minijuegos/telefono-escacharrado/plantillas.js > apps/buzzi/data/telefono-escacharrado/plantillas.json` y validar el resultado.
- **¿Qué suena?:** 30 motivos de síntesis local en `que-suena/sonidos.json` más una demo independiente. Tres por partida, diez partidas sin repetir. Cada identificador corresponde a un motivo en la vista de tele. La pista se muestra desde la segunda escucha o desde el principio si la tele no tiene audio activo.

## Bancos de F5

- **Dibuja en equipo** comparte las 300 palabras y el historial de Dibuja y acierta. Usa su propio `demo.json`. La palabra secreta se marca al enviarla al dibujante y las opciones cuando se muestran por primera vez. La prueba no consume el banco. Un grupo de cinco juega hasta seis turnos de cuatro palabras.
- **¿Cuál es más? y Ordénalos** generan en memoria 40 combinaciones distintas por juego desde `apps/buzzi/comparaciones.js`. Son tres rondas por partida, por lo que hay 13 partidas completas por banco. Se conserva el identificador de cada combinación aunque cambie el orden visual de sus cuatro tarjetas.
- Cada valor se comprueba por multiplicación de grupos y cantidad por grupo, con la misma unidad y sin empates. Las figuras cuentan los lados por separado. Las pruebas contrastan las operaciones y el número de lados, y verifican que los bancos no se solapen. Al añadir ejemplos, conservar la fuente, el indicador de verificación y las demos independientes.
