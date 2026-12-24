import { readdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { ACCION, EV, FASE, MANDO } from '../compartido/eventos.js'
import { adaptarMando } from '../entrada/mandos.js'
import { crearPresentador } from '../presentador/index.js'
import { borrarHistorialesDePresentador, crearContenido } from './contenido/index.js'
import { crearComentarista } from './comentarista.js'
import { crearCpus } from './cpu.js'
import { normalizarAccion } from '../entrada/acciones.js'
import { crearCombinaciones } from '../../apps/buzzi/comparaciones.js'
import { crearBancoPersonajes } from '../../apps/quien-es-quien/personajes.js'
import { acumularTrazos } from '../entrada/dibujo.js'
import { esRegistro, esOpcionParchis } from './seguridad.js'
import { partidaParchis } from './partidas-parchis.js'
import { crearAudio } from './audio.js'
import { crearRecuerdos } from './recuerdos.js'
import { esVeces } from '../compartido/veces.js'
import { MIN_CARAS_QUIEN, MIN_FOTOS_BEBE } from '../compartido/familia.js'

const opcionesIniciales = () => ({ modo: 'rapida', juegos: [] })
const espera = () => ({ modo: MANDO.ESPERA, texto: 'Mira la tele' })
const config = JSON.parse(readFileSync(new URL('../../config.json', import.meta.url), 'utf8'))
const bancos = cargarBancos(new URL('../../apps/buzzi/data/', import.meta.url))
// Las variantes de dibujo comparten palabras e historial, pero no sus demostraciones.
const bancoDe = id => id === 'dibuja-y-acierta' ? 'pictionary-equipos' : id

function cargarBancos(raiz) {
  const colecciones = new Map()
  const demos = new Map()
  for (const juego of readdirSync(raiz, { withFileTypes: true })) {
    if (!juego.isDirectory() || !/^[a-z0-9-]+$/.test(juego.name)) continue
    const directorio = new URL(`${juego.name}/`, raiz)
    for (const archivo of readdirSync(directorio, { withFileTypes: true })) {
      if (!archivo.isFile() || !/^[a-z0-9-]+\.json$/.test(archivo.name)) continue
      const datos = JSON.parse(readFileSync(new URL(archivo.name, directorio), 'utf8'))
      if (!Array.isArray(datos) || datos.some(elemento => !elemento || typeof elemento !== 'object' || Array.isArray(elemento))) {
        throw new Error(`Banco de contenido inválido: ${juego.name}/${archivo.name}`)
      }
      // Las preguntas con respuesta real solo se ofrecen cuando se ha verificado su fuente.
      const elementos = datos.filter(elemento => !('pregunta' in elemento && 'respuesta' in elemento) ||
        (elemento.verificado === true && typeof elemento.fuente === 'string' && elemento.fuente.trim()))
      if (archivo.name === 'demo.json') demos.set(juego.name, elementos)
      else colecciones.set(`${juego.name}/${archivo.name.slice(0, -5)}`, elementos)
    }
  }
  // El generador produce ids estables; solo el servicio de contenido puede sortearlos.
  for (const id of ['cual-es-mas', 'ordenalos']) {
    const combinaciones = crearCombinaciones(id)
    colecciones.set(id + '/combinaciones', combinaciones.filter(c => c.verificado === true && c.fuente?.trim()))
  }
  // Los personajes (dibujos SVG, nunca fotos) se sortean sin repetir entre sesiones.
  colecciones.set('quien-es-quien/personajes', crearBancoPersonajes())
  return { colecciones, demos }
}

const CARAS_FAMILIA = 'quien-es-quien/familia'
const FOTOS_BEBE = 'quien-es-el-bebe/fotos'
// Con menos de tres fotos, o todas de la misma persona, no hay nada que adivinar.
const faltanBebes = fotos => fotos.length < MIN_FOTOS_BEBE || new Set(fotos.map(({ perfilId }) => perfilId)).size < 2

export function crearContenidoDeSesion({ aleatorio, dirSaves } = {}) {
  let servicio
  // Colecciones que no vienen del repo sino del directorio de datos: las fotos de familia.
  // Existen siempre (vacías sin fotos) para que sus juegos sepan que les falta contenido.
  const extra = new Map([[CARAS_FAMILIA, []], [FOTOS_BEBE, []]])
  const colecciones = { has: clave => bancos.colecciones.has(clave) || extra.has(clave) }
  function obtenerServicio() {
    if (!servicio) {
      servicio = crearContenido({ aleatorio, dirSaves })
      for (const [clave, elementos] of bancos.colecciones) servicio.cargar(clave, elementos)
      for (const [clave, elementos] of extra) servicio.cargar(clave, elementos)
      for (const [id, elementos] of bancos.demos) servicio.cargar(`demo:${id}`, elementos)
    }
    return servicio
  }

  function adaptar(clavePara, colecciones, guardar) {
    return {
      todos(coleccion) {
        const clave = clavePara(coleccion)
        return colecciones.has(clave) ? obtenerServicio().todos(guardar ? clave : `demo:${clave}`) : []
      },
      elegir(coleccion, cantidad = {}, filtros = {}) {
        const { n = 1, nivel, filtro } = typeof cantidad === 'number' ? { ...filtros, n: cantidad } : cantidad
        const clave = clavePara(coleccion)
        return colecciones.has(clave) && Number.isSafeInteger(n) && n > 0
          ? obtenerServicio().elegir(guardar ? clave : `demo:${clave}`, n, { nivel, filtro }) : []
      },
      mostrado(coleccion, id) {
        const clave = clavePara(coleccion)
        if (guardar && colecciones.has(clave)) obtenerServicio().mostrado(clave, id)
      },
      // Cuando un banco se agota (p. ej. los premios de la tómbola) se vuelve a empezar.
      reiniciar(coleccion) {
        const clave = clavePara(coleccion)
        if (guardar && colecciones.has(clave)) obtenerServicio().reiniciar(clave)
      },
      restante(coleccion, filtros) {
        const clave = clavePara(coleccion)
        return colecciones.has(clave) ? obtenerServicio().restante(guardar ? clave : `demo:${clave}`, filtros) : 0
      },
    }
  }

  return {
    ...adaptar(coleccion => coleccion, colecciones, true),
    cargarExtra(clave, elementos) {
      if (!extra.has(clave)) return
      extra.set(clave, elementos)
      obtenerServicio().cargar(clave, elementos)
    },
    // Genera un tablero que no se haya jugado antes; la firma exacta queda en el historial.
    recorrido(id, crear) {
      const servicio = obtenerServicio()
      const clave = 'recorridos/' + id
      for (let intento = 0; intento < 16; intento++) {
        const pista = crear()
        const firma = createHash('sha256').update(JSON.stringify(pista)).digest('hex')
        servicio.cargar(clave, [{ id: firma }])
        if (!servicio.elegir(clave, 1).length) continue
        servicio.mostrado(clave, firma)
        return pista
      }
      throw new Error('No se pudo generar un recorrido nuevo')
    },
    restanteMinijuego(id) {
      // Las fotos de bebé son pocas y se repiten entre noches: cuenta que haya bastantes, no que sean nuevas.
      if (id === 'quien-es-el-bebe') return faltanBebes(extra.get(FOTOS_BEBE)) ? 0 : Infinity
      const colecciones = [...bancos.colecciones.keys()].filter(clave => clave.startsWith(bancoDe(id) + '/'))
      // Si un banco necesario se agota, el minijuego no debe arrancar sin contenido.
      if (!colecciones.length) return null
      const cantidades = colecciones.map(clave => obtenerServicio().restante(clave))
      // En Teléfono las frases y las plantillas son alternativas para iniciar la cadena.
      if (id === 'telefono-escacharrado') return cantidades.reduce((total, n) => total + n, 0)
      const disponibles = Math.min(...cantidades)
      // Hacen falta tres alternativas además de la palabra que se va a dibujar.
      if (id === 'dibuja-y-acierta') return Math.max(0, disponibles - 3)
      return id === 'pictionary-equipos' && disponibles < 2 ? 0 : disponibles
    },
    // ¿Tiene banco propio? Entonces puede volver a sacar lo más antiguo cuando se acabe lo nuevo.
    renovable(id) {
      return [...bancos.colecciones.keys()].some(clave => clave.startsWith(bancoDe(id) + '/'))
    },
    renovarMinijuego(id, necesarias) {
      for (const clave of bancos.colecciones.keys()) {
        // Tres de margen: algunos juegos necesitan alternativas además de lo que se juega.
        if (clave.startsWith(bancoDe(id) + '/')) obtenerServicio().renovar(clave, necesarias + 3)
      }
    },
    paraMinijuego(id, prueba) {
      // Las rondas de prueba solo leen la demo y no alteran el historial de la partida.
      return prueba ? adaptar(() => id, bancos.demos, false)
        : adaptar(coleccion => `${bancoDe(id)}/${coleccion}`, colecciones, true)
    },
    // Por qué un minijuego no se puede jugar ahora, si no es por contenido gastado.
    motivoMinijuego(id) {
      return id === 'quien-es-el-bebe' && faltanBebes(extra.get(FOTOS_BEBE))
        ? `Sube al menos ${MIN_FOTOS_BEBE} fotos de bebé de dos personas (Fotos de familia).` : null
    },
  }
}

// El puesto de la feria ordena tickets, no implica que se haya cruzado la meta.
function carreraSinVictoria(tabla) {
  return Array.isArray(tabla) && tabla.length > 0 && tabla.every(fila => fila.victoriaCarrera === false)
}

function ganadorDelPodio(marcador) {
  const primeros = marcador.filter(({ puesto }) => puesto === 1)
  if (primeros.length) return primeros.length === 1 ? primeros[0] : undefined
  const [primero, segundo] = marcador.filter(({ puntos }) => Number.isFinite(puntos))
    .sort((a, b) => b.puntos - a.puntos)
  if (primero?.puntos !== segundo?.puntos) return primero
}

// Lo que la tele y los móviles pueden saber de un jugador: `asistido` se queda en el servidor.
const visible = ({ asistido, ...jugador }) => jugador

export class Sesion {
  constructor({ sala, apps, registro, partidaRapida, dirDatos, publicar = () => {}, liberar = () => {},
    // guardar(): escribe el checkpoint de sesión ahora (el servidor ya lo hace solo al cambiar a una fase segura).
    guardar = () => {},
    perfilesOcupados = () => [...sala.dispositivos.keys()],
    eventoHost = () => {}, eventoJugador = () => {}, ahora = () => performance.now(), aleatorio = Math.random, contenido,
    familia }) {
    Object.assign(this, { sala, apps, registro, partidaRapida, publicar, liberar, guardar, eventoHost, eventoJugador, ahora, aleatorio })
    this.perfilesOcupados = perfilesOcupados
    this.dirDatos = dirDatos
    this.recuerdos = crearRecuerdos(dirDatos)
    this.familia = familia
    this.contenido = contenido ?? crearContenidoDeSesion({ aleatorio, dirSaves: dirDatos })
    this.refrescarFamilia()
    this.fase = FASE.SALA
    this.seleccion = apps.keys().next().value ?? null
    this.app = null
    this.juego = null
    this.participantes = []
    this.cpus = []
    this.seleccionManual = false
    this.opciones = opcionesIniciales()
    this.entendidos = new Set()
    this.narrando = false
    // Clips de micrófono de la partida en curso: solo en memoria y se borran al cerrar.
    this.audio = crearAudio()
    this.appsJugadas = new Set()
    this.memoriaApps = new Map()
    this.marcador = []
    this.errorPreparacion = null
    this.version = 0
    this.numeroRonda = 0
    this.identidadRonda = null
    this.subronda = null
    const codigo = /^[A-Z]{4}$/.test(sala.codigo) ? sala.codigo : 'sesion'
    // Al recuperar la sala tras un reinicio el código es el mismo y su historial se conserva.
    if (dirDatos) borrarHistorialesDePresentador(dirDatos, `presentador-${codigo}`)
    this.presentador = crearPresentador({
      cantes: apps.get('bingo')?.cantes, dirDatos,
      ahora, charla: config.presentador?.charla, perfilHistorial: `presentador-${codigo}`,
      jugadores: () => this.jugadoresElegidos, eventoJugador,
      // El comentarista necesita saber cuándo se habla de verdad (globo o canto) para medir los silencios.
      eventoHost: (tipo, datos) => {
        if (tipo === EV.PRESENTADOR && (datos?.texto || datos?.voz)) this.comentarista.hablado()
        eventoHost(tipo, datos)
      },
      partida: () => ({ juego: this.app?.manifest.nombre }),
    })
    // Comenta el marcador y los silencios de cualquier juego, sin que el juego tenga que pedirlo.
    this.comentarista = crearComentarista({ decir: (tipo, opciones) => this.presentador.decir(tipo, opciones), ahora })
  }

  // Lo que la noche recuerda entre partidas, para el checkpoint: apps jugadas, memoria de cada app y presentador.
  // La memoria de una app (ctx.memoria) es un Map de clave → Set de textos o números; otra cosa no se guarda.
  memoria() {
    const apps = {}
    for (const [id, memoria] of this.memoriaApps) {
      const conjuntos = [...memoria].filter(([, valor]) => valor instanceof Set)
      apps[id] = Object.fromEntries(conjuntos.map(([clave, valor]) => [clave, [...valor]]))
    }
    return { copa: { appsJugadas: [...this.appsJugadas], apps }, presentador: this.presentador.memoria() }
  }

  // Restaura lo guardado por memoria(). No se fía del archivo: ids conocidos, tamaños acotados y solo textos o números.
  restaurarMemoria({ copa, presentador } = {}) {
    // Como mucho los 5000 valores más recientes por lista: una noche larga de bingo no pasa de unos cientos.
    const lista = valor => Array.isArray(valor) ? valor.slice(-5000) : []
    const simple = valor => (typeof valor === 'string' && valor.length <= 400) || Number.isFinite(valor)
    for (const id of lista(copa?.appsJugadas)) if (this.apps.has(id)) this.appsJugadas.add(id)
    const apps = copa?.apps && typeof copa.apps === 'object' ? copa.apps : {}
    for (const [id, guardada] of Object.entries(apps)) {
      if (!this.apps.has(id) || !guardada || typeof guardada !== 'object') continue
      const memoria = new Map()
      for (const [clave, valores] of Object.entries(guardada).slice(0, 20)) {
        memoria.set(clave, new Set(lista(valores).filter(simple)))
      }
      this.memoriaApps.set(id, memoria)
    }
    this.presentador.restaurar(presentador)
  }

  get ronda() {
    const juego = this.fase === FASE.JUGANDO ? this.juego : null
    // BUZZI cambia de instancia por minijuego, pero Semáforo reutiliza la suya en cada subronda.
    const identidad = juego?.ronda ?? juego
    const subronda = Number.isSafeInteger(identidad?.juego?.ronda) ? identidad.juego.ronda : null
    if (identidad !== this.identidadRonda || subronda !== this.subronda) {
      this.identidadRonda = identidad
      this.subronda = subronda
      this.numeroRonda++
    }
    return this.numeroRonda
  }

  notificar() {
    if (this.guardado && this.fase === FASE.JUGANDO && this.juego) this.guardado.guardar(this.juego)
    this.version++
    this.publicar()
  }

  cambiarFase(fase) {
    this.fase = fase
    this.notificar()
  }

  get humanosElegidos() {
    return this.sala.jugadores.filter(jugador => this.participantes.includes(jugador.id))
  }

  get jugadoresElegidos() {
    return [...this.humanosElegidos, ...this.cpus]
  }

  espectador(jugadorId) {
    return [FASE.PREPARAR, FASE.EXPLICACION, FASE.JUGANDO, FASE.RESULTADOS].includes(this.fase) &&
      !this.participantes.includes(jugadorId) && !this.cpus.some(({ id }) => id === jugadorId)
  }

  // Las fotos de familia cambian mientras se prepara la noche: el contenido se recarga con cada cambio.
  refrescarFamilia() {
    if (!this.familia) return
    this.contenido.cargarExtra?.(CARAS_FAMILIA, this.familia.caras())
    this.contenido.cargarExtra?.(FOTOS_BEBE, this.familia.bebes())
  }

  // Cuántas caras hay para el tablero «Familia» y si todas tienen rasgos (los necesita la CPU).
  carasFamilia() {
    const { caras = 0, conRasgos = false } = this.familia?.recuento() ?? {}
    return { caras, minimo: MIN_CARAS_QUIEN, conRasgos }
  }

  admiteCpu(cantidad, opciones = this.opciones, numCpu = Math.max(1, this.cpus.length)) {
    if (!this.app || cantidad > this.app.manifest.jugadores_max) return false
    const { manifest, Clase } = this.app
    if (manifest.id === 'parchis' && numCpu > 3) return false
    // KabiBuzzi decide por catálogo; las apps simples lo declaran en su manifiesto.
    return typeof Clase.admiteCpu === 'function'
      ? Clase.admiteCpu(this.registro, this.partidaRapida, cantidad, opciones, numCpu)
      : manifest.admite_cpu === true
  }

  preparacion() {
    const perfiles = this.sala.jugadores.filter(({ conectado }) => conectado)
    const cantidad = perfiles.filter(({ id }) => this.participantes.includes(id)).length
    return {
      perfiles: perfiles.map(visible), participantes: [...this.participantes],
      cpu: this.cpus.map(({ dificultad }) => ({ dificultad })),
      ...(['bingo', 'parchis', 'carriles'].includes(this.app?.manifest.id) ? this.opciones : {}),
      ...(this.app?.manifest.id === 'buzzi' ? { porEquipos: Boolean(this.opciones.porEquipos), bomba: Boolean(this.opciones.bomba) } : {}),
      ...(this.app?.manifest.id === 'quien-es-quien' ? { coleccion: this.opciones.coleccion, familia: this.carasFamilia() } : {}),
      admiteCpu: this.admiteCpu(Math.min(5, cantidad + Math.max(1, this.cpus.length))),
      errorPreparacion: this.errorPreparacion,
    }
  }

  jugadoresVisibles() {
    const humanos = this.sala.jugadores
    if (this.fase === FASE.PREPARAR || !this.cpus.length) return humanos
    // Los mandos espectadores siguen conectados aunque no quepan en los atriles.
    return humanos.length + this.cpus.length <= 5 ? [...humanos, ...this.cpus] : this.jugadoresElegidos
  }

  planBuzzi(cantidad) {
    if (this.app?.manifest.id !== 'buzzi' || typeof this.app.Clase.planificar !== 'function') return null
    return this.app.Clase.planificar(this.registro, this.partidaRapida, cantidad, this.opciones,
      this.cpus.length, this.contenido, this.recuerdos.leer('vecesMinijuegos'))
  }

  estadoHost() {
    const { codigo, urls, ips, ipElegida, nombreJuego, plataforma, anfitrionId, seguro } = this.sala
    const partida = this.fase === FASE.JUGANDO && this.llamar('getHostState', juego => juego.getHostState())
    const plan = this.fase === FASE.PREPARAR && this.planBuzzi(this.jugadoresElegidos.filter(({ conectado }) => conectado).length)
    return {
      sala: codigo, urls, ips, ipElegida, seguro, nombreJuego, plataforma, anfitrionId,
      fase: this.fase, faseJuego: partida?.fase ?? null, juego: partida?.juego ?? null, ronda: this.ronda,
      marcador: partida?.marcador ?? this.marcador,
      ...(carreraSinVictoria(partida?.juego?.estado?.tickets ?? this.marcador) ? { carreraSinVictoria: true } : {}),
      puntosNoche: { ...this.sala.puntosNoche },
      jugadores: this.jugadoresVisibles().map(jugador => ({ ...visible(jugador), espectador: this.espectador(jugador.id) })),
      app: this.app?.manifest ?? null, apps: [...this.apps.values()].map(({ manifest }) => manifest),
      yaJugado: this.appsJugadas.has(this.app?.manifest.id),
      seleccion: this.seleccion, participantes: [...this.participantes], opciones: this.opciones,
      ...(this.fase === FASE.PREPARAR && this.app?.manifest.id === 'quien-es-quien' ? { familia: this.carasFamilia() } : {}),
      ...(plan ? { planBuzzi: {
        modo: plan.modo, avisos: plan.avisos, veces: this.recuerdos.leer('vecesMinijuegos') ?? {}, porEquipos: Boolean(this.opciones.porEquipos), cantidad: plan.juegos.length,
      } } : {}),
      cpu: this.cpus.map(({ dificultad }) => ({ dificultad })),
      admiteCpu: this.fase === FASE.PREPARAR && this.preparacion().admiteCpu,
      perfilesOcupados: this.perfilesOcupados(),
      entendidos: [...this.entendidos], errorPreparacion: this.errorPreparacion,
    }
  }

  estadoJugador(jugadorId) {
    const yo = this.sala.jugadores.find(jugador => jugador.id === jugadorId)
    if (!yo) return null
    const espectador = this.espectador(jugadorId)
    const jugando = this.fase === FASE.JUGANDO
    const dirigeBingo = this.app?.manifest.id === 'bingo' && this.sala.anfitrionId === jugadorId
    const partida = jugando && (!espectador || dirigeBingo) && this.llamar('getPlayerState', juego => juego.getPlayerState(jugadorId))
    const { fase: faseJuego, juego, estado } = partida || {}
    let mando = partida?.mando ?? espera()
    if (espectador) mando = { modo: MANDO.ESPERA, texto: 'Estás de espectador. Mira la tele.' }
    else if (this.fase === FASE.EXPLICACION) {
      mando = {
        modo: MANDO.ENTENDIDO, texto: this.app.manifest.frase_mando,
        icono: this.app.manifest.icono, hecho: this.entendidos.has(jugadorId),
      }
    }
    if (mando.dibujo !== undefined || mando.dibujoPrevio !== undefined) {
      mando = { ...mando }
      if (mando.dibujo !== undefined) mando.dibujo = acumularTrazos(mando.dibujo)
      if (mando.dibujoPrevio !== undefined) mando.dibujoPrevio = acumularTrazos(mando.dibujoPrevio)
    }
    const esAnfitrion = this.sala.anfitrionId === jugadorId
    return {
      yo: visible(yo), esAnfitrion, espectador,
      fase: this.fase, faseJuego: faseJuego ?? this.juego?.fase ?? null, juego: juego ?? null, estado: estado ?? {},
      mando: adaptarMando(mando, yo.control),
      ronda: this.ronda,
      app: this.app?.manifest ?? null,
      ...(esAnfitrion && this.fase === FASE.PREPARAR ? { preparacion: this.preparacion() } : {}),
    }
  }

  accion(accion, datos) {
    if (accion === ACCION.LIBERAR_PERFIL) {
      if (this.liberar(datos?.perfilId)) this.cambioJugadores()
      return
    }
    if (accion === ACCION.VOLVER_MENU && this.fase !== FASE.MENU) return this.volverMenu()

    const aceptar = [ACCION.EMPEZAR, ACCION.SIGUIENTE, ACCION.MENU_OK].includes(accion)
    switch (this.fase) {
      case FASE.SALA:
        if (aceptar && this.sala.anfitrionId) this.cambiarFase(FASE.MENU)
        break
      case FASE.MENU:
        if (accion === ACCION.MENU_MOVER) this.moverMenu(datos)
        else if (accion === ACCION.MENU_OK) {
          if (this.apps.has(datos?.id)) this.seleccion = datos.id
          this.preparar()
        }
        break
      case FASE.PREPARAR:
        if (accion === ACCION.ELEGIR_JUGADORES) {
          if (datos?.cambioCpu === undefined) this.elegirJugadores(datos)
          else this.cambiarCpu(datos.cambioCpu)
        } else if (accion === ACCION.OPCIONES_APP) this.elegirOpciones(datos)
        else if (aceptar) this.explicar()
        break
      case FASE.EXPLICACION:
        if (accion === ACCION.SALTAR || accion === ACCION.SIGUIENTE) this.jugar()
        else if (accion === ACCION.NARRANDO) this.narrar(datos.activo)
        break
      case FASE.JUGANDO:
        this.llamar('accion', juego => juego.accion?.(accion, datos))
        break
      case FASE.RESULTADOS:
        if (aceptar) this.volverMenu()
        break
    }
  }

  moverMenu(datos) {
    const paso = [datos?.dx, datos?.dy].find(valor => Number.isFinite(valor) && valor !== 0)
    if (!paso || !this.apps.size) return
    const ids = [...this.apps.keys()]
    const indice = ids.indexOf(this.seleccion) + Math.sign(paso)
    this.seleccion = ids[(indice + ids.length) % ids.length]
    this.notificar()
  }

  preparar() {
    const app = this.apps.get(this.seleccion)
    if (!app?.Clase || app.manifest.estado !== 'disponible') return
    this.app = app
    this.cpus = []
    this.opciones = app.manifest.id === 'bingo' ? { bolas: 30, partidas: 1 } : opcionesIniciales()
    if (app.manifest.id === 'parchis') {
      this.opciones = { rapido: false, seisComoSiete: false, barreras: true, seguras: true }
    }
    // Huida por carriles se gana por meta o por monedas, a elección del anfitrión.
    if (app.manifest.id === 'carriles') this.opciones = { modoCarrera: 'meta' }
    // Quién es quién empieza con los dibujos; las fotos de familia se eligen si hay bastantes.
    if (app.manifest.id === 'quien-es-quien') this.opciones = { coleccion: 'personajes' }
    this.seleccionManual = false
    this.participantes = this.sala.jugadores.filter(jugador => jugador.conectado).map(({ id }) => id)
    this.revisarGuardado()
    this.cambiarFase(FASE.PREPARAR)
  }

  revisarGuardado() {
    if (this.app?.manifest.id !== 'parchis') return
    const grupo = this.jugadoresElegidos.filter(j => j.conectado)
    if (grupo.length === 1 && !this.cpus.length) grupo.push(...crearCpus([{ dificultad: 'normal' }]))
    const archivo = partidaParchis(grupo, this.dirDatos)
    if (archivo.clave === this.guardado?.clave) return
    this.guardado = archivo
    const datos = archivo.recuperada
    this.opciones.hayPartida = Boolean(datos)
    this.opciones.reanudar = Boolean(datos)
    if (datos) {
      for (const clave of ['rapido', 'seisComoSiete', 'barreras', 'seguras']) {
        this.opciones[clave] = datos.reglas[clave] === true
      }
    }
  }

  elegirJugadores(datos) {
    const perfiles = datos?.perfiles
    const conectados = this.sala.jugadores.filter(({ conectado }) => conectado)
    if (!Array.isArray(perfiles) || !perfiles.length || perfiles.length > 5 ||
        new Set(perfiles).size !== perfiles.length ||
        !perfiles.every(id => conectados.some(jugador => jugador.id === id))) {
      return this.rechazarPreparacion('Elige al menos un perfil conectado y no lo repitas.')
    }
    const cpus = datos.cpu === undefined ? this.cpus : crearCpus(datos.cpu)
    if (this.app.manifest.id === 'bingo' && cpus?.length > 3) {
      return this.rechazarPreparacion('Puedes jugar contra un máximo de tres cartones CPU.')
    }
    if (!cpus || perfiles.length + cpus.length > 5) {
      return this.rechazarPreparacion('Elige hasta cinco jugadores y una dificultad válida para cada CPU.')
    }
    if (cpus.length && !this.admiteCpu(perfiles.length + cpus.length, this.opciones, cpus.length)) {
      return this.rechazarPreparacion('Esta selección no admite CPU.')
    }
    this.seleccionManual = true
    this.participantes = [...perfiles]
    this.cpus = cpus
    this.revisarGuardado()
    this.errorPreparacion = null
    this.notificar()
  }

  cambiarCpu(cambio) {
    if (!esRegistro(cambio)) return this.rechazarPreparacion('Cambio de CPU no válido.')
    const { tipo, indice, dificultad } = cambio
    // Los cambios se aplican a la selección actual, no a una lista anterior del cliente.
    const cpu = this.cpus.map(({ dificultad }) => ({ dificultad }))
    if (tipo === 'anadir' && indice === undefined) {
      cpu.push({ dificultad: dificultad === undefined ? 'normal' : dificultad })
    } else if (tipo === 'quitar' && indice === undefined && dificultad === undefined) {
      cpu.pop()
    } else if (tipo === 'dificultad' && Number.isInteger(indice) && indice >= 0 && indice < cpu.length) {
      cpu[indice] = { dificultad }
    } else {
      return this.rechazarPreparacion('Cambio de CPU no válido.')
    }

    const perfiles = this.participantes.filter(id =>
      this.sala.jugadores.some(jugador => jugador.id === id && jugador.conectado))
    this.elegirJugadores({ perfiles, cpu })
  }

  rechazarPreparacion(error) {
    this.errorPreparacion = error
    this.notificar()
  }

  elegirOpciones(datos) {
    let opciones
    if (this.app.manifest.id === 'parchis') {
      if (!esOpcionParchis(datos)) return
      if ('reanudar' in datos) {
        if (datos.reanudar && !this.guardado?.recuperada) return
      } else if (this.opciones.reanudar) return
      opciones = { ...this.opciones, ...datos }
      if (datos.reanudar) {
        for (const clave of ['rapido', 'seisComoSiete', 'barreras', 'seguras']) {
          opciones[clave] = this.guardado.recuperada.reglas[clave] === true
        }
      }
    } else if (this.app.manifest.id === 'bingo') {
      const { bolas = this.opciones.bolas, partidas = this.opciones.partidas } = datos ?? {}
      if (![30, 60, 90].includes(bolas) || ![1, 3].includes(partidas)) return
      opciones = { bolas, partidas }
    } else if (this.app.manifest.id === 'carriles') {
      if (!esRegistro(datos) || Object.keys(datos).length !== 1 || !['meta', 'monedas'].includes(datos.modoCarrera)) return
      opciones = { modoCarrera: datos.modoCarrera }
    } else if (this.app.manifest.id === 'quien-es-quien') {
      if (!['personajes', 'familia'].includes(datos?.coleccion)) return
      opciones = { coleccion: datos.coleccion }
      const error = this.errorFamilia(opciones)
      if (error) return this.rechazarPreparacion(error)
    } else if (this.app.manifest.id === 'buzzi' && typeof datos?.porEquipos === 'boolean') {
      opciones = { ...this.opciones, porEquipos: datos.porEquipos }
    } else if (this.app.manifest.id === 'buzzi' && datos?.veces !== undefined) {
      // Cuántas veces se juega cada minijuego no es de esta partida: se recuerda para otras noches.
      if (!esVeces(datos.veces) || !this.registro.has(datos.minijuego)) return
      const { [datos.minijuego]: _anterior, ...resto } = this.recuerdos.leer('vecesMinijuegos') ?? {}
      this.recuerdos.guardar('vecesMinijuegos', datos.veces === 1 ? resto : { ...resto, [datos.minijuego]: datos.veces })
      return this.notificar()
    } else if (this.app.manifest.id === 'buzzi' && typeof datos?.bomba === 'boolean') {
      // La bomba solo existe en KabiBuzzi; el juego la lee de ctx.opciones.
      opciones = { ...this.opciones, bomba: datos.bomba }
    } else if (datos?.modo === 'rapida') opciones = opcionesIniciales()
    else if (datos?.modo === 'manual' && Array.isArray(datos.juegos) && datos.juegos.length <= this.registro.size) {
      opciones = { modo: 'manual', juegos: [...new Set(datos.juegos.filter(id => this.registro.has(id)))] }
    } else return
    if (this.opciones.porEquipos && datos.porEquipos === undefined) opciones.porEquipos = true
    // Elegir minijuegos no debe apagar la bomba ya activada.
    if (this.opciones.bomba && opciones.bomba === undefined) opciones.bomba = true
    if (this.cpus.length && !this.admiteCpu(this.jugadoresElegidos.filter(({ conectado }) => conectado).length, opciones)) {
      return this.rechazarPreparacion('Quita las CPU antes de elegir esos minijuegos.')
    }
    this.opciones = opciones
    this.errorPreparacion = null
    this.notificar()
  }

  // Por qué no se puede jugar con las fotos de familia (null si se puede o no se han elegido).
  errorFamilia(opciones = this.opciones) {
    if (opciones.coleccion !== 'familia') return null
    const { caras, minimo, conRasgos } = this.carasFamilia()
    if (caras < minimo) return `Sube al menos ${minimo} fotos de familia (tienes ${caras}).`
    if (this.cpus.length && !conRasgos) return 'Para jugar contra la CPU, pon rasgos a todas las fotos de familia.'
    return null
  }

  validarPreparacion(humanos) {
    const { manifest, Clase } = this.app
    const cantidad = humanos + this.cpus.length
    if (this.opciones.porEquipos && cantidad < 2) return 'Añade otro jugador o una CPU para formar equipos.'
    const maximo = Math.min(5, manifest.jugadores_max)
    if (humanos && cantidad > maximo) {
      return `${manifest.nombre} es para ${maximo} como máximo. Marca solo a quienes juegan; los demás miran.`
    }
    if (!humanos || cantidad < manifest.jugadores_min) {
      return 'Elige cuántos jugadores van a jugar.'
    }
    if (this.cpus.length && !this.admiteCpu(cantidad)) return 'Esta selección no admite CPU.'
    if (manifest.id === 'quien-es-quien' && this.opciones.coleccion === 'familia') return this.errorFamilia()
    if (manifest.id === 'quien-es-quien' && (this.contenido.restante?.('quien-es-quien/personajes') ?? 0) < 2) {
      return 'No quedan dos personajes secretos nuevos. Reinicia el historial para volver a jugar.'
    }
    const plan = this.planBuzzi(cantidad)
    if (plan) return plan.error ?? (plan.juegos.length ? null : 'No hay minijuegos compatibles con esta selección.')
    if (Clase.elegirMinijuegos && !Clase.elegirMinijuegos(this.registro, this.partidaRapida, cantidad, this.opciones,
      this.cpus.length).length) {
      return 'No hay minijuegos compatibles con esta selección.'
    }
    return null
  }

  explicar() {
    const conectados = this.humanosElegidos.filter(jugador => jugador.conectado)
    this.errorPreparacion = this.validarPreparacion(conectados.length)
    if (this.errorPreparacion) return this.notificar()
    this.participantes = conectados.map(({ id }) => id)
    this.entendidos.clear()
    this.narrando = false
    this.cambiarFase(FASE.EXPLICACION)
  }

  // La tele avisa de que el presentador está leyendo la explicación: aunque todos digan «¡Entendido!»,
  // se espera a que acabe. Sin tele, sin voz o en silencio nunca avisa y no se espera a nadie.
  narrar(activo) {
    this.narrando = activo
    if (!activo) this.cambioJugadores()
  }

  entendido(jugadorId) {
    if (!this.humanosElegidos.some(jugador => jugador.id === jugadorId && jugador.conectado)) return
    if (this.fase === FASE.JUGANDO) return this.llamar('entendido', juego => juego.entendido?.(jugadorId))
    if (this.fase !== FASE.EXPLICACION) return
    this.entendidos.add(jugadorId)
    this.cambioJugadores()
  }

  cambioJugadores() {
    if (this.fase === FASE.PREPARAR) {
      const conectados = this.sala.jugadores.filter(({ conectado }) => conectado).map(({ id }) => id)
      this.participantes = this.seleccionManual ? this.participantes.filter(id => conectados.includes(id)) : conectados
      this.revisarGuardado()
    }
    if (this.fase === FASE.EXPLICACION) {
      const conectados = this.humanosElegidos.filter(jugador => jugador.conectado)
      if (!this.narrando && conectados.length && conectados.every(({ id }) => this.entendidos.has(id))) return this.jugar()
    }
    if (this.fase === FASE.JUGANDO && this.juego?.cambioJugadores) {
      return this.llamar('cambioJugadores', juego => juego.cambioJugadores())
    }
    this.notificar()
  }

  jugar() {
    const humanos = this.humanosElegidos.filter(jugador => jugador.conectado)
    // Si alguien se desconecta durante la explicación, tampoco se juega en solitario.
    // Vale para toda app que admita CPU (KabiBuzzi tiene su modo reto y no la declara).
    if (this.app.manifest.admite_cpu === true && humanos.length === 1 && !this.cpus.length) {
      this.cpus = crearCpus([{ dificultad: 'normal' }])
    }
    this.revisarGuardado()
    this.errorPreparacion = this.validarPreparacion(humanos.length)
    if (this.errorPreparacion) return this.cambiarFase(FASE.PREPARAR)
    this.participantes = humanos.map(({ id }) => id)
    const jugadores = [...humanos, ...this.cpus]
    for (const jugador of [...this.sala.jugadores, ...this.cpus]) jugador.puntos = 0
    this.fase = FASE.JUGANDO
    this.comentarista.empezar()
    const { manifest, Clase } = this.app
    let instancia
    const vigente = () => instancia && this.juego === instancia
    try {
      if (!this.memoriaApps.has(manifest.id)) this.memoriaApps.set(manifest.id, new Map())
      instancia = new Clase({
        memoria: this.memoriaApps.get(manifest.id),
        id: manifest.id, meta: manifest, opciones: { ...this.opciones, numJugadores: jugadores.length },
        // La app conserva sus fases internas; los jugadores y sus puntos son los de la sesión.
        sala: { jugadores, fase: FASE.SALA }, registro: this.registro, partidaRapida: this.partidaRapida,
        anfitrionId: () => this.sala.anfitrionId,
        jugadores: () => jugadores.map(jugador => ({ ...jugador })),
        contenido: this.contenido,
        audio: this.audio,
        recorrido: crear => this.contenido.recorrido(manifest.id, crear),
        sumarPuntos: (id, puntos) => {
          const jugador = jugadores.find(jugador => jugador.id === id)
          if (vigente() && jugador && Number.isFinite(puntos)) jugador.puntos += puntos
        },
        recuerdos: this.recuerdos,
        ahora: this.ahora, aleatorio: this.aleatorio, latencia: id => this.sala.latencia?.(id) ?? null,
        notificar: () => { if (vigente()) this.notificar() },
        actualizar: () => { if (vigente()) this.notificar() },
        eventoHost: (tipo, datos) => { if (vigente()) this.eventoHost(tipo, datos) },
        eventoJugador: (id, tipo, datos) => { if (vigente()) this.eventoJugador(id, tipo, datos) },
        presentador: (tipo, opciones) => {
          if (!vigente()) return
          this.comentarista.evento(tipo, opciones)
          // false: el presentador ha descartado el comentario (el bingo no le guarda sitio entre bola y bola).
          return this.presentador.decir(tipo, opciones)
        },
        terminar: resultados => { if (vigente()) this.finalizar(resultados, true) },
      })
      this.juego = instancia
    } catch (error) {
      console.error(`Falló la app ${manifest.id} al crearla.`, error)
      return this.finalizar()
    }
    const version = this.version
    if (this.guardado && this.opciones.reanudar) {
      if (!this.llamar('restaurar', juego => juego.restaurar(this.guardado.recuperada))) {
        // Un guardado que no se puede restaurar se retira: si no, volvería a ofrecerse sin fin.
        this.guardado?.terminar()
        this.cerrar()
        this.opciones.reanudar = false
        this.opciones.hayPartida = false
        this.errorPreparacion = 'No se pudo recuperar el tablero. Puedes comenzar otra partida.'
        return this.cambiarFase(FASE.PREPARAR)
      }
    } else this.llamar('init', juego => juego.init())
    if (version === this.version) this.notificar()
    // Durante la ruleta, el saludo taparía el reparto en la tele.
    if (vigente() && !instancia.sorteo) {
      const anfitrion = jugadores.find(({ id }) => id === this.sala.anfitrionId) ?? jugadores[0]
      this.presentador.decir('inicio', { jugadorId: anfitrion?.id, prioridad: 'alta' })
    }
  }

  llamar(metodo, operacion) {
    const juego = this.juego
    if (!juego) return
    try {
      return operacion(juego)
    } catch (error) {
      console.error(`Falló la app ${this.app.manifest.id} en ${metodo}.`, error)
      if (juego === this.juego) this.finalizar()
    }
  }

  finalizar(resultados, completada = false) {
    if (completada) {
      this.guardado?.terminar()
      this.appsJugadas.add(this.app.manifest.id)
      // Hay juegos que valen solo por partida (Parchís, decisión de Koldo): no suman a la noche.
      const acumula = this.app.manifest.acumula_noche !== false
      for (const { id, puntos } of acumula ? this.humanosElegidos : []) {
        this.sala.puntosNoche[id] = (this.sala.puntosNoche[id] ?? 0) + puntos
      }
    }
    this.marcador = resultados ?? this.jugadoresElegidos.map(({ id, puntos }) => ({
      jugadorId: id, puntos, puntosAntes: puntos,
    })).sort((a, b) => b.puntos - a.puntos)
    this.cerrar()
    this.cambiarFase(FASE.RESULTADOS)
    if (completada) {
      if (!carreraSinVictoria(this.marcador)) {
        const ganador = ganadorDelPodio(this.marcador)
        // El podio va primero por si el anfitrión vuelve al menú enseguida.
        this.presentador.decir('podio', { jugadorId: ganador?.jugadorId, datos: { puntos: ganador?.puntos }, prioridad: 'alta' })
      }
      this.presentador.decir('final')
      // El checkpoint del cambio de fase se escribió antes de anotar esta victoria (el estado debe llegar
      // a la tele antes que la frase). Se guarda otra vez para que una caída en esta pantalla no la pierda.
      this.guardar()
    }
  }

  cerrar() {
    this.audio.limpiar()
    this.presentador.limpiar()
    this.guardado = null
    const juego = this.juego
    this.juego = null
    try {
      juego?.end()
    } catch (error) {
      console.error(`Falló la app ${this.app.manifest.id} en end.`, error)
    }
  }

  volverMenu() {
    this.cerrar()
    this.app = null
    this.participantes = []
    this.cpus = []
    this.errorPreparacion = null
    this.entendidos.clear()
    this.marcador = []
    this.sala.jugadores = this.sala.jugadores.filter(jugador => this.sala.dispositivos.has(jugador.id))
    this.cambiarFase(FASE.MENU)
  }

  tick() {
    if (this.fase === FASE.JUGANDO) {
      const ahora = this.ahora()
      const juego = this.juego
      this.llamar('tick', juego => juego.tick(ahora))
      if (juego === this.juego && typeof juego?.turnoCpu === 'function') this.turnosCpu(ahora)
      if (this.juego && this.fase === FASE.JUGANDO) this.comentar()
    }
    this.presentador.tick()
  }

  // El comentarista mira el marcador en cada tick. La app puede decir por dónde va con progreso().
  comentar() {
    const juego = this.juego
    // Una app que comenta su marcador a su manera y a su ritmo (el bingo) lo dice con `comentaMarcador`.
    if (juego.comentaMarcador) return
    let progreso
    try {
      progreso = juego.progreso?.()
    } catch {
      // Un progreso que falla no debe tumbar la partida: se comenta sin saber cuánto queda.
    }
    this.comentarista.observar(this.jugadoresElegidos, { explicando: juego.fase === FASE.EXPLICACION, progreso })
  }

  turnosCpu(ahora) {
    const ronda = this.ronda
    for (const { id, dificultad } of this.cpus) {
      const accion = this.llamar('turnoCpu', juego => juego.turnoCpu(id, dificultad))
      if (this.fase !== FASE.JUGANDO || ronda !== this.ronda) return
      const valida = normalizarAccion(accion)
      if (valida) this.input(id, valida, ahora)
      if (this.fase !== FASE.JUGANDO || ronda !== this.ronda) return
    }
  }

  input(jugadorId, input, t) {
    if (this.fase !== FASE.JUGANDO || this.espectador(jugadorId)) return
    this.llamar('onPlayerInput', juego => juego.onPlayerInput(jugadorId, input, t))
  }

  // El minijuego decide si ahora quiere el clip de este jugador (por ejemplo, solo mientras graba).
  aceptaAudio(jugadorId) {
    return this.fase === FASE.JUGANDO && !this.espectador(jugadorId) &&
      this.llamar('aceptaAudio', juego => juego.aceptaAudio?.(jugadorId)) === true
  }

  recibirAudio(jugadorId, clip) {
    this.llamar('audio', juego => juego.audio?.(jugadorId, clip))
  }

  trazos(jugadorId, trazos, t, ronda) {
    const juego = this.juego
    if (this.fase !== FASE.JUGANDO || ronda !== this.ronda || this.espectador(jugadorId) ||
        typeof juego?.trazos !== 'function' ||
        !this.sala.jugadores.some(jugador => jugador.id === jugadorId && jugador.conectado && !jugador.cpu)) return
    const mando = this.llamar('getPlayerState', juego => juego.getPlayerState(jugadorId))?.mando
    if (mando?.modo !== MANDO.DIBUJAR || mando.hecho || this.juego !== juego || ronda !== this.ronda) return
    this.llamar('trazos', juego => juego.trazos(jugadorId, trazos, t))
  }
}
