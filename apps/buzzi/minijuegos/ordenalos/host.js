import { montar as montarVista } from '../cual-es-mas/host.js'

export const montar = montarVista

export function demo(contenedor) {
  contenedor.classList.add('compara-demo')
  const vista = montarVista(contenedor)
  vista.actualizar({ ronda: 1, total: 1, fase: 'jugando', icono: '🌟', pregunta: 'Ordena de menos a más estrellas',
    objetos: [{ etiqueta: '🌟🌟🌟🌟\u2003🌟🌟🌟' }, { etiqueta: '🌟🌟🌟' },
      { etiqueta: '🌟🌟\u2003🌟🌟🌟\u2003🌟🌟\u2003🌟🌟' }, { etiqueta: '🌟🌟\u2003🌟🌟🌟' }] })
  return { desmontar() { contenedor.classList.remove('compara-demo'); vista.desmontar() } }
}
