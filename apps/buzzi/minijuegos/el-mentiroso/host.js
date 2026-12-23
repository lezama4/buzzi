const ROTULOS = {
  inventar: ['01 · LAS COARTADAS', 'Inventa una respuesta en tu mando. La tele no la verá todavía.'],
  votar: ['02 · EL INTERROGATORIO', 'Hay una respuesta verdadera. Vota en tu mando.'],
  revelar: ['03 · CASO RESUELTO', 'Una era verdad. ¿Quién se creyó las otras?'],
}

function nodo(tipo, clase, texto) {
  const pieza = document.createElement(tipo)
  pieza.className = clase
  if (texto !== undefined) pieza.textContent = texto
  return pieza
}

function carta(opcion, indice, revelar) {
  const ficha = nodo('li', 'mentiroso-carta')
  ficha.append(nodo('span', 'mentiroso-letra', String.fromCharCode(65 + indice)))
  const cuerpo = nodo('div', 'mentiroso-cuerpo-carta')
  cuerpo.append(nodo('strong', 'mentiroso-respuesta', opcion.etiqueta))
  if (revelar) {
    const autor = opcion.correcta ? 'La verdad' : opcion.autores.join(' y ') || 'Mentira de la tele'
    const votos = opcion.votos === 1 ? '1 voto' : opcion.votos + ' votos'
    cuerpo.append(nodo('small', 'mentiroso-autor', autor + ' · ' + votos))
    if (opcion.correcta) ficha.classList.add('mentiroso-verdad')
  }
  ficha.append(cuerpo)
  return ficha
}

export function montar(contenedor) {
  const plato = nodo('section', 'mentiroso-plato')
  const cabeza = nodo('header', 'mentiroso-cabecera')
  const marca = nodo('strong', 'mentiroso-marca', 'El mentiroso')
  const ronda = nodo('span', 'mentiroso-ronda')
  const reloj = nodo('span', 'mentiroso-reloj')
  cabeza.append(marca, ronda, reloj)

  const protagonista = nodo('figure', 'mentiroso-protagonista')
  const figura = nodo('img', 'mentiroso-micro')
  figura.src = '/core/cliente/comun/presentador.svg'
  figura.alt = ''
  const foco = nodo('span', 'mentiroso-avatar')
  foco.setAttribute('aria-hidden', 'true')
  const lupa = nodo('span', 'mentiroso-lupa')
  lupa.setAttribute('aria-hidden', 'true')
  const pie = nodo('figcaption', 'mentiroso-figura-pie')
  const rotulo = nodo('span', 'mentiroso-folio')
  pie.append(rotulo)
  protagonista.append(lupa, figura, foco, pie)

  const panel = nodo('div', 'mentiroso-panel')
  const fase = nodo('div', 'mentiroso-fase')
  const pregunta = nodo('h2', 'mentiroso-pregunta')
  const pista = nodo('p', 'mentiroso-pista')
  const opciones = nodo('ol', 'mentiroso-opciones')
  const concursantes = nodo('ul', 'mentiroso-concursantes')
  panel.append(fase, pregunta, pista, opciones)
  const escena = nodo('div', 'mentiroso-escena')
  escena.append(protagonista, panel)
  plato.append(cabeza, escena, concursantes)
  contenedor.replaceChildren(plato)

  let anterior
  return {
    actualizar(estado) {
      if (!estado || !ROTULOS[estado.fase]) return
      reloj.textContent = estado.segundos + ' s'
      const { segundos, ...tablero } = estado
      const clave = JSON.stringify(tablero)
      if (clave === anterior) return
      anterior = clave
      plato.dataset.fase = estado.fase
      ronda.textContent = 'Expediente ' + estado.ronda + ' / ' + estado.total
      fase.textContent = ROTULOS[estado.fase][0]
      pista.textContent = ROTULOS[estado.fase][1]
      pregunta.textContent = estado.pregunta
      const revelar = estado.fase === 'revelar'
      opciones.replaceChildren(...estado.opciones.map((opcion, indice) => carta(opcion, indice, revelar)))
      opciones.hidden = !estado.opciones.length
      const maximo = Math.max(0, ...estado.participantes.map(persona => persona.puntos ?? 0))
      const destacados = revelar && maximo ? estado.participantes.filter(persona => persona.puntos === maximo) : []
      const estrella = destacados.length === 1 ? destacados[0] : null
      figura.hidden = Boolean(estrella)
      foco.hidden = !estrella
      foco.textContent = estrella?.avatar || '⭐'
      rotulo.textContent = estrella ? estrella.nombre : 'Agencia de coartadas'
      concursantes.replaceChildren(...estado.participantes.map(({ nombre, avatar, listo, puntos }) => {
        const ficha = nodo('li', 'mentiroso-concursante')
        ficha.append(nodo('span', 'mentiroso-nombre', (avatar || '●') + ' ' + nombre))
        const detalle = revelar ? '+' + puntos + ' base' : listo ? '✓ Listo' : 'Pendiente'
        ficha.append(nodo('small', 'mentiroso-enviado', detalle))
        ficha.dataset.listo = listo || revelar
        return ficha
      }))
    },
    desmontar() { contenedor.replaceChildren() },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('mentiroso-demo')
  const vista = montar(contenedor)
  const participantes = [
    { id: 'm1', nombre: 'Sol', avatar: '🦊', listo: true },
    { id: 'm2', nombre: 'Luna', avatar: '🐼', listo: false },
  ]
  const estado = {
    ronda: 1, total: 1, fase: 'inventar', pregunta: 'Hay 3 cajas con 4 fichas cada una. ¿Cuántas fichas hay?',
    segundos: 8, opciones: [], participantes,
  }
  const cartas = ['10 fichas', '12 fichas', '14 fichas'].map((etiqueta, indice) => ({
    valor: 'demo-' + indice, etiqueta,
  }))
  vista.actualizar(estado)
  const votar = setTimeout(() => vista.actualizar({ ...estado, fase: 'votar', segundos: 6, opciones: cartas }), 2000)
  const revelar = setTimeout(() => vista.actualizar({
    ...estado, fase: 'revelar', segundos: 3,
    opciones: cartas.map((opcion, indice) => ({
      ...opcion, correcta: indice === 1, autores: indice === 0 ? ['Sol'] : [], votos: indice === 1 ? 1 : 0,
    })),
    participantes: participantes.map((persona, indice) => ({ ...persona, listo: true, puntos: indice ? 100 : 0 })),
  }), 5000)
  return { desmontar() {
    clearTimeout(votar)
    clearTimeout(revelar)
    contenedor.classList.remove('mentiroso-demo')
    vista.desmontar()
  } }
}
