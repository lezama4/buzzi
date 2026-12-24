import { readFile, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FASE } from '../compartido/eventos.js'
import { puedeSerTele } from './seguridad.js'

const cliente = fileURLToPath(new URL('../cliente/admin/', import.meta.url))
const hostLocal = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i
const versionValida = valor => typeof valor === 'string' && /^(?:v\d{4}\.\d{2}\.\d{2}-[1-9]\d{0,15}|\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/.test(valor)
const versionSegura = valor => versionValida(valor) ? valor : null

export function montarAdmin(app, { dirDatos, version, obtenerEstado, obtenerSala, obtenerHttps = () => null, obtenerNan = () => null, supervisor, enviar }) {
  const proteger = (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (!puedeSerTele(req.socket.remoteAddress) || !hostLocal.test(req.headers.host || '')) return res.sendStatus(403)
    next()
  }
  app.use('/core/cliente/admin', proteger)
  app.get('/admin', proteger, (_req, res) => res.sendFile(join(cliente, 'index.html')))
  app.get('/api/admin', proteger, async (_req, res) => {
    supervisor()
    const estado = obtenerEstado() || {}
    let fallidas = []
    let aviso = null
    let copias = []
    try {
      const datos = JSON.parse(await readFile(join(dirDatos, 'fallidas.json'), 'utf8'))
      if (datos.formato === 1 && Array.isArray(datos.versiones)) fallidas = datos.versiones.filter(versionValida)
    } catch {}
    try {
      const log = await readFile(join(dirDatos, 'supervisor.log'), 'utf8')
      const coincidencias = [...log.matchAll(/Versión (v\d{4}\.\d{2}\.\d{2}-\d+) descartada; se restauró la instalación anterior\./g)]
      if (coincidencias.length) aviso = `Se volvió a la versión anterior tras fallar ${coincidencias.at(-1)[1]}.`
    } catch {}
    try {
      const directorio = join(dirDatos, 'copias')
      for (const nombre of (await readdir(directorio)).filter(nombre => /^\d{4}-\d{2}-\d{2}\.zip$/.test(nombre)).sort().reverse()) {
        const info = await stat(join(directorio, nombre))
        if (info.isFile()) copias.push({ fecha: nombre.slice(0, 10), tamano: info.size })
      }
    } catch {}
    const sala = obtenerSala()
    const dispositivos = (sala?.jugadores || []).filter(jugador => sala.mandos?.has(jugador.id)).map(jugador => {
      const medida = sala.latencia(jugador.id)
      return { perfil: jugador.nombre, media: medida?.media ?? null, p95: medida?.p95 ?? null,
        jitter: medida?.jitter ?? null, aviso: medida?.p95 > 60 }
    })
    res.json({ version: versionSegura(version.version), anterior: versionSegura(estado.anterior),
      preparada: versionSegura(estado.preparada), fallidas, aviso, copias, dispositivos, https: obtenerHttps(), nan: obtenerNan(), supervisor: enviar.disponible() })
  })
  app.post('/api/admin/rollback', proteger, (req, res) => {
    if (req.get('X-KabiGames-Admin') !== '1' || (req.get('Origin') && req.get('Origin') !== `http://${req.get('Host')}`)) {
      return res.sendStatus(403)
    }
    if (!enviar.disponible()) return res.status(503).json({ mensaje: 'No hay supervisor' })
    if (!obtenerEstado()?.anterior) return res.status(409).json({ mensaje: 'No hay una versión anterior' })
    enviar.rollback()
    const fase = obtenerSala()?.sesion.fase
    const pendiente = fase && ![FASE.MENU, FASE.RESULTADOS].includes(fase)
    res.status(202).json({ mensaje: pendiente ? 'Se aplicará en el próximo punto seguro' : 'Se ha solicitado volver a la versión anterior' })
  })
}
