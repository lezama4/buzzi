// Decorado: un robot de laboratorio con cuatro paneles en la barriga y el mensaje en la pantalla de la cabeza.
const ROBOT = `<svg viewBox="0 0 1950 1000" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs><linearGradient id="simon-pared" x2="0" y2="1"><stop stop-color="#0d2b45"/><stop offset="1" stop-color="#17607a"/></linearGradient></defs>
  <path fill="url(#simon-pared)" d="M0 0h1950v1000H0z"/>
  <g fill="none" stroke="#2c86a0" stroke-width="6" opacity=".6"><path d="M0 170h170l60 60v210M1950 170h-170l-60 60v210M0 330h90l50 50v240M1950 330h-90l-50 50v240"/></g>
  <g fill="#5fe3f0" opacity=".8"><circle cx="230" cy="446" r="12"/><circle cx="1720" cy="446" r="12"/><circle cx="140" cy="626" r="12"/><circle cx="1810" cy="626" r="12"/></g>
  <path fill="#0b2436" d="M0 930h1950v70H0z"/>
  <g stroke="#22304f" stroke-width="10" stroke-linejoin="round">
    <path fill="#aab6d6" d="M205 560q-120 40-110 190l55 6q0-110 80-130zM1745 560q120 40 110 190l-55 6q0-110-80-130z"/>
    <path fill="#e8ecf8" d="M88 742l80 8-6 84-34-18-34 14zM1862 742l-80 8 6 84 34-18 34 14z"/>
    <path fill="#aab6d6" d="M560 930h170v60H560zM1220 930h170v60h-170z"/>
    <rect fill="#cfd8ee" x="215" y="318" width="1520" height="630" rx="70"/>
    <path fill="#8e9bc2" d="M870 270h210v52H870z"/>
    <rect fill="#cfd8ee" x="320" y="32" width="1310" height="246" rx="80"/>
    <path fill="#ffd447" d="M262 110h58v90h-58zM1630 110h58v90h-58z"/>
  </g>
  <rect fill="#0b1630" x="560" y="62" width="830" height="186" rx="40"/>
  <g><circle fill="#fff" cx="452" cy="155" r="62"/><circle fill="#fff" cx="1498" cy="155" r="62"/><circle fill="#1b2a5e" cx="462" cy="162" r="30"/><circle fill="#1b2a5e" cx="1488" cy="162" r="30"/><circle fill="#fff" cx="472" cy="150" r="10"/><circle fill="#fff" cx="1498" cy="150" r="10"/></g>
</svg>`

const COLORES = ['Azul', 'Naranja', 'Verde', 'Amarillo']

export function montar(contenedor) {
  const estado = document.createElement('p')
  estado.className = 'simon-estado'
  estado.setAttribute('role', 'status')
  const tablero = document.createElement('div')
  tablero.className = 'simon-tablero'
  const casillas = COLORES.map((nombre, i) => {
    const casilla = document.createElement('div')
    casilla.className = 'simon-casilla'
    casilla.dataset.color = i
    // La forma la pone estilo.css: la misma que lleva el botón del mando.
    casilla.dataset.forma = i
    casilla.textContent = nombre
    return casilla
  })
  tablero.append(...casillas)
  const escena = document.createElement('div')
  escena.className = 'decorado'
  escena.innerHTML = ROBOT
  escena.append(estado, tablero)
  contenedor.replaceChildren(escena)
  return {
    actualizar({ fase, ronda, totalRondas, paso, longitud, color, secuencia }) {
      const mensaje = fase === 'mirar' ? (color === null ? 'Memoriza el orden' : COLORES[color] + ' · ' + (paso + 1) + '/' + longitud)
        : fase === 'responder' ? '¡Te toca! Repítelos' : 'Orden: ' + (secuencia ?? []).map(i => COLORES[i]).join(' · ')
      const texto = 'Ronda ' + ronda + ' de ' + totalRondas + '\n' + mensaje
      if (estado.textContent !== texto) estado.textContent = texto
      estado.dataset.largo = mensaje.length > 22
      for (const [i, casilla] of casillas.entries()) casilla.dataset.activa = color === i
    },
    desmontar() { contenedor.replaceChildren() },
  }
}

export function demo(contenedor) {
  const vista = montar(contenedor)
  const ejemplo = { ronda: 1, totalRondas: 1, longitud: 2, fase: 'mirar', paso: 0, color: 0 }
  vista.actualizar(ejemplo)
  const tareas = [
    setTimeout(() => vista.actualizar({ ...ejemplo, paso: 1, color: 2 }), 1400),
    setTimeout(() => vista.actualizar({ ...ejemplo, fase: 'responder', color: null }), 2800),
    setTimeout(() => vista.actualizar({ ...ejemplo, fase: 'repaso', color: null, secuencia: [0, 2] }), 4600),
  ]
  return {
    desmontar() {
      tareas.forEach(clearTimeout)
      vista.desmontar()
    },
  }
}
