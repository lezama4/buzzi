export function montar(contenedor) {
  const contador = document.createElement('p')
  contenedor.append(contador)
  return {
    actualizar({ pulsaciones, total }) { contador.textContent = pulsaciones + ' / ' + total },
    evento() {},
    desmontar() { contador.remove() },
  }
}

export function demo(contenedor) {
  const ejemplo = document.createElement('p')
  ejemplo.textContent = 'Demo: 1 / 3'
  contenedor.append(ejemplo)
  return { desmontar() { ejemplo.remove() } }
}
