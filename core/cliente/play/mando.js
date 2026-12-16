import { COLORES, MANDO } from '/core/compartido/eventos.js'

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

function botonRapido(texto, accion) {
  // El clic sin puntero conserva la activación por teclado y tecnologías de asistencia.
  const nodo = boton(texto, evento => {
    if (evento.detail === 0 && !evento.pointerType && !nodo.disabled) accion()
  })
  nodo.addEventListener('pointerdown', evento => {
    if (evento.button !== 0 || nodo.disabled) return
    nodo.classList.add('pulsado')
    accion()
  })
  for (const tipo of ['pointerup', 'pointercancel', 'pointerleave']) {
    nodo.addEventListener(tipo, () => nodo.classList.remove('pulsado'))
  }
  nodo.addEventListener('contextmenu', evento => evento.preventDefault())
  return nodo
}

function entradaTexto(contenedor, mando, enviar, borrador) {
  const formulario = elemento('form')
  const entrada = elemento('input')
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
    if (enviarTexto.disabled) return
    const valor = entrada.value.trim()
    if (valor) enviar({ tipo: 'texto', valor })
  })
  contenedor.append(formulario)
}

export function crearPintorMando(contenedor, { enviar, entendido }) {
  let anterior
  let modoAnterior
  let titulo
  let mensaje
  let hecho
  let acciones

  return (mando, reiniciar = false) => {
    const clave = JSON.stringify([mando.modo, mando.etiquetas, mando.opciones, mando.sugerencias])
    // Los cambios de texto conservan el input, su selección y el teclado abierto.
    if (reiniciar || anterior !== clave) {
      const borrador = !reiniciar && mando.modo === MANDO.ESCRIBIR
        ? acciones?.querySelector('input')?.value ?? ''
        : ''
      anterior = clave
      const vista = elemento('div')
      vista.className = 'mando-modo'
      vista.dataset.modo = mando.modo
      vista.classList.toggle('modo-nuevo', modoAnterior !== mando.modo)
      modoAnterior = mando.modo
      titulo = elemento('h2')
      mensaje = elemento('p')
      mensaje.className = 'mando-mensaje'
      hecho = elemento('p', '¡Hecho!')
      hecho.className = 'mando-hecho'
      hecho.setAttribute('role', 'status')
      acciones = elemento('div')
      vista.append(titulo, mensaje, hecho, acciones)
      contenedor.replaceChildren(vista)

      switch (mando.modo) {
        case MANDO.PULSADOR: {
          const pulsar = botonRapido('', () => enviar({ tipo: 'pulsar' }))
          pulsar.className = 'mando-pulsador'
          acciones.append(pulsar)
          break
        }
        case MANDO.COLORES: {
          acciones.className = 'mando-opciones mando-colores'
          COLORES.forEach((color, valor) => {
            const etiqueta = mando.etiquetas?.[valor] || color
            const opcion = botonRapido(etiqueta, () => enviar({ tipo: 'color', valor }))
            if (etiqueta !== color) opcion.setAttribute('aria-label', etiqueta + ', ' + color)
            opcion.className = 'color-' + color
            acciones.append(opcion)
          })
          break
        }
        case MANDO.ESCRIBIR:
          entradaTexto(acciones, mando, enviar, borrador)
          break
        case MANDO.VOTAR:
          acciones.className = 'mando-opciones'
          for (const { valor, etiqueta, avatar } of mando.opciones ?? []) {
            acciones.append(boton(avatar ? avatar + ' ' + etiqueta : etiqueta, () => enviar({ tipo: 'voto', valor })))
          }
          break
        case MANDO.ENTENDIDO:
          acciones.append(boton('¡Entendido!', entendido))
          break
        case MANDO.DIBUJAR:
          acciones.append(elemento('p', 'Dibujo: próximamente.'))
          break
      }
    }

    const ocupado = Boolean(mando.hecho)
    titulo.textContent = mando.titulo ?? ''
    titulo.hidden = !mando.titulo
    hecho.hidden = !ocupado
    acciones.hidden = ocupado

    let texto = mando.texto
    switch (mando.modo) {
      case MANDO.PULSADOR:
        acciones.firstElementChild.textContent = texto || '¡PULSA!'
        texto = ''
        break
      case MANDO.COLORES:
        for (const [valor, opcion] of Array.from(acciones.children).entries()) {
          opcion.disabled = ocupado || (mando.deshabilitados?.includes(valor) ?? false)
        }
        break
      case MANDO.ESCRIBIR: {
        const entrada = acciones.querySelector('input')
        entrada.setAttribute('aria-label', texto || 'Tu respuesta')
        entrada.maxLength = mando.maxLength ?? 60
        entrada.disabled = ocupado
        break
      }
      case MANDO.ENTENDIDO:
        texto = [mando.icono, texto].filter(Boolean).join(' ')
        break
      case MANDO.FANTASMA:
        texto ||= 'Eliminado: modo fantasma 👻'
        break
      case MANDO.BLOQUEADO:
        texto ||= 'Bloqueado'
        break
      case MANDO.VOTAR:
      case MANDO.DIBUJAR:
        break
      default:
        texto ||= '¡Espera!'
    }
    if (mando.modo !== MANDO.COLORES) {
      for (const boton of acciones.querySelectorAll('button')) boton.disabled = ocupado
    }
    mensaje.textContent = texto ?? ''
    mensaje.hidden = ocupado || !texto
  }
}
