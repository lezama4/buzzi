# AMPLIACIÓN 03 — Infraestructura, distribución y despliegue (arquitectura D+)

Contrato técnico de infraestructura. Fuente: decisión del propietario del 16/12/2026, guardada íntegra en `docs/AMPLIACION_03_D+_original.md`. Si algo de aquí contradice a ese texto, manda el original.

- **Sección A — Presentador vivo con IA (NaN Builders):** no se ha recibido ninguna sección A anterior. Rige el punto 13 de D+: llamadas solo desde el backend, cola asíncrona, timeout, límites y banco local de respaldo. El diseño se hará en F2.4 y F7 cuando llegue la documentación de la API de NaN.
- **Sección B — Este contrato.** Sustituye cualquier "cambio en caliente" o "copia al portátil" anterior.

---

## B1. Piezas y lugares

```
 PC de Desarrollo (otra casa)                     GitHub privado (cuenta personal)
 ┌────────────────────────────────┐   git push    ┌──────────────────────────────┐
 │ Herdr: Claude (orquestador)    │ ────────────▶ │ main      (código integrado) │
 │        SOL, TERRA (worktrees)  │  solo         │ estable   (releases montadas)│
 │ repo + worktrees/ + main       │  publicar     │ tags vAAAA.MM.DD-N           │
 └────────────────────────────────┘               └──────────────┬───────────────┘
                                                    git ls-remote │ cada 10 s (solo lectura,
                                                    git fetch     │ deploy key read-only)
 Casa donde se juega                                              ▼
 ┌──────────────────────────────────────────────────────────────────────────────┐
 │ Portátil (HDMI → tele)                                                       │
 │  servicio del SO ─▶ supervisor (node) ─▶ servidor BUZZI (proceso hijo)       │
 │                       │  ├ actualizador: prepara releases/<v> en 2.º plano   │
 │                       │  ├ activa solo en punto seguro, salud, rollback      │
 │                       │  └ releases/<v>, actual → <v>, anterior → <v-1>      │
 │  datos/ (sesión, historial, fotos, récords)   config/ (.env, ajustes locales)│
 │  navegador en quiosco: http://localhost:3000/host                            │
 └───────────────▲──────────────────────────────────────────────────────────────┘
                 │ wifi de casa (LAN): https://juegos.kbika.com  (o http://IP:3000)
        móviles y tablets Android (Chrome), 1-5 jugadores + espectadores
```

- Todo el tráfico de juego (pulsaciones, sensores, física, puntos y estado) va por la LAN de la casa. No pasa por GitHub, Cloudflare ni otro servicio externo.
- El VPS no forma parte de BUZZI.
- El PC de Desarrollo puede estar apagado. Lo único que se pausa son los cambios nuevos.

## B2. Ramas y versiones

| Qué | Dónde | Quién |
|---|---|---|
| Trabajo de un agente | `worktrees/<tarea>`, rama `tarea/<tarea>` | SOL, TERRA |
| Código integrado | `main` (local y GitHub) | orquestador (merge `--no-ff`) |
| Versión estable | rama `estable` + tag `vAAAA.MM.DD-N` | **solo** el orquestador, con `npm run publicar` |

- Un commit en `main` **no** actualiza el portátil. Solo lo hace un commit nuevo en `estable`.
- Cada commit de `estable` es un **árbol de release completo**: código, `node_modules` de producción y `release.json`.
- **Firmada** (decisión de Koldo): `release.json.firma` es la firma Ed25519 (base64) de los bytes exactos de `release.json`. La clave privada vive fuera del repo (`~/.config/kabigames/firma-releases.pem`, o `KABIGAMES_CLAVE_FIRMA`, permisos 0600); la pública está en `supervisor/clave-publica.pem`. Se crea una vez con `node scripts/publicar.js --crear-clave` (no sobrescribe). `npm run publicar` falla antes de publicar si falta la clave o no casa con la pública.
- Así el portátil nunca ejecuta `npm install` y `git fetch` solo baja los objetos que han cambiado. Una actualización pequeña ocupa pocos KB.

`release.json`:

```json
{ "version": "v2026.12.20-1", "commit": "<sha de main>", "fecha": "ISO",
  "protocolo": 1, "formatoDatos": 1, "node": ">=20",
  "dependencias": "<sha256 de package-lock.json>",
  "archivos": { "<ruta>": "<sha256>" } }
```

- `protocolo` cambia cuando el cliente y el servidor dejan de ser compatibles. El cliente lo compara al reconectar y, si es distinto, se recarga.
- `formatoDatos` cambia cuando cambia la forma de `datos/` y exige una migración (B6).

## B3. Publicar (PC de Desarrollo)

`npm run publicar` lo ejecuta solo el orquestador. Si falla cualquier paso, no se publica nada.

1. Comprobar que el árbol está limpio y que estamos en `main`.
2. Ejecutar `npm test`, `npm run validar` y los bots de BUZZI con 1, 3 y 5 jugadores.
3. Ejecutar las pruebas específicas que la tarea haya declarado.
4. Montar el árbol en un worktree de `estable`:
   - instalar las dependencias (`npm ci --omit=dev`, solo si cambió el lock);
   - copiar el código;
   - escribir `release.json` con los checksums.
5. Hacer commit y tag. Hacer push de `estable` y del tag. `main` se sube aparte.

## B4. Actualizador (portátil)

Lo ejecuta el **supervisor**, un proceso pequeño y estable que lanza el servidor como proceso hijo (`child_process.fork`):

1. **Detectar.** Cada 10 s ejecuta `git ls-remote origin refs/heads/estable`. Es una petición ligera y sin API, así que no gasta cuota. Si falla, espera más entre intentos, hasta 5 minutos. Nunca bloquea nada.
2. **Preparar** (en segundo plano y con prioridad baja):
   - `git fetch --depth=1 origin estable`;
   - extraer el árbol en `releases/<v>.tmp`;
   - verificar la firma de `release.json` con la clave pública de la versión **actual instalada** (no la del árbol descargado; en la primera instalación, la del supervisor). Sin firma válida no se prepara y se trata como un sha256 incorrecto;
   - verificar todos los sha256 de `release.json`;
   - renombrar a `releases/<v>`.

   Si se corta la luz o la descarga, el `.tmp` se borra en el siguiente arranque. Mientras haya una versión lista, la tele muestra un indicador discreto.
3. **Esperar un punto seguro.** El servidor avisa por IPC con `{ seguro: true|false }`. Solo es seguro:
   - estar en el menú, en resultados o en un descanso explícito;
   - nunca dentro de una partida, aunque esté entre rondas, salvo que el juego lo declare seguro sin perder progreso.

   Mientras no haya punto seguro, nada se reinicia.
4. **Activar:**
   - pedir al servidor un checkpoint (B6), que lo escribe y responde;
   - la tele muestra "¡BUZZI mejora! Vuestros puntos están a salvo.";
   - parar el hijo, apuntar `actual` a `<v>` y `anterior` a la versión vieja, y arrancar el hijo nuevo.
5. **Comprobar.** `GET /salud` debe responder `ok` en menos de 20 s, y el servidor debe haber cargado el checkpoint.
6. **Rollback** si algo falla:
   - volver a `anterior` y restaurar la copia de `datos/` previa a la migración;
   - apuntar `<v>` en `datos/fallidas.json`, para no reinstalarla hasta que llegue otra versión;
   - dejar un aviso en `/admin` y en el registro.
7. Se conservan `actual`, `anterior` y como mucho otra versión más. El resto se borra.

Si el supervisor no puede publicar nada en el portátil, lo indica en `/admin`. El orquestador dice en Herdr "se aplicará en el próximo punto seguro". Los avisos no salen del portátil hacia ningún canal nuevo.

## B5. Arranque manual (portátil: **Windows 11**, Dell Vostro 15 3530, i7-1355U, 16 GB)

- **Decisión de Koldo: el portátil no lanza nada al arrancar.** Nada de tareas programadas, servicios ni autoarranque.
- Un acceso directo "BUZZI" en el escritorio arranca el supervisor y abre Chrome con `--kiosk`. El supervisor relanza el servidor si se cae, pero solo mientras BUZZI está abierto.
- Al abrirse, si hay Internet, el supervisor aplica la versión ya preparada o una nueva antes de mostrar el menú (pocos segundos). Sin Internet, arranca la versión actual.
- Al abrir, el supervisor busca primero una versión nueva (20 s como mucho) y arranca ya con ella; sin Internet abre con la instalada.
- Las actualizaciones solo llegan mientras BUZZI está abierto (en punto seguro, como siempre).
- Mientras BUZZI está abierto, el supervisor impide la suspensión y el apagado de pantalla (petición de energía de Windows); al cerrarlo, el portátil vuelve a su configuración normal.
- Regla del Firewall de Windows: puertos 3000/443 solo en el perfil "Privada" y solo desde la subred local.
- El instalador deja Node.js LTS, Git for Windows (para `git ls-remote`/`fetch` de solo lectura) y el acceso directo; son las únicas piezas externas además de Chrome.
- La tele abre `http://localhost:3000/host`. Para Chrome, `localhost` es contexto seguro y no depende ni del DNS ni del certificado.
- La **primera instalación** exige una única visita presencial al portátil: un comando del instalador. Después, solo hace falta abrir el acceso directo para jugar.

## B6. Persistencia y continuidad

- Directorios fuera del código: `datos/` y `config/`. La ruta la decide el supervisor y le llega al servidor en una variable de entorno; en desarrollo es `saves/`.
- `datos/sesion.json` (checkpoint): `{ formato, sala, tokenTele, dispositivos: {perfilId: tokenDispositivo}, jugadores, puntosNoche, copa, presentador, actualizado }`.
  - Se escribe en cada punto seguro, al cambiar de jugadores y al recibir la orden de checkpoint.
  - Escritura atómica: tmp, fsync y rename.
  - Al arrancar se carga si tiene menos de 12 h.
- `datos/historial-*.json` (F2.T1), `datos/fotos/`, `datos/perfiles.json` (récords y estadísticas) y `datos/preferencias.json`. Todos llevan `formato`.
- **Migraciones:**
  - antes de migrar se copia `datos/` a `datos/.copia-<v>`;
  - un rollback restaura esa copia;
  - se conservan 3 copias.
- **Reconexión:**
  - la tele y los mandos reintentan solos con Socket.IO;
  - el mando guarda su `tokenDispositivo` y entra directo en su perfil, sin QR ni elegir de nuevo;
  - si cambia `protocolo`, recargan la página.
- **Copia de seguridad:** cada vez que se abre BUZZI (como mucho una al día) se guarda un zip de `datos/` en `datos/copias/` (14 días). Se comprueba restaurándolo en un directorio temporal.

## B7. HTTPS local (se verifica en la casa, con dispositivos reales, antes de darlo por bueno)

- **Por qué hace falta:** Chrome solo da los sensores de movimiento, el Wake Lock y `getUserMedia` en un contexto seguro.
- **Lo que funciona sin HTTPS:** la cámara mediante `<input capture>` y la vibración. Por eso el juego entero funciona sin HTTPS, salvo el control por movimiento y el Wake Lock.

**Certificado:**
- Let's Encrypt con DNS-01 en Cloudflare para `juegos.kbika.com`.
- Lo pide y lo renueva el portátil cuando hay Internet, con `lego`, un binario único para Linux y Windows. Se descarga una vez en la instalación (autorizado por Koldo el 2026-12-24).
- El token de Cloudflare va en `config/.env` del portátil, con permiso solo para editar el DNS de la zona `kbika.com`.
- El certificado dura 90 días y se renueva a los 30 que le quedan. Si caduca estando sin Internet, se pasa solo al modo HTTP.

**Resolución del nombre** (lo delicado):

| Vía | Con Internet | Sin Internet | Riesgos |
|---|---|---|---|
| Registro A público `juegos.kbika.com → 192.168.x.y`, que el portátil actualiza al arrancar | sí, salvo que el router filtre IPs privadas (protección contra DNS rebinding) | **no**: cuando caduca la caché, no resuelve | DNS privado de Android y DNS seguro de Chrome **evitan** el filtro del router, pero también lo necesitan a él para funcionar sin Internet |
| **Entrada DNS local en el router** (`juegos.kbika.com → IP` del portátil, con IP reservada por DHCP) | sí | **sí** | depende del modelo de router; el DNS privado de Android debe estar en "Automático" (que es lo de fábrica) y no fijado a `dns.google` |
| DNS en el propio portátil (dnsmasq) anunciado por DHCP | sí | sí | si el portátil está apagado, la casa entera se queda sin DNS: **descartado** |

- **Propuesta:**
  - entrada DNS local en el router (o en el router que haya) más IP reservada por DHCP;
  - el registro A público también, como segunda vía cuando hay Internet;
  - el servidor comprueba al arrancar que `juegos.kbika.com` resuelve a su IP. Si no, el QR usa la vía HTTP.
- **Vía de recuperación HTTP:**
  - `http://<IP>:3000`, con la IP metida en el QR; no necesita DNS;
  - el mando detecta lo que el dispositivo puede hacer (contexto seguro, sensores, vibración, Wake Lock) y ofrece controles táctiles;
  - la sala muestra "⚠ Movimiento no disponible".
- **Hecho (2026-12-24), con un cambio sobre la propuesta:** el QR lleva **siempre** a la dirección HTTP, que funciona en
  cualquier red, y **cada móvil** prueba por su cuenta la dirección con candado (`core/cliente/play/conexion.js`): si le
  responde este mismo portátil (`/api/conexion`, mismo `id`), pasa a ella con su perfil; si no, sigue por HTTP. Así un
  router que filtra o un móvil raro no dejan a nadie fuera. Si el candado falla a mitad de la noche, el mando ofrece
  «Entrar sin micro ni movimiento» y conserva el perfil.
  - `core/servidor/https.js`: certificado (lego), registro A y segunda puerta en el 443, todo en segundo plano. Lee
    `config/.env` y `herramientas/lego.exe` junto al directorio de datos. Se activa con `instalador/https.ps1`.
  - Los sensores se ofrecen a todos menos al mando sencillo, con el botón «Prefiero las flechas».
- **Descartado:**
  - instalar una CA propia en cada móvil (mkcert), porque D+ no quiere configuración manual;
  - Cloudflare Tunnel;
  - abrir puertos;
  - exponer el servidor.
- **Al cambiar de casa o de red:**
  - funciona por la vía HTTP de inmediato;
  - el HTTPS necesita una entrada DNS local en ese router, o Internet más un router sin filtro de rebinding.

## B8. Seguridad (proporcional, sin molestar a la familia)

- **Tele:**
  - el papel de tele solo se concede a conexiones desde `127.0.0.1` / `::1`, es decir, el propio portátil;
  - en desarrollo, también con `tokenTele` (aleatorio, guardado en el `localStorage` de la tele y en `sesion.json`);
  - ya no se puede recuperar la tele solo con el código de sala.
- **Mandos:**
  - el QR lleva la sala;
  - al elegir perfil, el servidor entrega un `tokenDispositivo` aleatorio de 128 bits, que es la credencial de reconexión;
  - un perfil ocupado solo se recupera con su token, o si el anfitrión lo libera;
  - los tokens caducan a los 7 días sin uso.
- **Validación:**
  - esquema mínimo por evento;
  - tamaño máximo de 64 KB por mensaje (las fotos pasan aparte, como mucho 60 KB);
  - límite de frecuencia por socket: 30 acciones/s; movimiento a 30 Hz;
  - como mucho 5 jugadores y 10 conexiones.
- **Admin:**
  - `/admin` (versión, estado de las actualizaciones, rollback, copias) solo es accesible desde localhost, o con un PIN numérico que se ve en la tele;
  - sin cuentas ni contraseñas.
- **Red:** el cortafuegos solo deja entrar a la subred LAN y no se abre ningún puerto en el router. `/salud` y `/version` solo dan `ok`, la versión y el protocolo.
- **Secretos:**
  - van en `config/.env` del portátil (no en el repo; hay `.env.example` sin valores);
  - nunca aparecen en logs, en HTTP, en el JS del navegador ni en Socket.IO;
  - el portátil solo tiene una **deploy key de solo lectura**, sin ninguna credencial de escritura de GitHub.
- **Fotos:** nunca salen del portátil. Nunca se envían a NaN ni a otro proveedor sin autorización expresa.

## B9. Tiempo real y latencia

- `t` de llegada con reloj monotónico (`performance.now()` del servidor), no `Date.now()`.
- Las acciones llevan `ronda` y `seq`; el servidor descarta duplicados y acciones de una ronda vieja.
- RTT y jitter por dispositivo:
  - ping por ack cada 2 s;
  - media móvil y p95;
  - visibles en `/admin`;
  - aviso si el p95 pasa de 60 ms.
- **Reflejos:** empate técnico si la diferencia es menor que la incertidumbre medida, sumando el jitter de ambos dispositivos. Ese margen se calibra con mediciones reales.
- **Carreras (F12):**
  - simulación a 30 Hz fija y separada del envío (estados compactos, 15-30 Hz);
  - la tele interpola;
  - movimiento a 20-30 Hz y solo con cambios; se descartan las entradas obsoletas.
- No se compensa la latencia hasta haberla medido. La ayuda de accesibilidad (asistido) va separada de la compensación de red.

## B10. Peticiones y avisos (gobierno)

1. Koldo pega la petición en el panel del orquestador en Herdr.
2. El orquestador responde "Empiezo: …".
3. Se delega en un worktree, se prueba, se revisa y se integra en `main`.
4. Se ejecuta `npm run publicar`.
5. Avisos breves en el mismo panel:
   - empiezo;
   - bloqueo;
   - validado;
   - publicada `vX`;
   - aplicada / se aplicará en el próximo punto seguro;
   - rollback.
6. Al cerrar, un resumen de 3-5 líneas que se pueda copiar.

No se crean canales nuevos de aviso.

## B11. Criterios de aceptación

Son la lista del punto 17 del original. Cada bloque de `docs/TAREAS.md` indica cuáles cubre. **El HTTPS local y el rendimiento no se dan por buenos sin probarlos en la casa con dispositivos reales.**
