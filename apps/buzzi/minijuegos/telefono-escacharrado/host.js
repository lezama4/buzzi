import { crearVisorDibujo } from '/core/cliente/comun/dibujo.js'

const TAREAS = {
  frase: 'Cada persona empieza una frase',
  dibujo: 'Dibuja lo que te llegó',
  interpretacion: 'Decide qué ves en tu dibujo',
}
const TITULOS = { frase: 'Frase inicial', dibujo: 'Dibujo', interpretacion: 'Interpretación' }

function nodo(etiqueta, clase, texto = '') {
  const elemento = document.createElement(etiqueta)
  elemento.className = clase
  elemento.textContent = texto
  return elemento
}

export function montar(contenedor) {
  const titulo = nodo('p', 'telefono-titulo')
  titulo.setAttribute('role', 'status')
  const progreso = nodo('div', 'telefono-progreso')
  const pasos = nodo('ol', 'telefono-pasos')
  const listos = nodo('p', 'telefono-listos')
  const galeria = nodo('ol', 'telefono-galeria')
  progreso.append(pasos, listos)
  contenedor.replaceChildren(titulo, progreso, galeria)
  let pagina
  let cantidadPasos
  let visores = []

  function limpiarGaleria() {
    for (const visor of visores) visor.desmontar()
    visores = []
    galeria.replaceChildren()
  }

  function revelar(estado) {
    const texto = 'Cadena ' + estado.pagina + ' de ' + estado.paginas + ' · ' + estado.cadena.nombre
    if (titulo.textContent !== texto) titulo.textContent = texto
    if (pagina === estado.pagina) return
    limpiarGaleria()
    pagina = estado.pagina
    for (const entrada of estado.cadena.entradas) {
      const tarjeta = nodo('li', 'telefono-tarjeta')
      tarjeta.append(nodo('strong', 'telefono-etapa', TITULOS[entrada.tipo]),
        nodo('small', 'telefono-autor', entrada.autor))
      galeria.append(tarjeta)
      if (entrada.tipo === 'dibujo' && entrada.dibujo.length) {
        const visor = crearVisorDibujo(tarjeta)
        visor.actualizar(entrada.dibujo)
        visores.push(visor)
      } else {
        const texto = entrada.tipo === 'dibujo' ? 'Sin dibujo' : entrada.texto ?? 'Sin frase'
        tarjeta.append(nodo('p', 'telefono-texto', texto))
      }
    }
  }

  function mostrarProgreso(estado) {
    const texto = TAREAS[estado.tarea] ?? 'Teléfono escacharrado'
    if (titulo.textContent !== texto) titulo.textContent = texto
    if (cantidadPasos !== estado.pasos) {
      cantidadPasos = estado.pasos
      pasos.replaceChildren(...Array.from({ length: estado.pasos }, (_, indice) =>
        nodo('li', 'telefono-paso', indice === 0 ? 'Frase' : indice % 2 ? 'Dibujo' : 'Interpretación')))
    }
    for (const [indice, paso] of Array.from(pasos.children).entries()) paso.dataset.activo = indice + 1 === estado.paso
    const resumen = estado.listos + ' de ' + estado.total + ' listos · ' + estado.segundos + ' s'
    if (listos.textContent !== resumen) listos.textContent = resumen
  }

  return {
    actualizar(estado) {
      const revelado = estado.fase === 'galeria'
      progreso.hidden = revelado
      galeria.hidden = !revelado
      if (revelado) revelar(estado)
      else mostrarProgreso(estado)
    },
    desmontar() {
      limpiarGaleria()
      contenedor.replaceChildren()
    },
  }
}

export function demo(contenedor) {
  const vista = montar(contenedor)
  const progreso = { fase: 'cadena', tarea: 'frase', paso: 1, pasos: 3, segundos: 3, listos: 0, total: 3 }
  const nube = [{ id: 'demo-nube', puntos: [
    { x: .23, y: .57 }, { x: .17, y: .47 }, { x: .26, y: .38 }, { x: .35, y: .38 },
    { x: .42, y: .26 }, { x: .53, y: .23 }, { x: .63, y: .31 }, { x: .67, y: .39 },
    { x: .79, y: .42 }, { x: .83, y: .51 }, { x: .76, y: .6 }, { x: .23, y: .57 },
  ] }]
  vista.actualizar(progreso)
  const tareas = [
    setTimeout(() => vista.actualizar({ ...progreso, tarea: 'dibujo', paso: 2 }), 1300),
    setTimeout(() => vista.actualizar({ ...progreso, tarea: 'interpretacion', paso: 3 }), 2600),
    setTimeout(() => vista.actualizar({ fase: 'galeria', pagina: 1, paginas: 1, cadena: {
      nombre: 'Ejemplo', entradas: [
        { tipo: 'frase', autor: 'Ada', texto: 'Una nube pasea por el cielo' },
        { tipo: 'dibujo', autor: 'Leo', dibujo: nube },
        { tipo: 'interpretacion', autor: 'Luz', texto: 'Una almohada bastante grande' },
      ],
    } }), 3900),
  ]
  return {
    desmontar() {
      tareas.forEach(clearTimeout)
      vista.desmontar()
    },
  }
}
