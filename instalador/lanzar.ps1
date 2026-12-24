param(
  [string]$Raiz = 'C:\KabiGames',
  [switch]$SoloComprobar
)
$ErrorActionPreference = 'Stop'
$Raiz = [IO.Path]::GetFullPath($Raiz)
# Puede haber varios Git (Cygwin, MSYS2...) y solo Git for Windows entiende rutas como C:\KabiGames.
function Buscar-Git {
  $rutas = @()
  foreach ($registro in @('HKLM:\SOFTWARE\GitForWindows', 'HKCU:\SOFTWARE\GitForWindows')) {
    $instalado = Get-ItemProperty -Path $registro -ErrorAction SilentlyContinue
    if ($instalado -and $instalado.InstallPath) { $rutas += (Join-Path $instalado.InstallPath 'cmd') }
  }
  $rutas += "$env:ProgramFiles\Git\cmd", "${env:ProgramFiles(x86)}\Git\cmd", "$env:LOCALAPPDATA\Programs\Git\cmd"
  $rutas | Where-Object { Test-Path -LiteralPath (Join-Path $_ 'git.exe') } | Select-Object -First 1
}
# Se ponen delante en esta ventana y en lo que abra: el resto del equipo no cambia.
$carpetaGit = Buscar-Git
$env:Path = (@($carpetaGit, "$env:SystemRoot\System32") | Where-Object { $_ }) -join ';' | ForEach-Object { $_ + ';' + $env:Path }
$nombreMutex = 'Local\KabiGames-' + ([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Raiz))).Replace('/', '_').Replace('+', '-')
$mutex = New-Object Threading.Mutex($false, $nombreMutex)
if (-not $mutex.WaitOne(0)) {
  Write-Host 'KabiGames ya está abierto.'
  exit 1
}

function Detener-Supervisor($proceso, $senal) {
  if ($proceso.HasExited) { return }
  # El supervisor recibe la misma cancelación que SIGINT, sin interrumpir al hijo.
  [IO.File]::WriteAllText($senal, 'cerrar')
  if (-not $proceso.WaitForExit(12000)) { $proceso.Kill(); $proceso.WaitForExit() }
}

$supervisor = $null
$senal = Join-Path $Raiz ('config\cerrar-' + [guid]::NewGuid().ToString() + '.tmp')
try {
  $estado = Join-Path $Raiz 'releases\estado.json'
  $entrada = Join-Path $Raiz 'supervisor\index.js'
  if (Test-Path -LiteralPath $estado) {
    $version = (Get-Content -LiteralPath $estado -Raw | ConvertFrom-Json).actual
    if ($null -ne $version -and $version -notmatch '^v\d{4}\.(0[1-9]|1[0-2])\.(0[1-9]|[12]\d|3[01])-[1-9]\d{0,15}$') { throw 'La versión instalada no es válida.' }
    if ($version) { $entrada = Join-Path $Raiz "releases\$version\supervisor\index.js" }
  }
  if (-not (Test-Path -LiteralPath $entrada)) { throw 'No se encuentra el supervisor instalado.' }
  # No aceptes la salud de otro proceso que ya ocupaba el puerto.
  $limitePuerto = [DateTime]::UtcNow.AddSeconds(10)
  do {
    $cliente = New-Object Net.Sockets.TcpClient
    try { $cliente.Connect('127.0.0.1', 3000); $ocupado = $true }
    catch { $ocupado = $false }
    finally { $cliente.Dispose() }
    if ($ocupado) { Start-Sleep -Milliseconds 250 }
  } while ($ocupado -and [DateTime]::UtcNow -lt $limitePuerto)
  if ($ocupado) { throw 'El puerto 3000 está ocupado. Cierra la aplicación que lo usa.' }
  $nodo = (Get-Command node.exe -ErrorAction Stop).Source
  $coordinador = Join-Path $Raiz 'ejecutar.cjs'
  $argumentos = @($coordinador, $Raiz, $entrada, $senal) | ForEach-Object { '"' + $_ + '"' }
  $supervisor = Start-Process -FilePath $nodo -ArgumentList ($argumentos + $PID) -WindowStyle Minimized -PassThru
  # La primera vez descarga el juego y el antivirus lo revisa entero: puede tardar varios minutos.
  $segundos = if (Test-Path -LiteralPath $estado) { 60 } else { 300 }
  if ($segundos -gt 60) { Write-Host 'Descargando el juego. Puede tardar unos minutos...' }
  $fin = [DateTime]::UtcNow.AddSeconds($segundos)
  $sano = $false
  while ([DateTime]::UtcNow -lt $fin) {
    if ($supervisor.HasExited) { throw 'El supervisor terminó antes de iniciar KabiGames.' }
    try {
      $respuesta = Invoke-RestMethod -Uri 'http://127.0.0.1:3000/salud' -TimeoutSec 2
      if ($respuesta.ok -eq $true) { $sano = $true; break }
    } catch { }
    Start-Sleep -Milliseconds 500
  }
  if (-not $sano) { throw "KabiGames no respondió en $segundos segundos. Revisa la conexión y vuelve a intentarlo." }
  if ($SoloComprobar) {
    Write-Host 'KabiGames ha arrancado correctamente.'
  } else {
    $chrome = @("${env:ProgramFiles}\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if (-not $chrome) { throw 'No se encuentra Google Chrome.' }
    $perfil = Join-Path $Raiz 'config\chrome'
    $navegador = Start-Process -FilePath $chrome -ArgumentList @('--kiosk', '--app=http://localhost:3000/host', ('--user-data-dir="' + $perfil + '"')) -PassThru
    $navegador.WaitForExit()
  }
} catch {
  Write-Host $_.Exception.Message
  # El motivo de verdad lo sabe el supervisor, que corre en otra ventana.
  $motivo = Join-Path $Raiz 'datos\ultimo-error.txt'
  $registro = Join-Path $Raiz 'datos\supervisor.log'
  Write-Host "`n--- Detalle técnico (cópialo o hazle una foto) ---"
  if (Test-Path -LiteralPath $motivo) { Write-Host ("Motivo: " + (Get-Content -LiteralPath $motivo -Raw -Encoding UTF8)) }
  if (Test-Path -LiteralPath $registro) { Get-Content -LiteralPath $registro -Tail 6 -Encoding UTF8 | ForEach-Object { Write-Host $_ } }
  $nodoError = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($nodoError) { Write-Host ("Node " + (& $nodoError.Source --version)) }
  Write-Host '--------------------------------------------------'
  exit 1
} finally {
  if ($supervisor) { Detener-Supervisor $supervisor $senal }
  $mutex.ReleaseMutex()
  $mutex.Dispose()
}
