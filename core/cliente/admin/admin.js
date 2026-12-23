const versiones = document.querySelector('#versiones')
const copias = document.querySelector('#copias')
const dispositivos = document.querySelector('#dispositivos')
const boton = document.querySelector('#rollback')
const mensaje = document.querySelector('#mensaje')

function linea(contenedor, texto, alerta = false) {
  const elemento = document.createElement('p')
  elemento.textContent = texto
  if (alerta) elemento.className = 'alerta'
  contenedor.append(elemento)
}

const ms = valor => Number.isFinite(valor) ? `${valor.toFixed(1)} ms` : 'Sin datos'

async function actualizar() {
  try {
    const respuesta = await fetch('/api/admin', { cache: 'no-store' })
    if (!respuesta.ok) throw new Error('No disponible')
    const datos = await respuesta.json()
    versiones.replaceChildren()
    linea(versiones, `En marcha: ${datos.version || 'Desconocida'} · Anterior: ${datos.anterior || 'Ninguna'}`)
    if (datos.preparada) linea(versiones, `${datos.preparada} se aplicará en el próximo punto seguro.`)
    linea(versiones, `Versiones fallidas: ${datos.fallidas.join(', ') || 'Ninguna'}`)
    if (datos.aviso) linea(versiones, datos.aviso, true)
    if (!datos.supervisor) linea(versiones, 'No hay supervisor')
    boton.disabled = !datos.supervisor || !datos.anterior
    copias.replaceChildren()
    if (!datos.copias.length) linea(copias, 'Todavía no hay copias.')
    for (const copia of datos.copias) {
      const item = document.createElement('li')
      item.textContent = `${copia.fecha} — ${(copia.tamano / 1024).toFixed(1)} KB`
      copias.append(item)
    }
    dispositivos.replaceChildren()
    if (!datos.dispositivos.length) linea(dispositivos, 'No hay mandos conectados.')
    for (const mando of datos.dispositivos) {
      linea(dispositivos, `${mando.perfil}: media ${ms(mando.media)} · p95 ${ms(mando.p95)} · jitter ${ms(mando.jitter)}${mando.aviso ? ' — Conexión lenta' : ''}`, mando.aviso)
    }
  } catch {
    mensaje.textContent = 'No se pudo consultar la administración.'
  }
}

boton.addEventListener('click', async () => {
  boton.disabled = true
  try {
    const respuesta = await fetch('/api/admin/rollback', { method: 'POST', headers: { 'X-KabiGames-Admin': '1' } })
    mensaje.textContent = (await respuesta.json()).mensaje
  } catch {
    mensaje.textContent = 'No se pudo solicitar el cambio.'
  }
  await actualizar()
})
document.addEventListener('visibilitychange', () => { if (!document.hidden) void actualizar() })
setInterval(() => { if (!document.hidden) void actualizar() }, 5000)
void actualizar()
