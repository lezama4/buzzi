import { COLORES, INPUT, MANDO } from '../compartido/eventos.js'
import { normalizarAccion } from './acciones.js'

function opcionesColor(mando) {
  const deshabilitados = Array.isArray(mando.deshabilitados) ? mando.deshabilitados : []
  return COLORES.flatMap((color, valor) => {
    if (deshabilitados.includes(valor)) return []
    const texto = mando.etiquetas?.[valor] || color
    return [{
      texto,
      nombre: texto === color ? color : texto + ', ' + color,
      clase: 'color-' + color,
      input: { tipo: INPUT.COLOR, valor },
    }]
  })
}

function opcionesVoto(mando) {
  if (!Array.isArray(mando.opciones)) return []
  return mando.opciones.flatMap(opcion => {
    const input = normalizarAccion({ tipo: INPUT.VOTO, valor: opcion?.valor })
    if (!input) return []
    const texto = [opcion.avatar, opcion.etiqueta].filter(Boolean).join(' ') || String(input.valor)
    return [{ texto, input }]
  })
}

function opcionesTexto(mando) {
  if (!Array.isArray(mando.sugerencias)) return []
  const maxLength = Number.isSafeInteger(mando.maxLength) && mando.maxLength >= 0 ? mando.maxLength : 60
  return mando.sugerencias.flatMap(texto => {
    if (typeof texto !== 'string') return []
    const valor = texto.trim().slice(0, maxLength)
    const input = normalizarAccion({ tipo: INPUT.TEXTO, valor })
    return valor && input ? [{ texto, input }] : []
  })
}

export function adaptarMando(mando, control) {
  if (mando?.modo === MANDO.INCLINAR) {
    // Mover el móvil es lo divertido: se ofrece a todos menos al mando sencillo, que lleva flechas grandes.
    // Si el móvil no da sensores, o el jugador lo prefiere, el propio mando enseña las flechas.
    return control === 'sencillo' ? mando : { ...mando, sensores: mando.eje }
  }
  if (control !== 'sencillo') return mando
  switch (mando?.modo) {
    case MANDO.PULSADOR:
      return { ...mando, sencillo: { tipo: 'accion', input: { tipo: INPUT.PULSAR } } }
    case MANDO.ENTENDIDO:
      return { ...mando, sencillo: { tipo: 'entendido' } }
    case MANDO.COLORES:
      return { ...mando, sencillo: { tipo: 'opciones', opciones: opcionesColor(mando), rapido: true } }
    case MANDO.VOTAR:
      return { ...mando, sencillo: { tipo: 'opciones', opciones: opcionesVoto(mando) } }
    case MANDO.ESCRIBIR: {
      const opciones = opcionesTexto(mando)
      const sencillo = opciones.length ? { tipo: 'opciones', opciones } : { tipo: 'omitir' }
      return { ...mando, sencillo }
    }
    default:
      return mando
  }
}
