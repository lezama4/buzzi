import { crearVisorDibujo } from '/core/cliente/comun/dibujo.js'

function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

const TITULOS = {
  dibujando: '¡Convertid el garabato rosa en un dibujo!',
  titulos: '¡Poned un título a vuestro dibujo!',
  votando: '¡Votad el que más os guste!',
  resultado: '¡Así han quedado los votos!',
}

export function montar(contenedor) {
  const escena = nodo('section', 'garabato-escena')
  const cabecera = nodo('h3', 'garabato-cabecera')
  const estado = nodo('p', 'garabato-estado')
  const cuerpo = nodo('div', 'garabato-cuerpo')
  escena.append(cabecera, estado, cuerpo)
  contenedor.replaceChildren(escena)
  let visores = []
  let clave

  function limpiar() {
    for (const visor of visores) visor.desmontar()
    visores = []
    cuerpo.replaceChildren()
  }

  function pintarDibujos(dibujos) {
    // Solo se vuelve a pintar si cambia la lista: los cambios de segundos no tocan los lienzos.
    const nueva = JSON.stringify(dibujos.map(d => [d.letra, d.votos, d.ganador]))
    if (nueva === clave) return
    clave = nueva
    limpiar()
    cuerpo.dataset.cantidad = dibujos.length
    for (const dibujo of dibujos) {
      const tarjeta = nodo('article', 'garabato-tarjeta')
      tarjeta.dataset.ganador = Boolean(dibujo.ganador)
      tarjeta.append(nodo('strong', 'garabato-letra', dibujo.letra))
      const visor = crearVisorDibujo(tarjeta)
      visor.actualizar(dibujo.dibujo)
      visores.push(visor)
      tarjeta.append(nodo('span', 'garabato-titulo', dibujo.titulo))
      if (dibujo.nombre !== undefined) {
        tarjeta.append(nodo('span', 'garabato-autor', `${dibujo.avatar} ${dibujo.nombre}`),
          nodo('span', 'garabato-votos', `${dibujo.votos} ${dibujo.votos === 1 ? 'voto' : 'votos'}`))
      }
      cuerpo.append(tarjeta)
    }
  }

  return {
    actualizar(datos) {
      if (!datos?.fase) return
      cabecera.textContent = TITULOS[datos.fase] ?? ''
      const segundos = datos.segundos === undefined ? '' : ` · ${datos.segundos} s`
      if (datos.fase === 'dibujando') {
        estado.textContent = `${datos.listos} de ${datos.total} ya han dibujado${segundos}`
        const nueva = 'g' + JSON.stringify(datos.garabato)
        if (nueva !== clave) {
          clave = nueva
          limpiar()
          cuerpo.dataset.cantidad = 1
          const visor = crearVisorDibujo(cuerpo)
          visor.actualizar(datos.garabato)
          visores.push(visor)
        }
      } else if (datos.fase === 'titulos') {
        estado.textContent = `${datos.listos} de ${datos.total} con título${segundos}`
      } else if (datos.fase === 'votando') {
        estado.textContent = `${datos.votados} de ${datos.total} han votado${segundos}`
        pintarDibujos(datos.dibujos)
      } else if (datos.fase === 'resultado') {
        estado.textContent = 'El más votado se lleva la gloria.'
        pintarDibujos(datos.dibujos)
      }
    },
    desmontar() {
      limpiar()
      contenedor.replaceChildren()
    },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('garabato-demo')
  const vista = montar(contenedor)
  const espiral = [{ id: 'g0', puntos: Array.from({ length: 24 }, (_, i) => ({
    x: .5 + (.05 + i * .014) * Math.cos(i / 3), y: .5 + (.05 + i * .014) * Math.sin(i / 3) })) }]
  vista.actualizar({ fase: 'dibujando', segundos: 30, listos: 1, total: 3, garabato: espiral })
  const cambio = setTimeout(() => vista.actualizar({ fase: 'votando', segundos: 12, votados: 1, total: 3, dibujos: [
    { letra: 'A', titulo: 'Caracol veloz', dibujo: espiral },
    { letra: 'B', titulo: 'Mi obra maestra', dibujo: [...espiral, { id: 'a', puntos: [{ x: .2, y: .2 }, { x: .8, y: .3 }] }] },
  ] }), 3500)
  return { desmontar() { clearTimeout(cambio); contenedor.classList.remove('garabato-demo'); vista.desmontar() } }
}
