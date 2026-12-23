const efectos = new WeakMap()

export function nodo(etiqueta, clase, texto) {
  const elemento = document.createElement(etiqueta)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

export function animar(elemento, efecto, ms = 0, alTerminar) {
  clearTimeout(efectos.get(elemento))
  delete elemento.dataset.efecto
  if (!efecto) return
  // Reinicia el CSS cuando llegan dos veces seguidas el mismo efecto.
  void elemento.offsetWidth
  elemento.dataset.efecto = efecto
  if (ms > 0) efectos.set(elemento, setTimeout(() => {
    delete elemento.dataset.efecto
    alTerminar?.()
  }, ms))
}

// Con los mismos puntos se comparte puesto (1.º, 1.º, 3.º): así el orden
// de la lista no decide quién gana un empate.
export function puestoDe(marcador, indice) {
  const puntos = marcador[indice].puntos
  return marcador.findIndex(entrada => entrada.puntos === puntos) + 1
}

export function pintarMarcador(lista, marcador, jugadores, final, sinVictoria = false) {
  const maximo = Math.max(1, ...marcador.flatMap(({ puntos, puntosAntes }) => [puntos, puntosAntes]))
  const ordenAntes = [...marcador].sort((a, b) => b.puntosAntes - a.puntosAntes)
  const porcentaje = valor => Math.max(0, valor) / maximo * 100 + '%'
  lista.style.setProperty('--filas', marcador.length)
  lista.replaceChildren(...marcador.map((entrada, indice) => {
    const { jugadorId, puntos, puntosAntes } = entrada
    const jugador = jugadores.find(({ id }) => id === jugadorId)
    // En la feria el puesto y los tickets vienen ya calculados por el servidor.
    const carrera = typeof entrada.victoriaCarrera === 'boolean'
    const fila = nodo('li', final && !sinVictoria && indice < 3 ? 'escalon' : '')
    fila.style.setProperty('--color-jugador', jugador?.color ?? '#9f8afe')
    const puesto = carrera ? entrada.puesto : puestoDe(marcador, indice)
    // La altura y el metal del escalón salen del puesto: quienes empatan quedan a la misma altura.
    fila.dataset.puesto = puesto
    fila.append(
      nodo('span', 'puesto', puesto + '.º'),
      nodo('span', 'avatar', jugador?.avatar ?? ''),
      nodo('strong', 'nombre', jugador?.nombre ?? 'Jugador'),
      nodo('strong', 'puntos', carrera ? entrada.tickets + (entrada.tickets === 1 ? ' ticket' : ' tickets') : puntos + ' pts'),
    )
    if (!final) {
      fila.style.setProperty('--desde-fila', ordenAntes.indexOf(entrada))
      fila.style.setProperty('--hasta-fila', indice)
      const barra = nodo('span', 'barra-puntos')
      barra.setAttribute('aria-hidden', 'true')
      barra.style.setProperty('--desde-puntos', porcentaje(puntosAntes))
      barra.style.setProperty('--hasta-puntos', porcentaje(puntos))
      const pista = nodo('span', 'pista-puntos')
      pista.append(barra)
      fila.append(pista)
    }
    return fila
  }))
}

const svgNS = 'http://www.w3.org/2000/svg'

export function iniciarCuentaAtras(elemento, segundos, tic, terminar) {
  const svg = document.createElementNS(svgNS, 'svg')
  svg.setAttribute('viewBox', '0 0 100 100')
  svg.setAttribute('aria-hidden', 'true')
  const aros = ['fondo-cuenta', 'avance-cuenta'].map(clase => {
    const aro = document.createElementNS(svgNS, 'circle')
    aro.setAttribute('class', clase)
    aro.setAttribute('cx', '50')
    aro.setAttribute('cy', '50')
    aro.setAttribute('r', '44')
    aro.setAttribute('pathLength', '100')
    return aro
  })
  const [, avance] = aros
  svg.append(...aros)
  const cifra = nodo('span')
  elemento.classList.add('cuenta-atras')
  elemento.replaceChildren(svg, cifra)
  const duracion = Number.isFinite(segundos) ? Math.max(0, segundos) * 1000 : 0
  const fin = performance.now() + duracion
  let ultimo
  function dibujar() {
    const ms = Math.max(0, fin - performance.now())
    avance.style.strokeDashoffset = duracion ? 100 - 100 * ms / duracion : 100
    const restantes = Math.ceil(ms / 1000)
    if (restantes !== ultimo) {
      cifra.textContent = restantes
      if (restantes > 0 && restantes <= 5) tic()
      ultimo = restantes
    }
    if (!restantes) {
      clearInterval(intervalo)
      terminar()
    }
  }
  const intervalo = setInterval(dibujar, 100)
  dibujar()
  return () => clearInterval(intervalo)
}
