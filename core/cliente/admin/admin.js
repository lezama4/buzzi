const versiones = document.querySelector('#versiones')
const copias = document.querySelector('#copias')
const dispositivos = document.querySelector('#dispositivos')
const https = document.querySelector('#https')
const nan = document.querySelector('#nan')
const NAN = {
  'sin-clave': 'Sin activar. Doble clic en instalador\\ACTIVAR-NAN.cmd. El presentador usa sus frases de siempre.',
  comprobando: 'Comprobando la clave…',
  preparada: 'Clave aceptada. Las frases llegan al jugar, con dos jugadores o más.',
  ilegible: 'Windows no deja leer el archivo de la clave. Repite ACTIVAR-NAN.cmd con el mismo usuario que abre KabiGames.',
  listo: 'Funciona.',
  clave: 'NaN no acepta la clave. Repite ACTIVAR-NAN.cmd con la correcta.',
  servicio: 'NaN no contesta bien ahora. Se vuelve a probar en unos minutos.',
  'sin-modelo': 'La clave no tiene ninguno de los modelos elegidos (config.json).',
  'sin-internet': 'Sin conexión con NaN. Se vuelve a probar en unos minutos.',
}
const boton = document.querySelector('#rollback')
const HTTPS = {
  'sin-configurar': 'Sin activar. Ejecuta instalador\\https.ps1 una vez (mira el LEEME del instalador).',
  preparando: 'Pidiendo el certificado. Puede tardar un par de minutos.',
  listo: 'Funciona en esta red.',
  router: 'Tu router todavía no da la dirección del juego. La primera vez, espera media hora. Si sigue igual, en cada móvil: Ajustes → Red → DNS privado → dns.google.',
  propagando: 'La dirección acaba de cambiar. Espera unos diez minutos.',
  'sin-internet': 'No hay Internet o no responde. Se volverá a intentar solo.',
  'sin-certificado': 'No se pudo conseguir el certificado. Se volverá a intentar solo.',
  'sin-lego': 'Falta el programa lego. Ejecuta otra vez instalador\\https.ps1.',
  clave: 'La clave de Cloudflare no vale o no tiene permiso para el dominio.',
  dominio: 'El dominio no está activo en la cuenta de Cloudflare de esta clave.',
  puerto: 'Otro programa usa el puerto 443. Ciérralo y vuelve a abrir KabiGames.',
}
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
    nan.replaceChildren()
    const ia = datos.nan ?? {}
    linea(nan, NAN[ia.estado] ?? 'Sin datos', !['listo', 'preparada', 'comprobando', 'sin-clave'].includes(ia.estado))
    if (ia.modelo) linea(nan, `Modelo: ${ia.modelo} · Frases recibidas: ${ia.recibidas}`)
    if (ia.detalle) linea(nan, `Detalle técnico: ${ia.detalle}`)
    https.replaceChildren()
    const { estado, detalle, caduca } = datos.https ?? {}
    linea(https, HTTPS[estado] ?? 'Sin datos', !['listo', 'preparando', 'propagando', 'sin-configurar'].includes(estado))
    if (caduca) linea(https, `Certificado válido hasta el ${new Date(caduca).toLocaleDateString('es')}. Se renueva solo.`)
    if (detalle) linea(https, `Detalle técnico: ${detalle}`)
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
