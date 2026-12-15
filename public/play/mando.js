import { COLORES, MANDO } from '/shared/eventos.js'

function elemento(tipo, texto) {
  const nodo = document.createElement(tipo)
  if (texto) nodo.textContent = texto
  return nodo
}

export function boton(texto, accion) {
  const nodo = elemento('button', texto)
  nodo.type = 'button'
  nodo.addEventListener('click', accion)
  return nodo
}

function entradaTexto(contenedor, mando, enviar, borrador) {
  const formulario = elemento('form')
  const entrada = elemento('input')
  entrada.setAttribute('aria-label', mando.texto || 'Tu respuesta')
  entrada.maxLength = mando.maxLength ?? 60
  entrada.value = borrador
  entrada.required = true
  const enviarTexto = elemento('button', 'Enviar')
  formulario.append(entrada, enviarTexto)

  if (mando.sugerencias?.length) {
    const sugerencias = elemento('div')
    sugerencias.className = 'mando-opciones'
    for (const texto of mando.sugerencias) {
      sugerencias.append(boton(texto, () => {
        entrada.value = texto.slice(0, entrada.maxLength)
        entrada.focus()
      }))
    }
    formulario.append(sugerencias)
  }
  formulario.addEventListener('submit', evento => {
    evento.preventDefault()
    const valor = entrada.value.trim()
    if (valor) enviar({ tipo: 'texto', valor })
  })
  contenedor.append(formulario)
}

export function crearPintorMando(contenedor, { enviar, entendido }) {
  let anterior

  return (mando, reiniciar = false) => {
    const clave = JSON.stringify(mando)
    // Una instantánea ajena a la respuesta no debe borrar el texto ni robar el foco.
    if (!reiniciar && anterior === clave) return
    const borrador = !reiniciar && contenedor.querySelector('input')?.value || ''
    anterior = clave
    contenedor.replaceChildren()
    if (mando.titulo) contenedor.append(elemento('h2', mando.titulo))
    if (mando.hecho) {
      contenedor.append(elemento('p', '¡Hecho!'))
      return
    }

    switch (mando.modo) {
      case MANDO.PULSADOR: {
        const pulsar = boton(mando.texto || '¡PULSA!', () => enviar({ tipo: 'pulsar' }))
        pulsar.className = 'mando-pulsador'
        contenedor.append(pulsar)
        break
      }
      case MANDO.COLORES: {
        if (mando.texto) contenedor.append(elemento('p', mando.texto))
        const opciones = elemento('div')
        opciones.className = 'mando-opciones mando-colores'
        COLORES.forEach((color, valor) => {
          const etiqueta = mando.etiquetas?.[valor] || color
          const opcion = boton(etiqueta, () => enviar({ tipo: 'color', valor }))
          if (etiqueta !== color) opcion.setAttribute('aria-label', etiqueta + ', ' + color)
          opcion.className = 'color-' + color
          opcion.disabled = mando.deshabilitados?.includes(valor) ?? false
          opciones.append(opcion)
        })
        contenedor.append(opciones)
        break
      }
      case MANDO.ESCRIBIR:
        if (mando.texto) contenedor.append(elemento('p', mando.texto))
        entradaTexto(contenedor, mando, enviar, borrador)
        break
      case MANDO.VOTAR: {
        if (mando.texto) contenedor.append(elemento('p', mando.texto))
        const opciones = elemento('div')
        opciones.className = 'mando-opciones'
        for (const { valor, etiqueta, avatar } of mando.opciones ?? []) {
          opciones.append(boton(avatar ? avatar + ' ' + etiqueta : etiqueta, () => enviar({ tipo: 'voto', valor })))
        }
        contenedor.append(opciones)
        break
      }
      case MANDO.ENTENDIDO:
        if (mando.texto || mando.icono) contenedor.append(elemento('p', [mando.icono, mando.texto].filter(Boolean).join(' ')))
        contenedor.append(boton('¡Entendido!', entendido))
        break
      case MANDO.DIBUJAR:
      case MANDO.FANTASMA:
        if (mando.texto) contenedor.append(elemento('p', mando.texto))
        contenedor.append(elemento('p', mando.modo === MANDO.DIBUJAR ? 'Dibujo: próximamente.' : 'Modo fantasma: próximamente.'))
        break
      case MANDO.BLOQUEADO:
        contenedor.append(elemento('p', mando.texto || 'Bloqueado'))
        break
      default:
        contenedor.append(elemento('p', mando.texto || '¡Espera!'))
    }
  }
}
