import { INPUT, MANDO } from '../../core/compartido/eventos.js'

export function montar(contenedor, api) {
  contenedor.classList.add('app-obstaculos')
  const titulo = document.createElement('h2')
  titulo.className = 'obstaculos-mando-titulo'
  const texto = document.createElement('p')
  texto.className = 'obstaculos-mando-texto'
  const direcciones = document.createElement('div')
  direcciones.className = 'obstaculos-direcciones'
  function boton(etiqueta, clase, input) {
    const elemento = document.createElement('button')
    elemento.type = 'button'
    elemento.className = clase
    elemento.textContent = etiqueta
    elemento.addEventListener('click', () => api.enviar(input))
    return elemento
  }
  const izquierda = boton('← Izquierda', 'obstaculos-izquierda', { tipo: INPUT.MOVER, x: -1, y: 0 })
  const derecha = boton('Derecha →', 'obstaculos-derecha', { tipo: INPUT.MOVER, x: 1, y: 0 })
  direcciones.append(izquierda, derecha)
  const saltar = boton('¡Saltar!', 'obstaculos-saltar', { tipo: INPUT.SALTAR })
  const trampa = boton('👻 ¡Trampa!', 'obstaculos-trampa', { tipo: INPUT.SABOTAJE, valor: 'trampa' })
  contenedor.replaceChildren(titulo, texto, direcciones, saltar, trampa)
  let alertaAnterior = false
  return {
    actualizar({ mando }) {
      if (!mando || ![MANDO.PULSADOR, MANDO.CRUCETA, MANDO.FANTASMA].includes(mando.modo)) {
        titulo.textContent = 'Carrera de obstáculos'
        texto.textContent = mando?.texto || 'Mira la tele'
        direcciones.hidden = saltar.hidden = trampa.hidden = true
        alertaAnterior = false
        return
      }
      const fantasma = mando.modo === MANDO.FANTASMA
      const sencillo = mando.modo === MANDO.PULSADOR
      titulo.textContent = fantasma ? '¡Eres fantasma!' : mando.hecho ? '¡Has llegado!' : '¡Corre y salta!'
      texto.textContent = fantasma ? (mando.confirmacion || (mando.hecho ? 'Espera un momento para otra trampa' : 'Activa una trampa'))
        : mando.hecho ? 'Mira la tele' : mando.frenadoPor ? `¡${mando.frenadoPor} te frenó!` :
          `Carril ${mando.carril + 1} · ${Math.round(mando.distancia)} m${mando.alerta ? ' · ¡Salta!' : ''}`
      direcciones.hidden = fantasma || sencillo || Boolean(mando.hecho)
      saltar.hidden = fantasma || Boolean(mando.hecho)
      trampa.hidden = !fantasma
      trampa.disabled = Boolean(mando.hecho)
      izquierda.disabled = mando.carril === 0
      derecha.disabled = mando.carril === 2
      if (!fantasma && mando.alerta && !alertaAnterior) api.vibrar?.(35)
      alertaAnterior = !fantasma && Boolean(mando.alerta)
    },
    desmontar() { contenedor.replaceChildren() },
  }
}
