import { fork } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createServer } from 'node:net'
import { setTimeout as esperar } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { crearAlmacen } from './almacen.js'
import { explicar } from './archivos.js'
import { crearCopia } from './copias.js'
import { evitarSuspension } from './energia.js'
import { compararVersiones, crearReleases } from './releases.js'

const RAIZ = fileURLToPath(new URL('../', import.meta.url))
const VIGENCIA_CHECKPOINT = 12 * 60 * 60 * 1000
const LIMITE_RESERVA = 12_000
const TIEMPOS = {
  // Al abrir se busca una versión nueva antes de arrancar. El lanzador da 60 s en total: esto cabe de sobra.
  alAbrir: 20_000,
  consulta: 10_000,
  reintentoMaximo: 300_000,
  checkpoint: 10_000,
  aviso: 2_000,
  salud: 20_000,
  sondeoSalud: 250,
  ventanaReinicio: 60_000,
}

function enviar(hijo, mensaje, alFallar = () => {}) {
  if (!hijo?.proceso.connected) return false
  hijo.proceso.send(mensaje, error => { if (error) alFallar() })
  return true
}

function solicitar(hijo, tipo, respuesta, intento, limite, signal) {
  return new Promise(terminar => {
    if (signal.aborted) return terminar(false)
    const tiempo = setTimeout(() => resolver(false), limite)
    function resolver(ok) {
      clearTimeout(tiempo)
      signal.removeEventListener('abort', cancelar)
      hijo.proceso.off('message', recibir)
      terminar(ok)
    }
    function cancelar() {
      resolver(false)
    }
    function recibir(mensaje) {
      if (mensaje?.tipo !== respuesta) return
      // Un servidor D1 puede confirmar el guardado, pero no conceder la reserva D3.
      if (mensaje.intento === intento || (respuesta === 'checkpoint-ok' && mensaje.intento === undefined)) {
        resolver(true)
      }
    }
    signal.addEventListener('abort', cancelar, { once: true })
    hijo.proceso.on('message', recibir)
    if (!enviar(hijo, { tipo, intento }, cancelar)) cancelar()
  })
}

async function pararHijo(hijo, limite = 5_000) {
  if (!hijo || hijo.terminado) return
  if (hijo.parando) return hijo.parando
  hijo.intencional = true
  hijo.intento?.abort()
  hijo.parando = (async () => {
    const control = new AbortController()
    await solicitar(hijo, 'checkpoint', 'checkpoint-ok', undefined, limite, control.signal)
    if (hijo.terminado) return
    enviar(hijo, { tipo: 'salir' })
    const forzar = setTimeout(() => hijo.proceso.kill('SIGKILL'), limite)
    try { await hijo.salida } finally { clearTimeout(forzar) }
  })()
  return hijo.parando
}

async function checkpointVigente(datos) {
  try {
    const { actualizado } = JSON.parse(await readFile(join(datos, 'sesion.json'), 'utf8'))
    const edad = Date.now() - actualizado
    return Number.isSafeInteger(actualizado) && edad >= 0 && edad < VIGENCIA_CHECKPOINT
  } catch {
    return false
  }
}

export async function iniciarSupervisor({
  raiz = RAIZ,
  remoto,
  clavePublica,
  puerto = Number(process.env.PORT ?? 3000),
  tiempos = {},
  signal,
} = {}) {
  raiz = resolve(raiz)
  if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535) throw new Error('PORT inválido')
  const reloj = { ...TIEMPOS, ...tiempos }
  const reintentoActivacion = tiempos.reintentoActivacion ?? reloj.consulta
  const almacen = crearAlmacen(raiz)
  const releases = crearReleases({ raiz, remoto, clavePublica, timeoutGit: tiempos.timeoutGit })
  const control = new AbortController()
  const cancelado = () => control.signal.aborted
  const registrar = mensaje => almacen.log(mensaje).catch(() => {})
  const detenerEnergia = evitarSuspension(registrar)
  let disco = { actual: null, anterior: null }
  let fallidas = new Set()
  let actual
  let preparada
  let servidor
  let operacion
  let consultando
  let timerAccion
  let timerConsulta
  let ultimaActivacion
  let rollbackPendiente
  let rollbackManual = false
  let proximoRollback = 0
  let shaFallido
  let shaAnterior
  let cerrando
  let listo = false
  let bloqueado = false
  let numeroIntento = 0
  let reintentarEn = 0
  let relanzarEn = 0
  let proximaConsultaMs = reloj.consulta
  const reinicios = []

  function estado() {
    return {
      ...disco,
      preparada: preparada?.version ?? null,
      seguro: servidor?.seguro === true,
      proximaConsultaMs,
    }
  }

  function anunciar(hijo = servidor) {
    if (preparada) enviar(hijo, { tipo: 'actualizacion-lista', version: preparada.version })
  }

  function recibir(hijo, mensaje) {
    if (mensaje?.tipo === 'seguro' && typeof mensaje.seguro === 'boolean') {
      hijo.seguro = mensaje.seguro
      // Una salida del punto seguro invalida el intento incluso si el juego vuelve al menú.
      if (!hijo.seguro) hijo.intento?.abort()
      programarAccion()
    } else if (mensaje?.tipo === 'rollback' && servidor === hijo && disco.anterior) {
      rollbackManual = true
      programarAccion()
    } else if (mensaje?.tipo === 'estado-supervisor') {
      enviar(hijo, { tipo: 'estado-supervisor', ...estado() })
    }
  }

  function arrancarHijo(release, comprobando = false) {
    const cwd = join(raiz, 'releases', release.version)
    const proceso = fork(join(cwd, 'core', 'servidor', 'index.js'), [], {
      cwd,
      env: {
        ...process.env,
        BUZZI_DATOS: almacen.datos,
        PORT: String(puerto),
        BUZZI_COMPROBANDO_ACTIVACION: comprobando ? '1' : '0',
      },
      execArgv: [],
    })
    const hijo = { proceso, seguro: false, terminado: false, intencional: false }
    servidor = hijo
    hijo.salida = new Promise(terminar => {
      proceso.once('close', () => {
        hijo.terminado = true
        hijo.intento?.abort()
        if (servidor === hijo) servidor = undefined
        if (!hijo.intencional) void registrar('El servidor terminó inesperadamente.')
        terminar()
        programarAccion()
      })
    })
    proceso.on('error', () => { void registrar('Error del proceso servidor.') })
    proceso.on('message', mensaje => recibir(hijo, mensaje))
    proceso.once('disconnect', () => {
      hijo.seguro = false
      hijo.intento?.abort()
      programarAccion()
    })
    anunciar(hijo)
    return hijo
  }

  async function comprobarSalud(hijo, release, exigeCheckpoint) {
    const fin = performance.now() + reloj.salud
    while (!cancelado() && !hijo.terminado && performance.now() < fin) {
      try {
        const restante = Math.max(1, Math.ceil(fin - performance.now()))
        const respuesta = await fetch(`http://127.0.0.1:${puerto}/salud`, {
          redirect: 'error',
          signal: AbortSignal.timeout(Math.min(1_000, restante)),
        })
        if (respuesta.ok) {
          const salud = await respuesta.json()
          if (salud.ok === true && salud.version === release.version && salud.protocolo === release.protocolo &&
              (!exigeCheckpoint || salud.checkpoint === true)) return !hijo.terminado && performance.now() < fin
        } else {
          await respuesta.body?.cancel()
        }
      } catch {
        // El puerto puede seguir cerrado mientras arranca el servidor.
      }
      const pausa = Math.min(reloj.sondeoSalud, fin - performance.now())
      if (pausa > 0) await esperar(pausa, undefined, { signal: control.signal }).catch(() => {})
    }
    return false
  }

  function elegible(release) {
    return release && !fallidas.has(release.version) &&
      (!actual || compararVersiones(release.version, actual.version) > 0)
  }

  async function revertir(activacion) {
    // Conserva suficiente información para repetir el rollback si se corta la luz.
    bloqueado = true
    rollbackPendiente = activacion
    try {
      await pararHijo(servidor, tiempos.cierre ?? 5_000)
      const anterior = activacion.previo.actual ? await releases.leer(activacion.previo.actual) : null
      if (activacion.previo.actual && !anterior) throw new Error('No se pudo verificar la versión anterior')
      await almacen.guardarActivacion(activacion)
      await almacen.marcarFallida(activacion.version)
      fallidas.add(activacion.version)
      if (activacion.respaldo) await almacen.restaurar(activacion.version)
      await almacen.guardarEstado(activacion.previo)
      disco = activacion.previo
      actual = anterior
      await almacen.limpiarActivacion()
      ultimaActivacion = undefined
      if (!elegible(preparada)) preparada = undefined
      reinicios.length = 0
      relanzarEn = 0
      rollbackPendiente = undefined
      await registrar(`Versión ${activacion.version} descartada; se restauró la instalación anterior.`)
      if (actual && !cancelado()) arrancarHijo(actual)
    } catch (error) {
      proximoRollback = performance.now() + (tiempos.reintentoRollback ?? 30_000)
      throw error
    } finally {
      bloqueado = false
    }
  }

  async function validarActivacion(release, activacion) {
    let hijo
    let sana = false
    try {
      hijo = arrancarHijo(release, true)
      sana = await comprobarSalud(hijo, release, activacion.exigeCheckpoint)
    } catch {
      await registrar('No se pudo arrancar la versión candidata.')
    }
    if (cancelado()) return
    if (!sana || !hijo.proceso.connected) {
      await revertir(activacion)
      return
    }
    try {
      await almacen.limpiarActivacion()
    } catch {
      await revertir(activacion)
      return
    }
    enviar(hijo, { tipo: 'activacion-confirmada' })
    // Un respaldo previo a la migración no se debe restaurar tras horas de juego sano.
    ultimaActivacion = activacion.previo.actual ?
      { registro: activacion, hasta: performance.now() + reloj.ventanaReinicio } : undefined
    reinicios.length = 0
    relanzarEn = 0
    await registrar(`Versión ${release.version} activada.`)
  }

  async function activar(release, exigeCheckpoint) {
    const activacion = {
      version: release.version,
      previo: disco,
      respaldo: !!actual && actual.formatoDatos !== release.formatoDatos,
      exigeCheckpoint,
    }
    // El servidor ya está detenido: no puede escribir mientras se copia el directorio.
    if (activacion.respaldo) await almacen.respaldar(release.version)
    if (cancelado()) return
    await almacen.guardarActivacion(activacion)
    const nuevo = { actual: release.version, anterior: disco.actual }
    await almacen.guardarEstado(nuevo)
    disco = nuevo
    actual = release
    if (!elegible(preparada)) preparada = undefined
    if (!cancelado()) await validarActivacion(release, activacion)
  }

  async function actualizar(hijo, candidata, exigeCheckpoint = true) {
    const intento = new AbortController()
    hijo.intento = intento
    const id = ++numeroIntento
    const vigente = () => !cancelado() && servidor === hijo && hijo.seguro && !intento.signal.aborted
    try {
      if (!vigente()) return
      if (!await solicitar(hijo, 'checkpoint', 'checkpoint-ok', id, reloj.checkpoint, intento.signal)) {
        await registrar('No se confirmó el checkpoint; la actualización sigue pendiente.')
        return
      }
      if (!vigente()) return
      const limite = performance.now() + LIMITE_RESERVA
      if (!await solicitar(hijo, 'mejorando', 'mejorando-ok', id, reloj.checkpoint, intento.signal)) {
        await registrar('No se reservó el punto seguro; la actualización sigue pendiente.')
        return
      }
      await esperar(reloj.aviso, undefined, { signal: intento.signal }).catch(() => {})
      if (!vigente() || performance.now() >= limite) return
      await pararHijo(hijo, tiempos.cierre ?? 5_000)
      await activar(candidata, exigeCheckpoint)
    } finally {
      if (!hijo.intencional && !hijo.terminado) enviar(hijo, { tipo: 'cancelar-actualizacion' })
      hijo.intento = undefined
      reintentarEn = performance.now() + reintentoActivacion
    }
  }

  async function relanzar() {
    const ahora = performance.now()
    while (reinicios.length && ahora - reinicios[0] >= reloj.ventanaReinicio) reinicios.shift()
    if (reinicios.length === 5) {
      if (ultimaActivacion && ahora < ultimaActivacion.hasta) await revertir(ultimaActivacion.registro)
      else relanzarEn = reinicios[0] + reloj.ventanaReinicio
      return
    }
    reinicios.push(ahora)
    relanzarEn = 0
    arrancarHijo(actual)
  }

  function ejecutar(tarea) {
    if (operacion || cancelado()) return operacion
    clearTimeout(timerAccion)
    operacion = Promise.resolve().then(tarea).catch(async () => {
      await registrar('No se pudo completar una operación del supervisor.')
    }).finally(() => {
      operacion = undefined
      programarAccion()
    })
    return operacion
  }

  function programarAccion() {
    clearTimeout(timerAccion)
    if (!listo || cancelado() || operacion || bloqueado) return
    if (rollbackPendiente) {
      timerAccion = setTimeout(() => ejecutar(() => revertir(rollbackPendiente)),
        Math.max(0, proximoRollback - performance.now()))
      return
    }
    if (!actual) return
    if (!servidor) {
      timerAccion = setTimeout(() => ejecutar(relanzar), Math.max(0, relanzarEn - performance.now()))
    } else if (servidor.seguro && rollbackManual) {
      timerAccion = setTimeout(() => ejecutar(async () => {
        const hijo = servidor
        const anterior = disco.anterior && await releases.leer(disco.anterior)
        if (!anterior) {
          rollbackManual = false
          await registrar('No se pudo verificar la versión anterior solicitada.')
          return
        }
        const versionRevertida = disco.actual
        await actualizar(hijo, anterior, await checkpointVigente(almacen.datos))
        if (disco.actual === anterior.version) {
          rollbackManual = false
          await almacen.marcarFallida(versionRevertida)
          fallidas.add(versionRevertida)
          await registrar(`Versión ${versionRevertida} descartada; se restauró la instalación anterior.`)
        } else if (fallidas.has(anterior.version)) {
          rollbackManual = false
        }
      }), Math.max(0, reintentarEn - performance.now()))
    } else if (servidor.seguro && preparada) {
      timerAccion = setTimeout(() => {
        if (servidor?.seguro && preparada && !operacion) {
          const hijo = servidor
          const candidata = preparada
          ejecutar(() => actualizar(hijo, candidata))
        }
      }, Math.max(0, reintentarEn - performance.now()))
    }
  }

  async function buscarRelease() {
    let sha
    try {
      sha = await releases.detectar()
      if (!sha || sha === shaAnterior) proximaConsultaMs = reloj.consulta
    } catch (error) {
      proximaConsultaMs = Math.min(proximaConsultaMs * 2, reloj.reintentoMaximo)
      await registrar(`No se pudo consultar la rama estable. ${explicar(error)}`)
      return
    }
    if (cancelado()) return
    if (sha && sha !== shaAnterior && sha !== shaFallido) {
      try {
        const release = await releases.preparar(sha)
        shaAnterior = sha
        shaFallido = undefined
        proximaConsultaMs = reloj.consulta
        if (elegible(release) && (!preparada || compararVersiones(release.version, preparada.version) > 0)) {
          preparada = release
          reintentarEn = 0
          anunciar()
        }
      } catch (error) {
        if ((!error.message.startsWith('Git:') || error.message === 'Git: no se pudo leer el manifiesto') &&
            error.message !== 'Estable cambió durante la descarga') {
          shaFallido = sha
        }
        proximaConsultaMs = Math.min(proximaConsultaMs * 2, reloj.reintentoMaximo)
        await registrar(`Se descartó una preparación que no pudo verificarse. ${explicar(error)}`)
      }
    }
    // Durante el arranque no se limpia: podría borrar la versión que se está activando.
    if (listo && !operacion && !cancelado() && !bloqueado) {
      await ejecutar(() => releases.limpiar(disco, preparada?.version ?? null))
    }
  }

  function programarConsulta() {
    if (cancelado()) return
    timerConsulta = setTimeout(() => {
      consultando = buscarRelease().finally(programarConsulta)
    }, proximaConsultaMs)
  }

  function cerrar() {
    if (!cerrando) {
      control.abort()
      clearTimeout(timerAccion)
      clearTimeout(timerConsulta)
      signal?.removeEventListener('abort', cerrar)
      detenerEnergia()
      cerrando = (async () => {
        await pararHijo(servidor, tiempos.cierre ?? 5_000)
        await Promise.allSettled([operacion, consultando])
      })()
    }
    return cerrando
  }

  // Sin Internet, o si tarda, se abre con la versión instalada; la descarga sigue sola y se aplica en el menú.
  async function buscarAlAbrir() {
    consultando = buscarRelease()
    const espera = new AbortController()
    await Promise.race([consultando, esperar(reloj.alAbrir, undefined, { signal: espera.signal }).catch(() => {})])
    espera.abort()
  }

  async function arrancar() {
    const limite = performance.now() + (tiempos.puerto ?? 10_000)
    while (!cancelado()) {
      const libre = await new Promise((ok, error) => {
        const prueba = createServer()
        prueba.once('error', fallo => fallo.code === 'EADDRINUSE' ? ok(false) : error(fallo))
        prueba.listen(puerto, () => prueba.close(() => ok(true)))
      })
      if (libre) break
      if (performance.now() >= limite) throw new Error(`El puerto ${puerto} está ocupado`)
      await esperar(Math.min(100, Math.max(1, limite - performance.now())))
    }
    await almacen.iniciar()
    await crearCopia(almacen.datos).catch(() => registrar('No se pudo crear o verificar la copia de seguridad.'))
    await releases.iniciar()
    disco = await almacen.leerEstado()
    fallidas = await almacen.leerFallidas()
    const pendiente = await almacen.leerActivacion()
    if (cancelado()) return
    if (pendiente && disco.actual === pendiente.version) {
      actual = await releases.leer(pendiente.version)
      if (cancelado()) return
      try {
        if (actual && !fallidas.has(pendiente.version)) await validarActivacion(actual, pendiente)
        else await revertir(pendiente)
      } catch (error) {
        if (!rollbackPendiente) throw error
        return
      }
      if (!actual) throw new Error('No hay una versión instalada que pueda arrancar')
      return
    }
    if (pendiente) {
      if (disco.actual !== pendiente.previo.actual) throw new Error('El estado de activación no coincide')
      await almacen.limpiarActivacion()
    }
    if (disco.actual) {
      actual = await releases.leer(disco.actual)
      if (!actual) throw new Error('No se pudo verificar la versión instalada')
    }
    let candidata = (await releases.listar()).find(elegible)
    if (actual && !cancelado()) {
      await buscarAlAbrir()
      if (preparada && (!candidata || compararVersiones(preparada.version, candidata.version) > 0)) candidata = preparada
    }
    if (!actual && !candidata && !cancelado()) {
      const sha = await releases.detectar()
      if (sha && !cancelado()) {
        const release = await releases.preparar(sha)
        shaAnterior = sha
        shaFallido = undefined
        proximaConsultaMs = reloj.consulta
        if (elegible(release)) candidata = release
      }
    }
    if (cancelado()) return
    if (candidata) {
      try {
        await activar(candidata, await checkpointVigente(almacen.datos))
      } catch (error) {
        if (!servidor && actual && disco.actual !== candidata.version && !bloqueado && !cancelado()) {
          await registrar('No se pudo activar la versión preparada; se mantiene la anterior.')
          preparada = candidata
          arrancarHijo(actual)
        } else if (!rollbackPendiente) throw error
      }
    } else if (actual) arrancarHijo(actual)
    if (!actual && !cancelado()) throw new Error('No hay una versión instalada que pueda arrancar')
  }

  try {
    if (signal?.aborted) await cerrar()
    else signal?.addEventListener('abort', cerrar, { once: true })
    if (!cancelado()) await arrancar()
    if (!cancelado()) {
      await releases.limpiar(disco, preparada?.version ?? null).catch(() => registrar('No se pudo limpiar las versiones antiguas.'))
      listo = true
      programarAccion()
      // La búsqueda de la apertura puede seguir en marcha: nunca hay dos a la vez.
      void Promise.resolve(consultando).then(programarConsulta)
    }
    return { cerrar, estado }
  } catch (error) {
    await cerrar()
    throw error
  }
}

function leerArgumentos(argumentos) {
  const opciones = {}
  for (let indice = 0; indice < argumentos.length; indice += 2) {
    const nombre = argumentos[indice]
    const valor = argumentos[indice + 1]
    if (!['--raiz', '--remoto'].includes(nombre) || !valor || valor.startsWith('--')) {
      throw new Error('Uso: npm run supervisor -- [--raiz <directorio>] [--remoto <url o ruta>]')
    }
    opciones[nombre.slice(2)] = valor
  }
  return opciones
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const control = new AbortController()
  const terminar = () => control.abort()
  process.once('SIGINT', terminar)
  process.once('SIGTERM', terminar)
  try {
    await iniciarSupervisor({ ...leerArgumentos(process.argv.slice(2)), signal: control.signal })
  } catch (error) {
    if (!control.signal.aborted) {
      console.error(error.message.startsWith('Falta el remoto:') || error.message.includes('está ocupado') ?
        error.message : 'No se pudo iniciar el supervisor. Revisa la instalación y las opciones --raiz y --remoto.')
      process.exitCode = 1
    }
  }
}
