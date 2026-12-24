# Instalar KabiGames

Hazlo una vez, en el portátil Windows 11 y con Internet. No se instala ningún
arranque automático: para jugar, hay que abrir KabiGames desde el escritorio.

1. Copia `KabiGames-instalador.zip` al portátil. Clic derecho sobre él → **Extraer
   todo**. No vale abrirlo sin extraer.
2. En la carpeta extraída, entra en `instalador` y haz doble clic en
   **INSTALAR.cmd**. La ventana no se cierra sola: se puede leer lo que diga.
   Si falta Node.js LTS, Git o Chrome, instala lo que indique el mensaje y vuelve
   a ejecutar el comando. Para otra carpeta de instalación, añade `-Raiz` y la
   ruta entre comillas.
3. Cuando aparezca la clave pública, añádela en GitHub → `lezama4/buzzi` →
   **Settings → Deploy keys**. NO marques **Allow write access**. Pulsa Intro.
4. Acepta el permiso de administrador para el cortafuegos. Espera al mensaje
   de instalación terminada.
5. Abre **KabiGames** en el escritorio. Cierra Chrome para terminar la sesión.
   Sin Internet se puede jugar después de la primera instalación.

## Activar el micro y los sensores de los móviles

Chrome solo da el micro directo y los sensores a páginas con candado (HTTPS). Se
activa una vez y se renueva solo. Sin esto se juega igual, con botones.

1. En Cloudflare: **Mi perfil → Tokens de API → Crear token → Crear token
   personalizado**. Permisos: **Zona · Zona · Leer** y **Zona · DNS · Editar**.
   Recursos de zona: **Incluir · Zona específica · kbika.com**. Copia el token:
   solo se enseña una vez.
2. En la carpeta `instalador`, doble clic en **ACTIVAR-SENSORES.cmd** y pega el
   token cuando lo pida. No lo mandes por chat ni por correo.
3. Cierra y vuelve a abrir KabiGames, con Internet. En un par de minutos la tele
   dirá «🔒 Micro y movimiento de los móviles, listos».
4. Entra desde cada móvil con el QR de siempre. Si arriba sale un candado y
   `juegos.kbika.com`, ese móvil ya tiene micro y sensores.

Si algo no va, en el portátil abre `http://localhost:3000/admin` y mira el
apartado **Micro y movimiento de los móviles**. Si dice que el router no da la
dirección, espera media hora; si sigue igual, en cada móvil: **Ajustes → Red e Internet → DNS privado → Nombre de
host** y escribe `dns.google`.

Se guarda una copia diaria en `datos\copias`, con un máximo de 14. La primera
vez se usa el supervisor incluido con el instalador; en las siguientes aperturas
se usa el de la versión instalada. No hay tareas programadas ni servicios.

## Desinstalar

Cierra KabiGames. Si quieres conservar partidas y fotos, copia antes la carpeta
`C:\KabiGames\datos` a un lugar seguro. Borra el acceso directo del escritorio y
`C:\KabiGames` (o la carpeta elegida), elimina la deploy key de GitHub y su
bloque `Host github-kabigames` de tu archivo de usuario `.ssh\config`. Un
administrador puede eliminar la regla de firewall «KabiGames». Node.js, Git y
Chrome se desinstalan por separado desde Configuración de Windows.

## Frases nuevas del presentador con IA (NaN Builders)

Es opcional. Sin ella, o sin Internet, el presentador usa sus frases de siempre.

1. Haz doble clic en **ACTIVAR-NAN.cmd**, en esta carpeta, y pega la clave cuando
   la pida. No se ve al escribir y se guarda solo en este portátil.
2. Juega una partida de KabiBuzzi. En <http://localhost:3000/admin>, apartado
   «Frases de la IA», se ve si funciona.

A la IA solo le llegan el nombre del juego, los puestos y las rachas. Nunca los
nombres, las fotos ni las voces.
