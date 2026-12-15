// Este archivo es opcional: si se elimina, el shell pinta el mando estándar.
export function montar(contenedor, api) {
  return {
    actualizar(estado) {
      api.mando(estado.mando)
    },
    desmontar() {},
  }
}
