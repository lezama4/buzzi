const { existsSync, rmSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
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

const ultimoError = join(raiz, 'datos', 'ultimo-error.txt')
rmSync(ultimoError, { force: true })
ejecutar().catch(error => {
  console.error('No se pudo iniciar o cerrar el supervisor.')
  // Esta ventana se cierra sola: el lanzador enseña el motivo en la suya.
  const texto = [error?.message, error?.code, error?.detalle].filter(Boolean).join(' · ').replace(/\/\/[^/@\s]*@/g, '//***@')
  try { writeFileSync(ultimoError, texto.slice(0, 1000)) } catch { /* sin permiso de escritura: queda el mensaje general */ }
  process.exitCode = 1
}).finally(() => {
  clearInterval(reloj)
  rmSync(senal, { force: true })
})
