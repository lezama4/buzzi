# Instalar KabiGames

Hazlo una vez, en el portátil Windows 11 y con Internet. No se instala ningún
arranque automático: para jugar, hay que abrir KabiGames desde el escritorio.

1. Copia `KabiGames-instalador.zip` al portátil y descomprímelo. Abre la carpeta
   que sale y, dentro, PowerShell (clic derecho → «Abrir en Terminal»), como
   usuario habitual.
2. Ejecuta `powershell -ExecutionPolicy Bypass -File .\instalador\instalar.ps1`.
   Si falta Node.js LTS, Git o Chrome, instala lo que indique el mensaje y vuelve
   a ejecutar el comando. Para otra carpeta de instalación, añade `-Raiz` y la
   ruta entre comillas.
3. Cuando aparezca la clave pública, añádela en GitHub → `lezama4/buzzi` →
   **Settings → Deploy keys**. NO marques **Allow write access**. Pulsa Intro.
4. Acepta el permiso de administrador para el cortafuegos. Espera al mensaje
   de instalación terminada.
5. Abre **KabiGames** en el escritorio. Cierra Chrome para terminar la sesión.
   Sin Internet se puede jugar después de la primera instalación.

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
