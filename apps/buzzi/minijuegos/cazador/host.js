// Decorado: un bosque de noche. Las cuatro luces son luciérnagas de colores.
const BOSQUE = `<svg viewBox="0 0 1950 1000" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs><linearGradient id="cazador-noche" x2="0" y2="1"><stop stop-color="#07182e"/><stop offset=".7" stop-color="#0e4343"/><stop offset="1" stop-color="#16604a"/></linearGradient></defs>
  <path fill="url(#cazador-noche)" d="M0 0h1950v1000H0z"/>
  <circle cx="1840" cy="112" r="70" fill="#fdf3cf"/><g fill="#e6d9ad"><circle cx="1818" cy="94" r="14"/><circle cx="1860" cy="136" r="18"/></g>
  <g fill="#0b3436"><path d="M130 1000V180l60-170 60 170v820zM520 1000V330l45-150 45 150v670zM1330 1000V330l45-150 45 150v670zM1720 1000V420l55-140 55 140v580z"/><path d="M30 560l160-330 160 330zM10 760l180-330 180 330zM430 600l135-260 135 260zM410 780l155-280 155 280zM1240 600l135-260 135 260zM1220 780l155-280 155 280zM1640 700l135-240 135 240z"/></g>
  <path fill="#082722" d="M0 880q160-50 330-14t360-6 380 10 400-14 480 20v124H0z"/>
  <path fill="#0d3a2f" d="M0 940q240-40 500-8t520-6 460 6 470-6v74H0z"/>
  <g><path fill="#e8dcc4" d="M150 900h34v52h-34z"/><path fill="#d8433f" d="M112 904q8-58 55-58t55 58z"/><g fill="#fff"><circle cx="148" cy="880" r="8"/><circle cx="178" cy="868" r="7"/><circle cx="196" cy="890" r="6"/></g><path fill="#e8dcc4" d="M1770 916h26v40h-26z"/><path fill="#d8433f" d="M1740 920q6-44 43-44t43 44z"/></g>
</svg>`

const COLORES = ['Azul', 'Naranja', 'Verde', 'Amarillo']
const LUCES = ['azul', 'naranja', 'verde', 'amarilla']

export function montar(contenedor) {
  const estado = document.createElement('p')
  estado.className = 'cazador-estado'
  estado.setAttribute('role', 'status')
  const campo = document.createElement('div')
  campo.className = 'cazador-campo'
  const casillas = COLORES.map((nombre, i) => {
    const casilla = document.createElement('div')
    casilla.dataset.color = i
    // La forma (estilo.css) es la misma que lleva el botón del mando: la luz no depende solo del color.
    casilla.dataset.forma = i
    const rotulo = document.createElement('strong')
    rotulo.textContent = nombre
    casilla.append(rotulo)
    return casilla
  })
  campo.append(...casillas)
  const resumen = document.createElement('p')
  resumen.className = 'cazador-resumen'
  const escena = document.createElement('div')
  escena.className = 'decorado'
  escena.innerHTML = BOSQUE
  estado.classList.add('decorado-aviso')
  escena.append(estado, campo, resumen)
  contenedor.replaceChildren(escena)
  return {
    actualizar({ fase, ronda, totalRondas, objetivo, resultados }) {
      const instruccion = fase === 'luz' ? '¡Atrapa la luz ' + LUCES[objetivo] + '!'
        : fase === 'marcas' ? 'era la ' + LUCES[objetivo] : '¡Atentos!'
      estado.textContent = 'Luz ' + ronda + ' de ' + totalRondas + ' · ' + instruccion
      for (const [i, casilla] of casillas.entries()) casilla.dataset.activa = objetivo === i
      resumen.hidden = fase !== 'marcas'
      resumen.textContent = resultados.map(({ nombre, puntos }) => nombre + ' +' + puntos).join(' · ') || 'Nadie atrapó esta luz.'
    },
    desmontar() { contenedor.replaceChildren() },
  }
}

export function demo(contenedor) {
  const vista = montar(contenedor)
  const ejemplo = { ronda: 1, totalRondas: 1, fase: 'espera', objetivo: null, resultados: [] }
  vista.actualizar(ejemplo)
  const tareas = [
    setTimeout(() => vista.actualizar({ ...ejemplo, fase: 'luz', objetivo: 1 }), 1500),
    setTimeout(() => vista.actualizar({ ...ejemplo, fase: 'marcas', objetivo: 1,
      resultados: [{ nombre: 'Ejemplo', puntos: 85 }] }), 3500),
  ]
  return {
    desmontar() {
      tareas.forEach(clearTimeout)
      vista.desmontar()
    },
  }
}
