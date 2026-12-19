import { INPUT } from '../../core/compartido/eventos.js'

export function montar(contenedor, api) {
  contenedor.classList.add('app-carriles')
  const titulo = document.createElement('h2')
  titulo.className = 'carriles-mando-titulo'
  titulo.textContent = '¡Corre y esquiva!'
  const texto = document.createElement('p')
  texto.className = 'carriles-mando-texto'
  const mitades = document.createElement('div')
  mitades.className = 'carriles-mitades'
  function boton(textoBoton, clase, input) {
    const elemento = document.createElement('button')
    elemento.type = 'button'
    elemento.className = clase
    elemento.textContent = textoBoton
    elemento.addEventListener('click', () => api.enviar(input))
    return elemento
  }
  const izquierda = boton('← Izquierda', 'carriles-izquierda', { tipo: INPUT.MOVER, x: -1, y: 0 })
  const derecha = boton('Derecha →', 'carriles-derecha', { tipo: INPUT.MOVER, x: 1, y: 0 })
  const saltar = boton('¡Saltar!', 'carriles-saltar', { tipo: INPUT.SALTAR })
  mitades.append(izquierda, derecha)
  contenedor.replaceChildren(titulo, texto, mitades, saltar)
  return {
    actualizar({ mando }) {
      if (!mando || mando.modo !== 'cruceta') {
        titulo.textContent = 'Huida por carriles'
        texto.textContent = mando?.texto || 'Mira la tele'
        mitades.hidden = saltar.hidden = true
        return
      }
      titulo.textContent = mando.hecho ? '¡Has llegado!' : '¡Corre y esquiva!'
      texto.textContent = `Carril ${mando.carril + 1} · ${Math.round(mando.distancia)} m · 🪙 ${mando.monedas}`
      mitades.hidden = Boolean(mando.hecho)
      saltar.hidden = Boolean(mando.hecho || mando.control === 'sencillo')
      izquierda.disabled = mando.carril === 0
      derecha.disabled = mando.carril === 2
      if (mando.control === 'sencillo' && !mando.hecho) texto.textContent += ' · Salto automático'
    },
    desmontar() { contenedor.replaceChildren() },
  }
}
