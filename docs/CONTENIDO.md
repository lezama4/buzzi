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
- **Bingo**: un remate por bola del 1 al 90 en `apps/bingo/presentador/cantes.json`.
  Si ya se usó el remate, se anuncia solo el número. La voz depende de que haya
  una voz española local; el texto de la bola no necesita conexión.

Cada minijuego con banco declara `elementosPorPartida`. La preparación avisa
cuando quedan menos de dos partidas completas. Si se agota, la partida rápida
lo omite y la selección manual pide cambiarlo. Las rondas de prueba usan
`demo.json` sin consumir el banco real.

Antes de entregar, ejecuta `npm run validar` y corrige los errores; revisa también
los avisos y el contenido manualmente.
