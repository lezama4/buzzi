import { COLORES, INPUT, MANDO } from '/core/compartido/eventos.js'
import { crearEditorDibujo, crearVisorDibujo } from '../comun/dibujo.js'
import { activarSensores } from './sensores.js'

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

function pintarPulsador(contenedor, enviar, input) {
  const pulsar = botonRapido('', () => enviar(input))
  pulsar.className = 'mando-pulsador'
  contenedor.append(pulsar)
}

// Flechas que mantienen su dirección mientras se pulsan: envían lo mismo que los sensores.
function crearFlechas(girar, enviar) {
  const caja = elemento('div')
  caja.className = 'mando-flechas' + (girar ? ' flechas-giro' : '')
  const direccion = { x: 0, y: 0 }
  const mandar = () => enviar(girar
    ? { tipo: INPUT.GIRAR, valor: direccion.x }
    : { tipo: INPUT.MOVER, x: direccion.x, y: direccion.y })
  const flechas = [['←', 'x', -1, 'izquierda'], ['→', 'x', 1, 'derecha']]
  if (!girar) flechas.push(['↑', 'y', -1, 'arriba'], ['↓', 'y', 1, 'abajo'])
  for (const [texto, eje, signo, lado] of flechas) {
    const flecha = boton(texto, () => {})
    flecha.classList.add('flecha-' + lado)
    flecha.setAttribute('aria-label', lado)
    flecha.addEventListener('pointerdown', evento => {
      if (evento.button !== 0 || flecha.disabled) return
      direccion[eje] = signo
      mandar()
    })
    for (const tipo of ['pointerup', 'pointercancel', 'pointerleave']) {
      flecha.addEventListener(tipo, () => {
        if (direccion[eje] !== signo) return
        direccion[eje] = 0
        mandar()
      })
    }
    flecha.addEventListener('contextmenu', evento => evento.preventDefault())
    caja.append(flecha)
  }
  return caja
}

// Mando de movimiento: sensores si el jugador usa ese control y el móvil los da; si no, flechas.
function pintarInclinar(contenedor, mando, enviar) {
  const girar = mando.eje === 'girar'
  const aviso = elemento('p')
  aviso.className = 'mando-aviso-sensores'
  aviso.setAttribute('role', 'status')
  const flechas = crearFlechas(girar, enviar)
  contenedor.append(aviso, flechas)
  if (mando.boton) {
    const accion = botonRapido(mando.boton, () => enviar({ tipo: INPUT.ACCION }))
    accion.className = 'mando-accion-grande'
    contenedor.append(accion)
  }
  if (!mando.sensores) {
    aviso.hidden = true
    return () => {}
  }
  flechas.hidden = true
  aviso.textContent = girar ? 'Gira el móvil un poco' : 'Inclina el móvil un poco'
  const sensores = activarSensores({
    eje: girar ? 'girar' : 'mover',
    enviar,
    alFallar() {
      flechas.hidden = false
      aviso.textContent = 'Sin sensores: usa las flechas'
    },
  })
  return () => sensores.parar()
}

function pintarSencillo(contenedor, sencillo, enviar, entendido, omitir) {
  const { tipo, opciones, rapido } = sencillo
  if (tipo === 'accion') return pintarPulsador(contenedor, enviar, sencillo.input)
  if (tipo === 'entendido') return contenedor.append(boton('¡Entendido!', entendido))

  contenedor.className = 'mando-opciones mando-sencillo'
  if (tipo === 'omitir') return contenedor.append(boton('Saltar', omitir))
  if (!opciones?.length) return

  let indice = 0
  const etiqueta = elemento('p')
  etiqueta.className = 'posicion-opcion'
  etiqueta.setAttribute('aria-live', 'polite')
  const crearBoton = rapido ? botonRapido : boton
  const elegir = crearBoton('Elegir', () => enviar(opciones[indice].input))
  const siguiente = boton('Otra opción', () => {
    indice = (indice + 1) % opciones.length
    actualizar()
  })

  function actualizar() {
    const { texto, nombre, clase } = opciones[indice]
    etiqueta.textContent = 'Opción ' + (indice + 1) + ' de ' + opciones.length
    elegir.textContent = texto
    elegir.setAttribute('aria-label', 'Elegir ' + (nombre || texto))
    if (clase) elegir.className = clase + ' elegir-color'
  }

  actualizar()
  contenedor.append(etiqueta, elegir)
  if (opciones.length > 1) contenedor.append(siguiente)
}

export function crearPintorMando(contenedor, { enviar, entendido, enviarTrazos = () => {} }) {
  let anterior
  let modoAnterior
  let titulo
  let mensaje
  let hecho
  let acciones
  let omitido = false
  let editor
  let visor
  let apagarSensores

  function cerrarDibujo() {
    apagarSensores?.()
    apagarSensores = undefined
    editor?.desmontar()
    visor?.desmontar()
    editor = visor = undefined
  }

  function pintar(mando, reiniciar = false, sencilloDibujo = false) {
    const sencillo = mando.sencillo
    const previo = Array.isArray(mando.dibujoPrevio)
    const clave = JSON.stringify([previo, ...(sencillo ? [mando.modo, sencillo]
      : [mando.modo, mando.etiquetas, mando.opciones, mando.sugerencias, mando.sabotajes, mando.eje, mando.sensores, mando.boton])])
    // Los cambios de texto conservan el input, su selección y el teclado abierto.
    if (reiniciar || anterior !== clave) {
      const borrador = !reiniciar && mando.modo === MANDO.ESCRIBIR
        ? acciones?.querySelector('input')?.value ?? ''
        : ''
      cerrarDibujo()
      anterior = clave
      omitido = false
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
      vista.append(titulo, mensaje, hecho)
      if (previo) visor = crearVisorDibujo(vista)
      vista.append(acciones)
      contenedor.replaceChildren(vista)

      if (sencillo) pintarSencillo(acciones, sencillo, enviar, entendido, () => {
        // Sin una acción de omitir en el contrato, el juego conserva su propio plazo.
        omitido = true
        acciones.hidden = true
        hecho.hidden = false
        mensaje.hidden = true
      })
      else switch (mando.modo) {
        case MANDO.PULSADOR:
          pintarPulsador(acciones, enviar, { tipo: INPUT.PULSAR })
          break
        case MANDO.FANTASMA: {
          // La plataforma la decide el servidor en el instante de la pulsación.
          const trampa = mando.sabotajes?.[0]
          if (!trampa) break
          const activar = botonRapido(trampa.etiqueta, () => enviar({ tipo: INPUT.SABOTAJE, valor: trampa.valor }))
          activar.className = 'mando-pulsador'
          acciones.append(activar)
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
        case MANDO.INCLINAR:
          apagarSensores = pintarInclinar(acciones, mando, enviar)
          break
        case MANDO.DIBUJAR:
          editor = crearEditorDibujo(acciones, { enviar: enviarTrazos, sencillo: sencilloDibujo })
          break
      }
    }

    const ocupado = Boolean(mando.hecho) || omitido
    titulo.textContent = mando.titulo ?? ''
    titulo.hidden = !mando.titulo
    hecho.hidden = !ocupado
    acciones.hidden = ocupado
    editor?.actualizar(mando.dibujo, !ocupado)
    visor?.actualizar(mando.dibujoPrevio)

    let texto = mando.texto
    switch (mando.modo) {
      case MANDO.PULSADOR:
        acciones.firstElementChild.textContent = texto || '¡PULSA!'
        texto = ''
        break
      case MANDO.COLORES:
        if (sencillo) break
        for (const [valor, opcion] of Array.from(acciones.children).entries()) {
          opcion.disabled = ocupado || (mando.deshabilitados?.includes(valor) ?? false)
        }
        break
      case MANDO.ESCRIBIR: {
        if (sencillo) break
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
      case MANDO.INCLINAR:
        break
      default:
        texto ||= '¡Espera!'
    }
    if (mando.modo !== MANDO.COLORES || sencillo) {
      for (const boton of acciones.querySelectorAll('button')) boton.disabled = ocupado
    }
    mensaje.textContent = texto ?? ''
    mensaje.hidden = ocupado || !texto
  }
  pintar.desmontar = cerrarDibujo
  return pintar
}
