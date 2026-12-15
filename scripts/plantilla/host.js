// Dibuja el estado recibido sin insertar HTML procedente de los jugadores.
export function montar(contenedor, api) {
  const lista = document.createElement('ul')
  const ganador = document.createElement('p')
  contenedor.append(lista, ganador)
  return {
    actualizar(estado) {
      lista.replaceChildren()
      for (const [jugador, pulsaciones] of Object.entries(estado.pulsaciones)) {
        const fila = document.createElement('li')
        fila.textContent = `${jugador}: ${pulsaciones}`
        lista.append(fila)
      }
      ganador.textContent = estado.ganador ? `Ganador: ${estado.ganador}` : ''
    },
    evento(tipo, datos) {},
    desmontar() {
      lista.remove()
      ganador.remove()
    },
  }
}

// La demostración es ficticia y se detiene al desmontarla o al llegar a ocho segundos.
export function demo(contenedor, api) {
  const lista = document.createElement('ul')
  const barras = ['Ana', 'Leo', 'Sol'].map(nombre => {
    const fila = document.createElement('li')
    const etiqueta = document.createElement('span')
    const barra = document.createElement('progress')
    etiqueta.textContent = `${nombre} `
    barra.max = 8
    barra.value = 0
    fila.append(etiqueta, barra)
    lista.append(fila)
    return barra
  })
  contenedor.append(lista)
  let segundos = 0
  const intervalo = setInterval(() => {
    segundos++
    barras.forEach((barra, indice) => {
      barra.value = Math.max(0, segundos - indice)
    })
    if (segundos >= 8) clearInterval(intervalo)
  }, 1000)
  return {
    desmontar() {
      clearInterval(intervalo)
      lista.remove()
    },
  }
}
