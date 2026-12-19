function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

export function montar(contenedor) {
  const escena = nodo('section', 'compara-escena')
  const cabecera = nodo('header', 'compara-cabecera')
  const ronda = nodo('span', 'compara-ronda')
  const indicador = nodo('span', 'compara-indicador')
  cabecera.append(ronda, indicador)
  const pregunta = nodo('h3', 'compara-pregunta')
  const opciones = nodo('div', 'compara-opciones')
  escena.append(cabecera, pregunta, opciones)
  contenedor.replaceChildren(escena)
  return {
    actualizar(estado) {
      if (!estado) return
      ronda.textContent = `RONDA ${estado.ronda} / ${estado.total}`
      const resultado = estado.fase === 'resultados'
      indicador.textContent = resultado ? (estado.ordenar ? 'SOLUCIÓN · MENOR → MAYOR' : 'LA CANTIDAD MAYOR') : '¡ELIGE EN TU MANDO!'
      pregunta.textContent = `${estado.icono || '⭐'}  ${estado.pregunta}`
      const objetos = estado.objetos.map((objeto, indice) => ({ ...objeto, indice }))
      if (resultado && estado.ordenar) objetos.sort((a, b) => a.valor - b.valor)
      const mayor = resultado ? Math.max(...objetos.map(objeto => objeto.valor)) : null
      opciones.replaceChildren(...objetos.map((objeto, posicion) => {
        const correcta = resultado && !estado.ordenar && objeto.valor === mayor
        const tarjeta = nodo('article', `compara-opcion color-${objeto.indice}${correcta ? ' correcta' : ''}`)
        const numero = nodo('span', 'compara-numero', String(resultado && estado.ordenar ? posicion + 1 : objeto.indice + 1))
        const nombre = nodo('strong', 'compara-nombre', objeto.etiqueta)
        tarjeta.append(numero, nombre)
        if (resultado) tarjeta.append(nodo('span', 'compara-valor', `${correcta ? '¡LA MAYOR! ' : ''}= ${objeto.valor} ${objeto.unidad}`))
        return tarjeta
      }))
    },
    desmontar() { contenedor.replaceChildren() },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('compara-demo')
  const vista = montar(contenedor)
  vista.actualizar({ ronda: 1, total: 1, fase: 'jugando', icono: '🌟', pregunta: '¿Qué grupo tiene más estrellas?',
    objetos: [{ etiqueta: '1 paquete de 2 estrellas' }, { etiqueta: '2 paquetes de 3 estrellas' },
      { etiqueta: '3 paquetes de 3 estrellas' }, { etiqueta: '2 paquetes de 5 estrellas' }] })
  return { desmontar() { contenedor.classList.remove('compara-demo'); vista.desmontar() } }
}
