import { readFileSync, readdirSync } from 'node:fs'
import { EV } from '../compartido/eventos.js'
import { crearContenido } from '../servidor/contenido/index.js'

const INTERVALO = 4000
const CADUCIDAD_BAJA = 6000
const LIMITE_COLA = 24
const PRIORIDAD = { alta: 2, normal: 1, baja: 0 }
const CHARLA = { poco: 0.25, normal: 0.5, mucho: 0.85 }
const CON_RIMA = new Set(['inicio', 'va-ganando', 'podio'])
const CELEBRAR = new Set(['podio', 'racha-buena', 'remontada', 'acierto-espectacular'])
const MARCADOR = /\{([a-z]+)\}/g
const coleccion = tipo => `presentador:${tipo}`

let bancoLocal
function cargarBanco() {
  if (!bancoLocal) {
    const directorio = new URL('./frases/', import.meta.url)
    bancoLocal = Object.fromEntries(readdirSync(directorio).filter(archivo => archivo.endsWith('.json')).map(archivo => [
      archivo.slice(0, -5), JSON.parse(readFileSync(new URL(archivo, directorio), 'utf8')),
    ]))
  }
  return bancoLocal
}

const tieneValor = valor => Number.isFinite(valor) || (typeof valor === 'string' && valor.trim() !== '')

function animacion(tipo, tono) {
  if (tono === 'burla') return 'burlarse'
  return CELEBRAR.has(tipo) ? 'celebrar' : 'hablar'
}

export function crearPresentador({
  contenido, banco, cantes = [], ahora = () => performance.now(), aleatorio = Math.random,
  charla = 'normal', jugadores = () => [], perfilHistorial = 'presentador', dirDatos,
  eventoHost = () => {}, eventoJugador = () => {},
} = {}) {
  const cola = []
  const menciones = new Map()
  const colecciones = new Set()
  const probabilidadBaja = Object.hasOwn(CHARLA, charla) ? CHARLA[charla] : CHARLA.normal
  let disponibleDesde = -Infinity
  let silencioHasta = -Infinity
  let mostrando = false
  let cargado = false
  let avisoDatos = false

  // Un problema del historial no debe impedir que continúe el juego.
  function usarDatos(operacion) {
    try {
      return operacion()
    } catch (error) {
      if (typeof error?.code !== 'string') throw error
      if (!avisoDatos) console.warn('No se pudo acceder al historial del presentador.')
      avisoDatos = true
      return undefined
    }
  }

  function prepararContenido() {
    if (cargado) return true
    return usarDatos(() => {
      const { rimas = {}, ...frases } = banco ?? cargarBanco()
      // Sin directorio explícito se usa el de datos del servidor (BUZZI_DATOS o saves/).
      contenido ??= crearContenido({ perfilHistorial, aleatorio, dirSaves: dirDatos })
      for (const [tipo, elementos] of Object.entries(frases)) cargar(tipo, elementos)
      cargar('numero', cantes.map((texto, indice) => ({ texto, numero: indice + 1 })))
      for (const [id, textos] of Object.entries(rimas)) {
        cargar(`rima:${id}`, textos.map(texto => ({ texto, tono: 'rima' })))
      }
      cargado = true
      return true
    })
  }

  function cargar(tipo, elementos) {
    if (!elementos.length) return
    const clave = coleccion(tipo)
    contenido.cargar(clave, elementos)
    colecciones.add(clave)
  }

  function admiteMencion(id, perfiles) {
    if (!id) return false
    const ids = perfiles.map(perfil => perfil.id)
    if (ids.length < 2 || !ids.includes(id)) return true
    const cantidad = menciones.get(id) ?? 0
    const total = ids.reduce((suma, perfilId) => suma + (menciones.get(perfilId) ?? 0), 0)
    // Permite una primera mención; después limita el peso de quien ya sale demasiado.
    if (cantidad + 1 > Math.max(1, 2 * (total + 1) / ids.length)) return false
    const exceso = cantidad - total / ids.length
    return exceso <= 0 || aleatorio() < 1 / (1 + exceso)
  }

  function elegir(tipo, filtro) {
    const clave = coleccion(tipo)
    if (!colecciones.has(clave)) return undefined
    let frase = contenido.elegir(clave, 1, { filtro })[0]
    // Que falten datos de esta jugada no significa que se hayan agotado las frases.
    if (!frase && contenido.restante(clave) === 0) {
      if (!usarDatos(() => {
        contenido.reiniciar(clave)
        return true
      })) return undefined
      frase = contenido.elegir(clave, 1, { filtro })[0]
    }
    return frase && { clave, frase }
  }

  function seleccionar({ tipo, jugadorId, datos }) {
    const perfiles = jugadores()
    const perfil = perfiles.find(jugador => jugador.id === jugadorId)
    const mencionar = admiteMencion(jugadorId, perfiles)
    const valores = {
      nombre: mencionar || !jugadorId ? perfil?.nombre ?? datos.nombre : undefined,
      rival: perfiles.find(jugador => jugador.id === (datos.rivalId ?? datos.rival))?.nombre ?? datos.rival,
      puntos: datos.puntos ?? perfil?.puntos,
      numero: datos.numero,
    }
    const filtro = ({ texto }) => [...texto.matchAll(MARCADOR)].every(([, clave]) =>
      Object.hasOwn(valores, clave) && tieneValor(valores[clave]))
    const rimar = tipo === 'bingo' || (CON_RIMA.has(tipo) && aleatorio() < 0.2)
    const rima = mencionar && rimar && elegir(`rima:${jugadorId}`, filtro)
    const chiste = (tipo === 'aburrimiento' || tipo === 'pausa') && elegir('chistes', filtro)
    const seleccion = rima || chiste || elegir(tipo === 'bingo' ? 'acierto-espectacular' : tipo, filtro)
    if (!seleccion) return undefined
    const { clave, frase } = seleccion
    const texto = frase.texto.replace(MARCADOR, (_, marcador) => valores[marcador])
    return { clave, frase, texto, jugadorId: mencionar ? jugadorId : undefined }
  }

  function ocultar(t) {
    if (mostrando && t < disponibleDesde) eventoHost(EV.PRESENTADOR, { texto: '' })
    mostrando = false
  }

  function tick() {
    const t = ahora()
    while (cola.length) {
      const aviso = cola[0]
      if (aviso.prioridad === PRIORIDAD.baja && t - aviso.creado >= CADUCIDAD_BAJA) {
        cola.shift()
        continue
      }
      if (t < disponibleDesde || t < silencioHasta) return
      cola.shift()
      if (!prepararContenido()) return
      const seleccion = seleccionar(aviso)
      if (!seleccion) continue
      const { clave, frase, texto, jugadorId } = seleccion
      if (!usarDatos(() => {
        contenido.mostrado(clave, frase.id)
        return true
      })) return
      const aludido = jugadorId ? { jugadorId } : {}
      disponibleDesde = t + INTERVALO
      mostrando = true
      if (jugadorId) menciones.set(jugadorId, (menciones.get(jugadorId) ?? 0) + 1)
      eventoHost(EV.PRESENTADOR, { animacion: animacion(aviso.tipo, frase.tono), texto, ...aludido })
      if (frase.tono === 'burla' && jugadorId && aleatorio() < 0.25) eventoJugador(jugadorId, EV.SUSURRO, { texto })
      return
    }
  }

  function decir(tipo, opciones) {
    const { jugadorId, datos = {}, prioridad = 'normal' } = opciones ?? {}
    const t = ahora()
    // El bombo puede ir más rápido que la cola de comentarios. Nunca anunciar la bola anterior.
    if (tipo === 'numero' && Number.isInteger(datos.numero) && datos.numero >= 1 && datos.numero <= cantes.length) {
      const clave = coleccion(tipo)
      const rima = prepararContenido() && contenido.elegir(clave, 1, { filtro: f => f.numero === datos.numero })[0]
      const remate = rima && usarDatos(() => {
        contenido.mostrado(clave, rima.id)
        return rima.texto
      })
      const voz = '¡El ' + datos.numero + '!' + (remate ? ' ' + remate : '')
      disponibleDesde = t + 2400
      eventoHost(EV.PRESENTADOR, { animacion: 'hablar', voz, numero: datos.numero })
      return
    }
    if (prioridad === 'silencio') {
      const duracion = datos?.duracion ?? INTERVALO
      if (!Number.isFinite(duracion) || duracion < 0) return
      silencioHasta = duracion === 0 ? t : Math.max(silencioHasta, t + duracion)
      if (duracion > 0) ocultar(t)
      return
    }
    if (typeof tipo !== 'string' || !Object.hasOwn(PRIORIDAD, prioridad) ||
        (prioridad === 'baja' && aleatorio() >= probabilidadBaja)) return
    cola.push({ tipo, jugadorId, datos: datos ?? {}, prioridad: PRIORIDAD[prioridad], creado: t })
    cola.sort((a, b) => b.prioridad - a.prioridad)
    if (cola.length > LIMITE_COLA) cola.pop()
    tick()
  }

  function limpiar() {
    cola.length = 0
    silencioHasta = -Infinity
    ocultar(ahora())
  }

  return { decir, tick, limpiar }
}
