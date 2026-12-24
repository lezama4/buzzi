import { ACCION, EV, FASE, INPUT, MANDO } from '/core/compartido/eventos.js'
import { boton, crearPintorMando } from './mando.js'
import { opcionesParchis } from '/core/cliente/comun/opciones-parchis.js'
import { crearGrabadora } from './grabadora.js'
import { INTERVALO_REACCION, puedeReaccionar, REACCIONES } from '/core/compartido/reacciones.js'
import { montarFotosFamilia, reducirFoto } from '/core/cliente/comun/fotos-familia.js'
import { elegirPuerta, salidaSinCandado } from './conexion.js'

// Antes de leer nada guardado: si este móvil puede usar la puerta con candado, la página cambia aquí.
const puerta = await elegirPuerta()

const socket = window.io({ autoConnect: false })
socket.on(EV.PING, (_datos, ack) => ack())
const porId = id => document.getElementById(id)
const formulario = porId('unirse')
const enviarFormulario = formulario.querySelector('button')
const codigo = porId('sala')
const perfiles = porId('perfiles')
const tarjetas = porId('tarjetas-perfil')
const perfilRecordado = porId('perfil-recordado')
const aviso = porId('aviso')
const partida = porId('partida')
const ficha = porId('ficha')
const controles = porId('controles')
const anfitrion = porId('anfitrion')
const reacciones = porId('reacciones')
const opcionesFoto = porId('opciones-foto')
const archivoFoto = porId('archivo-foto')
const hacerFoto = porId('hacer-foto')
const saltarFoto = porId('saltar-foto')
const estadoFoto = porId('estado-foto')
const cambiarFoto = porId('cambiar-foto')
const salaUrl = new URLSearchParams(location.search).get('sala')?.trim().toUpperCase()
const claveSala = 'jec:sala'
const clavePerfil = 'jec:perfilId'
const claveToken = 'jec:tokenDispositivo'
const errores = {
  'sala-no-existe': 'Esa sala no existe. Mira el código en la tele.',
  'perfil-ocupado': 'Ese perfil ya está en otro móvil. Elige el tuyo.',
  'demasiados-intentos': 'Demasiados intentos. Espera medio minuto y prueba otra vez.',
}
const erroresFoto = {
  'no-autorizado': 'Vuelve a entrar con tu perfil para usar la foto.',
  'foto-invalida': 'Esa imagen no sirve. Prueba con otra foto.',
  'foto-demasiado-grande': 'La foto pesa demasiado. Prueba con otra.',
  'foto-frecuencia': 'Espera unos segundos antes de repetir la foto.',
  'foto-no-guardada': 'No se pudo guardar la foto. Puedes seguir jugando.',
}

let identidad
let estado
let versionPagina
let secuencia = 0
let vista
let faseAnfitrion
let editorPreparacion
let bloqueo
let solicitandoBloqueo = false
let paginaActiva = true
let consulta = 0
let fotoOmitida = false
let seleccionFoto
let fotoPendiente

codigo.value = salaUrl || sessionStorage.getItem(claveSala) || localStorage.getItem(claveSala) || ''

function leerIdentidad(almacen) {
  const sala = almacen.getItem(claveSala)
  const perfilId = almacen.getItem(clavePerfil)
  const tokenDispositivo = almacen.getItem(claveToken)
  return sala && perfilId && tokenDispositivo ? { sala, perfilId, tokenDispositivo } : null
}

function identidadEnSala(sala) {
  return [identidad, leerIdentidad(sessionStorage), leerIdentidad(localStorage)]
    .find(datos => datos?.sala === sala)
}

function guardarIdentidad(datos) {
  if (identidad?.tokenDispositivo !== datos.tokenDispositivo) fotoOmitida = false
  identidad = datos
  for (const almacen of [localStorage, sessionStorage]) {
    almacen.setItem(claveSala, datos.sala)
    almacen.setItem(clavePerfil, datos.perfilId)
    almacen.setItem(claveToken, datos.tokenDispositivo)
  }
  const url = new URL(location.href)
  url.searchParams.set('sala', datos.sala)
  history.replaceState(null, '', url)
}

function olvidarIdentidad(datos) {
  if (!datos?.tokenDispositivo) return
  if (identidad?.tokenDispositivo === datos.tokenDispositivo) identidad = null
  for (const almacen of [localStorage, sessionStorage]) {
    const guardado = leerIdentidad(almacen)
    if (guardado?.sala !== datos.sala || guardado.perfilId !== datos.perfilId ||
        guardado.tokenDispositivo !== datos.tokenDispositivo) continue
    almacen.removeItem(clavePerfil)
    almacen.removeItem(claveToken)
  }
}

function salaActual() {
  return codigo.value.trim().toUpperCase()
}

function pintarPerfiles(sala, lista) {
  const guardado = identidadEnSala(sala)
  const recordado = guardado && lista.find(perfil => perfil.id === guardado.perfilId)
  perfilRecordado.replaceChildren()
  tarjetas.replaceChildren()
  if (recordado) {
    const titulo = document.createElement('p')
    titulo.textContent = '¿Eres ' + recordado.nombre + '?'
    const cambiar = boton('Cambiar de jugador', () => {
      if (recordado.ocupado) unirse(guardado, true)
      else {
        olvidarIdentidad(guardado)
        pintarPerfiles(sala, lista)
      }
    })
    perfilRecordado.append(titulo, boton('Entrar', () => unirse(guardado)), cambiar)
    return
  }
  for (const perfil of lista) {
    const tarjeta = boton(perfil.apodo ? perfil.nombre + ' · ' + perfil.apodo : perfil.nombre,
      () => unirse({ sala, perfilId: perfil.id }))
    tarjeta.className = 'tarjeta-perfil'
    tarjeta.style.setProperty('--color-jugador', perfil.color)
    tarjeta.disabled = perfil.ocupado
    const avatar = document.createElement('span')
    avatar.textContent = perfil.avatar
    avatar.setAttribute('aria-hidden', 'true')
    tarjeta.prepend(avatar)
    if (perfil.ocupado) {
      const ocupado = document.createElement('small')
      ocupado.textContent = 'Ocupado'
      tarjeta.append(ocupado)
    }
    tarjetas.append(tarjeta)
  }
}

function pedirPerfiles(sala, mensaje = '') {
  const vigente = ++consulta
  perfiles.hidden = true
  formulario.hidden = false
  if (!sala || !socket.connected) return
  aviso.textContent = 'Buscando perfiles…'
  enviarFormulario.disabled = true
  socket.timeout(5000).emit(EV.JUGADOR_PERFILES, { sala }, (error, respuesta) => {
    if (vigente !== consulta) return
    enviarFormulario.disabled = false
    if (!socket.connected) return
    if (error || !respuesta?.ok) {
      aviso.textContent = error ? 'La sala no responde. Vuelve a intentarlo.' : errores[respuesta?.error] ?? errores['sala-no-existe']
      return
    }
    pintarPerfiles(sala, respuesta.perfiles)
    aviso.textContent = mensaje
    perfiles.hidden = false
  })
}

function desactivarMando() {
  estado = null
  faseAnfitrion = undefined
  editorPreparacion = undefined
  partida.hidden = true
  desmontarVista()
  pintarReacciones()
  mantenerPantalla()
}

function soltarPerfil(mensaje = '') {
  const anterior = identidad
  identidad = null
  olvidarIdentidad(anterior)
  seleccionFoto = undefined
  fotoPendiente = undefined
  estadoFoto.textContent = ''
  desactivarMando()
  pedirPerfiles(anterior?.sala ?? salaActual(), mensaje)
}

function unirse(datos, cambiar = false) {
  if (!socket.connected || perfiles.inert) return
  const vigente = ++consulta
  perfiles.inert = true
  enviarFormulario.disabled = true
  codigo.disabled = true
  aviso.textContent = 'Uniéndote a la sala…'
  socket.timeout(5000).emit(EV.JUGADOR_UNIRSE, datos, (error, respuesta) => {
    if (vigente !== consulta) return
    perfiles.inert = false
    enviarFormulario.disabled = false
    codigo.disabled = false
    if (!socket.connected) return
    if (respuesta?.ok) {
      if (cambiar) {
        socket.emit(EV.JUGADOR_SALIR, {})
        olvidarIdentidad(datos)
        pedirPerfiles(datos.sala)
        return
      }
      guardarIdentidad({ ...datos, tokenDispositivo: respuesta.tokenDispositivo })
      aviso.textContent = ''
      formulario.hidden = true
      perfiles.hidden = true
      return
    }
    identidad = null
    if (!error) olvidarIdentidad(datos)
    const mensaje = error ? 'La sala no responde. Vuelve a intentarlo.' :
      errores[respuesta?.error] ?? 'No se pudo entrar. Elige tu perfil otra vez.'
    pedirPerfiles(datos.sala, cambiar && !error ? '' : mensaje)
  })
}

formulario.addEventListener('submit', evento => {
  evento.preventDefault()
  pedirPerfiles(salaActual())
})

codigo.addEventListener('input', () => {
  ++consulta
  perfiles.hidden = true
  enviarFormulario.disabled = false
})

porId('actualizar-perfiles').addEventListener('click', () => pedirPerfiles(salaActual()))
porId('cambiar-perfil').addEventListener('click', () => {
  if (socket.connected) socket.emit(EV.JUGADOR_SALIR, {})
  soltarPerfil()
})

function permiteFoto() {
  return [FASE.SALA, FASE.MENU, FASE.PREPARAR].includes(estado?.fase)
}

function pintarFoto() {
  opcionesFoto.hidden = !permiteFoto() || fotoOmitida
  cambiarFoto.hidden = !permiteFoto() || !fotoOmitida
  if (opcionesFoto.hidden) return
  opcionesFoto.dataset.control = estado.yo.control
  hacerFoto.textContent = estado.yo.foto ? 'Repetir foto' : '📸 Hazte una foto'
  saltarFoto.textContent = estado.yo.foto ? 'Seguir' : 'Saltar foto'
  hacerFoto.disabled = !!fotoPendiente
}

hacerFoto.addEventListener('click', () => {
  if (!identidad || !permiteFoto() || fotoPendiente) return
  seleccionFoto = identidad.perfilId
  archivoFoto.click()
})

archivoFoto.addEventListener('cancel', () => {
  seleccionFoto = undefined
})

saltarFoto.addEventListener('click', () => {
  fotoOmitida = true
  pintarFoto()
})

cambiarFoto.addEventListener('click', () => {
  fotoOmitida = false
  estadoFoto.textContent = ''
  pintarFoto()
})

// Abrir la cámara deja Chrome en segundo plano y la conexión suele cortarse: la foto queda pendiente
// del perfil (no de la conexión) y se envía en cuanto el móvil vuelve a estar dentro.
archivoFoto.addEventListener('change', async () => {
  const archivo = archivoFoto.files[0]
  const perfilId = seleccionFoto
  seleccionFoto = undefined
  if (!archivo || !perfilId) return
  const pendiente = { perfilId }
  fotoPendiente = pendiente
  estadoFoto.textContent = 'Guardando la foto…'
  hacerFoto.disabled = true
  let error
  try {
    pendiente.datos = await reducirFoto(archivo)
    if (!pendiente.datos) error = erroresFoto['foto-demasiado-grande']
  } catch {
    error = 'No se pudo leer la imagen. Prueba con otra foto.'
  }
  archivoFoto.value = ''
  if (fotoPendiente !== pendiente) return
  if (error) terminarFoto(error)
  else enviarFoto()
})

function terminarFoto(mensaje) {
  fotoPendiente = undefined
  estadoFoto.textContent = mensaje
  if (estado) pintarFoto()
}

async function enviarFoto() {
  const pendiente = fotoPendiente
  if (!pendiente?.datos || pendiente.enviando || !socket.connected || estado?.yo.id !== pendiente.perfilId) return
  pendiente.enviando = true
  let respuesta
  try {
    respuesta = await socket.timeout(5000).emitWithAck(EV.JUGADOR_FOTO, { datos: pendiente.datos })
  } catch { /* Sin respuesta: la foto sigue pendiente. */ }
  pendiente.enviando = false
  if (fotoPendiente !== pendiente) return
  if (respuesta?.ok) return terminarFoto('¡Foto guardada!')
  if (respuesta && !['foto-frecuencia', 'no-autorizado'].includes(respuesta.error)) {
    return terminarFoto(erroresFoto[respuesta.error] ?? 'No se pudo guardar la foto. Inténtalo otra vez.')
  }
  setTimeout(enviarFoto, 3000)
}

function operacionFoto() {
  return { identidad, conexion: socket.id }
}

function fotoVigente(operacion) {
  return operacion && identidad && operacion.identidad === identidad && operacion.conexion === socket.id &&
    socket.connected && estado?.yo.id === identidad.perfilId
}

// La foto propia en la ficha. El móvil no puede abrir la dirección de la tele: la pide por su conexión.
let fotoPintada
async function pintarAvatarPropio() {
  const { id, avatar, foto } = estado.yo
  const clave = foto ? id + foto : id + avatar
  if (fotoPintada === clave) return
  fotoPintada = clave
  const marco = porId('avatar-jugador')
  marco.textContent = avatar
  if (!foto) return
  try {
    const respuesta = await socket.timeout(5000).emitWithAck(EV.JUGADOR_MI_FOTO)
    if (fotoPintada !== clave) return
    if (!respuesta?.ok) throw new Error('Sin foto')
    const imagen = document.createElement('img')
    imagen.alt = ''
    imagen.src = URL.createObjectURL(new Blob([respuesta.datos], { type: 'image/jpeg' }))
    imagen.onload = () => URL.revokeObjectURL(imagen.src)
    marco.replaceChildren(imagen)
  } catch {
    // Se vuelve a pedir con el siguiente estado; mientras, el emoji.
    if (fotoPintada === clave) fotoPintada = undefined
  }
}

function vibrar(ms = 35) {
  const duracion = Number.isFinite(ms) ? Math.min(ms, 40) : 0
  if (duracion > 0) navigator.vibrate?.(duracion)
}

function enviar(evento, datos) {
  if (!socket.connected || !estado) return
  if ([EV.JUGADOR_INPUT, EV.DIBUJO_TRAZOS].includes(evento) && Number.isSafeInteger(estado.ronda)) {
    datos = { ...datos, ronda: estado.ronda, seq: ++secuencia }
  }
  socket.emit(evento, datos)
  // Mover y girar se envían muchas veces por segundo: sin vibración, para cuidar la batería.
  const continuo = [INPUT.MOVER, INPUT.GIRAR].includes(datos.tipo)
  if ((evento === EV.JUGADOR_INPUT && !continuo) || evento === EV.JUGADOR_ENTENDIDO) vibrar()
}

function accionAnfitrion(accion, datos) {
  enviar(EV.ANFITRION_ACCION, { accion, datos })
}

const accionesPorFase = {
  [FASE.SALA]: [[ACCION.EMPEZAR, 'Abrir menú']],
  [FASE.PREPARAR]: [[ACCION.MENU_OK, 'Empezar']],
  [FASE.CORTINILLA]: [[ACCION.SIGUIENTE, 'Siguiente']],
  [FASE.EXPLICACION]: [[ACCION.SALTAR, 'Saltar explicación']],
  [FASE.JUGANDO]: [[ACCION.SALTAR, 'Saltar ronda']],
  [FASE.MARCADOR]: [[ACCION.SIGUIENTE, 'Siguiente']],
  [FASE.RESULTADOS]: [[ACCION.SIGUIENTE, 'Volver al menú']],
}

function crearCruceta() {
  const cruceta = document.createElement('div')
  cruceta.className = 'cruceta'
  cruceta.setAttribute('role', 'group')
  cruceta.setAttribute('aria-label', 'Navegar por el menú')
  for (const [area, simbolo, dx, dy] of [
    ['arriba', '↑', 0, -1], ['izquierda', '←', -1, 0],
    ['derecha', '→', 1, 0], ['abajo', '↓', 0, 1],
  ]) {
    const flecha = boton(simbolo, () => accionAnfitrion(ACCION.MENU_MOVER, { dx, dy }))
    flecha.style.gridArea = area
    flecha.setAttribute('aria-label', 'Ir ' + area)
    cruceta.append(flecha)
  }
  const ok = boton('OK', () => accionAnfitrion(ACCION.MENU_OK))
  ok.style.gridArea = 'ok'
  cruceta.append(ok)
  return cruceta
}

function botonConfirmado(texto, accion) {
  let limite = 0
  let temporizador
  const control = boton(texto, () => {
    clearTimeout(temporizador)
    if (performance.now() >= limite) {
      limite = performance.now() + 3000
      control.textContent = '¿Seguro?'
      control.setAttribute('aria-label', 'Confirmar: ' + texto)
      temporizador = setTimeout(restaurar, 3000)
      return
    }
    restaurar()
    accionAnfitrion(accion)
  })

  function restaurar() {
    limite = 0
    control.textContent = texto
    control.removeAttribute('aria-label')
  }

  return control
}

const dificultadesCpu = [['facil', 'Fácil'], ['normal', 'Normal'], ['dificil', 'Difícil']]

function crearPreparacionAnfitrion() {
  const panel = document.createElement('fieldset')
  panel.id = 'preparacion-anfitrion'
  const titulo = document.createElement('legend')
  titulo.textContent = 'Quién juega'
  const lista = document.createElement('div')
  lista.className = 'perfiles-preparacion'
  const zonaCpu = document.createElement('div')
  const filas = document.createElement('div')
  filas.className = 'dificultades-cpu'
  const acciones = document.createElement('div')
  acciones.className = 'acciones-cpu'
  const aviso = document.createElement('p')
  aviso.setAttribute('role', 'status')
  let ultimoControl
  let clavePerfiles

  function enviarSeleccion() {
    const perfiles = [...lista.querySelectorAll('input:checked')].map(entrada => entrada.value)
    if (!estado?.preparacion) return
    if (!perfiles.length || perfiles.length + estado.preparacion.cpu.length > 5) return actualizar(estado.preparacion)
    accionAnfitrion(ACCION.ELEGIR_JUGADORES, { perfiles })
  }

  function enviarCambioCpu(cambioCpu) {
    if (!estado?.preparacion) return
    accionAnfitrion(ACCION.ELEGIR_JUGADORES, { perfiles: [], cambioCpu })
  }

  const anadir = boton('+ CPU', () => enviarCambioCpu({ tipo: 'anadir' }))
  anadir.id = 'anadir-cpu-anfitrion'
  anadir.setAttribute('aria-label', 'Añadir CPU')
  const quitar = boton('− CPU', () => enviarCambioCpu({ tipo: 'quitar' }))
  quitar.id = 'quitar-cpu-anfitrion'
  quitar.setAttribute('aria-label', 'Quitar CPU')
  const empezar = boton('Empezar', () => accionAnfitrion(ACCION.MENU_OK))
  empezar.id = 'empezar-preparacion-anfitrion'
  acciones.append(quitar, anadir)
  zonaCpu.append(filas, acciones)

  const controles = () => [...panel.querySelectorAll('input:not(:disabled), select:not(:disabled), .acciones-cpu:not(.navegacion-preparacion) button:not(:disabled), #empezar-preparacion-anfitrion:not(:disabled)')]
    .filter(control => control.getClientRects().length)

  function mover(direccion) {
    const destinos = controles()
    if (!destinos.length) return
    const indice = destinos.indexOf(ultimoControl)
    const siguiente = indice < 0 ? (direccion > 0 ? 0 : destinos.length - 1) : (indice + direccion + destinos.length) % destinos.length
    destinos[siguiente].focus()
  }

  function activar() {
    if (!controles().includes(ultimoControl)) return mover(1)
    ultimoControl.focus()
    if (ultimoControl.matches('select')) {
      ultimoControl.selectedIndex = (ultimoControl.selectedIndex + 1) % ultimoControl.options.length
      ultimoControl.dispatchEvent(new Event('change'))
    } else {
      ultimoControl.click()
    }
  }

  const navegacion = document.createElement('div')
  navegacion.className = 'acciones-cpu navegacion-preparacion'
  navegacion.setAttribute('role', 'group')
  navegacion.setAttribute('aria-label', 'Navegar por la preparación')
  const anterior = boton('←', () => mover(-1))
  anterior.setAttribute('aria-label', 'Control anterior')
  const siguiente = boton('→', () => mover(1))
  siguiente.setAttribute('aria-label', 'Control siguiente')
  navegacion.append(anterior, boton('OK', activar), siguiente)
  panel.append(titulo, lista, zonaCpu)
  const actualizarParchis = estado.app.id === 'parchis'
    ? opcionesParchis(panel, datos => accionAnfitrion(ACCION.OPCIONES_APP, datos)) : null
  const porEquipos = document.createElement('input')
  const usarBomba = document.createElement('input')
  if (estado.app.id === 'buzzi') {
    const etiqueta = document.createElement('label')
    porEquipos.type = 'checkbox'
    porEquipos.id = 'equipos-anfitrion'
    porEquipos.addEventListener('change', () => accionAnfitrion(ACCION.OPCIONES_APP, { porEquipos: porEquipos.checked }))
    etiqueta.append(porEquipos, ' Jugar por equipos')
    panel.append(etiqueta)
    const etiquetaBomba = document.createElement('label')
    usarBomba.type = 'checkbox'
    usarBomba.id = 'bomba-anfitrion'
    usarBomba.addEventListener('change', () => accionAnfitrion(ACCION.OPCIONES_APP, { bomba: usarBomba.checked }))
    etiquetaBomba.append(usarBomba, ' 💣 La bomba (sorpresa final)')
    panel.append(etiquetaBomba)
  }
  const coleccion = document.createElement('select')
  const avisoColeccion = document.createElement('p')
  if (estado.app.id === 'quien-es-quien') {
    const caras = document.createElement('label')
    coleccion.id = 'coleccion-anfitrion'
    coleccion.append(new Option('Personajes dibujados', 'personajes'), new Option('Fotos de familia', 'familia'))
    coleccion.addEventListener('change', () => accionAnfitrion(ACCION.OPCIONES_APP, { coleccion: coleccion.value }))
    caras.append('Caras', coleccion)
    panel.append(caras, avisoColeccion)
  }
  const carrera = document.createElement('select')
  if (estado.app.id === 'carriles') {
    const regla = document.createElement('label')
    carrera.append(new Option('Llegue antes a la meta', 'meta'), new Option('Reúna más monedas', 'monedas'))
    carrera.addEventListener('change', () => accionAnfitrion(ACCION.OPCIONES_APP, { modoCarrera: carrera.value }))
    regla.append('Gana quien…', carrera)
    panel.append(regla)
  }
  const bolas = document.createElement('select')
  const partidas = document.createElement('select')
  if (estado.app.id === 'bingo') {
    const formato = document.createElement('label')
    bolas.append(new Option('30 · Rápido', 30), new Option('60 · Medio', 60), new Option('90 · Clásico', 90))
    bolas.addEventListener('change', () => accionAnfitrion(ACCION.OPCIONES_APP, { bolas: Number(bolas.value) }))
    formato.append('Bolas', bolas)
    const serie = document.createElement('label')
    partidas.append(new Option('Una', 1), new Option('Tres, sumando los puntos', 3))
    partidas.addEventListener('change', () => accionAnfitrion(ACCION.OPCIONES_APP, { partidas: Number(partidas.value) }))
    serie.append('Partidas', partidas)
    panel.append(formato, serie)
  }
  panel.append(navegacion, aviso, empezar)
  panel.addEventListener('focusin', evento => {
    if (controles().includes(evento.target)) ultimoControl = evento.target
  })

  function actualizar({ perfiles, participantes, cpu, admiteCpu, errorPreparacion, bolas: cantidadBolas, partidas: total, porEquipos: grupos, bomba, modoCarrera, coleccion: caras, familia }) {
    if (caras) {
      coleccion.value = caras
      // Sin bastantes fotos la opción se ve, pero no se puede elegir, y se dice cuántas faltan.
      const faltan = familia.caras < familia.minimo
      coleccion.options[1].disabled = faltan
      avisoColeccion.textContent = faltan
        ? `Para jugar con fotos de familia, sube al menos ${familia.minimo} (hay ${familia.caras}).` : ''
    }
    actualizarParchis?.(estado.preparacion)
    if (modoCarrera) carrera.value = modoCarrera
    if (cantidadBolas) {
      bolas.value = cantidadBolas
      partidas.value = total
    }
    const clave = JSON.stringify(perfiles.map(({ id, nombre, avatar }) => [id, nombre, avatar]))
    if (clave !== clavePerfiles) {
      clavePerfiles = clave
      lista.replaceChildren(...perfiles.map(({ id, nombre, avatar }) => {
        const etiqueta = document.createElement('label')
        const entrada = document.createElement('input')
        entrada.type = 'checkbox'
        entrada.value = id
        entrada.addEventListener('change', () => enviarSeleccion())
        etiqueta.append(entrada, ' ', [avatar, nombre].filter(Boolean).join(' '))
        return etiqueta
      }))
    }
    const cantidad = perfiles.filter(({ id }) => participantes.includes(id)).length
    porEquipos.checked = Boolean(grupos)
    usarBomba.checked = Boolean(bomba)
    porEquipos.disabled = !grupos && cantidad + cpu.length < 2
    for (const casilla of lista.querySelectorAll('input')) {
      casilla.checked = participantes.includes(casilla.value)
      casilla.disabled = casilla.checked ? cantidad === 1 : cantidad + cpu.length >= 5
    }
    zonaCpu.hidden = !admiteCpu && !cpu.length
    anadir.disabled = !admiteCpu || !cantidad || ((cantidadBolas || actualizarParchis) && cpu.length >= 3) || cantidad + cpu.length >= 5
    quitar.disabled = !cpu.length
    while (filas.children.length > cpu.length) filas.lastElementChild.remove()
    cpu.forEach(({ dificultad }, indice) => {
      let selector = filas.children[indice]?.querySelector('select')
      if (!selector) {
        selector = document.createElement('select')
        selector.setAttribute('aria-label', 'Dificultad de CPU ' + (indice + 1))
        selector.append(...dificultadesCpu.map(([valor, texto]) => new Option(texto, valor)))
        selector.addEventListener('change', () => enviarCambioCpu({ tipo: 'dificultad', indice, dificultad: selector.value }))
        const fila = document.createElement('label')
        fila.append('🤖 ' + (indice + 1) + ' ', selector)
        filas.append(fila)
      }
      selector.disabled = !admiteCpu
      selector.value = dificultad
    })
    aviso.textContent = errorPreparacion ?? ''
    empezar.disabled = !cantidad || (grupos && cantidad + cpu.length < 2)
  }

  return { panel, actualizar, mover }
}

document.addEventListener('keydown', evento => {
  if (!editorPreparacion || evento.repeat) return
  const activo = document.activeElement
  const flecha = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[evento.key]
  if (flecha && !(activo.matches('select') && ['ArrowDown', 'ArrowUp'].includes(evento.key))) {
    evento.preventDefault()
    editorPreparacion.mover(flecha)
  } else if (evento.key === 'Enter' && activo.matches('input[type="checkbox"]') && editorPreparacion.panel.contains(activo)) {
    evento.preventDefault()
    activo.click()
  }
})

function crearControlBorradoFoto() {
  const bloque = document.createElement('div')
  const resultado = document.createElement('p')
  resultado.setAttribute('role', 'status')
  const abrir = boton('Borrar foto de un perfil', abrirSelector)
  bloque.append(abrir, resultado)

  function vigente(operacion) {
    return bloque.isConnected && fotoVigente(operacion) && estado.esAnfitrion && estado.fase === FASE.MENU
  }

  async function abrirSelector() {
    const operacion = operacionFoto()
    if (!vigente(operacion)) return
    abrir.disabled = true
    resultado.textContent = 'Buscando perfiles…'
    try {
      const lista = await socket.timeout(5000).emitWithAck(EV.JUGADOR_PERFILES, { sala: identidad.sala })
      if (!vigente(operacion)) return
      if (!lista?.ok) throw new Error('No hay perfiles disponibles')
      mostrarSelector(lista.perfiles, operacion)
    } catch {
      if (!vigente(operacion)) return
      resultado.textContent = 'No se pudieron cargar los perfiles.'
      abrir.disabled = false
    }
  }

  function mostrarSelector(lista, operacion) {
    resultado.textContent = ''
    const panel = document.createElement('fieldset')
    const selector = document.createElement('select')
    selector.setAttribute('aria-label', 'Perfil para borrar la foto')
    selector.append(new Option('Elige un perfil', ''), ...lista.map(perfil => new Option(perfil.nombre, perfil.id)))
    const borrar = boton('Borrar foto', borrarSeleccionada)
    const cancelar = boton('Cancelar borrado', () => {
      panel.remove()
      resultado.textContent = ''
      abrir.disabled = false
      abrir.focus()
    })
    borrar.disabled = true
    selector.addEventListener('change', () => { borrar.disabled = !selector.value })
    panel.append(selector, borrar, cancelar)
    bloque.insertBefore(panel, resultado)
    selector.focus()

    async function borrarSeleccionada() {
      const perfilId = selector.value
      if (!vigente(operacion) || !perfilId || !window.confirm(`¿Borrar la foto de ${selector.selectedOptions[0].text}?`)) return
      selector.disabled = borrar.disabled = cancelar.disabled = true
      try {
        const respuesta = await socket.timeout(5000).emitWithAck(EV.ANFITRION_BORRAR_FOTO, { perfilId })
        if (!vigente(operacion)) return
        resultado.textContent = respuesta?.ok ? 'El perfil ya no tiene foto.' : 'No se pudo borrar la foto.'
        if (respuesta?.ok && perfilId === identidad.perfilId) estadoFoto.textContent = ''
      } catch {
        if (vigente(operacion)) resultado.textContent = 'No se pudo borrar la foto.'
      } finally {
        selector.disabled = borrar.disabled = cancelar.disabled = false
      }
    }
  }

  return bloque
}

// Fotos de familia en el mando: llegan por el socket (solo a mandos unidos) y se guardan como
// direcciones locales del navegador mientras dure la página.
const fotosFamilia = new Map()
function fotoFamilia(id) {
  if (!fotosFamilia.has(id)) {
    fotosFamilia.set(id, socket.timeout(5000).emitWithAck(EV.FAMILIA_FOTO, { id })
      .then(respuesta => {
        if (!respuesta?.ok) throw new Error('Sin foto')
        return URL.createObjectURL(new Blob([respuesta.datos], { type: 'image/jpeg' }))
      })
      .catch(() => {
        // Se podrá volver a pedir (p. ej. tras reconectar).
        fotosFamilia.delete(id)
        return ''
      }))
  }
  return fotosFamilia.get(id)
}

// Gestor de fotos de familia del anfitrión: una ventana aparte para no alargar el mando.
function crearControlFotosFamilia() {
  const pedir = (evento, datos) => socket.timeout(8000).emitWithAck(evento, datos)
  const dialogo = document.createElement('dialog')
  dialogo.className = 'dialogo-familia'
  const zona = document.createElement('div')
  let gestor
  const cerrar = boton('Cerrar', () => dialogo.close())
  dialogo.append(cerrar, zona)
  dialogo.addEventListener('close', () => {
    gestor?.desmontar()
    gestor = undefined
  })
  const abrir = boton('📷 Fotos de familia', () => {
    gestor = montarFotosFamilia(zona, {
      lista: () => pedir(EV.FAMILIA_LISTA, {}),
      guardar: ficha => pedir(EV.FAMILIA_GUARDAR, ficha),
      editar: (id, ficha) => pedir(EV.FAMILIA_EDITAR, { id, ...ficha }),
      borrar: id => {
        fotosFamilia.delete(id)
        return pedir(EV.FAMILIA_BORRAR, { id })
      },
      foto: fotoFamilia,
    })
    dialogo.showModal()
  })
  const bloque = document.createElement('div')
  bloque.append(abrir, dialogo)
  return bloque
}

function pintarAnfitrion() {
  const fase = estado.esAnfitrion ? (estado.faseJuego ?? estado.fase) : null
  const bingo = fase === FASE.JUGANDO && estado.app?.id === 'bingo'
  const ritmo = bingo ? estado.estado : {}
  const clave = [estado.fase, fase, estado.app?.id, ritmo.pausa, ritmo.velocidad].join(':')
  if (clave === faseAnfitrion) {
    if (editorPreparacion && estado.preparacion) editorPreparacion.actualizar(estado.preparacion)
    return
  }
  faseAnfitrion = clave
  editorPreparacion = undefined
  anfitrion.replaceChildren()
  anfitrion.hidden = !fase
  if (!fase) return

  if (fase === FASE.MENU) {
    anfitrion.append(crearCruceta(), crearControlFotosFamilia(), crearControlBorradoFoto())
    return
  }

  if (fase === FASE.PREPARAR && estado.preparacion) {
    editorPreparacion = crearPreparacionAnfitrion()
    anfitrion.append(editorPreparacion.panel, botonConfirmado('Volver al menú', ACCION.VOLVER_MENU))
    editorPreparacion.actualizar(estado.preparacion)
    return
  }

  if (bingo) {
    const velocidad = document.createElement('select')
    velocidad.setAttribute('aria-label', 'Velocidad del bombo')
    velocidad.append(new Option('Lenta', 'lenta'), new Option('Normal', 'normal'), new Option('Rápida', 'rapida'))
    velocidad.value = ritmo.velocidad
    velocidad.addEventListener('change', () => accionAnfitrion(ACCION.OPCIONES_APP, { velocidad: velocidad.value }))
    const pausa = boton(ritmo.pausa ? 'Reanudar' : 'Pausa', () => accionAnfitrion(ACCION.OPCIONES_APP, { pausa: !ritmo.pausa }))
    anfitrion.append(pausa, velocidad)
  }
  const acciones = bingo ? [] : [...accionesPorFase[fase] ?? []]
  if (estado.faseJuego === FASE.EXPLICACION) {
    acciones.push([ACCION.RONDA_PRUEBA, 'Ronda de prueba'], [ACCION.REPETIR_EXPLICACION, 'Repetir explicación'])
  }
  for (const [accion, texto] of acciones) {
    anfitrion.append(boton(texto, () => accionAnfitrion(accion)))
  }
  if (estado.fase === FASE.JUGANDO) {
    anfitrion.append(botonConfirmado('Terminar partida', ACCION.TERMINAR))
  }
  if (![FASE.SALA, FASE.RESULTADOS].includes(fase)) {
    anfitrion.append(botonConfirmado('Volver al menú', ACCION.VOLVER_MENU))
  }
}

function desmontarVista() {
  const anterior = vista
  vista = null
  try {
    anterior?.modulo?.desmontar?.()
  } catch (error) {
    console.error('Error al desmontar el mando de ' + anterior.id, error)
  }
  anterior?.estilos?.remove()
  pintarMando.desmontar()
  controles.replaceChildren()
}

// Sube un clip de voz por HTTP (supera el límite de Socket.IO) con la identidad del dispositivo.
async function subirAudio(blob, tipo) {
  if (!identidad) return { ok: false }
  const respuesta = await fetch('/api/audio', {
    method: 'POST',
    headers: {
      'Content-Type': tipo,
      'X-Sala': identidad.sala,
      'X-Jugador': identidad.perfilId,
      'X-Token': identidad.tokenDispositivo,
    },
    body: blob,
  })
  return { ok: respuesta.ok }
}

const grabadora = (contenedor, mando, enviar) => crearGrabadora(contenedor, mando, { subirAudio, enviar })

const pintarMando = crearPintorMando(controles, {
  crearGrabadora: grabadora,
  enviar: input => enviar(EV.JUGADOR_INPUT, input),
  entendido: () => enviar(EV.JUGADOR_ENTENDIDO, {}),
  enviarTrazos: trazos => enviar(EV.DIBUJO_TRAZOS, { trazos }),
})

const modulos = new Map()

async function cargarMandoPersonalizado(actual, id, esApp) {
  const base = (esApp ? '/apps/' : '/apps/buzzi/minijuegos/') + encodeURIComponent(id) + '/'
  if (!modulos.has(base)) modulos.set(base, import(base + 'player.js').catch(() => null))
  const modulo = await modulos.get(base)
  if (vista !== actual || !modulo?.montar) return

  const estilos = document.createElement('link')
  estilos.rel = 'stylesheet'
  estilos.href = base + 'player.css'
  document.head.append(estilos)
  actual.estilos = estilos

  const contenedor = document.createElement('div')
  contenedor.className = (esApp ? 'app-' : 'juego-') + id
  controles.replaceChildren(contenedor)
  const enviarInput = input => { if (vista === actual) enviar(EV.JUGADOR_INPUT, input) }
  try {
    actual.modulo = modulo.montar(contenedor, {
      enviar: enviarInput,
      mando: crearPintorMando(contenedor, { enviar: enviarInput, entendido: () => {}, crearGrabadora: grabadora }),
      vibrar,
      fotoFamilia,
    }) ?? {}
  } catch (error) {
    volverAlMandoEstandar(actual, error)
    return
  }
  actualizarVista(actual)
}

function volverAlMandoEstandar(actual, error) {
  console.error('Error en el mando de ' + actual.id, error)
  desmontarVista()
  // Conserva la clave de ronda para no volver a cargar el mismo módulo fallido.
  vista = { clave: actual.clave }
  pintarMando(estado.mando, true, estado.yo.control === 'sencillo')
}

function actualizarVista(actual) {
  try {
    actual.modulo.actualizar?.(estado)
  } catch (error) {
    volverAlMandoEstandar(actual, error)
  }
}

function pintarControles() {
  const { fase, faseJuego, juego, espectador, yo } = estado
  const sencillo = yo.control === 'sencillo'
  const mando = espectador && [FASE.EXPLICACION, FASE.JUGANDO].includes(fase)
    ? { modo: MANDO.ESPERA, texto: 'Estás viendo la partida' }
    : estado.mando
  const esApp = fase === FASE.JUGANDO && estado.app?.id !== 'buzzi'
  const id = esApp ? estado.app.id : juego?.id
  const dibujo = mando.modo === MANDO.DIBUJAR || Array.isArray(mando.dibujoPrevio)
  const clave = [fase, faseJuego, id, juego?.numero, juego?.prueba, sencillo, espectador, dibujo, dibujo ? estado.ronda : null].join(':')
  if (vista?.clave === clave) {
    if (vista.modulo) actualizarVista(vista)
    else pintarMando(mando)
    return
  }

  desmontarVista()
  vista = { clave, id }
  pintarMando(mando, true, sencillo)
  if (!espectador && !dibujo && (esApp || (faseJuego === FASE.JUGANDO && juego?.mandoPropio && !sencillo))) {
    cargarMandoPersonalizado(vista, id, esApp)
  }
}

// ---- Reacciones de quien espera ----
// Fila fija de emojis bajo el mando: salen en la tele y no dan puntos. Sin animaciones ni
// vibración (batería); tras pulsar se apagan 2 s, el límite que aplica el servidor.
let descansoReaccion
for (const emoji of REACCIONES) {
  const opcion = document.createElement('button')
  opcion.type = 'button'
  opcion.textContent = emoji
  opcion.setAttribute('aria-label', 'Enviar ' + emoji + ' a la tele')
  opcion.addEventListener('click', () => {
    socket.emit(EV.JUGADOR_REACCION, { emoji })
    apagarReacciones(true)
    clearTimeout(descansoReaccion)
    // Un pelín más que el límite del servidor: la red no debe hacer que se pierda la siguiente.
    descansoReaccion = setTimeout(apagarReacciones, INTERVALO_REACCION + 200, false)
  })
  reacciones.append(opcion)
}

function apagarReacciones(apagar) {
  for (const opcion of reacciones.children) opcion.disabled = apagar
}

// Solo se ofrecen mientras el jugador no tiene nada que hacer en el juego.
function pintarReacciones() {
  reacciones.hidden = !estado || !puedeReaccionar(estado)
  // Control sencillo: mismos emojis en dos filas de botones más grandes.
  reacciones.classList.toggle('reacciones-sencillo', estado?.yo.control === 'sencillo')
}

function necesitaPantalla() {
  return paginaActiva && !document.hidden && estado?.fase === FASE.JUGANDO && !estado.espectador
}

async function mantenerPantalla() {
  if (!necesitaPantalla()) {
    if (bloqueo) {
      bloqueo.release().catch(() => {})
      bloqueo = null
    }
    return
  }
  if (!navigator.wakeLock || solicitandoBloqueo || (bloqueo && !bloqueo.released)) return
  solicitandoBloqueo = true
  try {
    bloqueo = await navigator.wakeLock.request('screen')
    // La fase o la visibilidad pueden haber cambiado durante la solicitud.
    if (!necesitaPantalla()) mantenerPantalla()
  } catch {
    // Si el navegador no permite mantener la pantalla encendida, el mando sigue funcionando.
  } finally {
    solicitandoBloqueo = false
  }
}

socket.on(EV.PROTOCOLO, ({ protocolo, version }) => {
  // El servidor solo cambia de versión en un punto seguro: al volver la conexión, la página se pone al día.
  const nueva = protocolo + ' ' + version
  if (versionPagina !== undefined && nueva !== versionPagina) {
    location.reload()
    return
  }
  versionPagina = nueva
  perfiles.inert = false
  enviarFormulario.disabled = false
  codigo.disabled = false
  const guardado = identidadEnSala(salaActual())
  if (guardado) unirse(guardado)
  else {
    aviso.textContent = ''
    pedirPerfiles(salaActual())
  }
})

socket.on('disconnect', motivo => {
  ++consulta
  desactivarMando()
  formulario.hidden = true
  perfiles.hidden = true
  if (motivo !== 'io server disconnect') ofrecerSalida()
  aviso.textContent = motivo === 'io server disconnect'
    ? 'Tu mando está abierto en otra pestaña. Usa aquella o recarga esta página.'
    : 'Tu móvil se ha soltado del juego. Volviendo a entrar… Espera sin tocar nada.'
})

// Con candado hace falta que el nombre se resuelva. Si Internet se cae y no se puede volver a entrar,
// se ofrece la dirección normal, que solo necesita el wifi. El perfil se conserva.
const salida = porId('salida-sin-candado')
let esperaSalida
function ofrecerSalida() {
  if (!puerta.salida || esperaSalida) return
  esperaSalida = setTimeout(() => { salida.hidden = false }, 6000)
}
salida.addEventListener('click', () => { location.href = salidaSinCandado(puerta.salida) })
socket.on('connect', () => {
  clearTimeout(esperaSalida)
  esperaSalida = undefined
  salida.hidden = true
})

socket.on('connect_error', () => {
  ofrecerSalida()
  aviso.textContent = 'Buscando la sala… Mira que tu móvil siga en el wifi del juego.'
})

socket.on(EV.JUGADOR_ESTADO, nuevo => {
  if (!nuevo || nuevo.yo.id !== identidad?.perfilId) return
  const pantallaAnterior = necesitaPantalla()
  if (estado?.yo.foto && !nuevo.yo.foto && !fotoPendiente) estadoFoto.textContent = ''
  estado = nuevo
  partida.hidden = false
  ficha.style.setProperty('--color-jugador', nuevo.yo.color)
  pintarAvatarPropio()
  porId('nombre-jugador').textContent = nuevo.yo.apodo || nuevo.yo.nombre
  porId('puntos-jugador').textContent = nuevo.yo.puntos + ' puntos'
  const { fase, faseJuego, juego } = nuevo
  const etiqueta = {
    [FASE.MENU]: 'Menú',
    [FASE.PREPARAR]: 'Preparar partida',
    [FASE.CORTINILLA]: 'A continuación',
    [FASE.EXPLICACION]: 'Cómo se juega',
    [FASE.MARCADOR]: 'Marcador',
    [FASE.PODIO]: 'Podio',
    [FASE.RESULTADOS]: 'Resultados',
  }[faseJuego ?? fase]
  const ronda = juego && juego.nombre + ' · ' + juego.numero + '/' + juego.total +
    (juego.prueba ? ' · Ronda de prueba' : '')
  const equipo = juego?.cooperativo ? 'En pareja' : juego?.sorteo ? '' : juego?.equipo
  porId('ronda').textContent = [equipo, etiqueta, ronda || nuevo.app?.nombre].filter(Boolean).join(' · ') ||
    'Mira la tele para empezar.'
  pintarFoto()
  enviarFoto()
  pintarAnfitrion()
  pintarControles()
  pintarReacciones()
  if (pantallaAnterior !== necesitaPantalla()) mantenerPantalla()
})

socket.on(EV.JUGADOR_EVENTO, ({ tipo, datos }) => {
  if (tipo === 'vibrar') vibrar(datos?.ms)
  if (tipo === 'perfil-liberado') soltarPerfil('El anfitrión te ha sacado de la sala. Elige tu perfil para volver.')
})

document.addEventListener('visibilitychange', mantenerPantalla)
window.addEventListener('pagehide', () => {
  paginaActiva = false
  mantenerPantalla()
})
window.addEventListener('pageshow', () => {
  paginaActiva = true
  mantenerPantalla()
})
if (!puerta.cambiando) socket.connect()
