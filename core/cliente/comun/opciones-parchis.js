// La tele y el anfitrión editan el mismo borrador del servidor.
export function opcionesParchis(panel, enviar) {
  const campos = [
    ['reanudar', 'Continuar la partida guardada'],
    ['rapido', 'Rápido: dos fichas por persona'],
    ['seisComoSiete', 'El 6 vale 7 si no te quedan fichas en casa'],
    ['barreras', 'Activar barreras'],
    ['seguras', 'Activar casillas seguras'],
  ]
  const controles = campos.map(([clave, texto]) => {
    const etiqueta = document.createElement('label')
    const entrada = document.createElement('input')
    entrada.type = 'checkbox'
    entrada.dataset.regla = clave
    entrada.addEventListener('change', () => enviar({ [clave]: entrada.checked }))
    etiqueta.append(entrada, ' ', texto)
    panel.append(etiqueta)
    return { clave, entrada, etiqueta }
  })
  return opciones => {
    for (const { clave, entrada, etiqueta } of controles) {
      etiqueta.hidden = clave === 'reanudar' && !opciones.hayPartida
      entrada.checked = opciones[clave]
      entrada.disabled = clave !== 'reanudar' && opciones.reanudar
    }
  }
}
