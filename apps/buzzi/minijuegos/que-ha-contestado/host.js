const COLORES = ['azul', 'naranja', 'verde', 'amarillo']

function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

export function montar(contenedor) {
  const escena = nodo('section', 'qc-escena')
  const ronda = nodo('span', 'qc-ronda')
  const quien = nodo('p', 'qc-quien')
  const pregunta = nodo('h2', 'qc-pregunta')
  const opciones = nodo('ol', 'qc-opciones')
  const estado = nodo('p', 'qc-estado')
  escena.append(ronda, quien, pregunta, opciones, estado)
  contenedor.replaceChildren(escena)
  return {
    actualizar(datos) {
      if (!datos?.protagonista) return
      const revelando = datos.fase === 'revelacion'
      escena.dataset.fase = datos.fase
      ronda.textContent = `RONDA ${datos.ronda} / ${datos.total}`
      quien.textContent = `${datos.protagonista.avatar ?? ''} ${datos.protagonista.nombre} contesta`.trim()
      pregunta.textContent = datos.pregunta
      opciones.replaceChildren(...datos.opciones.map((texto, indice) => {
        const tarjeta = nodo('li', `qc-opcion qc-${COLORES[indice]}`)
        // La misma forma que el botón del mando (estilo.css).
        tarjeta.dataset.forma = indice
        tarjeta.append(nodo('strong', 'qc-texto', texto))
        const quienes = nodo('span', 'qc-eligieron')
        if (revelando && !datos.anulada) {
          const elegido = datos.resultados.filter(r => r.eleccion === indice)
          quienes.textContent = elegido.map(r => r.avatar || r.nombre).join(' ')
          tarjeta.dataset.correcta = indice === datos.respuesta
          if (indice === datos.respuesta) tarjeta.prepend(nodo('span', 'qc-sello', '¡Esta!'))
        }
        tarjeta.append(quienes)
        return tarjeta
      }))
      if (datos.anulada) {
        estado.textContent = `${datos.protagonista.nombre} no ha contestado: ronda sin puntos.`
      } else if (revelando) {
        const aciertos = datos.resultados.filter(r => r.acierto)
        estado.textContent = aciertos.length
          ? `Aciertan: ${aciertos.map(r => r.nombre).join(', ')}`
          : `¡Nadie lo ha adivinado! ${datos.protagonista.nombre} es un misterio.`
      } else {
        estado.textContent = `${datos.listos.length} ${datos.listos.length === 1 ? 'respuesta' : 'respuestas'} en secreto · ¡elegid en vuestro mando!`
      }
    },
    desmontar() { contenedor.replaceChildren() },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('qc-demo')
  const vista = montar(contenedor)
  const base = {
    ronda: 1, total: 1, fase: 'jugando', pregunta: '¿Qué superpoder elegiría?',
    opciones: ['Volar', 'Invisibilidad', 'Super fuerza', 'Leer mentes'],
    protagonista: { id: 'a', nombre: 'Sol', avatar: '🦊' }, listos: ['a'], respuesta: null, resultados: [],
  }
  vista.actualizar(base)
  const revelar = setTimeout(() => vista.actualizar({
    ...base, fase: 'revelacion', respuesta: 0, listos: ['a', 'b'],
    resultados: [{ jugadorId: 'b', nombre: 'Luna', avatar: '🐼', eleccion: 0, acierto: true }],
  }), 4000)
  return { desmontar() { clearTimeout(revelar); contenedor.classList.remove('qc-demo'); vista.desmontar() } }
}
