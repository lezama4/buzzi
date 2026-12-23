function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

export function montar(contenedor) {
  const escena = nodo('section', 'qp-escena')
  const ronda = nodo('span', 'qp-ronda')
  const frase = nodo('p', 'qp-frase')
  const estado = nodo('p', 'qp-estado')
  const resultados = nodo('div', 'qp-resultados')
  escena.append(ronda, frase, estado, resultados)
  contenedor.replaceChildren(escena)
  return {
    actualizar(datos) {
      if (!datos) return
      ronda.textContent = `PREGUNTA ${datos.ronda} / ${datos.total}`
      frase.textContent = datos.frase
      estado.textContent = datos.fase === 'resultados' ? '¡Así ha votado la familia! Los más votados suman puntos.' : `${datos.votados} ${datos.votados === 1 ? 'voto secreto' : 'votos secretos'} · ¡elige en tu mando!`
      resultados.replaceChildren(...datos.resultados.map(({ nombre, avatar, votos, mayoria }) => {
        const chip = nodo('span', 'qp-resultado', `${avatar ?? ''} ${nombre}: ${votos} ${votos === 1 ? 'voto' : 'votos'}`)
        chip.dataset.mayoria = Boolean(mayoria)
        return chip
      }))
    },
    desmontar() { contenedor.replaceChildren() },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('qp-demo')
  const vista = montar(contenedor)
  vista.actualizar({ ronda: 1, total: 1, frase: 'organice una fiesta para las estrellas?', fase: 'votando', votados: 2, resultados: [] })
  return { desmontar() { contenedor.classList.remove('qp-demo'); vista.desmontar() } }
}
