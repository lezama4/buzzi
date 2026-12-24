import { crearPlato3d } from './plato3d.js'
import { ACCION, EV, FASE } from '/core/compartido/eventos.js'
import { animarPuntosMarcador, pintarEquipos, textoPlanBuzzi } from '/apps/buzzi/host.js'
import { opcionesParchis } from '/core/cliente/comun/opciones-parchis.js'
import { crearCaricatura } from './caricatura.js'
import { animar, iniciarCuentaAtras, nodo, pintarMarcador } from './plato.js'
import { crearVoz } from './voz.js'
import { crearMusica, temaPara } from './musica.js'
import { caratulaDe } from './caratulas.js'
import { vecesDe, VECES_MAXIMO } from '/core/compartido/veces.js'
import { dibujoDe, moverEnRejilla, repartirEnGrupos } from './fichas.js'
import { crearPersonaje } from './personaje.js'
import { crearEfectos, efectoEn, efectosDelCambio, hayPrisa } from './efectos.js'
import { pintarReaccion } from './reacciones.js'
import { duracionGlobo } from '/core/compartido/globo.js'

const el = (id) => document.getElementById(id)
const vistas = {
  [FASE.SALA]: el('vista-sala'),
  [FASE.MENU]: el('vista-menu'),
  [FASE.PREPARAR]: el('vista-preparar'),
  [FASE.CORTINILLA]: el('vista-cortinilla'),
  [FASE.EXPLICACION]: el('vista-explicacion'),
  [FASE.JUGANDO]: el('vista-partida'),
  [FASE.MARCADOR]: el('vista-marcador'),
  [FASE.PODIO]: el('vista-podio'),
}

const socket = window.io({ autoConnect: false })
const claveSala = 'jec:host:sala'
const claveTokenTele = 'jec:host:tokenTele'
const claveSilencio = 'jec:host:silencio'
const claveMusica = 'jec:host:musica'
const plato = document.querySelector('.plato')
const micro = el('presentador').querySelector('.micro')
const mensajePresentador = el('mensaje-presentador')
const botonSilencio = el('silencio')
const confeti = el('celebracion')
const duracionAtril = { iluminar: 600, saltar: 500, apagar: 1000 }
let silencio = localStorage.getItem(claveSilencio) === '1'
let ganancia
let conMusica = localStorage.getItem(claveMusica) !== '0'
let temporizadorMensaje
let temporizadorConfeti
const atriles = new Map()
const retratos = new Map()
const avatares = new WeakMap()
const ipSala = el('ip-sala')
let estado
let versionPagina
let claveVista
let vistaJuego
let minijuegos
let cargandoMinijuegos = false
const avisoPlanBuzzi = nodo('p')
avisoPlanBuzzi.hidden = true
avisoPlanBuzzi.setAttribute('role', 'status')
el('aviso-minijuegos').after(avisoPlanBuzzi)
let audio
const avisoAudio = el('aviso-audio')
let vocesRevisadas = false
const sintesis = window.speechSynthesis
// Toda la voz de la tele pasa por una sola cola (voz.js) para que nunca suenen dos frases a la vez.
const voz = sintesis ? crearVoz({
  sintesis,
  crearMensaje: (texto) => new SpeechSynthesisUtterance(texto),
  silenciada: () => silencio,
}) : null
const avisoActualizacion = nodo('p', 'rotulo aviso-actualizacion')
avisoActualizacion.setAttribute('role', 'status')
avisoActualizacion.hidden = true
el('pantalla-completa').before(avisoActualizacion)
let actualizacionLista = false
let mejorando = false
// El presentador está leyendo la explicación: la partida no empieza hasta que acabe.
let narrando = false

function pintarAvisoActualizacion() {
  const texto = mejorando ? '¡KabiGames mejora! Vuestros puntos están a salvo.' :
    actualizacionLista ? 'Hay una mejora lista' : ''
  avisoActualizacion.hidden = !texto
  avisoActualizacion.classList.toggle('aviso-mejorando', mejorando)
  if (avisoActualizacion.textContent !== texto) avisoActualizacion.textContent = texto
}

function enviarAccion(accion, datos) {
  if (socket.connected && estado) socket.emit(EV.HOST_ACCION, { accion, datos })
}

function narrar(nombre, frases) {
  const avisar = activo => {
    narrando = activo
    if (escenaActual() !== FASE.EXPLICACION) return
    enviarAccion(ACCION.NARRANDO, { activo })
    pintarEntendidos()
  }
  const presentacion = 'Vamos a jugar a ' + nombre + (/[.!?…]$/.test(nombre) ? '' : '.')
  voz?.anunciar([presentacion, ...frases].join(' '), { alEmpezar: () => avisar(true), alTerminar: () => avisar(false) })
}

// BUZZI conserva sus propias escenas dentro de la fase jugando de la sesión.
function escenaActual() {
  if (estado?.fase === FASE.JUGANDO) return estado.faseJuego ?? FASE.JUGANDO
  if (estado?.fase === FASE.RESULTADOS) return FASE.PODIO
  return estado?.fase
}

// La escena se ajusta a la tele: si no cabe se encoge (nunca hay scroll) y, jugando, si sobra sitio crece.
// Al encoger solo se recuerda el tope de crecimiento: así no baila entre estados, pero un desborde pasajero
// tampoco deja el juego encogido para siempre (por debajo de 1 se recalcula con cada estado).
const CRECER_MAXIMO = 1.8
// Los juegos con lienzo propio (3D) ya llenan su hueco: solo crecen los de cartas, tablero y texto.
const APPS_QUE_CRECEN = ['buzzi', 'bingo', 'parchis', 'quien-es-quien']
let topeEscena = 1
let faseMedida
let claveSonora
let estadoSonoro

function ajustarEscena() {
  const escena = vistas[escenaActual()]
  if (!escena || escena.hidden) return
  // Jugando, un panel de alto fijo cuyo contenido se sale taparía los atriles sin que la página crezca.
  // En el podio no se mira: los escalones entran desde abajo y durante la animación siempre «se salen».
  const seSale = () => escenaActual() === FASE.JUGANDO &&
    (escena.scrollWidth - escena.clientWidth > 1 || escena.scrollHeight - escena.clientHeight > 2)
  const cabe = () => document.documentElement.scrollHeight - window.innerHeight <= 1 && !seSale()
  if (cabe()) return
  // Al encoger, la escena gana ancho útil y el texto ocupa menos líneas: el alto no baja en proporción.
  // Una regla de tres encogía de más (0,76 donde bastaba 0,9); se busca por mitades el mayor tamaño que cabe.
  // Por debajo de 0,55 el texto ya no se leería desde el sofá: mejor recortar que encoger más.
  let minimo = .55
  let maximo = Number(escena.style.zoom) || 1
  for (let intento = 0; intento < 6; intento++) {
    const medio = (minimo + maximo) / 2
    escena.style.zoom = medio.toFixed(3)
    if (cabe()) minimo = medio
    else maximo = medio
  }
  escena.style.zoom = minimo.toFixed(3)
  topeEscena = Math.max(1, Math.min(topeEscena, minimo))
}

function reiniciarAjuste() {
  for (const seccion of Object.values(vistas)) seccion.style.zoom = ''
  const crece = escenaActual() === FASE.JUGANDO && APPS_QUE_CRECEN.includes(estado?.app?.id)
  topeEscena = crece ? CRECER_MAXIMO : 1
}

let repasoAjuste = null

function reajustarEscena() {
  const escena = vistas[escenaActual()]
  if (escena) escena.style.zoom = topeEscena === 1 ? '' : topeEscena.toFixed(3)
  ajustarEscena()
}

// Con otra letra, otros estilos u otra ventana las medidas anteriores no valen: se empieza de cero.
function reajustarDesdeCero() {
  reiniciarAjuste()
  reajustarEscena()
}

// Lo justo para saber si los móviles tendrán micro y movimiento; el detalle está en /admin.
const TEXTO_SEGURO = {
  listo: '🔒 Micro y movimiento de los móviles, listos',
  preparando: '⏳ Preparando el micro y el movimiento de los móviles…',
  propagando: '⏳ Preparando el micro y el movimiento de los móviles…',
}
const SEGURO_PARCIAL = 'Puede que algún móvil juegue con botones en vez de micro y movimiento'

function pintarSala({ sala, urls, ips, ipElegida, jugadores, seguro = 'sin-configurar' }) {
  el('seguro-sala').hidden = seguro === 'sin-configurar'
  el('seguro-sala').textContent = TEXTO_SEGURO[seguro] ?? SEGURO_PARCIAL
  el('codigo-sala').textContent = sala
  el('url-sala').textContent = urls.play
  el('url-sala').href = urls.play
  const qr = '/qr.svg?texto=' + encodeURIComponent(urls.play)
  if (el('qr-sala').getAttribute('src') !== qr) el('qr-sala').src = qr
  if (ips.join(',') !== ipSala.dataset.opciones) {
    ipSala.replaceChildren(...ips.map((ip) => new Option(ip, ip)))
    ipSala.dataset.opciones = ips.join(',')
  }
  ipSala.value = ipElegida
  el('campo-ip').hidden = ips.length < 2
  el('abrir-menu').disabled = !jugadores.some(({ conectado }) => conectado)
}

function crearTarjeta(app) {
  const tarjeta = nodo('li', 'tarjeta-app')
  tarjeta.dataset.app = app.id
  tarjeta.setAttribute('aria-disabled', app.estado !== 'disponible')
  const caratula = nodo('span', 'caratula-app')
  const dibujo = caratulaDe(app.id)
  if (dibujo) caratula.innerHTML = dibujo
  else caratula.append(nodo('span', 'icono-app', app.icono))
  tarjeta.append(caratula, nodo('strong', '', app.nombre))
  if (app.estado !== 'disponible') tarjeta.append(nodo('small', '', 'Próximamente'))
  return tarjeta
}

el('lista-apps').addEventListener('click', evento => {
  const tarjeta = evento.target.closest('.tarjeta-app')
  if (tarjeta && tarjeta.getAttribute('aria-disabled') !== 'true') enviarAccion(ACCION.MENU_OK, { id: tarjeta.dataset.app })
})

// Quién está dentro, el QR para volver a entrar y liberar perfiles: a mano en cualquier momento,
// sin volver a la sala ni parar la partida.
const panelJugadores = el('panel-jugadores')
el('ver-jugadores').addEventListener('click', () => {
  panelJugadores.showModal()
  pintarPanelJugadores()
})
panelJugadores.addEventListener('close', () => el('ver-jugadores').blur())
panelJugadores.addEventListener('click', evento => {
  // Un clic en el fondo oscuro llega al propio diálogo.
  if (evento.target === panelJugadores) panelJugadores.close()
})

function pintarPanelJugadores() {
  el('ver-jugadores').hidden = estado.fase === FASE.SALA
  if (estado.fase === FASE.SALA) panelJugadores.close()
  if (!panelJugadores.open) return
  const { sala, urls, jugadores, perfilesOcupados = [] } = estado
  const qr = '/qr.svg?texto=' + encodeURIComponent(urls.play)
  if (el('qr-panel').getAttribute('src') !== qr) el('qr-panel').src = qr
  el('codigo-panel').textContent = sala
  el('url-panel').textContent = urls.play
  const lista = el('lista-panel')
  const personas = jugadores.filter(({ cpu }) => !cpu)
  const clave = JSON.stringify(personas.map(({ id, conectado }) => [id, conectado, perfilesOcupados.includes(id)]))
  if (lista.dataset.clave !== clave) {
    lista.dataset.clave = clave
    lista.replaceChildren(...personas.map(({ id, nombre, conectado }) => {
      const fila = nodo('li')
      const avatar = nodo('span', 'avatar')
      avatar.dataset.jugadorId = id
      fila.append(avatar, nodo('strong', '', nombre), nodo('small', '', conectado ? 'Conectado' : 'Sin conexión'))
      if (perfilesOcupados.includes(id)) fila.append(botonLiberar(id, nombre, 'Liberar'))
      return fila
    }))
  }
  for (const avatar of lista.querySelectorAll('.avatar')) {
    const jugador = personas.find(({ id }) => id === avatar.dataset.jugadorId)
    pintarAvatar(avatar, jugador, jugador.avatar)
  }
}

function botonLiberar(id, nombre, texto) {
  const boton = nodo('button', 'boton-escena', texto)
  boton.type = 'button'
  boton.setAttribute('aria-label', 'Liberar a ' + nombre)
  boton.addEventListener('click', () => {
    if (window.confirm('¿Liberar el perfil de ' + nombre + '?')) enviarAccion(ACCION.LIBERAR_PERFIL, { perfilId: id })
  })
  return boton
}

function pintarMenu(desplazar) {
  const { apps, seleccion } = estado
  const lista = el('lista-apps')
  const posicion = lista.scrollTop
  // Solo se rehace si cambia el catálogo: si una tarjeta desaparece a mitad de un clic, el clic se pierde.
  const clave = JSON.stringify(apps.map(({ id, nombre, estado: disponible }) => [id, nombre, disponible]))
  if (lista.dataset.clave !== clave) {
    lista.dataset.clave = clave
    lista.replaceChildren(...apps.map(crearTarjeta))
  }
  for (const tarjeta of lista.children) {
    tarjeta.setAttribute('aria-current', seleccion === tarjeta.dataset.app ? 'true' : 'false')
  }
  // Solo se desplaza el catálogo: la cabecera y los controles quedan a la vista.
  lista.scrollTop = posicion
  if (desplazar) {
    lista.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' })
  }
  const hayNavegacion = apps.length > 1
  el('menu-anterior').disabled = !hayNavegacion
  el('menu-siguiente').disabled = !hayNavegacion
  el('menu-elegir').disabled = !apps.some(app => app.id === seleccion && app.estado === 'disponible')
}

function pintarCasillas(lista, filas, seleccionados, cambiar) {
  // Conserva el foco cuando otro mando cambia la misma selección.
  const clave = JSON.stringify(filas.map(({ id, nombre }) => [id, nombre]))
  if (lista.dataset.clave !== clave) {
    lista.dataset.clave = clave
    lista.replaceChildren(...filas.map(({ id, nombre, avatar }) => {
      const etiqueta = nodo('label')
      const entrada = nodo('input')
      entrada.type = 'checkbox'
      entrada.value = id
      entrada.addEventListener('change', cambiar)
      etiqueta.append(entrada, ' ', [avatar, nombre].filter(Boolean).join(' '))
      return etiqueta
    }))
  }
  for (const entrada of lista.querySelectorAll('input')) entrada.checked = seleccionados.includes(entrada.value)
}

// «Todos» enseña los minijuegos de una vez, con desplazamiento; las demás pestañas, un grupo que cabe entero.
const TODOS = 'todos'
const columnasFichas = () => grupoAbierto === TODOS ? 5 : 4
const deGrupo = (id, resto) => el('lista-minijuegos').querySelectorAll((id === TODOS ? '[data-grupo]' : `[data-grupo="${id}"]`) + ' ' + resto)
let grupoAbierto = TODOS

// Fichas con dibujo repartidas en pestañas. Todas están en la página: cambiar de grupo no pierde lo marcado.
function pintarFichas(juegos, seleccionados) {
  const lista = el('lista-minijuegos')
  const pestanas = el('pestanas-minijuegos')
  const clave = juegos.map(({ id }) => id).join()
  // Se conserva el foco cuando otro mando cambia algo: solo se rehace si cambian los juegos disponibles.
  if (lista.dataset.clave !== clave) {
    lista.dataset.clave = clave
    const grupos = repartirEnGrupos(juegos)
    lista.replaceChildren(...grupos.map(grupo => {
      const panel = nodo('div', 'grupo-fichas')
      panel.dataset.grupo = grupo.id
      panel.setAttribute('role', 'tabpanel')
      panel.setAttribute('aria-label', grupo.nombre)
      panel.append(...grupo.juegos.map(({ id, nombre, icono }) => {
        const ficha = nodo('label', 'ficha-juego')
        const entrada = nodo('input')
        entrada.type = 'checkbox'
        entrada.value = id
        entrada.addEventListener('change', cambiarMinijuegos)
        const dibujo = nodo('span', 'ficha-dibujo')
        const propio = dibujoDe(id)
        if (propio) dibujo.innerHTML = propio
        else dibujo.append(nodo('span', 'icono-app', icono))
        const veces = nodo('button', 'ficha-veces')
        veces.type = 'button'
        veces.dataset.minijuego = id
        veces.dataset.nombre = nombre
        // Cada pulsación suma una partida y tras la última vuelve a una. El botón derecho resta. Con el teclado: del 1 al 9.
        veces.addEventListener('click', evento => {
          evento.preventDefault()
          ponerVeces(id, Number(veces.dataset.veces) % VECES_MAXIMO + 1)
          entrada.focus()
        })
        veces.addEventListener('contextmenu', evento => {
          evento.preventDefault()
          ponerVeces(id, Math.max(1, Number(veces.dataset.veces) - 1))
        })
        // Fuera del recorrido de las flechas: iría metiéndose entre ficha y ficha.
        veces.tabIndex = -1
        ficha.append(entrada, dibujo, veces, nodo('strong', '', nombre))
        return ficha
      }))
      return panel
    }))
    pestanas.replaceChildren(...[{ id: TODOS, nombre: 'Todos (' + juegos.length + ')' }, ...grupos].map(grupo => {
      const pestana = nodo('button', 'pestana-grupo')
      pestana.type = 'button'
      pestana.dataset.grupo = grupo.id
      pestana.setAttribute('role', 'tab')
      pestana.append(nodo('span', '', grupo.nombre), nodo('b'))
      pestana.addEventListener('click', () => abrirGrupo(grupo.id))
      return pestana
    }))
    if (!grupos.some(({ id }) => id === grupoAbierto)) grupoAbierto = TODOS
  }
  for (const entrada of lista.querySelectorAll('input')) entrada.checked = seleccionados.includes(entrada.value)
  for (const boton of lista.querySelectorAll('.ficha-veces')) {
    const veces = vecesDe(estado.planBuzzi?.veces, boton.dataset.minijuego)
    boton.dataset.veces = veces
    boton.textContent = '×' + veces
    boton.setAttribute('aria-label', `${boton.dataset.nombre}: ${veces === 1 ? 'una partida' : veces + ' partidas'}. Cambiar`)
  }
  abrirGrupo(grupoAbierto)
}

function ponerVeces(minijuego, veces) {
  enviarAccion(ACCION.OPCIONES_APP, { minijuego, veces })
}

function abrirGrupo(id) {
  grupoAbierto = id
  const lista = el('lista-minijuegos')
  lista.dataset.todos = id === TODOS
  for (const panel of lista.children) panel.hidden = id !== TODOS && panel.dataset.grupo !== id
  for (const pestana of el('pestanas-minijuegos').children) {
    const { grupo } = pestana.dataset
    pestana.setAttribute('aria-selected', String(grupo === id))
    const marcados = deGrupo(grupo, 'input:checked').length
    pestana.lastElementChild.textContent = marcados || ''
  }
  const elegidos = seleccionadas(lista)
  const partidas = elegidos.reduce((suma, juego) => suma + vecesDe(estado?.planBuzzi?.veces, juego), 0)
  el('cuenta-minijuegos').textContent = (elegidos.length === 1 ? '1 juego' : elegidos.length + ' juegos') +
    ' · ' + (partidas === 1 ? '1 partida' : partidas + ' partidas')
  const entradas = [...deGrupo(id, 'input')]
  el('grupo-entero').textContent = entradas.every(({ checked }) => checked) ? 'Quitar' : 'Marcar'
}

el('grupo-entero').addEventListener('click', () => {
  const entradas = [...deGrupo(grupoAbierto, 'input')]
  const marcar = !entradas.every(({ checked }) => checked)
  for (const entrada of entradas) entrada.checked = marcar
  cambiarMinijuegos()
})

// Las flechas se mueven por la rejilla como se ve; por los lados se pasa de grupo y por arriba a las pestañas.
function navegarFichas(tecla, activo) {
  const pestanas = [...el('pestanas-minijuegos').children]
  const abierta = pestanas.findIndex(({ dataset }) => dataset.grupo === grupoAbierto)
  const fichas = () => [...deGrupo(grupoAbierto, 'input')]
  if (pestanas.includes(activo)) {
    if (tecla === 'ArrowDown') return fichas()[0]
    const otra = pestanas[pestanas.indexOf(activo) + ({ ArrowLeft: -1, ArrowRight: 1 }[tecla] ?? NaN)]
    if (otra) abrirGrupo(otra.dataset.grupo)
    return otra
  }
  const indice = fichas().indexOf(activo)
  if (indice < 0) return undefined
  const destino = moverEnRejilla(indice, fichas().length, columnasFichas(), tecla)
  if (destino.indice !== undefined) return fichas()[destino.indice]
  if (destino.vertical) return destino.salir < 0 ? pestanas[abierta] : el('preparar-empezar')
  const vecina = pestanas[abierta + destino.salir]
  if (!vecina) return undefined
  abrirGrupo(vecina.dataset.grupo)
  return destino.salir > 0 ? fichas()[0] : fichas().at(-1)
}

function seleccionadas(lista) {
  return [...lista.querySelectorAll('input:checked')].map(entrada => entrada.value)
}

const dificultadesCpu = [['facil', 'Fácil'], ['normal', 'Normal'], ['dificil', 'Difícil']]
const editorCpu = crearEditorCpu()

function cambiarParticipantes() {
  const perfiles = seleccionadas(el('participantes'))
  enviarAccion(ACCION.ELEGIR_JUGADORES, { perfiles })
}

function cambiarCpu(cambioCpu) {
  // El servidor aplica el cambio sobre su lista actual, no sobre la instantánea de la tele.
  enviarAccion(ACCION.ELEGIR_JUGADORES, { perfiles: [], cambioCpu })
}

function crearEditorCpu() {
  const panel = nodo('div')
  panel.id = 'cpu-preparacion'
  panel.hidden = true
  const filas = nodo('div', 'dificultades-cpu')
  const acciones = nodo('div', 'acciones-escena')
  function botonCpu(id, texto, etiqueta, accion) {
    const boton = nodo('button', 'boton-escena', texto)
    boton.id = id
    boton.type = 'button'
    boton.setAttribute('aria-label', etiqueta)
    boton.addEventListener('click', accion)
    acciones.append(boton)
    return boton
  }
  const anadir = botonCpu('anadir-cpu', '+ CPU', 'Añadir CPU', () => {
    cambiarCpu({ tipo: 'anadir' })
  })
  const quitar = botonCpu('quitar-cpu', '− CPU', 'Quitar CPU', () => {
    cambiarCpu({ tipo: 'quitar' })
  })
  panel.append(filas, acciones)
  el('participantes').after(panel)

  return (cpu, admiteCpu, cantidad) => {
    panel.hidden = !admiteCpu && !cpu.length
    anadir.disabled = !admiteCpu || !cantidad ||
      (['bingo', 'parchis'].includes(estado.app.id) && cpu.length >= 3) || cantidad + cpu.length >= 5
    quitar.disabled = !cpu.length
    while (filas.children.length > cpu.length) filas.lastElementChild.remove()
    cpu.forEach(({ dificultad }, indice) => {
      let selector = filas.children[indice]?.querySelector('select')
      if (!selector) {
        selector = nodo('select')
        selector.setAttribute('aria-label', 'Dificultad de CPU ' + (indice + 1))
        selector.append(...dificultadesCpu.map(([valor, texto]) => new Option(texto, valor)))
        selector.addEventListener('change', () => cambiarCpu({ tipo: 'dificultad', indice, dificultad: selector.value }))
        const fila = nodo('label', '', '🤖 ' + (indice + 1) + ' ')
        fila.append(selector)
        filas.append(fila)
      }
      selector.disabled = !admiteCpu
      selector.value = dificultad
    })
  }
}

function navegarPreparacion(evento) {
  const activo = document.activeElement
  if (/^[1-9]$/.test(evento.key) && Number(evento.key) <= VECES_MAXIMO && el('lista-minijuegos').contains(activo)) {
    evento.preventDefault()
    ponerVeces(activo.value, Number(evento.key))
    return true
  }
  const flecha = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[evento.key]
  if (flecha && !(activo.matches('select') && ['ArrowDown', 'ArrowUp'].includes(evento.key))) {
    const controles = [...vistas[FASE.PREPARAR].querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), summary')]
      .filter(control => control.getClientRects().length && control.tabIndex >= 0)
    if (!controles.length) return false
    const ficha = navegarFichas(evento.key, activo)
    if (ficha) {
      evento.preventDefault()
      ficha.focus()
      return true
    }
    const indice = controles.indexOf(activo)
    const siguiente = indice < 0 ? (flecha > 0 ? 0 : controles.length - 1) : (indice + flecha + controles.length) % controles.length
    evento.preventDefault()
    controles[siguiente].focus()
    return true
  }
  if (evento.key === 'Enter' && activo.matches('input[type="checkbox"]') && vistas[FASE.PREPARAR].contains(activo)) {
    evento.preventDefault()
    activo.click()
    return true
  }
  return false
}

function cambiarMinijuegos() {
  const modo = el('modo-app').value
  const juegos = seleccionadas(el('lista-minijuegos'))
  if (modo === 'manual' && !juegos.length && estado.opciones.modo !== 'manual' && minijuegos?.length) {
    const primera = el('lista-minijuegos').querySelector('input')
    if (primera) juegos.push(primera.value)
  }
  enviarAccion(ACCION.OPCIONES_APP, { modo, juegos })
}

function pintarPerfilesOcupados(jugadores, ocupados) {
  const gestion = el('gestionar-perfiles')
  const lista = el('perfiles-ocupados')
  const perfiles = jugadores.filter(({ id }) => ocupados.includes(id))
  gestion.hidden = !perfiles.length
  const clave = JSON.stringify(perfiles.map(({ id, nombre }) => [id, nombre]))
  if (lista.dataset.clave === clave) return
  lista.dataset.clave = clave
  lista.replaceChildren(...perfiles.map(({ id, nombre }) => botonLiberar(id, nombre, 'Liberar a ' + nombre)))
}

const actualizarParchis = opcionesParchis(el('opciones-parchis'), datos => enviarAccion(ACCION.OPCIONES_APP, datos))

function pintarPreparacion() {
  const { app, opciones, jugadores, participantes, cpu = [], admiteCpu, errorPreparacion, perfilesOcupados = [] } = estado
  el('titulo-preparar').textContent = 'Prepara ' + app.nombre
  const conectados = jugadores.filter(({ conectado, cpu }) => conectado && !cpu)
  const lista = el('participantes')
  pintarCasillas(lista, conectados, participantes, cambiarParticipantes)
  const cantidad = seleccionadas(lista).length
  for (const casilla of lista.querySelectorAll('input')) {
    casilla.disabled = casilla.checked ? cantidad === 1 : cantidad + cpu.length >= 5
  }
  editorCpu(cpu, admiteCpu, cantidad)
  const esBuzzi = app.id === 'buzzi'
  el('opcion-equipos').hidden = !esBuzzi
  el('opcion-bomba').hidden = !esBuzzi
  el('usar-bomba').checked = Boolean(opciones.bomba)
  el('por-equipos').checked = Boolean(opciones.porEquipos)
  el('por-equipos').disabled = !opciones.porEquipos && cantidad + cpu.length < 2
  el('opciones-bingo').hidden = app.id !== 'bingo'
  el('opciones-parchis').hidden = app.id !== 'parchis'
  if (app.id === 'parchis') actualizarParchis(opciones)
  el('opciones-carriles').hidden = app.id !== 'carriles'
  el('opciones-quien').hidden = app.id !== 'quien-es-quien'
  if (app.id === 'quien-es-quien' && estado.familia) {
    const { caras, minimo, conRasgos } = estado.familia
    const faltan = caras < minimo
    el('coleccion-quien').value = opciones.coleccion
    // Sin bastantes fotos la opción se ve, pero no se puede elegir, y se dice cuántas faltan.
    el('coleccion-quien').querySelector('[value="familia"]').disabled = faltan
    el('aviso-familia').textContent = faltan
      ? `Faltan fotos de familia: hay ${caras} y hacen falta ${minimo}. Súbelas en el móvil del anfitrión, en «📷 Fotos de familia».`
      : conRasgos ? `${caras} fotos listas. También se puede jugar contra la CPU.`
        : `${caras} fotos listas. Para jugar contra la CPU, pon los rasgos a todas las fotos.`
  }
  if (app.id === 'carriles') el('modo-carrera').value = opciones.modoCarrera
  if (app.id === 'bingo') {
    el('bolas-bingo').value = opciones.bolas
    el('partidas-bingo').value = opciones.partidas
  }
  el('opciones-app').hidden = !esBuzzi
  if (esBuzzi) {
    el('modo-app').value = opciones.modo
    el('modo-app').querySelector('[value="manual"]').disabled = !minijuegos?.length
    el('seleccion-minijuegos').hidden = opciones.modo !== 'manual'
    const disponibles = (minijuegos ?? []).filter(meta =>
      (!opciones.porEquipos || meta.admite_equipos) && cantidad >= (meta.humanos_min ?? 1) &&
      (meta.id === 'semaforo' || meta.jugadores_min <= cantidad + cpu.length) &&
      meta.jugadores_max >= cantidad + cpu.length && (!cpu.length || meta.admite_cpu))
    pintarFichas(disponibles, opciones.juegos ?? [])
  }
  pintarPerfilesOcupados(jugadores, perfilesOcupados)
  el('error-preparacion').textContent = errorPreparacion ?? ''
  el('preparar-empezar').disabled = !cantidad ||
    (opciones.porEquipos && cantidad + cpu.length < 2) ||
    (esBuzzi && opciones.modo === 'manual' && !seleccionadas(el('lista-minijuegos')).length)
}

async function cargarMinijuegos() {
  if (minijuegos || cargandoMinijuegos) return
  cargandoMinijuegos = true
  const aviso = el('aviso-minijuegos')
  aviso.textContent = 'Cargando minijuegos…'
  try {
    const respuesta = await fetch('/api/minijuegos')
    if (!respuesta.ok) throw new Error('Catálogo no disponible')
    minijuegos = await respuesta.json()
    aviso.textContent = ''
  } catch {
    aviso.textContent = 'No se pudo cargar la lista de minijuegos. Elige «Partida rápida».'
  } finally {
    cargandoMinijuegos = false
    if (estado?.fase === FASE.PREPARAR) pintarPreparacion()
  }
}

function pintarAvatar(avatar, jugador, emoji) {
  const coincide = typeof jugador?.foto === 'string' &&
    jugador.foto.match(/^\/fotos\/([a-z0-9][a-z0-9_-]{0,63})\.jpg\?v=\d+$/)
  const foto = coincide && coincide[1] === jugador.id ? jugador.foto : null
  const anterior = avatares.get(avatar)
  const color = jugador?.color
  if (anterior?.foto === foto && anterior.color === color && avatar.textContent === emoji) return
  if (!foto && !anterior && avatar.textContent === emoji) return

  const vigente = { foto, color }
  avatares.set(avatar, vigente)
  avatar.textContent = emoji
  if (!foto) return

  let retrato = retratos.get(jugador.id)
  if (retrato?.foto !== foto || retrato.color !== color) {
    retrato = { foto, color, imagen: crearCaricatura(foto, color).catch(() => null) }
    retratos.set(jugador.id, retrato)
  }
  retrato.imagen.then(src => {
    if (!src || !avatar.isConnected || avatares.get(avatar) !== vigente) return
    const imagen = nodo('img', 'avatar-foto')
    imagen.alt = ''
    imagen.src = src
    // Semáforo reutiliza textContent del atril para nombrar al jugador.
    const texto = nodo('span', '', emoji)
    texto.hidden = true
    avatar.replaceChildren(texto, imagen)
  })
}

function pintarFotosMarcadores() {
  for (const avatar of document.querySelectorAll('#clasificacion .avatar, #clasificacion-final .avatar')) {
    const jugador = estado.jugadores.find(({ id }) => id === avatar.dataset.jugadorId)
    pintarAvatar(avatar, jugador, jugador?.avatar ?? avatar.textContent)
  }
}

function pintarClasificacion(lista, final) {
  pintarMarcador(lista, estado.marcador, estado.jugadores, final, estado.carreraSinVictoria)
  if (!final && estado.app?.id === 'buzzi') animarPuntosMarcador(lista, estado.marcador)
  const avataresMarcador = lista.querySelectorAll('.avatar')
  estado.marcador.forEach(({ jugadorId }, indice) => {
    avataresMarcador[indice].dataset.jugadorId = jugadorId
  })
}

function pintarAtriles() {
  // Solo se conservan las versiones actuales de los perfiles de la sala.
  for (const [id, retrato] of retratos) {
    if (!estado.jugadores.some(jugador => jugador.id === id && jugador.foto === retrato.foto &&
        jugador.color === retrato.color)) retratos.delete(id)
  }
  for (const [id, atril] of atriles) {
    if (estado.jugadores.some((jugador) => jugador.id === id)) continue
    animar(atril)
    atril.remove()
    atriles.delete(id)
  }
  const escena = escenaActual()
  const enExplicacion = escena === FASE.EXPLICACION
  const listos = enExplicacion ? entendidos() : []
  // El foco y la corona van al que más puntos tiene (a todos si empatan); con 0 nadie lidera.
  const maximo = Math.max(0, ...estado.jugadores.map((jugador) => jugador.puntos))
  for (const jugador of estado.jugadores) {
    const { id, avatar, nombre, puntos, color, conectado, espectador } = jugador
    let atril = atriles.get(id)
    if (!atril) {
      atril = nodo('li', 'atril')
      atriles.set(id, atril)
      el('jugadores').append(atril)
      if (estado.fase === FASE.SALA) animar(atril, 'saltar', duracionAtril.saltar)
    }
    // Un juego puede pedir otro color de atril mientras se juega (Parchís: el de las fichas).
    const colorJuego = estado.fase === FASE.JUGANDO ? estado.juego?.estado?.coloresAtril?.[id] : undefined
    atril.style.setProperty('--color-jugador', typeof colorJuego === 'string' ? colorJuego : color)
    const anfitrion = id === estado.anfitrionId ? ' · Anfitrión' : ''
    const fuera = conectado ? '' : ' · Sin conexión'
    const texto = `${avatar} ${nombre} · ${puntos} pts${anfitrion}${fuera}`
    const marco = atril.querySelector('.avatar') ?? nodo('span', 'avatar')
    if (atril.textContent !== texto) atril.replaceChildren(
      marco,
      nodo('strong', 'nombre', nombre),
      nodo('span', 'separador-atril', ' · '),
      nodo('strong', 'puntos', puntos + ' pts'),
      nodo('span', 'separador-atril', anfitrion + fuera),
    )
    pintarAvatar(marco, jugador, avatar + ' ')
    atril.dataset.conectado = conectado
    atril.dataset.lider = puntos > 0 && puntos === maximo
    atril.dataset.listo = conectado && !espectador && listos.includes(id)
    atril.dataset.espectador = Boolean(espectador)
    const estadoAtril = espectador ? ' · Espectador' : atril.dataset.listo === 'true' ? ' · Entendido' : ''
    atril.setAttribute('aria-label', texto + estadoAtril)
  }
  const conPlato = plato3d && estado.app?.id === 'buzzi'
  el('zona-atriles').hidden = ![FASE.SALA, FASE.MENU, FASE.EXPLICACION, FASE.JUGANDO,
    ...(conPlato ? [FASE.CORTINILLA, FASE.MARCADOR] : [])].includes(escena)
  if (enExplicacion) pintarEntendidos()
}

// El plató en 3D es el escenario de KabiBuzzi. Los demás juegos tienen el suyo.
let plato3d
try {
  plato3d = crearPlato3d(el('plato-3d'))
} catch {
  // Sin WebGL 2 se queda el plató plano: los atriles con el avatar.
}
const ESCENAS_PLATO = [FASE.CORTINILLA, FASE.EXPLICACION, FASE.JUGANDO, FASE.MARCADOR, FASE.PODIO]

function pintarPlato3d() {
  if (!plato3d) return
  const escena = escenaActual()
  const visible = estado.app?.id === 'buzzi' && ESCENAS_PLATO.includes(escena)
  plato.dataset.escenario = visible ? '3d' : ''
  if (visible) {
    const participan = estado.jugadores.filter(({ id }) => estado.participantes.includes(id) || atriles.get(id)?.dataset.espectador === 'false')
    // Un juego puede decir en su estado quién tiene el turno (`titularId`) y quién está eliminado (`vivo: false`).
    const { titularId, jugadores: enJuego } = (escena === FASE.JUGANDO && estado.juego?.estado) || {}
    const eliminados = new Set(Array.isArray(enJuego) ? enJuego.filter(j => j?.vivo === false).map(j => j.id) : [])
    plato3d.actualizar(participan.map(({ id, color, puntos, cpu, conectado }) => {
      const atril = atriles.get(id)
      atril.dataset.turno = id === titularId
      atril.dataset.eliminado = eliminados.has(id)
      return { id, color, puntos, cpu, presente: conectado, eliminado: eliminados.has(id), placa: atril,
        listo: atril.dataset.listo === 'true', lider: atril.dataset.lider === 'true' }
    }), escena === FASE.JUGANDO)
  }
  plato3d.mostrar(visible)
}

const entendidos = () => estado.juego?.entendidos ?? estado.entendidos ?? []

function pintarEntendidos() {
  const conectados = estado.jugadores.filter(({ id, conectado, espectador }) =>
    conectado && !espectador && estado.participantes.includes(id))
  const listos = conectados.filter(({ id }) => entendidos().includes(id)).length
  // Con todos listos y el presentador a media frase, se dice por qué no ha empezado aún.
  el('entendidos').textContent = narrando && conectados.length && listos === conectados.length
    ? 'Todos listos: el presentador termina y empezamos' : `${listos} de ${conectados.length} listos`
}

const efectos = crearEfectos({ salida: () => !silencio && audio?.state === 'running' ? ganancia : null })

const juegoActual = () => estado?.juego?.id ?? estado?.app?.id

function sonido(nombre) {
  efectos.tocar(efectoEn(juegoActual(), nombre))
}

function ocultarMensajePresentador() {
  clearTimeout(temporizadorMensaje)
  mensajePresentador.hidden = true
  delete mensajePresentador.dataset.animacion
  personaje.callar()
  if (micro.dataset.efecto === 'hablar' && escenaActual() !== FASE.EXPLICACION) animar(micro)
}

const personaje = crearPersonaje(micro, { sonando: () => Boolean(sintesis?.speaking) })
const CARA_DE = { celebrar: 'contento', burlarse: 'guasa' }

function presentador(animacion, texto, cara = CARA_DE[animacion] ?? 'normal') {
  // La cara dura lo que el globo; sin globo, lo justo para verla.
  personaje.poner(cara, texto ? duracionGlobo(texto) : 2500)
  if (typeof texto === 'string') {
    if (!texto) return ocultarMensajePresentador()
    clearTimeout(temporizadorMensaje)
    mensajePresentador.textContent = texto
    mensajePresentador.dataset.animacion = animacion ?? 'hablar'
    mensajePresentador.hidden = false
    temporizadorMensaje = setTimeout(ocultarMensajePresentador, duracionGlobo(texto))
    personaje.decir(texto)
  }
  if (animacion === 'hablar' || (!animacion && texto)) animar(micro, 'hablar')
  else if (['entrar', 'celebrar', 'burlarse'].includes(animacion)) {
    animar(micro, animacion, 680, () => {
      if (!mensajePresentador.hidden || escenaActual() === FASE.EXPLICACION) animar(micro, 'hablar')
    })
  }
}

function celebrar() {
  clearTimeout(temporizadorConfeti)
  confeti.hidden = false
  confeti.replaceChildren(...Array.from({ length: 30 }, (_, i) => {
    const papel = nodo('i')
    papel.style.setProperty('--x', Math.random() * 100 + '%')
    papel.style.setProperty('--deriva', (Math.random() * 24 - 12) + 'vw')
    papel.style.setProperty('--demora', Math.random() * 0.45 + 's')
    papel.style.setProperty('--papel', ['var(--azul)', 'var(--naranja)', 'var(--verde)', 'var(--amarillo)', 'var(--rojo)'][i % 5])
    return papel
  }))
  temporizadorConfeti = setTimeout(() => { confeti.hidden = true; confeti.replaceChildren() }, 2450)
}

function montarJuego(juego, esDemo) {
  const contenedor = document.createElement('div')
  const esApp = estado.app.id !== 'buzzi'
  contenedor.className = (esApp ? 'app-' : 'juego-') + juego.id
  el(esDemo ? 'demo-juego' : 'minijuego').replaceChildren(contenedor)

  const ruta = esApp ? '/apps/' + encodeURIComponent(estado.app.id) : '/apps/buzzi/minijuegos/' + encodeURIComponent(juego.id)
  const css = document.createElement('link')
  css.rel = 'stylesheet'
  css.href = ruta + '/host.css'
  // Sin sus estilos el juego mide cualquier cosa: el tamaño bueno se decide cuando llegan.
  css.onload = reajustarDesdeCero
  document.head.append(css)
  const vista = { css, contenedor, temporizadores: new Map(), eventos: [] }
  vistaJuego = vista
  const api = {
    // Una demo debe poder usar los efectos de la tele sin dirigir la partida.
    enviarAccion: (accion, datos) => {
      if (!esDemo && vista === vistaJuego) enviarAccion(accion, datos)
    },
    sonido,
    salidaAudio: () => vistaJuego === vista && !silencio && audio?.state === 'running' ? ganancia : null,
    presentador,
    cuentaAtras(elemento, segundos) {
      vista.temporizadores.get(elemento)?.()
      const terminar = () => {
        vista.temporizadores.get(elemento)?.()
        vista.temporizadores.delete(elemento)
      }
      const cancelar = iniciarCuentaAtras(elemento, segundos, () => sonido('tic'), terminar)
      if (segundos > 0 && Number.isFinite(segundos)) vista.temporizadores.set(elemento, cancelar)
    },
    atriles,
  }
  import(ruta + '/host.js').then((modulo) => {
    // La fase pudo cambiar mientras llegaba el módulo.
    if (vista !== vistaJuego) return
    if (esDemo) vista.modulo = modulo.demo?.(contenedor, api)
    else {
      vista.modulo = modulo.montar(contenedor, api)
      vista.modulo?.actualizar?.(estado.juego.estado)
      // Los efectos del inicio pueden llegar antes de que se cargue el módulo.
      const eventos = vista.eventos
      vista.eventos = null
      for (const [tipo, datos] of eventos) vista.modulo?.evento?.(tipo, datos)
    }
  }).catch((error) => {
    if (vista !== vistaJuego || esDemo) return
    contenedor.textContent = 'La partida está en marcha. Usa el mando para jugar.'
    console.warn('No se pudo mostrar el minijuego:', error)
  }).finally(() => { vista.eventos = null })
}

function limpiarVista() {
  voz?.vaciar()
  if (vistaJuego) {
    const anterior = vistaJuego
    vistaJuego = null
    try {
      anterior.modulo?.desmontar?.()
    } catch (error) {
      console.warn('No se pudo desmontar el minijuego:', error)
    }
    for (const cancelar of anterior.temporizadores.values()) cancelar()
    anterior.css.remove()
    anterior.contenedor.remove()
  }
  animar(micro)
  clearTimeout(temporizadorConfeti)
  confeti.hidden = true
  confeti.replaceChildren()
}

const musica = crearMusica({
  salida: () => !silencio && audio?.state === 'running' ? ganancia : null,
  hablando: () => Boolean(sintesis?.speaking),
})

function ponerMusica() {
  if (!conMusica || !estado) return musica.poner(null)
  const jugando = escenaActual() === FASE.JUGANDO
  // Cada juego tiene su versión del tema; en menús, marcador y podio suena siempre el original.
  musica.poner(temaPara(escenaActual(), estado.app?.id, estado.fase === FASE.JUGANDO ? estado.juego : null), jugando ? juegoActual() : null)
}

function cambiarVista(juego) {
  limpiarVista()
  const escena = escenaActual()
  if ([FASE.SALA, FASE.MENU, FASE.PREPARAR].includes(escena)) ocultarMensajePresentador()
  else if (!mensajePresentador.hidden) animar(micro, 'hablar')
  reiniciarAjuste()
  for (const [fase, seccion] of Object.entries(vistas)) seccion.hidden = fase !== escena
  plato.dataset.fase = escena
  // En el menú y al preparar solo informa: allí se elige con los botones de la pantalla.
  el('ayuda-teclado').disabled = [FASE.MENU, FASE.PREPARAR].includes(escena)
  el('ayuda-teclado').textContent = [FASE.MENU, FASE.PREPARAR].includes(escena)
    ? escena === FASE.PREPARAR && estado.app?.id === 'buzzi'
      ? 'Flechas e Intro para elegir. Del 1 al 9: partidas.' : 'Elige con el ratón o con las flechas e Intro.'
    : 'Avanzar (barra espaciadora)'
  ponerMusica()
  const titulo = juego?.meta.nombre
  switch (escena) {
    case FASE.SALA:
      presentador('entrar')
      break
    case FASE.MENU:
      presentador('entrar')
      break
    case FASE.PREPARAR:
      presentador('entrar')
      if (estado.app?.id === 'buzzi') cargarMinijuegos()
      break
    case FASE.CORTINILLA:
      presentador('entrar')
      el('icono-cortinilla').hidden = juego.sorteo
      el('ruleta-equipos').hidden = !juego.sorteo
      if (juego.sorteo) pintarEquipos(el('ruleta-equipos'), juego.equipos, estado.jugadores, true)
      el('icono-cortinilla').textContent = juego.meta.icono ?? ''
      el('titulo-cortinilla').textContent = juego.sorteo ? 'Ruleta de equipos' : titulo
      el('numero-ronda').textContent = `Ronda ${juego.numero} de ${juego.total}${juego.repeticion ? ` · Partida ${juego.repeticion.vez} de ${juego.repeticion.de}` : ''}${juego.rondaFinal ? ' · Final: puntos dobles' : ''}`
      break
    case FASE.EXPLICACION: {
      const minijuego = estado.fase === FASE.JUGANDO ? juego : null
      const meta = minijuego?.meta ?? estado.app
      if (!meta) break
      el('titulo-explicacion').textContent = meta.nombre
      // La cabecera ya dice el nombre de la app: repetirlo debajo solo quita sitio.
      el('titulo-explicacion').hidden = !minijuego
      const { explicacion, explicacion_corta } = meta
      const yaJugado = minijuego ? minijuego.yaJugado : estado.yaJugado
      const frases = yaJugado ? [explicacion_corta ?? explicacion?.[0]].filter(Boolean) : explicacion ?? []
      el('bocadillo').replaceChildren(...frases.map((frase) => {
        const parrafo = document.createElement('p')
        parrafo.textContent = frase
        return parrafo
      }))
      const demo = minijuego ?? (estado.app.id !== 'buzzi' ? estado.app : null)
      el('demo-juego').hidden = !demo || yaJugado
      presentador('hablar')
      narrar(meta.nombre, frases)
      personaje.decir(frases.join(' '))
      if (demo && !yaJugado) montarJuego(demo, true)
      break
    }
    case FASE.JUGANDO:
      el('titulo-partida').textContent = (titulo ?? estado.app?.nombre ?? '') + (juego?.prueba ? ' · Ronda de prueba' : '')
      if (juego) montarJuego(juego, false)
      break
    case FASE.MARCADOR:
      presentador('entrar')
      el('marcador-equipos').hidden = !juego?.equipos?.length
      el('clasificacion').hidden = !el('marcador-equipos').hidden
      el('titulo-marcador').textContent = juego?.cooperativo ? 'Marcador en pareja'
        : juego?.equipos?.length ? 'Marcador por equipos' : 'Marcador'
      if (juego?.equipos?.length) pintarEquipos(el('marcador-equipos'), juego.equipos, estado.jugadores, false)
      else pintarClasificacion(el('clasificacion'), false)
      break
    case FASE.PODIO:
      el('titulo-podio').textContent = estado.carreraSinVictoria ? 'Sin victoria · Tickets' : 'Podio'
      el('podio-volver').hidden = estado.fase !== FASE.RESULTADOS
      pintarClasificacion(el('clasificacion-final'), true)
      if (estado.carreraSinVictoria) {
        presentador('entrar')
        break
      }
      presentador('celebrar')
      personaje.poner('contento')
      celebrar()
      sonido('fanfarria')
      break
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
  el('version-juego').textContent = version
  el('conexion').textContent = 'Preparando la sala…'
  const sala = localStorage.getItem(claveSala) || undefined
  const tokenTele = localStorage.getItem(claveTokenTele) || undefined
  socket.emit(EV.HOST_CREAR_SALA, { sala, tokenTele }, (respuesta) => {
    if (!respuesta?.ok) {
      el('conexion').textContent = 'No se pudo abrir la sala. Recarga la tele con la tecla F5.'
      return
    }
    localStorage.setItem(claveSala, respuesta.sala)
    localStorage.setItem(claveTokenTele, respuesta.tokenTele)
  })
})
socket.on('disconnect', (motivo) => {
  estado = null
  claveVista = null
  actualizacionLista = false
  mejorando = false
  pintarAvisoActualizacion()
  limpiarVista()
  ocultarMensajePresentador()
  el('conexion').textContent = motivo === 'io server disconnect'
    ? 'La tele está abierta en otra pestaña. Usa aquella o recarga esta con F5.'
    : 'La tele ha perdido el juego. Volviendo a entrar… Si no vuelve, avisa a un adulto.'
})
socket.on('connect_error', () => {
  el('conexion').textContent = 'La tele no encuentra el juego. Probando otra vez… Si no vuelve, avisa a un adulto.'
})

socket.on(EV.HOST_ACTUALIZACION_LISTA, () => {
  actualizacionLista = true
  pintarAvisoActualizacion()
})
socket.on(EV.HOST_MEJORANDO, ({ activo }) => {
  mejorando = activo
  pintarAvisoActualizacion()
})

socket.on(EV.HOST_ESTADO, (nuevoEstado) => {
  const desplazarMenu = estado?.fase !== FASE.MENU || estado.seleccion !== nuevoEstado.seleccion || estado.sala !== nuevoEstado.sala
  estado = nuevoEstado
  el('conexion').textContent = ''
  // La cabecera dice a qué se está jugando (Bingo, Parchís, KabiBuzzi…); sin juego elegido, la plataforma.
  const enCurso = estado.app?.nombre
  document.title = enCurso ? `${enCurso} — ${estado.plataforma}` : estado.plataforma
  const { fase, juego } = estado
  // Jugando, el título del minijuego sube a la cabecera: un solo título en pantalla y más sitio para el juego.
  const minijuego = escenaActual() === FASE.JUGANDO && juego?.meta?.nombre
  const titulo = (minijuego || enCurso || estado.plataforma) + (minijuego && juego.prueba ? ' · Ronda de prueba' : '')
  el('nombre-plataforma').textContent = !enCurso ? '\u00a0' : titulo === enCurso ? estado.plataforma : enCurso
  el('nombre-juego').textContent = titulo
  // Bingo en pausa, ya cantado o con el bombo retenido para un comentario (`respiro`): la bola no viene
  // cuando se anunció y los comentarios no tienen que hacerle hueco.
  if (estado.app?.id === 'bingo' && (juego?.estado?.pausa || juego?.estado?.ganador || juego?.estado?.respiro)) voz?.sinPlazo()
  pintarAtriles()
  const clave = JSON.stringify([estado.sala, fase, estado.faseJuego, estado.app?.id, juego?.id, juego?.numero, juego?.prueba, juego?.yaJugado])
  if (clave !== claveVista) {
    claveVista = clave
    cambiarVista(juego)
  }
  pintarPlato3d()
  pintarFotosMarcadores()
  pintarPanelJugadores()
  if (fase === FASE.SALA) pintarSala(estado)
  if (fase === FASE.MENU) pintarMenu(desplazarMenu)
  if (fase === FASE.PREPARAR && estado.app) {
    pintarPreparacion()
    const textoPlan = textoPlanBuzzi(estado.planBuzzi, estado.opciones.modo === 'rapida')
    // «Modo Normal.» no dice nada: solo se avisa de lo que se sale de lo normal.
    avisoPlanBuzzi.hidden = !textoPlan || textoPlan === 'Modo Normal.'
    if (avisoPlanBuzzi.textContent !== textoPlan) avisoPlanBuzzi.textContent = textoPlan
  }
  if (escenaActual() === FASE.JUGANDO && juego) {
    vistaJuego?.modulo?.actualizar?.(juego.estado)
    // Solo se compara dentro del mismo juego: al entrar no hay nada que haya cambiado.
    if (claveSonora === clave) efectosDelCambio(juegoActual(), estadoSonoro, juego.estado).forEach(nombre => efectos.tocar(nombre))
    claveSonora = clave
    estadoSonoro = juego.estado
    musica.correr(hayPrisa(juego.estado, juegoActual()))
  }
  // Cada fase del juego (preguntar, votar, resolver…) enseña cosas distintas: vuelve a crecer desde el máximo.
  const claveFase = [clave, juego?.estado?.fase, juego?.estado?.etapa, juego?.estado?.ronda].join('|')
  if (claveFase !== faseMedida) {
    faseMedida = claveFase
    reiniciarAjuste()
  }
  // Se recalcula desde 1 con cada estado: un desborde pasajero no deja el juego encogido para siempre.
  reajustarEscena()
  // Segunda medida con la escena ya asentada (fuentes, imágenes y primer pintado del juego).
  clearTimeout(repasoAjuste)
  repasoAjuste = setTimeout(reajustarEscena, 400)
})
// El plató solo cambia de alto cuando algo desborda (mide 100vh como mínimo) o cambia la ventana.
new ResizeObserver(ajustarEscena).observe(plato)
// Con la fuente de reserva las líneas son más largas: al llegar la buena se vuelve a medir desde 1.
document.fonts?.ready.then(reajustarDesdeCero)
window.addEventListener('resize', reajustarDesdeCero)

socket.on(EV.HOST_EVENTO, ({ tipo, datos }) => {
  switch (tipo) {
    case EV.DIBUJO_TRAZOS:
      if (escenaActual() === FASE.JUGANDO && datos?.ronda === estado.ronda) {
        vistaJuego?.modulo?.evento?.(tipo, datos)
      }
      break
    case 'sonido':
      sonido(datos?.nombre)
      break
    // Reacciones de quien espera (bloque aislado en reacciones.js): no tocan la escena ni el sonido.
    case EV.REACCION:
      pintarReaccion(datos, estado?.jugadores?.find(jugador => jugador.id === datos?.jugadorId), atriles.get(datos?.jugadorId))
      break
    case EV.PRESENTADOR:
      if (estado?.app?.id === 'bingo' && escenaActual() === FASE.JUGANDO) {
        if (datos?.voz) {
          ocultarMensajePresentador()
          voz?.anunciar(datos.voz, { siguienteEn: datos.siguiente, breve: '¡El ' + datos.numero + '!' })
          vistaJuego?.modulo?.evento?.(tipo, datos)
        } else if (datos?.texto) {
          // En el bingo los comentarios también se oyen; la cola no deja que pisen el canto de una bola.
          // En las demás apps solo se leen: hay minijuegos con clips de voz y sonidos que no deben taparse.
          voz?.comentar(datos.texto)
        }
      }
      presentador(datos?.animacion, datos?.texto, datos?.cara)
      break
    case 'confeti':
      celebrar()
      break
    case 'atril': {
      const atril = atriles.get(datos?.jugadorId)
      if (atril && Object.hasOwn(duracionAtril, datos.efecto)) animar(atril, datos.efecto, duracionAtril[datos.efecto])
      if (atril) plato3d?.reaccionar(datos.jugadorId, datos.efecto === 'apagar' ? 'fallar' : 'celebrar')
      break
    }
    case ACCION.REPETIR_EXPLICACION:
      if (escenaActual() === FASE.EXPLICACION) cambiarVista(estado.juego)
      break
    case EV.PARCHIS_DADO:
    case EV.PARCHIS_MOVIMIENTO:
      if (tipo === EV.PARCHIS_DADO) efectos.tocar('dado')
      // Un golpecito por casilla, al paso de la ficha (80 ms).
      else datos?.pasos?.slice(0, 24).forEach((_, i) => efectos.tocar('paso', i * .08))
      // Sigue en el caso de abajo: la vista también anima el dado y la ficha.
    default:
      if (escenaActual() !== FASE.JUGANDO || !vistaJuego) break
      if (vistaJuego.eventos) vistaJuego.eventos.push([tipo, datos])
      else vistaJuego.modulo?.evento?.(tipo, datos)
  }
})

ipSala.addEventListener('change', () => {
  if (!socket.connected || !estado) return
  socket.emit(EV.HOST_ELEGIR_IP, { ip: ipSala.value }, ({ ok }) => {
    if (!ok && estado?.fase === FASE.SALA) pintarSala(estado)
  })
})

function confirmarVuelta() {
  if (estado && window.confirm('¿Volver al menú?')) enviarAccion(ACCION.VOLVER_MENU)
}

function avanzar() {
  enviarAccion(estado?.fase === FASE.EXPLICACION ? ACCION.SALTAR : ACCION.SIGUIENTE)
}

el('ayuda-teclado').addEventListener('click', evento => {
  evento.currentTarget.blur()
  avanzar()
})
el('abrir-menu').addEventListener('click', () => enviarAccion(ACCION.EMPEZAR))
el('menu-anterior').addEventListener('click', () => enviarAccion(ACCION.MENU_MOVER, { dx: -1, dy: 0 }))
el('menu-elegir').addEventListener('click', () => enviarAccion(ACCION.MENU_OK))
el('menu-siguiente').addEventListener('click', () => enviarAccion(ACCION.MENU_MOVER, { dx: 1, dy: 0 }))
el('modo-app').addEventListener('change', cambiarMinijuegos)
el('por-equipos').addEventListener('change', evento => {
  enviarAccion(ACCION.OPCIONES_APP, { porEquipos: evento.target.checked })
})
el('modo-carrera').addEventListener('change', evento => {
  enviarAccion(ACCION.OPCIONES_APP, { modoCarrera: evento.target.value })
})
el('coleccion-quien').addEventListener('change', evento => {
  enviarAccion(ACCION.OPCIONES_APP, { coleccion: evento.target.value })
})
el('usar-bomba').addEventListener('change', evento => {
  enviarAccion(ACCION.OPCIONES_APP, { bomba: evento.target.checked })
})
el('bolas-bingo').addEventListener('change', evento => {
  enviarAccion(ACCION.OPCIONES_APP, { bolas: Number(evento.target.value) })
})
el('partidas-bingo').addEventListener('change', evento => {
  enviarAccion(ACCION.OPCIONES_APP, { partidas: Number(evento.target.value) })
})
el('preparar-volver').addEventListener('click', confirmarVuelta)
el('preparar-empezar').addEventListener('click', () => enviarAccion(ACCION.MENU_OK))
el('podio-volver').addEventListener('click', () => enviarAccion(ACCION.SIGUIENTE))

const pantallaCompleta = el('pantalla-completa')
pantallaCompleta.hidden = !document.fullscreenEnabled
pantallaCompleta.addEventListener('click', async () => {
  pantallaCompleta.blur()
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    el('conexion').textContent = 'No se pudo poner la pantalla completa. Prueba con la tecla F11.'
  }
})
document.addEventListener('fullscreenchange', () => {
  pantallaCompleta.textContent = document.fullscreenElement ? 'Salir de pantalla completa' : 'Pantalla completa'
})

function activarAudio() {
  if (!window.AudioContext || silencio) return
  if (!audio) {
    audio = new AudioContext()
    ganancia = audio.createGain()
    ganancia.connect(audio.destination)
    audio.addEventListener('statechange', actualizarAvisoAudio)
    actualizarAvisoAudio()
  }
  if (audio.state !== 'running') audio.resume().catch(() => {})
}
function actualizarAvisoAudio() {
  // Las voces tardan en cargarse: solo se avisa de que faltan cuando ya ha habido tiempo.
  const sinVoz = vocesRevisadas && !voz?.disponible()
  avisoAudio.textContent = sinVoz
    ? 'Falta una voz en español en este ordenador: el presentador no puede hablar'
    : 'Pulsa cualquier tecla para activar el sonido'
  avisoAudio.dataset.motivo = sinVoz ? 'sin-voz' : 'sin-activar'
  avisoAudio.hidden = silencio || (!sinVoz && (!window.AudioContext || audio?.state === 'running'))
}
function pintarSilencio() {
  botonSilencio.textContent = silencio ? '🔇' : '🔊'
  botonSilencio.setAttribute('aria-pressed', silencio)
  if (ganancia) ganancia.gain.value = silencio ? 0 : 1
  actualizarAvisoAudio()
}
botonSilencio.addEventListener('click', () => {
  silencio = !silencio
  localStorage.setItem(claveSilencio, silencio ? '1' : '0')
  pintarSilencio()
  if (silencio) voz?.callar()
  else {
    activarAudio()
    voz?.reanudar()
  }
})
pintarSilencio()
const botonMusica = el('musica')
function pintarMusica() {
  botonMusica.setAttribute('aria-pressed', conMusica)
  botonMusica.setAttribute('aria-label', conMusica ? 'Quitar la música' : 'Poner música')
}
botonMusica.addEventListener('click', () => {
  conMusica = !conMusica
  localStorage.setItem(claveMusica, conMusica ? '1' : '0')
  pintarMusica()
  ponerMusica()
})
pintarMusica()
document.addEventListener('pointerdown', activarAudio)
document.addEventListener('keydown', (evento) => {
  if (evento.repeat) return
  activarAudio()
  // Con el panel de jugadores abierto, el teclado es suyo (Escape lo cierra).
  if (!estado || panelJugadores.open) return
  const { fase } = estado
  if (fase === FASE.PREPARAR && navegarPreparacion(evento)) return
  if (evento.target.closest?.('input, select, textarea, [contenteditable]')) return
  if (evento.code === 'Escape' && [FASE.PREPARAR, FASE.EXPLICACION, FASE.JUGANDO, FASE.RESULTADOS].includes(fase)) {
    evento.preventDefault()
    confirmarVuelta()
    return
  }

  if (fase === FASE.MENU) {
    const direccion = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }[evento.code]
    if (direccion) {
      evento.preventDefault()
      const [dx, dy] = direccion
      enviarAccion(ACCION.MENU_MOVER, { dx, dy })
      return
    }
  }

  // Los botones y enlaces conservan su activación nativa.
  if (evento.target.closest?.('button, a')) return
  if (evento.code === 'Enter' && fase === FASE.MENU) {
    evento.preventDefault()
    enviarAccion(ACCION.MENU_OK)
  } else if (evento.code === 'Space') {
    evento.preventDefault()
    avanzar()
  }
})

// El catálogo inicial puede estar vacío y completarse durante la explicación.
sintesis?.addEventListener('voiceschanged', () => {
  voz.reanudar()
  actualizarAvisoAudio()
})
setTimeout(() => {
  vocesRevisadas = true
  actualizarAvisoAudio()
}, 4000)
sintesis?.getVoices()
socket.connect()
