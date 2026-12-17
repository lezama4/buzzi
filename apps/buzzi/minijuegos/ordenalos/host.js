import { montar as montarVista } from '../cual-es-mas/host.js'

export const montar = montarVista

export function demo(contenedor) {
  contenedor.classList.add('compara-demo')
  const vista = montarVista(contenedor)
  vista.actualizar({ ronda: 1, total: 1, fase: 'jugando', icono: '🌟', pregunta: 'Ordena de menos a más estrellas',
    objetos: [{ etiqueta: '3 paquetes de 3 estrellas' }, { etiqueta: '1 paquete de 2 estrellas' },
      { etiqueta: '2 paquetes de 5 estrellas' }, { etiqueta: '2 paquetes de 3 estrellas' }] })
  return { desmontar() { contenedor.classList.remove('compara-demo'); vista.desmontar() } }
}
