import { randomBytes } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { MAX_FOTOS_FAMILIA, MIN_CARAS_QUIEN, MIN_FOTOS_BEBE, normalizarFicha } from '../compartido/familia.js'
import { directorioDatos, escribirJsonAtomico } from './datos.js'
import { convertir, escribirFoto, jpegAcotado, MAX_FOTO } from './fotos.js'
import { esRegistro, puedeSerTele } from './seguridad.js'

// Fotos de familia (Quién es quién «Familia» y «¿Quién es el bebé?»).
// REGLA DURA: solo viven en <directorio de datos>/familia; nunca en git, en logs, en el checkpoint
// ni fuera de la LAN. El formato es el de los avatares: JPEG cuadrado de 256 px como mucho y ≤ 60 KB.
const ID_FOTO = /^[a-f0-9]{12}$/
const CAMPOS_ALTA = new Set(['datos', 'nombre', 'rasgos', 'bebeDe'])
const CAMPOS_FICHA = new Set(['nombre', 'rasgos', 'bebeDe'])
const HOST_LOCAL = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i
const pagina = fileURLToPath(new URL('../cliente/familia/index.html', import.meta.url))
const fallo = error => ({ ok: false, error })
const soloCampos = (datos, campos) => esRegistro(datos) && Object.keys(datos).every(campo => campos.has(campo))

export function crearFamilia({ dirDatos = directorioDatos(), perfiles }) {
  const carpeta = join(dirDatos, 'familia')
  const indice = join(carpeta, 'indice.json')
  const idsPerfil = [...perfiles.keys()]
  const ruta = id => join(carpeta, `${id}.jpg`)
  let fotos = leerIndice()

  function existe(id) {
    try {
      const info = lstatSync(ruta(id))
      return info.isFile() && info.size > 0 && info.size <= MAX_FOTO
    } catch {
      return false
    }
  }

  // Un índice roto o manipulado no impide jugar: solo cuentan las fichas válidas con su foto.
  function leerIndice() {
    let leido
    try {
      leido = JSON.parse(readFileSync(indice, 'utf8'))
    } catch {
      return []
    }
    if (leido?.formato !== 1 || !Array.isArray(leido.fotos)) return []
    const vistos = new Set()
    const validas = []
    for (const entrada of leido.fotos.slice(0, MAX_FOTOS_FAMILIA)) {
      const ficha = normalizarFicha(entrada, idsPerfil)
      if (!ficha || !ID_FOTO.test(entrada.id) || vistos.has(entrada.id) || !existe(entrada.id)) continue
      vistos.add(entrada.id)
      validas.push({ id: entrada.id, ...ficha })
    }
    return validas
  }

  function guardarIndice(nuevas) {
    try {
      escribirJsonAtomico(indice, { fotos: nuevas })
      fotos = nuevas
      return true
    } catch {
      return false
    }
  }

  const copia = ({ id, nombre, rasgos, bebeDe }) => ({ id, nombre, rasgos: rasgos ? { ...rasgos } : null, bebeDe })
  const caras = () => fotos.filter(({ bebeDe }) => !bebeDe)
  const bebes = () => fotos.filter(({ bebeDe }) => bebeDe)

  return {
    lista: () => fotos.map(copia),

    // Lo que necesitan las pantallas de gestión: fichas, límite y perfiles para «foto de bebé de…».
    resumen() {
      return {
        fotos: fotos.map(copia), max: MAX_FOTOS_FAMILIA,
        perfiles: [...perfiles.values()].map(({ id, nombre }) => ({ id, nombre })),
      }
    },

    // Cuentas para preparar las partidas, sin nombres ni fotos.
    recuento() {
      const lista = caras()
      const deBebe = bebes()
      return {
        caras: lista.length, minimoCaras: MIN_CARAS_QUIEN,
        conRasgos: lista.length > 0 && lista.every(({ rasgos }) => rasgos),
        bebes: deBebe.length, minimoBebes: MIN_FOTOS_BEBE,
        bebesDistintos: new Set(deBebe.map(({ bebeDe }) => bebeDe)).size,
      }
    },

    // Caras del tablero de Quién es quién (las fotos de bebé no entran).
    caras: () => caras().map(({ id, nombre, rasgos }) => ({ id, nombre, foto: true, rasgos: { ...rasgos } })),

    // Fotos de bebé con las opciones de voto: todos los perfiles de la familia.
    bebes() {
      const opciones = [...perfiles.values()].map(({ id, nombre, avatar }) => ({ id, nombre, avatar }))
      return bebes().map(({ id, bebeDe }) => ({ id, perfilId: bebeDe, opciones }))
    },

    leer(id) {
      if (typeof id !== 'string' || !ID_FOTO.test(id) || !fotos.some(foto => foto.id === id)) return null
      try {
        const datos = readFileSync(ruta(id))
        if (datos.length <= MAX_FOTO && jpegAcotado(datos)) return datos
      } catch { /* Una foto ilegible nunca se sirve. */ }
      return null
    },

    guardar(entrada) {
      if (!soloCampos(entrada, CAMPOS_ALTA)) return fallo('foto-invalida')
      const ficha = normalizarFicha(entrada, idsPerfil)
      if (!ficha) return fallo('ficha-invalida')
      if (fotos.length >= MAX_FOTOS_FAMILIA) return fallo('familia-llena')
      const datos = convertir(entrada.datos)
      if (datos?.error) return datos
      if (!datos) return fallo('foto-invalida')
      if (datos.length > MAX_FOTO) return fallo('foto-demasiado-grande')
      if (!jpegAcotado(datos)) return fallo('foto-invalida')
      const id = randomBytes(6).toString('hex')
      try {
        mkdirSync(carpeta, { recursive: true, mode: 0o700 })
        escribirFoto(ruta(id), datos)
      } catch {
        return fallo('foto-no-guardada')
      }
      if (guardarIndice([...fotos, { id, ...ficha }])) return { ok: true, id }
      // Sin ficha, la foto no se puede usar ni borrar desde la app: no se deja huérfana.
      try { unlinkSync(ruta(id)) } catch { /* Ya no está. */ }
      return fallo('foto-no-guardada')
    },

    editar(id, entrada) {
      if (!soloCampos(entrada, CAMPOS_FICHA) || !fotos.some(foto => foto.id === id)) return fallo('foto-invalida')
      const ficha = normalizarFicha(entrada, idsPerfil)
      if (!ficha) return fallo('ficha-invalida')
      const nuevas = fotos.map(foto => foto.id === id ? { id, ...ficha } : foto)
      return guardarIndice(nuevas) ? { ok: true, id } : fallo('foto-no-guardada')
    },

    borrar(id) {
      if (!fotos.some(foto => foto.id === id)) return fallo('foto-invalida')
      // Primero la ficha: si falla el disco, la foto sigue entera y listada.
      if (!guardarIndice(fotos.filter(foto => foto.id !== id))) return fallo('foto-no-guardada')
      try { unlinkSync(ruta(id)) } catch { /* Sin ficha ya no se sirve; el archivo se puede borrar a mano. */ }
      return { ok: true }
    },
  }
}

// Página y API del portátil. Solo responden a localhost (la tele): las fotos nunca se sirven por HTTP a la LAN.
// `editable()` dice si se pueden cambiar ahora (nunca durante una partida); `cambiada()` avisa a la sesión.
export function montarFamilia(app, { familia, editable, cambiada }) {
  const proteger = (req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff' })
    if (!puedeSerTele(req.socket.remoteAddress) || !HOST_LOCAL.test(req.headers.host ?? '')) return res.sendStatus(404)
    next()
  }
  // La cabecera propia obliga a que la petición salga de nuestra página (otra web no puede ponerla).
  const escribir = [proteger, (req, res, next) => {
    if (req.get('X-KabiGames-Familia') !== '1') return res.sendStatus(403)
    if (!editable()) return res.json(fallo('en-partida'))
    next()
  }, express.json({ limit: '100kb' }), (error, _req, res, _next) => {
    res.status(error.status === 413 ? 413 : 400).json(fallo(error.status === 413 ? 'foto-demasiado-grande' : 'foto-invalida'))
  }]
  const responder = (res, resultado) => {
    if (resultado.ok) cambiada()
    res.json(resultado)
  }

  app.get('/familia', proteger, (_req, res) => res.sendFile(pagina))
  app.get('/familia/:id.jpg', proteger, (req, res) => {
    const foto = familia.leer(req.params.id)
    if (!foto) return res.sendStatus(404)
    res.type('jpeg').send(foto)
  })
  app.get('/api/familia', proteger, (_req, res) => res.json({ ok: true, ...familia.resumen() }))
  app.post('/api/familia', escribir, (req, res) => responder(res, familia.guardar(req.body)))
  app.post('/api/familia/:id', escribir, (req, res) => responder(res, familia.editar(req.params.id, req.body)))
  app.post('/api/familia/:id/borrar', escribir, (req, res) => responder(res, familia.borrar(req.params.id)))
}
