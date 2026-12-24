// Por qué puerta entra este móvil. El QR lleva siempre a la dirección normal (http://IP), que funciona
// en cualquier caso; si además le funciona la puerta con candado (https), pasa a ella y gana el micro
// directo, los sensores y la pantalla siempre encendida. Lo decide cada móvil, no la tele.
const ESPERA_MS = 3500
const SIN_CANDADO = 'jec:sinCandado'
const CLAVES = { sala: 'jec:sala', perfilId: 'jec:perfilId', tokenDispositivo: 'jec:tokenDispositivo' }

function leerPerfil(almacenes) {
  for (const almacen of almacenes) {
    const datos = Object.fromEntries(Object.entries(CLAVES).map(([campo, clave]) => [campo, almacen.getItem(clave)]))
    if (Object.values(datos).every(Boolean)) return datos
  }
  return null
}

// Cada puerta tiene su propia memoria del navegador: el perfil viaja en el `#`, que nunca llega a la red.
export function direccion(base, { pathname, search }, { perfil, sinCandado = false } = {}) {
  const equipaje = new URLSearchParams()
  if (sinCandado) equipaje.set('sin', '1')
  if (perfil) equipaje.set('perfil', JSON.stringify(perfil))
  const cola = equipaje.toString()
  return base + pathname + search + (cola ? '#' + cola : '')
}

export function recogerEquipaje(ventana) {
  const equipaje = new URLSearchParams(ventana.location.hash.slice(1))
  if (!equipaje.has('sin') && !equipaje.has('perfil')) return
  if (equipaje.has('sin')) ventana.sessionStorage.setItem(SIN_CANDADO, '1')
  try {
    const perfil = JSON.parse(equipaje.get('perfil'))
    if (perfil && Object.keys(CLAVES).every(campo => typeof perfil[campo] === 'string' && perfil[campo].length <= 64)) {
      for (const almacen of [ventana.localStorage, ventana.sessionStorage]) {
        for (const [campo, clave] of Object.entries(CLAVES)) almacen.setItem(clave, perfil[campo])
      }
    }
  } catch {
    // Un `#` ajeno o roto se ignora: se entra eligiendo perfil, como siempre.
  }
  ventana.history.replaceState(null, '', ventana.location.pathname + ventana.location.search)
}

async function preguntar(ventana, url) {
  const respuesta = await ventana.fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(ESPERA_MS) })
  return respuesta.ok ? respuesta.json() : null
}

// Devuelve { cambiando, salida }: `cambiando` si ya va camino de la otra puerta; `salida` es la
// dirección normal a la que volver si la del candado deja de funcionar a mitad de la noche.
export async function elegirPuerta(ventana = window) {
  recogerEquipaje(ventana)
  const { location } = ventana
  const almacenes = [ventana.sessionStorage, ventana.localStorage]
  try {
    const aqui = await preguntar(ventana, '/api/conexion')
    if (location.protocol === 'https:') return { cambiando: false, salida: aqui?.http ?? null }
    if (!aqui?.https || ventana.isSecureContext || ventana.sessionStorage.getItem(SIN_CANDADO)) return { cambiando: false, salida: null }
    const alli = await preguntar(ventana, aqui.https + '/api/conexion')
    // El mismo `id` en las dos puertas: es este portátil y no una dirección vieja.
    if (alli?.id !== aqui.id) return { cambiando: false, salida: null }
    location.replace(direccion(aqui.https, location, { perfil: leerPerfil(almacenes) }))
    return { cambiando: true, salida: null }
  } catch {
    // Sin nombre, sin certificado o sin respuesta a tiempo: se juega por la puerta normal.
    return { cambiando: false, salida: null }
  }
}

export function salidaSinCandado(base, ventana = window) {
  const perfil = leerPerfil([ventana.sessionStorage, ventana.localStorage])
  return direccion(base, ventana.location, { perfil, sinCandado: true })
}
