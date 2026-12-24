param([string]$Raiz = 'C:\KabiGames')
# Guarda la clave de NaN Builders: la IA escribe frases nuevas para el presentador. Se puede repetir para cambiarla.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Raiz = [IO.Path]::GetFullPath($Raiz)
$utf8 = New-Object Text.UTF8Encoding($false)

try {
  if (-not (Test-Path -LiteralPath (Join-Path $Raiz 'releases'))) { throw "No encuentro KabiGames en $Raiz. Instálalo primero con INSTALAR.cmd." }
  Write-Host 'La IA solo recibe el nombre del juego, los puestos y las rachas. Nunca los nombres, las fotos ni las voces.'
  Write-Host "`nPega la clave de NaN (no se verá al escribir) y pulsa Intro."
  $segura = Read-Host 'Clave' -AsSecureString
  $puntero = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($segura)
  try { $clave = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($puntero).Trim() }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($puntero) }
  if ($clave -notmatch '^[\x21-\x7e]{10,300}$') { throw 'Eso no parece una clave. Cópiala entera y repite.' }
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  try {
    $respuesta = Invoke-RestMethod -Uri 'https://api.nan.builders/v1/models' -Headers @{ Authorization = "Bearer $clave" } -TimeoutSec 20
  } catch { throw 'NaN no acepta esa clave, o no hay Internet.' }
  Write-Host ('Modelos disponibles: ' + ((@($respuesta.data) | ForEach-Object { $_.id }) -join ', '))

  $configuracion = Join-Path $Raiz 'config'
  New-Item -ItemType Directory -Force -Path $configuracion | Out-Null
  $archivo = Join-Path $configuracion '.env'
  # El archivo guarda varias claves: solo se cambia la línea de esta.
  $otras = @()
  if (Test-Path -LiteralPath $archivo) { $otras = @(Get-Content -LiteralPath $archivo -Encoding UTF8 | Where-Object { $_.Trim() -and $_ -notmatch '^\s*NAN_API_KEY\s*=' }) }
  [IO.File]::WriteAllText($archivo, ((@($otras) + "NAN_API_KEY=$clave") -join "`n") + "`n", $utf8)
  $usuario = [Security.Principal.WindowsIdentity]::GetCurrent().Name
  & icacls.exe $archivo /inheritance:r /grant:r ("${usuario}:(R,W)") | Out-Null
  if ($LASTEXITCODE -ne 0) { Remove-Item -LiteralPath $archivo -Force; throw 'No se pudo proteger el archivo de la clave.' }
  Write-Host "`nListo. No hace falta reiniciar: en la próxima partida el presentador ya tendrá frases nuevas."
} catch {
  Write-Host "No se pudo activar: $($_.Exception.Message)"
  exit 1
}
