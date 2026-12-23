import { crearVisorDibujo } from '/core/cliente/comun/dibujo.js'

// Decorado: el desván del teléfono de latas. Del hilo que las une cuelgan los pasos de la cadena.
const DESVAN = `<svg viewBox="0 0 1950 1000" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs><linearGradient id="telefono-pared" x2="0" y2="1"><stop stop-color="#3b2560"/><stop offset="1" stop-color="#6d3a63"/></linearGradient></defs>
  <path fill="url(#telefono-pared)" d="M0 0h1950v1000H0z"/>
  <g stroke="#ffffff10" stroke-width="5"><path d="M195 0v900M390 0v900M585 0v900M780 0v900M975 0v900M1170 0v900M1365 0v900M1560 0v900M1755 0v900"/></g>
  <path fill="#4a2a1e" d="M0 890h1950v110H0z"/><path fill="#6d412c" d="M0 890h1950v18H0z"/>
  <path class="telefono-hilo" fill="none" stroke="#f3e2b8" stroke-width="9" d="M190 330q785 90 1570 0"/>
  <g class="telefono-latas" stroke="#22163c" stroke-width="8" stroke-linejoin="round">
    <path fill="#c9d2e6" d="M40 250l150-26v196L40 394z"/><path fill="#e5506a" d="M75 246l80-14v180l-80-14z"/><ellipse fill="#8a96b5" cx="42" cy="322" rx="20" ry="72"/>
    <path fill="#c9d2e6" d="M1910 250l-150-26v196l150-26z"/><path fill="#3fb6c9" d="M1875 246l-80-14v180l80-14z"/><ellipse fill="#8a96b5" cx="1908" cy="322" rx="20" ry="72"/>
  </g>
  <g><path fill="#8c5a36" d="M80 720h210v172H80z"/><path fill="#a8703f" d="M80 720h210v34H80z"/><path fill="#d9b06b" d="M168 720h34v172h-34z"/><path fill="#8c5a36" d="M1690 760h180v132h-180z"/><path fill="#a8703f" d="M1690 760h180v28h-180z"/><path fill="#d9b06b" d="M1764 760h30v132h-30z"/></g>
</svg>`

const TAREAS = {
  frase: 'Cada persona empieza una frase',
  dibujo: 'Dibuja lo que te llegó',
  interpretacion: 'Decide qué ves en tu dibujo',
}
const TITULOS = { frase: 'Frase inicial', dibujo: 'Dibujo', interpretacion: 'Lo que vio' }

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
  const escena = nodo('div', 'decorado')
  escena.innerHTML = DESVAN
  titulo.classList.add('decorado-aviso')
  escena.append(titulo, progreso, galeria)
  contenedor.replaceChildren(escena)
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
        nodo('li', 'telefono-paso', indice === 0 ? 'Frase' : indice % 2 ? 'Dibujo' : 'Lo que vio')))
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
      escena.dataset.fase = estado.fase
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
