import { spawn } from 'node:child_process'
import { join } from 'node:path'

const mantenerActivo = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -Namespace Buzzi -Name Energia -MemberDefinition '
  [DllImport("kernel32.dll")]
  public static extern uint SetThreadExecutionState(uint flags);
'
$anterior = [Buzzi.Energia]::SetThreadExecutionState([uint32]2147483651)
if ($anterior -eq 0) { exit 1 }
try {
  [void][Console]::In.ReadToEnd()
} finally {
  [void][Buzzi.Energia]::SetThreadExecutionState([uint32]2147483648)
}
`

export function evitarSuspension(registrar = () => {}) {
  if (process.platform !== 'win32') return () => {}

  const ejecutable = join(process.env.SystemRoot ?? 'C:\\Windows',
    'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const hijo = spawn(ejecutable, ['-NoProfile', '-NonInteractive', '-Command', mantenerActivo], {
    stdio: ['pipe', 'ignore', 'ignore'],
    windowsHide: true,
  })
  let cerrando = false
  let salidaForzada
  const avisar = () => registrar('No se pudo mantener encendido el portátil.')
  hijo.once('error', avisar)
  hijo.stdin.on('error', () => {})
  hijo.once('close', codigo => {
    clearTimeout(salidaForzada)
    if (!cerrando && codigo !== null) avisar()
  })
  return () => {
    if (cerrando || hijo.exitCode !== null || hijo.signalCode !== null) return
    cerrando = true
    // El EOF libera la petición en el mismo hilo que la creó, incluso si muere el supervisor.
    hijo.stdin.end()
    salidaForzada = setTimeout(() => hijo.kill(), 3000).unref()
  }
}
