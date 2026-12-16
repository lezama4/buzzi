BUZZI — Decisión de arquitectura, infraestructura y despliegue autónomo

1. Rol y objetivo

Actúa como arquitecto técnico y orquestador principal del proyecto BUZZI.

Tras una revisión técnica independiente y una valoración de las alternativas de infraestructura, la decisión del propietario es priorizar la calidad de juego, la autonomía y la independencia de Internet.

La arquitectura elegida es D+: servidor de juego local en el portátil de la casa donde se juega, desarrollo mediante agentes en el PC de Desarrollo y distribución automática de versiones estables mediante GitHub privado.

Antes de implementar, revisa el estado actual del proyecto, adapta la documentación, identifica las tareas afectadas y organiza el trabajo de los agentes.

2. Relación con documentos anteriores

- Este documento SUSTITUYE la sección B de docs/AMPLIACION_03.md (cambios en caliente, recarga entre rondas, despliegue con copia al portátil), si existe.
- La sección A de docs/AMPLIACION_03.md (presentador vivo con IA mediante NaN Builders) sigue vigente, con lo indicado en el punto 13 de este documento.
- En docs/AMPLIACION_02.md queda eliminado el control con mandos físicos (Gamepad API): decisión del propietario, los únicos mandos son móviles y tablets Android. Se mantienen los controles normal, sencillo y por movimiento, y el ajuste asistido.
- Si hay contradicciones entre documentos anteriores y este, prevalece este.

3. Contexto del proyecto

Carpeta: "AI/Koldo/Buzzi".

BUZZI es una plataforma de juegos familiares estilo Buzz!/Jackbox:

- La televisión muestra el juego.
- Los móviles y tablets Android funcionan como mandos mediante Chrome. No se utilizan mandos físicos ni otros dispositivos.
- No se instala ninguna aplicación en los mandos.
- Entre uno y cinco jugadores.
- Cinco perfiles familiares fijos.
- Un niño de 10 años y una persona adulta con dificultades para manejar pantallas táctiles (el control sencillo y el ajuste asistido son su solución).
- Se juega sentado en el sofá.
- Controles normales, sencillos y por movimiento.
- Detección de capacidades de cada dispositivo.
- Juegos de preguntas, reflejos, Bingo, Parchís, Quién es quién, Penaltis, carreras, karts, obstáculos y barracas de feria.
- Presentador autónomo con IA mediante NaN Builders y banco local de frases.

Stack actual:

- Node.js.
- Express.
- Socket.IO.
- HTML/CSS/JavaScript vanilla.
- Three.js para los futuros juegos 3D.
- Servidor autoritativo para tiempos, física, puntuaciones y estado de partida.

Mantener las decisiones funcionales ya aprobadas. Este cambio afecta principalmente a infraestructura, distribución, continuidad y gobierno de agentes.

4. Arquitectura definitiva: D+

4.1. Servidor de juego local

El servidor de producción de BUZZI se ejecutará en el portátil situado en la casa donde se juega.

Este portátil:

- Está conectado a la televisión mediante HDMI.
- Está conectado a la red doméstica.
- Ejecuta el servidor Node.js y Socket.IO.
- Abre automáticamente la interfaz de televisión en el navegador.
- Sirve las interfaces de los mandos a través de la LAN.
- Conserva el estado autoritativo de las partidas.
- Almacena localmente los datos persistentes.
- Ejecuta el actualizador automático.
- Dispone de todos los recursos necesarios para jugar sin Internet.

Los móviles y tablets se conectarán directamente al portátil mediante la red local.

El tráfico de pulsaciones, sensores, movimiento, física, puntuaciones y estados del juego no debe pasar por Internet, GitHub, Cloudflare ni ningún servidor externo.

4.2. Desarrollo en el PC de Desarrollo

El entorno de desarrollo y los agentes se ejecutan en el PC de Desarrollo, donde están actualmente. No trasladar Herdr ni los agentes a otro equipo. El VPS del propietario NO forma parte de la arquitectura de BUZZI.

El PC de Desarrollo está en una casa distinta de donde se juega. Solo necesita Internet para publicar versiones en GitHub.

Mantener el equipo actual:

- Claude: arquitecto, director y orquestador.
- Codex SOL: ejecutor técnico.
- Codex TERRA: ejecutor técnico.
- Herdr App: gestión y supervisión de agentes.

Claude podrá incorporar ejecutores adicionales cuando esté justificado.

El lugar donde se desarrolla BUZZI debe ser completamente independiente del lugar donde se ejecutan las partidas.

Si el PC de Desarrollo se apaga, BUZZI debe continuar funcionando normalmente en el portátil. Solo quedan en pausa los cambios nuevos.

4.3. GitHub privado

Utilizar un repositorio privado como canal de distribución de versiones estables.

Diferenciar claramente:

- Ramas de desarrollo.
- Worktrees de los agentes.
- Rama principal integrada.
- Versiones estables autorizadas para producción.

Un commit en main no debe implicar automáticamente una actualización del portátil.

La publicación de una versión estable será responsabilidad del orquestador, tras superar las validaciones correspondientes.

El portátil tendrá permisos exclusivamente de lectura sobre el repositorio o los artefactos de distribución.

No almacenar credenciales de escritura de GitHub en el portátil de producción.

5. Requisito fundamental: funcionamiento sin Internet

BUZZI debe funcionar completamente en local aunque:

- El PC de Desarrollo esté apagado.
- GitHub esté inaccesible.
- Internet se interrumpa.
- Los agentes estén desconectados.
- NaN Builders no responda.
- Existan problemas con servicios DNS externos.

Siempre que el portátil y la red local funcionen, los jugadores deben poder iniciar nuevas partidas y continuar las existentes.

Internet únicamente será necesario para:

- Recibir actualizaciones.
- Utilizar las capacidades externas del presentador IA.
- Renovar certificados cuando corresponda.
- Descargar contenido adicional autorizado.

Ninguna de estas operaciones puede bloquear el inicio o desarrollo de una partida.

Todos los recursos necesarios deberán estar disponibles localmente:

- Dependencias de Node.js.
- Three.js y otras librerías autorizadas.
- Fuentes.
- Imágenes.
- Modelos 3D.
- Sonidos.
- Música.
- Preguntas.
- Bancos de contenido.
- Frases del presentador.
- Configuración de perfiles.
- Recursos gráficos de los juegos.

Prohibido depender de CDN o recursos externos durante la ejecución normal de los juegos.

6. Experiencia de usuario y autonomía

El propietario no programa, no edita archivos, no ejecuta comandos y no administra manualmente los despliegues.

La experiencia objetivo es:

1. Encender el portátil.
2. BUZZI arranca automáticamente.
3. La televisión muestra el menú principal.
4. Los jugadores escanean un QR o utilizan una dirección conocida.
5. Seleccionan su perfil.
6. Comienzan a jugar.

El servidor debe arrancar automáticamente con el sistema operativo.

Evaluar el mecanismo adecuado según el sistema operativo real del portátil:

- Servicio systemd en Linux.
- Servicio o tarea de inicio apropiada en Windows.

Configurar recuperación automática del servicio ante fallos.

La interfaz de televisión debe poder abrirse automáticamente en pantalla completa o modo quiosco.

Evitar que una suspensión automática del portátil interrumpa la sesión.

El propietario no debe tener que iniciar manualmente terminales, servidores, scripts ni procesos de actualización.

7. Actualizaciones automáticas

7.1. Canal de peticiones y flujo completo

Canal: el propietario prepara cada petición conversando con Claude en la app de Claude (fuera de Herdr), y pega el prompt resultante directamente en el panel del orquestador en Herdr. Las peticiones llegan siempre así, también durante una noche de juegos.

Ejemplo de petición:

«Haz que la barra de potencia de Penaltis sea más grande».

Flujo esperado:

1. El orquestador recibe la petición en Herdr y la interpreta.
2. Delega en SOL, TERRA u otro ejecutor (o la resuelve directamente si es muy pequeña).
3. El ejecutor trabaja en un worktree independiente.
4. Se realizan pruebas.
5. El orquestador revisa los cambios.
6. Se genera una versión estable.
7. Se publica en GitHub privado.
8. El portátil detecta la nueva versión.
9. Descarga y prepara la actualización en segundo plano.
10. Espera un punto seguro.
11. Guarda el estado necesario de la sesión.
12. Activa la nueva versión.
13. Comprueba su funcionamiento.
14. La televisión y los mandos se reconectan automáticamente.
15. Los jugadores continúan utilizando BUZZI.

No requerir intervención técnica del propietario.

7.2. Velocidad

Objetivo desde que una versión estable ha sido publicada:

- Detección: aproximadamente 5-10 segundos.
- Descarga y preparación: segundos o pocos minutos, dependiendo del tamaño.
- Activación de una actualización pequeña: objetivo de 5-15 segundos.
- Actualizaciones grandes: preparación en segundo plano y activación cuando estén listas.

Estos tiempos son objetivos que deberán medirse, no garantías previas a la implementación.

Evaluar un manifiesto ligero de versiones, ETag, comprobaciones condicionales y mecanismos que respeten los límites de GitHub.

No descargar continuamente el repositorio completo.

No reinstalar todas las dependencias si no han cambiado.

No recompilar recursos innecesariamente.

No realizar actualizaciones parciales que dejen una combinación incompatible de frontend y backend.

7.3. Puntos seguros

DECISIÓN EXPRESA DEL PROPIETARIO:

Nunca se interrumpirá una partida activa para desplegar cambios.

Las actualizaciones se activarán exclusivamente:

- Al terminar una partida.
- Al regresar al menú principal.
- Durante un descanso explícito en el que no exista una ronda activa.

Mientras se juega, el sistema puede descargar, verificar y preparar versiones, pero nunca sustituir el código en ejecución.

Consecuencia aceptada por el propietario: un cambio pedido durante una partida larga (por ejemplo, un Parchís) no se verá hasta que esa partida termine.

Si existe una actualización preparada, mostrar un indicador discreto.

No confundir un cambio de ronda dentro de una partida con un punto seguro, salvo que el juego defina expresamente ese estado como seguro y no se pierda ningún progreso.

La prioridad absoluta es proteger la experiencia de juego.

7.4. Simplicidad

No necesitamos recarga dinámica de código durante una partida.

No introducir inicialmente:

- Kubernetes.
- Redis.
- Microservicios innecesarios.
- Replicación distribuida de partidas.
- Migración en vivo de procesos.
- Blue-green permanente.
- Hot Module Replacement en producción.
- Nodemon como mecanismo de producción.
- Tailscale como requisito de funcionamiento o despliegue.

Utilizar releases independientes, checkpoints y reinicios controlados.

8. Persistencia y continuidad

El estado de la partida activa seguirá siendo autoritativo en el servidor.

Sin embargo, la información necesaria para continuar una noche de juegos deberá persistirse en disco en puntos seguros.

Conservar entre actualizaciones:

- Identificador de sesión.
- Código de sala.
- Perfiles familiares.
- Identidad y credenciales de reconexión de los dispositivos.
- Avatares.
- Configuración de mandos.
- Jugadores participantes.
- Puntuación acumulada de la noche.
- Clasificaciones.
- Historial de preguntas.
- Contenido ya utilizado.
- Récords.
- Estadísticas.
- Preferencias.
- Configuración del presentador.

Utilizar escrituras atómicas y un formato de persistencia versionado.

Evitar corrupción de datos si se produce un apagado inesperado.

No es obligatorio recuperar exactamente el mismo instante de una carrera tras un fallo eléctrico. Sí debe poder recuperarse la última sesión válida y continuar desde un punto coherente.

La televisión y los mandos deberán reconectarse automáticamente después de una actualización.

No obligar a los jugadores a volver a escanear el QR o seleccionar su perfil.

9. Releases, validación y rollback

El actualizador no debe ejecutar un git pull directamente sobre la carpeta activa de producción.

Diseñar un sistema equivalente a:

- Releases versionadas e independientes.
- Directorio de datos persistentes separado.
- Directorio de configuración local separado.
- Identificación de la versión activa.
- Conservación de la última versión estable anterior.
- Descarga y preparación en directorio temporal.
- Verificación de integridad.
- Activación controlada.
- Comprobación de salud.
- Rollback automático.

Cada release deberá identificar:

- Versión.
- Commit Git.
- Fecha.
- Dependencias.
- Compatibilidad de protocolo.
- Versión del formato de persistencia.
- Checksums de los artefactos.

Antes de publicar:

- Ejecutar npm test.
- Ejecutar npm run validar.
- Ejecutar bots con 1, 3 y 5 jugadores.
- Realizar las pruebas específicas de los juegos modificados.
- Comprobar compatibilidad entre frontend y backend.
- Comprobar que la actualización no pierde datos.
- Realizar pruebas de navegador cuando afecte a interfaces.

Añadir endpoints de salud y versión, sin exponer información sensible.

Si la nueva versión no arranca, falla la comprobación de salud o presenta una incompatibilidad crítica:

1. Detener la versión defectuosa.
2. Restaurar la última versión estable.
3. Recuperar los datos compatibles.
4. Reconectar automáticamente televisión y mandos.
5. Notificar el incidente al orquestador y al propietario (punto 14).
6. Evitar reinstalar repetidamente la misma versión defectuosa.

Las migraciones de datos deberán ser compatibles con rollback o disponer de una copia recuperable previa.

10. HTTPS local y sensores Android

Este es uno de los puntos que debe estudiarse cuidadosamente antes de implementar.

Los sensores de movimiento y determinadas APIs de Chrome requieren un contexto seguro.

El objetivo es disponer de HTTPS local sin instalar certificados manualmente en cada móvil o tablet y sin depender de Internet durante las partidas.

El propietario dispone del dominio kbika.com.

Evaluar el uso de:

"juegos.kbika.com"

La solución preferente a estudiar será:

- Certificado TLS públicamente confiable.
- Emisión mediante Let's Encrypt y validación DNS-01.
- Certificado instalado en el portátil.
- Resolución local del dominio hacia la IP privada del portátil.
- Reserva DHCP para mantener estable la IP del servidor.
- DNS local o resolución equivalente compatible con Android Chrome.
- Renovación automática del certificado cuando haya Internet.

No asumir que un registro DNS público apuntando a una IP privada garantiza el funcionamiento offline.

Evaluar expresamente:

- DNS rebinding.
- DNS privado de Android.
- DNS seguro de Chrome.
- Comportamiento del router.
- Resolución cuando Internet está caído.
- Validez y renovación de certificados.
- Funcionamiento al cambiar de casa o red wifi.
- Disponibilidad de sensores en los dispositivos reales.

No utilizar Cloudflare Tunnel como transporte obligatorio del tráfico de juego.

No abrir puertos del router para hacer accesible BUZZI desde Internet.

No exponer el servidor local públicamente.

Si HTTPS o los sensores no están disponibles:

- El juego seguirá funcionando.
- Los mandos ofrecerán automáticamente controles táctiles alternativos.
- El sistema informará de que el movimiento no está disponible.
- No se bloqueará el acceso al juego.

Estudiar una dirección local HTTP de recuperación que funcione incluso sin resolución DNS externa.

Las funciones de Wake Lock, cámara, vibración y sensores deberán detectar sus capacidades reales y degradarse correctamente.

No dar por hecho que todos los móviles y tablets Android disponen de giroscopio o vibración.

11. Latencia, reflejos y juegos en tiempo real

La elección de servidor local busca precisamente reducir latencia y mejorar la equidad.

El servidor seguirá siendo la única fuente de verdad.

Revisar el código actual:

- core/servidor/index.js
- core/servidor/red.js
- core/servidor/salas.js
- core/servidor/partida.js
- core/servidor/registro.js
- apps/buzzi/minijuegos/semaforo/server.js

La revisión independiente ha detectado:

- Uso de Date.now() para registrar pulsaciones.
- Bucle general del servidor de 100 ms.
- Salas mantenidas en memoria.
- URLs construidas mediante IP local y HTTP.
- Módulos de juego cargados al iniciar el servidor.

No modificar indiscriminadamente estas piezas sin respetar los contratos existentes.

Objetivos técnicos

- Reloj monotónico para mediciones temporales.
- Identificación de rondas y secuencias de acciones.
- Medición de RTT y variabilidad por dispositivo.
- Detección de mandos con conexiones deficientes.
- Motor de simulación a frecuencia fija para juegos en tiempo real.
- Frecuencia inicial de referencia de 30 Hz para carreras.
- Interpolación visual en la televisión.
- Separación entre frecuencia de simulación, transmisión y renderizado.
- Descarte de entradas de movimiento obsoletas.
- Movimiento limitado a 20-30 Hz y únicamente cuando sea necesario.
- Eventos fiables para pulsaciones, acciones definitivas y resultados.
- Estados de física compactos.

No introducir compensaciones de latencia agresivas sin medir primero la red local.

En juegos de reflejos, estudiar empates técnicos cuando la diferencia esté dentro del margen de incertidumbre de la medición.

Mantener separadas las ayudas de accesibilidad y la compensación de red.

Objetivos orientativos:

- RTT local habitual inferior a 15 ms.
- RTT p95 inferior a 30 ms.
- Jitter reducido.
- Ausencia de retrasos perceptibles en controles.
- Simulación estable durante las partidas.

Validar estos objetivos con dispositivos reales.

12. Seguridad

Aunque BUZZI funcione en LAN, no debe asumir que cualquier dispositivo conectado a la wifi tiene permisos administrativos.

La revisión independiente ha detectado que el código actual permite recuperar la pantalla principal mediante el código de sala, sin una credencial específica de anfitrión.

Corregir este comportamiento.

Implementar proporcionalmente:

- Credencial de propietario o anfitrión.
- QR de invitación.
- Tokens de sesión.
- Reconexión autenticada.
- Protección contra apropiación de perfiles.
- Protección contra apropiación de la televisión.
- Límites de jugadores y salas.
- Caducidad de sesiones.
- Validación de mensajes.
- Límites de tamaño y frecuencia.
- Protección de operaciones administrativas.

Mantener una experiencia extremadamente sencilla para los familiares.

No exigir cuentas individuales, contraseñas complejas ni procesos de autenticación repetitivos a los jugadores.

El portátil solo deberá aceptar conexiones de juego desde la red local autorizada.

Revisar las reglas de cortafuegos.

Las credenciales de GitHub, certificados y claves de NaN deberán almacenarse fuera del repositorio y de los recursos públicos.

Crear .env.example sin valores secretos reales.

No exponer secretos en logs, respuestas HTTP, JavaScript del navegador ni mensajes Socket.IO.

No enviar fotografías familiares, especialmente del menor, a proveedores externos sin autorización expresa.

13. Presentador autónomo con IA

Mantener el objetivo del presentador autónomo (sección A de AMPLIACION_03, si existe):

- Comentarios espontáneos.
- Piques amistosos.
- Chistes.
- Reacciones a jugadas.
- Celebraciones.
- Comentarios personalizados.
- Narración de momentos importantes.
- Humor familiar apropiado para un niño de 10 años.

Utilizar NaN Builders cuando esté disponible.

La comunicación con la API será exclusivamente desde el backend del portátil.

El presentador nunca podrá bloquear el motor de juego esperando una respuesta externa.

Implementar:

- Cola asíncrona.
- Timeout.
- Límites de consumo.
- Control de frecuencia.
- Prioridades.
- Banco local de frases.
- Respaldo automático sin Internet.
- Prevención de repeticiones.
- Recuperación automática cuando vuelva la conectividad.

Si NaN falla, la familia debe poder seguir jugando sin ninguna intervención.

El presentador local debe conservar suficiente variedad y personalidad para que la experiencia offline resulte satisfactoria.

14. Gobierno de agentes

Claude (orquestador) mantiene el gobierno del proyecto.

Responsabilidades:

- Interpretar las solicitudes del propietario.
- Planificar.
- Dividir tareas.
- Delegar.
- Supervisar.
- Revisar.
- Integrar.
- Validar.
- Autorizar releases.
- Gestionar bloqueos.
- Informar de resultados.

SOL y TERRA trabajan en worktrees independientes en el PC de Desarrollo.

No modificar directamente la carpeta de producción del portátil.

No realizar cambios fuera de los archivos autorizados.

No publicar versiones sin superar las pruebas correspondientes.

No confundir actividad con progreso.

Cada tarea debe tener:

- Objetivo concreto.
- Archivos permitidos.
- Restricciones.
- Criterios de aceptación.
- Pruebas.
- Resultado verificable.

El propietario quiere pedir cambios mediante lenguaje natural, incluso durante una noche de juegos, y recibir resultados sin ejecutar comandos. Las peticiones llegan como prompts pegados en el panel del orquestador en Herdr (punto 7.1).

Canal de avisos: el panel del orquestador en Herdr, que el propietario consulta desde la app de Herdr. Los agentes deberán informar, con mensajes breves, cuando:

- Comienzan un cambio solicitado.
- Existe un bloqueo.
- El cambio está validado.
- La actualización está publicada.
- La actualización ha sido aplicada en el portátil (si el portátil puede notificarlo; si no, indicar que se aplicará en el próximo punto seguro).
- Se ha producido un rollback.

Al terminar cada petición, dejar un resumen de 3-5 líneas que el propietario pueda copiar para comentarlo con Claude en la app.

No informar continuamente de actividad irrelevante.

No crear canales de comunicación adicionales (Telegram, bots, webhooks, correo) salvo que el propietario lo pida expresamente.

15. Experiencia de actualización en la televisión

Durante una partida, no mostrar ventanas que interrumpan el juego.

Si hay una actualización preparada, utilizar un indicador discreto.

En un descanso, mostrar una pantalla breve integrada visualmente con BUZZI.

Ejemplo:

¡BUZZI mejora!

Estamos preparando la siguiente partida.

Vuestros puntos están a salvo.

La actualización debe incluir:

- Información visual sencilla.
- Reconexión automática.
- Conservación de la sesión.
- Recuperación automática ante errores.

No mostrar terminales, trazas de errores ni mensajes técnicos a los jugadores.

El propietario podrá consultar la versión instalada y el estado de las actualizaciones desde una sección administrativa sencilla.

16. Documentación que debe revisarse

Antes de implementar, leer:

- docs/AMPLIACION_01.md
- docs/AMPLIACION_02.md
- docs/AMPLIACION_03.md, si existe.
- docs/ARQUITECTURA.md
- docs/TAREAS.md
- AGENTS.md
- CLAUDE.md
- package.json
- config.json
- .env.example, si existe.
- .gitignore
- Código del núcleo.
- Pruebas existentes.
- Estado de los worktrees activos.

La revisión independiente del 16/12/2026 no encontró AMPLIACION_03.md ni .env.example en la raíz principal del proyecto. Comprobar si se han creado posteriormente y aplicar el punto 2.

AMPLIACION_02.md

Actualizar:

- Arquitectura LAN como modo principal.
- HTTPS local.
- Dominio.
- Certificados.
- Resolución DNS offline.
- Detección de sensores.
- Controles alternativos.
- Latencia.
- Movimiento.
- Frecuencia de simulación.
- Funcionamiento sin Internet.

Eliminar las referencias a mandos físicos (decisión del propietario: solo móviles y tablets) y cualquier referencia a una arquitectura que dependa de un VPS o servidor externo para ejecutar el juego.

AMPLIACION_03.md

Crear o actualizar como contrato de infraestructura, distribución y despliegue. Si existe con secciones A y B, conservar la sección A (presentador IA) y sustituir la sección B por este contrato.

Incluir:

- Arquitectura D+.
- Servidor local.
- Desarrollo en el PC de Desarrollo.
- GitHub privado.
- Publicación de releases.
- Actualizador automático.
- Puntos seguros.
- Persistencia.
- Reconexión.
- Rollback.
- Arranque automático.
- Seguridad.
- Copias de seguridad.
- Funcionamiento offline.
- Canal de peticiones y avisos.
- Gobierno de agentes.
- Criterios de aceptación.

ARQUITECTURA.md

Actualizar los contratos afectados sin romper innecesariamente el trabajo existente.

AGENTS.md y CLAUDE.md

Incorporar las reglas de gobierno, validación y publicación.

TAREAS.md

Reorganizar las tareas necesarias respetando las dependencias y las tareas actualmente en ejecución.

Configuración

Resolver inconsistencias detectadas:

- El contrato establece entre uno y cinco jugadores, pero config.json admitía ocho.
- Algunas instrucciones de pruebas todavía mencionaban ocho jugadores.
- Algunas referencias documentales correspondían a la arquitectura anterior al refactor R.1.

No eliminar funcionalidades aprobadas por el propietario.

17. Pruebas obligatorias de aceptación

La arquitectura no se considerará terminada únicamente porque los tests unitarios estén en verde.

Validar:

Funcionamiento

- [ ] Inicio automático del servidor.
- [ ] Inicio automático de la interfaz de televisión.
- [ ] Conexión mediante QR.
- [ ] Cinco mandos Android (móviles y tablets) simultáneos.
- [ ] Partidas con 1, 3 y 5 jugadores.
- [ ] Control sencillo.
- [ ] Control normal.
- [ ] Control por movimiento.
- [ ] Tablet sin giroscopio.
- [ ] Dispositivo sin vibración.

Independencia

- [ ] Arranque sin Internet.
- [ ] Partida completa sin Internet.
- [ ] Continuidad de partida al desconectar Internet.
- [ ] Funcionamiento con el PC de Desarrollo apagado.
- [ ] Funcionamiento con GitHub inaccesible.
- [ ] Presentador local cuando NaN no responde.
- [ ] Ausencia de dependencias externas obligatorias.

Actualizaciones

- [ ] Detección automática de una release.
- [ ] Descarga en segundo plano.
- [ ] Una descarga no perjudica la partida.
- [ ] Ningún reinicio durante una partida activa.
- [ ] Activación automática en un punto seguro.
- [ ] Conservación de perfiles.
- [ ] Conservación de puntuaciones.
- [ ] Conservación de la sala.
- [ ] Reconexión automática de mandos.
- [ ] Reconexión automática de la televisión.
- [ ] Rollback ante una versión defectuosa.
- [ ] Recuperación tras una descarga incompleta.
- [ ] Recuperación tras un apagado durante una actualización.
- [ ] No reinstalación repetitiva de una versión fallida.
- [ ] Simulacro completo: petición pegada en Herdr → versión publicada → aplicada en el portátil en el siguiente punto seguro, midiendo los tiempos.

Rendimiento

- [ ] Medición de RTT por dispositivo.
- [ ] Medición de jitter.
- [ ] Prueba real de Semáforo.
- [ ] Equidad de pulsaciones.
- [ ] Simulación estable a 30 Hz cuando corresponda.
- [ ] Ausencia de retrasos perceptibles.
- [ ] Actualización en segundo plano sin afectar al rendimiento.
- [ ] Rendimiento 3D adecuado en el portátil.

Seguridad

- [ ] Imposibilidad de apropiarse de la televisión sin autorización.
- [ ] Imposibilidad de apropiarse de un perfil ocupado.
- [ ] Secretos inaccesibles desde el navegador.
- [ ] Credenciales GitHub de solo lectura en el portátil.
- [ ] Servidor no expuesto a Internet.
- [ ] Restauración de datos persistentes.
- [ ] Copias de seguridad verificadas.

18. Restricciones generales

- No convertir BUZZI en un servicio público.
- No usar el VPS ni ningún servidor externo para ejecutar BUZZI ni a sus agentes.
- No depender de Internet para jugar.
- No depender de Tailscale.
- No abrir puertos públicos en el router doméstico.
- No duplicar el proyecto en dos bases de código.
- No introducir sobreingeniería.
- No interrumpir partidas activas.
- No trasladar tareas técnicas al propietario.
- No modificar otros proyectos del PC de Desarrollo.
- No utilizar infraestructura corporativa de Berritzen.
- Mantener BUZZI dentro del entorno personal.
- No inventar resultados de pruebas.
- No dar por resuelto el HTTPS local hasta verificarlo en dispositivos reales.
- No añadir soporte de mandos físicos.

19. Primer bloque de trabajo

Antes de migrar o desplegar:

1. Revisar el repositorio actual y los worktrees activos.
2. Comprobar qué tareas están ejecutando SOL y TERRA.
3. Identificar qué partes de la arquitectura D+ ya están implementadas.
4. Identificar los cambios necesarios (incluida la retirada de mandos físicos si ya se había empezado).
5. Revisar la infraestructura disponible en el PC de Desarrollo.
6. Determinar el sistema operativo y características del portátil (preguntar al propietario lo que no se pueda obtener).
7. Estudiar alternativas reales para HTTPS local offline.
8. Evaluar el mecanismo de distribución privada mediante GitHub.
9. Diseñar el actualizador y el procedimiento de rollback.
10. Actualizar la documentación y el tablero de tareas.
11. Preparar un plan incremental de implementación.
12. Definir los criterios de aceptación de cada bloque.

No detener tareas actuales que sean compatibles con la nueva arquitectura.

No reiniciar el proyecto desde cero.

No realizar una migración destructiva ni desplegar todavía sin presentar primero el plan de infraestructura.

20. Entregable inicial

Presentar al propietario, en el panel del orquestador en Herdr:

- Estado real del proyecto.
- Arquitectura D+ adaptada al código existente.
- Diagrama de componentes.
- Cambios necesarios.
- Solución propuesta para HTTPS local.
- Diseño del actualizador automático.
- Diseño de persistencia y rollback.
- Tareas asignadas a cada agente.
- Orden de ejecución.
- Riesgos y bloqueos.
- Estimaciones razonadas.
- Decisiones pendientes que requieran autorización.

Además, un resumen ejecutivo de 10-15 líneas que el propietario pueda copiar para revisarlo con Claude en la app.

Consultar al propietario únicamente aquellos datos o decisiones que no puedan obtenerse mediante las herramientas disponibles.

Una vez aprobado el plan, trabajar de forma autónoma por bloques cortos, con entregables verificables y sin requerir intervención técnica del propietario.

21. Principio rector

BUZZI es una plataforma de entretenimiento familiar.

Su éxito no se mide por la sofisticación de su infraestructura, sino por la capacidad de sentarse en el sofá, encender la televisión y jugar.

El PC de Desarrollo, GitHub, los agentes e Internet son herramientas para mejorar BUZZI.

Nunca deben convertirse en requisitos para poder disfrutar de BUZZI.
