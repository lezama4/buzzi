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
La conexión de este servicio al contexto de los minijuegos de KabiBuzzi aún está
pendiente: actualmente `ctx.contenido(nombre)` carga el banco legado.

Antes de entregar, ejecuta `npm run validar` y corrige los errores; revisa también
los avisos y el contenido manualmente.
