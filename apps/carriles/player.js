import { INPUT } from '../../core/compartido/eventos.js'

export function montar(contenedor, api) {
  contenedor.classList.add('app-carriles')
  const titulo = document.createElement('h2')
  titulo.className = 'carriles-mando-titulo'
  titulo.textContent = '¡Corre y esquiva!'
  const texto = document.createElement('p')
  texto.className = 'carriles-mando-texto'
  const vistaCarrera = document.createElement('div')
  vistaCarrera.className = 'carriles-mando-3d'
  const estado3d = document.createElement('p')
  estado3d.className = 'carriles-mando-3d-estado'
  estado3d.textContent = 'Preparando la vista de carrera…'
  estado3d.setAttribute?.('role', 'status')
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
  const empujar = boton('Empujar', 'carriles-empujar', { tipo: INPUT.SABOTAJE, valor: 'empujar' })
  const acciones = document.createElement('div')
  acciones.className = 'carriles-acciones'
  acciones.append(saltar, empujar)
  mitades.append(izquierda, derecha)
  contenedor.replaceChildren(titulo, texto, mitades, acciones, vistaCarrera, estado3d)
  let vision
  let carrera
  let intentado = false
  let desmontado = false
  function sin3d() {
    if (desmontado) return
    const anterior = vision
    vision = null
    anterior?.desmontar()
    vistaCarrera.replaceChildren()
    contenedor.classList.remove('carriles-con-3d')
    estado3d.textContent = 'Vista 3D no disponible; controles activos.'
  }
  function iniciar3d(id) {
    if (intentado || !id) return
    intentado = true
    import('./escena3d.js').then(modulo => {
      if (desmontado) return
      try {
        vision = modulo.montarMando3d(vistaCarrera, id, sin3d)
        contenedor.classList.add('carriles-con-3d')
        estado3d.textContent = ''
        if (carrera) vision.actualizar(carrera)
      } catch { sin3d() }
    }).catch(sin3d)
  }
  return {
    actualizar({ mando, estado, yo }) {
      carrera = estado?.carrera
      if (carrera && yo?.id) iniciar3d(yo.id)
      if (carrera && vision) vision.actualizar(carrera)
      if (!mando || mando.modo !== 'cruceta') {
        titulo.textContent = 'Huida por carriles'
        texto.textContent = mando?.texto || 'Mira la tele'
        mitades.hidden = acciones.hidden = true
        return
      }
      const { rival, espera } = mando.empujon ?? {}
      titulo.textContent = mando.hecho ? '¡Has llegado!'
        : mando.empujadoPor ? `¡${mando.empujadoPor} te ha empujado!` : '¡Corre y esquiva!'
      texto.textContent = `Carril ${mando.carril + 1} · ${Math.round(mando.distancia)} m · 🪙 ${mando.monedas}`
      mitades.hidden = Boolean(mando.hecho)
      acciones.hidden = Boolean(mando.hecho)
      saltar.hidden = mando.control === 'sencillo'
      empujar.disabled = Boolean(espera) || !rival
      empujar.textContent = espera ? `Empujar en ${espera}` : rival ? `¡Empuja a ${rival}!` : 'Empujar'
      izquierda.disabled = mando.carril === 0
      derecha.disabled = mando.carril === 2
      if (mando.control === 'sencillo' && !mando.hecho) texto.textContent += ' · Salto automático'
    },
    desmontar() { desmontado = true; vision?.desmontar(); contenedor.classList.remove('carriles-con-3d'); contenedor.replaceChildren() },
  }
}
