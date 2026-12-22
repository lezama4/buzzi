// Cuántas partidas seguidas se juegan de cada minijuego (decisión de Koldo, 2026-12-22): se cambia según guste
// más o menos y queda guardado para otras noches. No se recorta nunca: 5 juegos a 5 son 25 partidas. El 9 es
// solo lo que cabe en una tecla. Lo que no esté aquí se juega una vez.
export const VECES_MAXIMO = 9

export function esVeces(valor) {
  return Number.isInteger(valor) && valor >= 1 && valor <= VECES_MAXIMO
}

// Lo guardado puede venir de una versión anterior o de un archivo tocado a mano: solo se cree lo que cuadra.
export function vecesDe(guardadas, id) {
  const valor = Object.hasOwn(guardadas ?? {}, id) ? guardadas[id] : 1
  return esVeces(valor) ? valor : 1
}
