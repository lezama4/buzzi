import { crearVisorDibujo } from '/core/cliente/comun/dibujo.js'

function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

export function montar(contenedor) {
  const escena = nodo('section', 'ciegas-escena')
  const cabecera = nodo('h3', 'ciegas-cabecera')
  const estado = nodo('p', 'ciegas-estado')
  const cuerpo = nodo('div', 'ciegas-cuerpo')
  escena.append(cabecera, estado, cuerpo)
  contenedor.replaceChildren(escena)
  // Una tarjeta por letra: se crean una vez y luego solo se repintan los lienzos.
  const tarjetas = new Map()

  function tarjetaDe(letra) {
    if (tarjetas.has(letra)) return tarjetas.get(letra)
    const marco = nodo('article', 'ciegas-tarjeta')
    marco.append(nodo('strong', 'ciegas-letra', letra))
    const visor = crearVisorDibujo(marco)
    const autor = nodo('span', 'ciegas-autor')
    const votos = nodo('span', 'ciegas-votos')
    marco.append(autor, votos)
    cuerpo.append(marco)
    const tarjeta = { marco, visor, autor, votos }
    tarjetas.set(letra, tarjeta)
    return tarjeta
  }

  function limpiar() {
    for (const { visor } of tarjetas.values()) visor.desmontar()
    tarjetas.clear()
    cuerpo.replaceChildren()
  }

  return {
    actualizar(datos) {
      if (!datos?.fase || !Array.isArray(datos.dibujos)) return
      const segundos = datos.segundos === undefined ? '' : ` · ${datos.segundos} s`
      cabecera.textContent = datos.fase === 'resultado' ? `Era: ${datos.cosa}` : `Dibujad sin mirar: ${datos.cosa}`
      if (datos.fase === 'dibujando') estado.textContent = 'El móvil no enseña nada. ¡Aquí se ve todo!' + segundos
      else if (datos.fase === 'votando') estado.textContent = `¿Cuál es el más gracioso? ${datos.votados} de ${datos.total} han votado${segundos}`
      else estado.textContent = '¡Y los artistas eran...!'
      cuerpo.dataset.cantidad = datos.dibujos.length
      for (const dibujo of datos.dibujos) {
        const tarjeta = tarjetaDe(dibujo.letra)
        tarjeta.visor.actualizar(dibujo.dibujo)
        const revelado = dibujo.nombre !== undefined
        tarjeta.marco.dataset.ganador = Boolean(dibujo.ganador)
        tarjeta.autor.hidden = tarjeta.votos.hidden = !revelado
        if (!revelado) continue
        tarjeta.autor.textContent = `${dibujo.avatar} ${dibujo.nombre}`
        tarjeta.votos.textContent = `${dibujo.votos} ${dibujo.votos === 1 ? 'voto' : 'votos'}`
      }
    },
    desmontar() {
      limpiar()
      contenedor.replaceChildren()
    },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('ciegas-demo')
  const vista = montar(contenedor)
  const casa = [{ id: 'a', puntos: [{ x: .25, y: .8 }, { x: .2, y: .45 }, { x: .5, y: .2 }, { x: .75, y: .5 }, { x: .7, y: .85 }] }]
  const sol = [{ id: 'b', puntos: Array.from({ length: 12 }, (_, i) => ({
    x: .5 + (.22 + (i % 2) * .08) * Math.cos(i / 1.8), y: .5 + (.22 + (i % 3) * .05) * Math.sin(i / 1.8) })) }]
  vista.actualizar({ fase: 'dibujando', cosa: 'una casa', segundos: 20, dibujos: [{ letra: 'A', dibujo: casa.map(t => ({ ...t, puntos: t.puntos.slice(0, 3) })) }, { letra: 'B', dibujo: [] }] })
  const cambio = setTimeout(() => vista.actualizar({ fase: 'votando', cosa: 'una casa', segundos: 12, votados: 1, total: 2,
    dibujos: [{ letra: 'A', dibujo: casa }, { letra: 'B', dibujo: sol }] }), 3500)
  return { desmontar() { clearTimeout(cambio); contenedor.classList.remove('ciegas-demo'); vista.desmontar() } }
}
