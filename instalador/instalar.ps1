param([string]$Raiz = 'C:\KabiGames')
$ErrorActionPreference = 'Stop'
$Raiz = [IO.Path]::GetFullPath($Raiz)
$utf8 = New-Object Text.UTF8Encoding($false)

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

try {
  $faltan = $false
  $node = Get-Command node.exe -ErrorAction SilentlyContinue
  if (-not $node) {
    Write-Host 'Falta Node.js LTS. Instálalo con: winget install OpenJS.NodeJS.LTS'
    $faltan = $true
  } else {
    $numero = (& $node.Source --version).TrimStart('v').Split('.')
    if ([int]$numero[0] -lt 20 -or ([int]$numero[0] % 2) -ne 0) {
      Write-Host 'Necesitas Node.js LTS 20 o posterior: winget install OpenJS.NodeJS.LTS'
      $faltan = $true
    }
  }
  if (-not $carpetaGit) {
    Write-Host 'Falta Git for Windows (otros Git, como el de Cygwin, no sirven). Instálalo con: winget install Git.Git'
    $faltan = $true
  }
  $chrome = @("${env:ProgramFiles}\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  if (-not $chrome) {
    Write-Host 'Falta Google Chrome. Instálalo con: winget install Google.Chrome'
    $faltan = $true
  }
  if (-not (Get-Command ssh-keygen.exe -ErrorAction SilentlyContinue)) {
    Write-Host 'Falta OpenSSH: instala el cliente OpenSSH de Windows.'
    $faltan = $true
  }
  if ($faltan) { exit 1 }

  $fuente = Join-Path $PSScriptRoot '..\supervisor'
  foreach ($archivo in @('index.js', 'clave-publica.pem')) {
    if (-not (Test-Path -LiteralPath (Join-Path $fuente $archivo))) { throw "Falta supervisor\$archivo junto al instalador." }
  }
  foreach ($carpeta in @('repo', 'releases', 'datos', 'config', 'supervisor')) {
    New-Item -ItemType Directory -Force -Path (Join-Path $Raiz $carpeta) | Out-Null
  }
  $clave = Join-Path $Raiz 'config\deploy_key'
  if (-not (Test-Path -LiteralPath $clave)) {
    & ssh-keygen.exe -q -t ed25519 -N '""' -f $clave
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear la clave SSH.' }
  }
  if (-not (Test-Path -LiteralPath ($clave + '.pub'))) { throw 'Falta la parte pública de la clave SSH.' }
  $usuario = [Security.Principal.WindowsIdentity]::GetCurrent().Name
  & icacls.exe $clave /inheritance:r /grant:r ("${usuario}:(R,W)") | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'No se pudieron proteger los permisos de la clave SSH.' }
  $ssh = Join-Path $env:USERPROFILE '.ssh'
  New-Item -ItemType Directory -Force -Path $ssh | Out-Null
  $config = Join-Path $ssh 'config'
  $contenido = if (Test-Path -LiteralPath $config) { [IO.File]::ReadAllText($config) } else { '' }
  $bloque = "`r`nHost github-kabigames`r`n    HostName github.com`r`n    User git`r`n    IdentityFile `"$($clave.Replace('\', '/'))`"`r`n    IdentitiesOnly yes`r`n"
  if ($contenido -match '(?im)^\s*Host\s+.*\bgithub-kabigames\b') {
    if (-not $contenido.Contains($bloque.Trim())) { throw 'Ya existe github-kabigames en .ssh/config. Revísalo antes de continuar.' }
  } else {
    [IO.File]::WriteAllText($config, ($contenido + $bloque), $utf8)
  }
  Write-Host "`nAñade esta clave PÚBLICA en GitHub → lezama4/buzzi → Settings → Deploy keys."
  Write-Host 'NO marques Allow write access. La clave debe ser de SOLO LECTURA:'
  Write-Host ([IO.File]::ReadAllText($clave + '.pub'))
  Read-Host 'Cuando hayas terminado, pulsa Intro' | Out-Null
  $remoto = 'git@github-kabigames:lezama4/buzzi.git'
  $referencia = & git.exe ls-remote --refs $remoto refs/heads/estable
  if ($LASTEXITCODE -ne 0 -or -not $referencia) { throw 'No se puede leer la rama estable. Revisa la clave y la conexión.' }
  [IO.File]::WriteAllText((Join-Path $Raiz 'config\remoto.txt'), ($remoto + "`n"), $utf8)

  $regla = @'
$ErrorActionPreference = 'Stop'
Get-NetFirewallRule -DisplayName 'KabiGames' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName 'KabiGames' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3000,443 -Profile Private -RemoteAddress LocalSubnet | Out-Null
'@
  $codificado = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($regla))
  Write-Host 'Windows pedirá permiso de administrador solo para configurar el cortafuegos.'
  $firewall = Start-Process powershell.exe -Verb RunAs -Wait -PassThru -ArgumentList @('-NoProfile', '-EncodedCommand', $codificado)
  if ($firewall.ExitCode -ne 0) { throw 'No se pudo configurar el cortafuegos.' }

  Copy-Item -Path (Join-Path $fuente '*.js') -Destination (Join-Path $Raiz 'supervisor') -Force
  # Sin la clave pública no se puede comprobar la firma de la primera versión descargada.
  Copy-Item -LiteralPath (Join-Path $fuente 'clave-publica.pem') -Destination (Join-Path $Raiz 'supervisor') -Force
  [IO.File]::WriteAllText((Join-Path $Raiz 'supervisor\package.json'), '{"type":"module"}', $utf8)
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'KabiGames.cmd') -Destination $Raiz -Force
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'lanzar.ps1') -Destination $Raiz -Force
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'ejecutar.cjs') -Destination $Raiz -Force
  $escritorio = [Environment]::GetFolderPath('Desktop')
  $acceso = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $escritorio 'KabiGames.lnk'))
  $acceso.TargetPath = Join-Path $Raiz 'KabiGames.cmd'
  $acceso.WorkingDirectory = $Raiz
  $acceso.IconLocation = "$chrome,0"
  $acceso.Save()

  & (Join-Path $Raiz 'lanzar.ps1') -Raiz $Raiz -SoloComprobar
  if ($LASTEXITCODE -ne 0) { throw 'La primera comprobación no ha terminado correctamente.' }
  Write-Host 'Instalación terminada. Abre KabiGames desde el escritorio para jugar.'
  Write-Host 'Para usar el micro y los sensores de los móviles, ejecuta después instalador\https.ps1.'
} catch {
  Write-Host "No se pudo instalar KabiGames: $($_.Exception.Message)"
  exit 1
}
