// Gestor de fotos de familia: el mismo en el móvil del anfitrión (por el socket del mando, donde de
// momento solo se suben fotos) y en la página del portátil (/familia, por HTTP local). Quien lo monta le da el transporte:
//   { lista(), guardar(ficha), editar(id, ficha), borrar(id), foto(id) -> Promise<url> }
// Las fotos se reducen aquí, en el dispositivo, antes de enviarlas: nunca sale el archivo original.
import { ETIQUETAS_RASGOS, MAX_NOMBRE_FOTO, RASGOS_FAMILIA } from '/core/compartido/familia.js'

const ERRORES = {
  'no-autorizado': 'Solo el anfitrión puede cambiar las fotos.',
  'en-partida': 'Las fotos se cambian desde el menú, no durante una partida.',
  'familia-llena': 'Ya no caben más fotos. Borra alguna primero.',
  'ficha-invalida': 'Revisa el nombre: letras y números, sin signos raros.',
  'foto-invalida': 'Esa imagen no sirve. Prueba con otra foto.',
  'foto-demasiado-grande': 'La foto pesa demasiado. Prueba con otra.',
  'foto-frecuencia': 'Espera un momento y vuelve a intentarlo.',
  'foto-no-guardada': 'No se pudo guardar. Inténtalo otra vez.',
}

// Recorta al centro y reduce a 256 px en JPEG. El margen de tamaño deja sitio al base64 del transporte.
export async function reducirFoto(archivo) {
  const imagen = await createImageBitmap(archivo)
  const lienzo = document.createElement('canvas')
  lienzo.width = 256
  lienzo.height = 256
  try {
    const lado = Math.min(imagen.width, imagen.height)
    lienzo.getContext('2d').drawImage(imagen, (imagen.width - lado) / 2, (imagen.height - lado) / 2,
      lado, lado, 0, 0, lienzo.width, lienzo.height)
  } finally {
    imagen.close()
  }
  for (const calidad of [0.8, 0.65, 0.5, 0.35, 0.2]) {
    const jpeg = await new Promise(resolve => lienzo.toBlob(resolve, 'image/jpeg', calidad))
    if (jpeg?.type === 'image/jpeg' && jpeg.size <= 47 * 1024) return jpeg.arrayBuffer()
  }
  return null
}

function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

function boton(texto, accion) {
  const pieza = nodo('button', '', texto)
  pieza.type = 'button'
  pieza.addEventListener('click', accion)
  return pieza
}

function campo(texto, control) {
  const etiqueta = nodo('label', 'ff-campo', texto)
  etiqueta.append(control)
  return etiqueta
}

// Formulario de rasgos: una casilla o una lista por cada rasgo de RASGOS_FAMILIA.
function crearRasgos() {
  const bloque = nodo('fieldset', 'ff-rasgos')
  const controles = new Map()
  for (const [id, valores] of Object.entries(RASGOS_FAMILIA)) {
    const control = document.createElement(valores === true ? 'input' : 'select')
    if (valores === true) control.type = 'checkbox'
    else control.append(...valores.map(valor => new Option(valor, valor)))
    controles.set(id, control)
    const etiqueta = campo(ETIQUETAS_RASGOS[id] + ' ', control)
    if (valores === true) etiqueta.classList.add('ff-casilla')
    bloque.append(etiqueta)
  }
  return {
    bloque,
    leer() {
      const rasgos = {}
      for (const [id, control] of controles) rasgos[id] = control.type === 'checkbox' ? control.checked : control.value
      return rasgos
    },
    poner(rasgos) {
      for (const [id, control] of controles) {
        if (control.type === 'checkbox') control.checked = Boolean(rasgos?.[id])
        else control.value = rasgos?.[id] ?? control.options[0].value
      }
    },
  }
}

export function montarFotosFamilia(contenedor, transporte) {
  const raiz = nodo('section', 'fotos-familia')
  const cuenta = nodo('p', 'ff-cuenta')
  const estado = nodo('p', 'ff-estado')
  estado.setAttribute('role', 'status')
  const lista = nodo('div', 'ff-lista')

  const formulario = nodo('form', 'ff-formulario')
  const titulo = nodo('h3', '', 'Añadir una foto')
  const archivo = document.createElement('input')
  archivo.type = 'file'
  // Sin `capture`: Android deja elegir entre la cámara y la galería.
  archivo.accept = 'image/*'
  const campoArchivo = campo('Foto (cámara o galería) ', archivo)
  const nombre = document.createElement('input')
  nombre.maxLength = MAX_NOMBRE_FOTO
  nombre.required = true
  nombre.autocomplete = 'off'
  const bebe = document.createElement('select')
  const conRasgos = document.createElement('input')
  conRasgos.type = 'checkbox'
  const etiquetaRasgos = campo('Poner rasgos (para jugar contra la CPU) ', conRasgos)
  etiquetaRasgos.classList.add('ff-casilla')
  const rasgos = crearRasgos()
  const guardar = nodo('button', 'ff-guardar', 'Guardar foto')
  const cancelar = boton('Cancelar', () => editar(null))
  formulario.append(titulo, campoArchivo, campo('Nombre ', nombre), campo('¿Es una foto de bebé? ', bebe),
    etiquetaRasgos, rasgos.bloque, guardar, cancelar)
  raiz.append(nodo('h2', '', '📷 Fotos de familia'), cuenta, formulario, estado, lista)
  contenedor.replaceChildren(raiz)

  let fotos = []
  let perfiles = []
  let enEdicion = null
  let vivo = true

  function pintarFormulario() {
    // Una foto de bebé no es una cara del tablero: no lleva rasgos.
    etiquetaRasgos.hidden = Boolean(bebe.value)
    rasgos.bloque.hidden = Boolean(bebe.value) || !conRasgos.checked
  }
  conRasgos.addEventListener('change', pintarFormulario)
  bebe.addEventListener('change', () => {
    const perfil = perfiles.find(({ id }) => id === bebe.value)
    // El nombre se propone solo; se puede cambiar.
    if (perfil && !nombre.value.trim()) nombre.value = `${perfil.nombre} de bebé`.slice(0, MAX_NOMBRE_FOTO)
    pintarFormulario()
  })

  function editar(foto) {
    enEdicion = foto
    titulo.textContent = foto ? `Cambiar la ficha de ${foto.nombre}` : 'Añadir una foto'
    campoArchivo.hidden = Boolean(foto)
    cancelar.hidden = !foto
    guardar.textContent = foto ? 'Guardar cambios' : 'Guardar foto'
    archivo.value = ''
    nombre.value = foto?.nombre ?? ''
    bebe.value = foto?.bebeDe ?? ''
    conRasgos.checked = Boolean(foto?.rasgos)
    rasgos.poner(foto?.rasgos)
    pintarFormulario()
    if (foto) nombre.focus()
  }

  function pintarLista() {
    lista.replaceChildren(...fotos.map(foto => {
      const tarjeta = nodo('article', 'ff-tarjeta')
      const imagen = document.createElement('img')
      imagen.alt = ''
      transporte.foto(foto.id).then(url => { if (url) imagen.src = url })
      const perfil = perfiles.find(({ id }) => id === foto.bebeDe)
      const detalle = perfil ? `👶 Bebé de ${perfil.nombre}` : foto.rasgos ? 'Cara · con rasgos' : 'Cara · sin rasgos'
      const acciones = nodo('div', 'ff-acciones')
      acciones.append(boton('Cambiar', () => editar(foto)), boton('Borrar', () => borrar(foto)))
      tarjeta.append(imagen, nodo('strong', '', foto.nombre), nodo('span', '', detalle), acciones)
      return tarjeta
    }))
  }

  async function cargar() {
    let respuesta
    try {
      respuesta = await transporte.lista()
    } catch { /* Se informa abajo. */ }
    if (!vivo) return
    if (!respuesta?.ok) {
      estado.textContent = ERRORES[respuesta?.error] ?? 'No se pudieron cargar las fotos.'
      return
    }
    fotos = respuesta.fotos
    perfiles = respuesta.perfiles
    const caras = fotos.filter(({ bebeDe }) => !bebeDe).length
    // En el móvil del anfitrión solo se suben fotos: el servidor no le manda la lista.
    cuenta.textContent = respuesta.soloSubir
      ? `Hay ${respuesta.total} de ${respuesta.max} fotos. Para verlas, cambiarlas o borrarlas, usa el portátil.`
      : `${fotos.length} de ${respuesta.max} fotos · ${caras} caras · ${fotos.length - caras} de bebé`
    const elegido = bebe.value
    bebe.replaceChildren(new Option('No, es una cara para Quién es quién', ''),
      ...perfiles.map(({ id, nombre }) => new Option(`Sí, de ${nombre}`, id)))
    bebe.value = elegido
    pintarFormulario()
    pintarLista()
  }

  async function operar(texto, operacion) {
    estado.textContent = texto
    guardar.disabled = true
    let respuesta
    try {
      respuesta = await operacion()
    } catch { /* Se informa abajo. */ }
    if (!vivo) return false
    guardar.disabled = false
    estado.textContent = respuesta?.ok ? '¡Hecho!' : ERRORES[respuesta?.error] ?? 'No se pudo completar. Inténtalo otra vez.'
    if (respuesta?.ok) await cargar()
    return Boolean(respuesta?.ok)
  }

  async function borrar(foto) {
    if (!window.confirm(`¿Borrar la foto de ${foto.nombre}? No se puede deshacer.`)) return
    if (enEdicion?.id === foto.id) editar(null)
    await operar('Borrando…', () => transporte.borrar(foto.id))
  }

  formulario.addEventListener('submit', async evento => {
    evento.preventDefault()
    const ficha = { nombre: nombre.value, bebeDe: bebe.value || null,
      rasgos: !bebe.value && conRasgos.checked ? rasgos.leer() : null }
    if (enEdicion) {
      const id = enEdicion.id
      if (await operar('Guardando…', () => transporte.editar(id, ficha))) editar(null)
      return
    }
    if (!archivo.files[0]) {
      estado.textContent = 'Elige primero una foto.'
      return
    }
    const hecho = await operar('Preparando la foto…', async () => {
      let datos
      try {
        datos = await reducirFoto(archivo.files[0])
      } catch {
        return { ok: false, error: 'foto-invalida' }
      }
      return datos ? transporte.guardar({ ...ficha, datos }) : { ok: false, error: 'foto-demasiado-grande' }
    })
    if (hecho) editar(null)
  })

  editar(null)
  cargar()
  return { recargar: cargar, desmontar() { vivo = false; contenedor.replaceChildren() } }
}
