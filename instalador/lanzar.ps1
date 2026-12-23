param(
  [string]$Raiz = 'C:\KabiGames',
  [switch]$SoloComprobar
)
$ErrorActionPreference = 'Stop'
$Raiz = [IO.Path]::GetFullPath($Raiz)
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
  $fin = [DateTime]::UtcNow.AddSeconds(60)
  $sano = $false
  while ([DateTime]::UtcNow -lt $fin) {
    if ($supervisor.HasExited) { throw 'El supervisor terminó antes de iniciar KabiGames.' }
    try {
      $respuesta = Invoke-RestMethod -Uri 'http://127.0.0.1:3000/salud' -TimeoutSec 2
      if ($respuesta.ok -eq $true) { $sano = $true; break }
    } catch { }
    Start-Sleep -Milliseconds 500
  }
  if (-not $sano) { throw 'KabiGames no respondió en 60 segundos. Revisa la conexión y vuelve a intentarlo.' }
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
  exit 1
} finally {
  if ($supervisor) { Detener-Supervisor $supervisor $senal }
  $mutex.ReleaseMutex()
  $mutex.Dispose()
}
