import { crearVisorDibujo } from '/core/cliente/comun/dibujo.js'

function crear(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

export function montar(contenedor, api = {}) {
  const escena = crear('section', 'dibuja-escena')
  const cabecera = crear('header', 'dibuja-cabecera')
  const turno = crear('span', 'dibuja-turno')
  const reloj = crear('strong', 'dibuja-reloj')
  cabecera.append(turno, reloj)
  const mensaje = crear('h3', 'dibuja-mensaje')
  const lienzo = crear('div', 'dibuja-lienzo')
  const visor = crearVisorDibujo(lienzo)
  const galeria = crear('div', 'dibuja-galeria')
  escena.append(cabecera, mensaje, lienzo, galeria)
  contenedor.replaceChildren(escena)
  let visores = []
  function nombre(id) {
    return api.atriles?.get(id)?.textContent?.split(' · ')[0] || 'Jugador'
  }
  function limpiarGaleria() {
    for (const vista of visores) vista.desmontar?.()
    visores = []
    galeria.replaceChildren()
  }
  return {
    actualizar(estado) {
      if (!estado) return
      const mostrandoGaleria = estado.fase === 'galeria'
      turno.textContent = mostrandoGaleria ? 'NUESTRA GALERÍA' : `TURNO ${estado.turno} / ${estado.total}`
      reloj.textContent = estado.fase === 'dibujando' ? `${estado.segundos} s` : ''
      mensaje.textContent = mostrandoGaleria ? '¡Así hemos dibujado!' : estado.fase === 'resultado'
        ? `¡Era ${estado.palabra}!` : `${nombre(estado.dibujante)} está dibujando`
      lienzo.hidden = mostrandoGaleria
      galeria.hidden = !mostrandoGaleria
      if (!mostrandoGaleria) {
        limpiarGaleria()
        visor.actualizar(estado.dibujo || [])
        return
      }
      limpiarGaleria()
      for (const dibujo of estado.galeria) {
        const tarjeta = crear('article', 'dibuja-tarjeta')
        const papel = crear('div', 'dibuja-mini')
        const vista = crearVisorDibujo(papel)
        vista.actualizar(dibujo.dibujo)
        visores.push(vista)
        tarjeta.append(papel, crear('strong', '', dibujo.palabra), crear('span', '', nombre(dibujo.jugadorId)))
        galeria.append(tarjeta)
      }
    },
    desmontar() {
      limpiarGaleria()
      visor.desmontar?.()
      contenedor.replaceChildren()
    },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('dibuja-demo')
  const vista = montar(contenedor)
  vista.actualizar({ fase: 'dibujando', turno: 1, total: 1, segundos: 18, dibujante: 'demo', dibujo: [
    { id: 'demo-1', puntos: [{ x: .2, y: .7 }, { x: .5, y: .2 }, { x: .8, y: .7 }, { x: .2, y: .7 }] },
    { id: 'demo-2', puntos: [{ x: .4, y: .7 }, { x: .4, y: .5 }, { x: .6, y: .5 }, { x: .6, y: .7 }] },
  ] })
  return { desmontar() { contenedor.classList.remove('dibuja-demo'); vista.desmontar() } }
}
