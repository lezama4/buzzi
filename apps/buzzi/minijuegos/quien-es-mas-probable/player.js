export function montar(_contenedor, api) {
  return { actualizar({ mando }) { api.mando(mando) } }
}
