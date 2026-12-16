const { existsSync, rmSync } = require('node:fs')
const { pathToFileURL } = require('node:url')

const [raiz, entrada, senal, padre] = process.argv.slice(2)
const control = new AbortController()
const detener = () => control.abort()
process.once('SIGINT', detener)
process.once('SIGTERM', detener)
const reloj = setInterval(() => {
  try {
    process.kill(Number(padre), 0)
  } catch {
    detener()
  }
  if (existsSync(senal)) detener()
}, 250)

async function ejecutar() {
  const { iniciarSupervisor } = await import(pathToFileURL(entrada).href)
  const supervisor = await iniciarSupervisor({ raiz, signal: control.signal })
  if (!control.signal.aborted) {
    await new Promise(resolve => control.signal.addEventListener('abort', resolve, { once: true }))
  }
  await supervisor.cerrar()
}

ejecutar().catch(() => {
  console.error('No se pudo iniciar o cerrar el supervisor.')
  process.exitCode = 1
}).finally(() => {
  clearInterval(reloj)
  rmSync(senal, { force: true })
})
