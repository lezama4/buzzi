param([string]$Raiz = 'C:\KabiGames')
# Activa el micro directo y los sensores de los móviles: guarda la clave de Cloudflare y descarga lego.
# El certificado lo pide y lo renueva KabiGames al abrirse. Se puede repetir para cambiar la clave.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Raiz = [IO.Path]::GetFullPath($Raiz)
$utf8 = New-Object Text.UTF8Encoding($false)
$version = '5.10.3'
$huella = '05a5433f6d64b1d8998e9cea2a18c78cbae1741a08ff3e2be4c34d33d88883d3'

try {
  if (-not (Test-Path -LiteralPath (Join-Path $Raiz 'releases'))) { throw "No encuentro KabiGames en $Raiz. Instálalo primero con instalar.ps1." }
  Write-Host 'Se usa Let''s Encrypt, un servicio gratuito, para el certificado.'
  Write-Host 'Sus condiciones están en https://letsencrypt.org/repository/'
  if ((Read-Host '¿Las aceptas? (s/n)') -notmatch '^[sS]') { throw 'Sin aceptarlas no se puede pedir el certificado.' }

  $herramientas = Join-Path $Raiz 'herramientas'
  $lego = Join-Path $herramientas 'lego.exe'
  New-Item -ItemType Directory -Force -Path $herramientas | Out-Null
  $zip = Join-Path $herramientas 'lego.zip'
  $temporal = Join-Path $herramientas 'lego-nuevo'
  Write-Host "Descargando lego $version (15 MB)..."
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/go-acme/lego/releases/download/v$version/lego_v${version}_windows_amd64.zip" -OutFile $zip
  if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $huella) {
    Remove-Item -LiteralPath $zip -Force
    throw 'La descarga de lego no coincide con la original. No se ha instalado.'
  }
  Expand-Archive -LiteralPath $zip -DestinationPath $temporal -Force
  Move-Item -LiteralPath (Join-Path $temporal 'lego.exe') -Destination $lego -Force
  Remove-Item -LiteralPath $temporal -Recurse -Force
  Remove-Item -LiteralPath $zip -Force

  Write-Host "`nPega la clave de Cloudflare (no se verá al escribir) y pulsa Intro."
  $segura = Read-Host 'Clave' -AsSecureString
  $puntero = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($segura)
  try { $clave = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($puntero).Trim() }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($puntero) }
  if ($clave -notmatch '^[\w-]{20,200}$') { throw 'Eso no parece una clave de Cloudflare. Cópiala entera y repite.' }
  try {
    $respuesta = Invoke-RestMethod -Uri 'https://api.cloudflare.com/client/v4/zones?name=kbika.com' -Headers @{ Authorization = "Bearer $clave" }
  } catch { throw 'Cloudflare no acepta esa clave.' }
  if (@($respuesta.result).Count -ne 1) { throw 'La clave no puede ver kbika.com. Revisa sus permisos.' }

  $configuracion = Join-Path $Raiz 'config'
  New-Item -ItemType Directory -Force -Path $configuracion | Out-Null
  $archivo = Join-Path $configuracion '.env'
  # El archivo guarda varias claves: solo se cambia la línea de esta.
  $otras = @()
  if (Test-Path -LiteralPath $archivo) { $otras = @(Get-Content -LiteralPath $archivo -Encoding UTF8 | Where-Object { $_.Trim() -and $_ -notmatch '^\s*CLOUDFLARE_DNS_API_TOKEN\s*=' }) }
  [IO.File]::WriteAllText($archivo, ((@($otras) + "CLOUDFLARE_DNS_API_TOKEN=$clave") -join "`n") + "`n", $utf8)
  $usuario = [Security.Principal.WindowsIdentity]::GetCurrent().Name
  & icacls.exe $archivo /inheritance:r /grant:r ("${usuario}:(R,W)") | Out-Null
  if ($LASTEXITCODE -ne 0) { Remove-Item -LiteralPath $archivo -Force; throw 'No se pudo proteger el archivo de la clave.' }
  # Un intento anterior fallido no debe hacer esperar a la clave nueva.
  Remove-Item -LiteralPath (Join-Path $configuracion 'https\ultimo-fallo.txt') -Force -ErrorAction SilentlyContinue
  Write-Host "`nListo. Cierra KabiGames si está abierto y vuelve a abrirlo con Internet."
  Write-Host 'La primera vez tarda un par de minutos. La tele dirá cuándo están listos el micro y el movimiento.'
} catch {
  Write-Host "No se pudo activar: $($_.Exception.Message)"
  exit 1
}
