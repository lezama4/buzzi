// Mando de grabación (MANDO.GRABAR). Dos caminos, sin reconocimiento de voz ni internet:
//  - HTTPS o localhost: MediaRecorder con el micro (webm/opus, pocos kbps, con cuenta atrás).
//  - HTTP en la LAN: el navegador no da micro; se abre la grabadora del móvil con <input capture>.
// En ambos casos el clip se sube por POST /api/audio y la tele lo reproduce.
const MAX_BYTES = 400 * 1024
// Mismos formatos que acepta el servidor (core/servidor/audio.js).
const FORMATOS = /^audio\/(webm|ogg|mp4|x-m4a|m4a|mpeg|mp3|wav|x-wav|wave)$/
const EXTENSIONES = /\.(webm|ogg|oga|opus|mp4|m4a|mp3|wav)$/i

function nodo(tipo, clase, texto) {
  const pieza = document.createElement(tipo)
  if (clase) pieza.className = clase
  if (texto) pieza.textContent = texto
  return pieza
}

const tipoDe = archivo => {
  const base = (archivo.type || '').split(';')[0].toLowerCase()
  if (FORMATOS.test(base)) return base
  // Algunos móviles no rellenan el tipo: se deduce de la extensión.
  const extension = archivo.name?.match(EXTENSIONES)?.[1]?.toLowerCase()
  return extension ? { m4a: 'audio/mp4', mp3: 'audio/mpeg', oga: 'audio/ogg', opus: 'audio/ogg' }[extension] ?? 'audio/' + extension : null
}

export function crearGrabadora(contenedor, mando, { subirAudio, enviar }) {
  const maxSegundos = Number.isFinite(mando.maxSegundos) ? mando.maxSegundos : 8
  const estado = nodo('p', 'grab-estado', 'Pulsa el botón y habla o canta.')
  estado.setAttribute('role', 'status')
  const grabar = nodo('button', 'grab-boton', '🎤 Grabar')
  grabar.type = 'button'
  const sinMicro = nodo('button', 'grab-sin', 'Sin micro, solo voto')
  sinMicro.type = 'button'
  contenedor.append(estado)

  // Sin contexto seguro el navegador no expone el micro: se usa la grabadora del sistema.
  const micro = window.isSecureContext && navigator.mediaDevices?.getUserMedia && window.MediaRecorder
  let archivo
  if (micro) contenedor.append(grabar)
  else {
    const etiqueta = nodo('label', 'grab-boton', '🎙️ Grabar con tu móvil')
    archivo = nodo('input')
    archivo.type = 'file'
    archivo.accept = 'audio/*'
    archivo.setAttribute('capture', '')
    archivo.hidden = true
    etiqueta.append(archivo)
    contenedor.append(etiqueta)
  }
  contenedor.append(sinMicro)

  let grabador
  let flujo
  let reloj
  let tope
  let vivo = true
  let subiendo = false

  const mostrar = texto => { if (vivo) estado.textContent = texto }

  async function enviarClip(blob, tipo) {
    if (!vivo || subiendo) return
    subiendo = true
    mostrar('Enviando…')
    try {
      const resultado = await subirAudio(blob, tipo)
      mostrar(resultado.ok ? '¡Enviado!' : 'Ahora no se puede enviar. Pulsa «Sin micro, solo voto».')
    } catch {
      mostrar('No se pudo enviar. Pulsa «Sin micro, solo voto».')
    } finally {
      subiendo = false
    }
  }

  function pararMicro() {
    clearInterval(reloj)
    clearTimeout(tope)
    flujo?.getTracks().forEach(pista => pista.stop())
    flujo = undefined
  }

  async function empezar() {
    if (grabador || subiendo) return
    try {
      flujo = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      mostrar('El micro no está activado. Pulsa «Sin micro, solo voto» para seguir jugando.')
      return
    }
    if (!vivo) return pararMicro()
    const tipo = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(t => MediaRecorder.isTypeSupported(t))
    const trozos = []
    grabador = new MediaRecorder(flujo, { ...(tipo ? { mimeType: tipo } : {}), audioBitsPerSecond: 32000 })
    grabador.ondataavailable = evento => { if (evento.data.size) trozos.push(evento.data) }
    grabador.onstop = () => {
      const tipoFinal = grabador.mimeType || tipo || 'audio/webm'
      grabador = undefined
      pararMicro()
      grabar.textContent = '🎤 Grabar otra vez'
      if (vivo) enviarClip(new Blob(trozos, { type: tipoFinal }), tipoFinal)
    }
    grabador.start()
    const inicio = performance.now()
    const pintar = () => {
      const quedan = Math.max(0, Math.ceil(maxSegundos - (performance.now() - inicio) / 1000))
      grabar.textContent = '⏹ Parar · ' + quedan + ' s'
    }
    pintar()
    // Un contador por segundo basta: el mando no anima nada mientras graba.
    reloj = setInterval(pintar, 1000)
    tope = setTimeout(() => grabador?.stop(), maxSegundos * 1000)
    mostrar('Grabando… ¡habla ahora!')
  }

  grabar.addEventListener('click', () => {
    if (grabador) grabador.stop()
    else empezar()
  })

  archivo?.addEventListener('change', () => {
    const elegido = archivo.files?.[0]
    archivo.value = ''
    if (!elegido) return
    const tipo = tipoDe(elegido)
    if (!tipo) return mostrar('Este móvil no deja grabar. Pulsa «Sin micro, solo voto».')
    if (elegido.size > MAX_BYTES) return mostrar('La grabación es muy larga. Graba otra más corta.')
    enviarClip(elegido, tipo)
  })

  sinMicro.addEventListener('click', () => enviar({ tipo: 'voto', valor: mando.sinMicro ?? 'sin-micro' }))

  return {
    desmontar() {
      vivo = false
      if (grabador) {
        grabador.onstop = null
        grabador.stop()
      }
      grabador = undefined
      pararMicro()
    },
  }
}
