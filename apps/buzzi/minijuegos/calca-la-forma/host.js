import { crearVisorDibujo } from '/core/cliente/comun/dibujo.js'

function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

export function montar(contenedor) {
  const escena = nodo('section', 'calca-escena')
  const cabecera = nodo('h3', 'calca-cabecera')
  const estado = nodo('p', 'calca-estado')
  const cuerpo = nodo('div', 'calca-cuerpo')
  escena.append(cabecera, estado, cuerpo)
  contenedor.replaceChildren(escena)
  let visores = []
  let clave

  function limpiar() {
    for (const visor of visores) visor.desmontar()
    visores = []
    cuerpo.replaceChildren()
  }

  // Solo se vuelve a montar al cambiar de ronda o de fase: el reloj no toca los lienzos.
  function estrenar(nueva) {
    if (nueva === clave) return false
    clave = nueva
    limpiar()
    return true
  }

  function pintarSilueta(silueta) {
    cuerpo.dataset.cantidad = 1
    const visor = crearVisorDibujo(cuerpo)
    visor.actualizar(silueta)
    visores.push(visor)
  }

  function pintarCalcos(calcos) {
    cuerpo.dataset.cantidad = calcos.length
    for (const calco of calcos) {
      const tarjeta = nodo('article', 'calca-tarjeta')
      tarjeta.dataset.ganador = Boolean(calco.ganador)
      const visor = crearVisorDibujo(tarjeta)
      visor.actualizar(calco.dibujo)
      visores.push(visor)
      tarjeta.append(nodo('strong', 'calca-nota', calco.porcentaje + ' %'), nodo('span', 'calca-autor', `${calco.avatar} ${calco.nombre}`))
      cuerpo.append(tarjeta)
    }
  }

  return {
    actualizar(datos) {
      if (!datos?.fase || !datos.ronda) return
      const ronda = `Forma ${datos.ronda} de ${datos.rondas}`
      if (datos.fase === 'calcando') {
        cabecera.textContent = `${ronda}: ¡calcad ${datos.nombre}!`
        estado.textContent = `${datos.listos} de ${datos.total} ya están calcando · ${datos.segundos} s`
        if (estrenar('silueta' + datos.ronda)) pintarSilueta(datos.silueta)
      } else if (datos.fase === 'resultado') {
        cabecera.textContent = `${ronda}: ¡así ha quedado ${datos.nombre}!`
        estado.textContent = 'En rosa la forma, en azul vuestro calco.'
        if (estrenar('calcos' + datos.ronda)) pintarCalcos(datos.calcos)
      }
    },
    desmontar() {
      limpiar()
      contenedor.replaceChildren()
    },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('calca-demo')
  const vista = montar(contenedor)
  const silueta = [{ id: 'g0', puntos: [{ x: .5, y: .18 }, { x: .82, y: .8 }, { x: .18, y: .8 }, { x: .5, y: .18 }] }]
  const calco = [{ id: 'a', puntos: [{ x: .49, y: .2 }, { x: .8, y: .77 }, { x: .2, y: .82 }, { x: .47, y: .24 }] }]
  const torcido = [{ id: 'b', puntos: [{ x: .55, y: .25 }, { x: .7, y: .7 }, { x: .3, y: .72 }] }]
  vista.actualizar({ fase: 'calcando', ronda: 1, rondas: 3, nombre: 'un triángulo', segundos: 12, listos: 1, total: 2, silueta })
  const cambio = setTimeout(() => vista.actualizar({ fase: 'resultado', ronda: 1, rondas: 3, nombre: 'un triángulo', calcos: [
    { nombre: 'Leire', avatar: '🦊', porcentaje: 88, ganador: true, dibujo: [...silueta, ...calco] },
    { nombre: 'Amets', avatar: '🐼', porcentaje: 41, ganador: false, dibujo: [...silueta, ...torcido] },
  ] }), 3500)
  return { desmontar() { clearTimeout(cambio); contenedor.classList.remove('calca-demo'); vista.desmontar() } }
}
