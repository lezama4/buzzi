function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

export function montar(contenedor) {
  const escena = nodo('section', 'fr-escena')
  const cabecera = nodo('header', 'fr-cabecera')
  const ronda = nodo('span', 'fr-ronda')
  const reloj = nodo('strong', 'fr-reloj')
  cabecera.append(ronda, reloj)
  const reto = nodo('h3', 'fr-reto')
  const estado = nodo('p', 'fr-estado')
  const zona = nodo('div', 'fr-zona')
  escena.append(cabecera, reto, estado, zona)
  contenedor.replaceChildren(escena)
  let claveZona = ''

  function pintarParticipantes(lista) {
    zona.replaceChildren(...lista.map(({ nombre, avatar, cpu, listo, omitida }) => {
      const texto = cpu ? '📷 La CPU se ha olvidado la cámara' : listo ? '✅ Foto lista' : omitida ? '🙈 Sin foto' : '⏳ Buscando…'
      const ficha = nodo('div', 'fr-ficha')
      ficha.append(nodo('strong', '', `${avatar} ${nombre}`), nodo('span', '', texto))
      return ficha
    }))
  }

  function pintarFotos(fotos) {
    // Solo se vuelven a crear las imágenes si cambian las fotos o su resultado.
    const clave = JSON.stringify(fotos.map(f => [f.letra, f.datos.length, f.votos, f.nombre]))
    if (clave === claveZona) return
    claveZona = clave
    zona.replaceChildren(...fotos.map(({ letra, datos, votos, nombre, avatar }) => {
      const tarjeta = nodo('figure', 'fr-tarjeta')
      const imagen = nodo('img')
      imagen.src = datos
      imagen.alt = `Foto ${letra}`
      const pie = nodo('figcaption', '', nombre === undefined ? `Foto ${letra}`
        : `${avatar} ${nombre} · ${votos} ${votos === 1 ? 'voto' : 'votos'}`)
      tarjeta.append(nodo('b', 'fr-letra', letra), imagen, pie)
      return tarjeta
    }))
  }

  return {
    actualizar(datos) {
      if (!datos) return
      ronda.textContent = `RETO ${datos.ronda} / ${datos.total}`
      reloj.textContent = datos.fase === 'resultado' ? '' : `${datos.segundos} s`
      reto.textContent = datos.reto ?? ''
      if (datos.fase === 'foto') {
        claveZona = ''
        estado.textContent = 'Haz la foto con tu móvil, sentado. ¡Sin prisa, pero con ganas!'
        pintarParticipantes(datos.participantes ?? [])
        return
      }
      const nadie = !datos.fotos?.length
      estado.textContent = nadie ? 'Nadie ha hecho foto. ¡La próxima será!'
        : datos.fase === 'votando' ? `Vota tu favorita en el móvil (${datos.votados} votos). La tuya no vale.`
          : '¡Así han quedado! Cada voto suma puntos.'
      if (nadie) zona.replaceChildren()
      else pintarFotos(datos.fotos)
    },
    desmontar() { contenedor.replaceChildren() },
  }
}

// Demo sin fotos reales: la ficha de cada jugador.
export function demo(contenedor) {
  contenedor.classList.add('fr-demo')
  const vista = montar(contenedor)
  vista.actualizar({ ronda: 1, total: 1, fase: 'foto', reto: 'Algo redondo', segundos: 30, participantes: [
    { nombre: 'Leire', avatar: '🙂', listo: true }, { nombre: 'Amets', avatar: '😎', listo: false },
    { nombre: 'CPU', avatar: '🤖', cpu: true }] })
  return { desmontar() { contenedor.classList.remove('fr-demo'); vista.desmontar() } }
}
