function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

export function montar(contenedor, api = {}) {
  const escena = nodo('section', 'qp-escena')
  const ronda = nodo('span', 'qp-ronda')
  const titulo = nodo('h3', 'qp-titulo', '¿QUIÉN ES MÁS PROBABLE QUE…?')
  const frase = nodo('p', 'qp-frase')
  const estado = nodo('p', 'qp-estado')
  const resultados = nodo('div', 'qp-resultados')
  escena.append(ronda, titulo, frase, estado, resultados)
  contenedor.replaceChildren(escena)
  return {
    actualizar(datos) {
      if (!datos) return
      ronda.textContent = `PREGUNTA ${datos.ronda} / ${datos.total}`
      frase.textContent = datos.frase
      estado.textContent = datos.fase === 'resultados' ? '¡Así ha votado la familia!' : `${datos.votados} votos secretos · ¡elige en tu mando!`
      resultados.replaceChildren(...datos.resultados.map(({ jugadorId, votos }) => {
        const nombre = api.atriles?.get(jugadorId)?.textContent?.split(' · ')[0] || 'Jugador'
        return nodo('span', 'qp-resultado', `${nombre}: ${votos} ${votos === 1 ? 'voto' : 'votos'}`)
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
