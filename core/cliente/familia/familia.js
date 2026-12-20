// Página del portátil para gestionar las fotos de familia (solo se sirve a localhost).
import { montarFotosFamilia } from '/core/cliente/comun/fotos-familia.js'

async function enviar(ruta, cuerpo = {}) {
  const respuesta = await fetch(ruta, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-KabiGames-Familia': '1' },
    body: JSON.stringify(cuerpo),
  })
  return respuesta.json()
}

// El JSON no lleva binarios: la foto ya reducida viaja como data URL.
function comoDataUrl(datos) {
  return new Promise((resolve, reject) => {
    const lector = new FileReader()
    lector.onload = () => resolve(lector.result)
    lector.onerror = reject
    lector.readAsDataURL(new Blob([datos], { type: 'image/jpeg' }))
  })
}

montarFotosFamilia(document.getElementById('gestor'), {
  lista: async () => (await fetch('/api/familia')).json(),
  guardar: async ({ datos, ...ficha }) => enviar('/api/familia', { ...ficha, datos: await comoDataUrl(datos) }),
  editar: (id, ficha) => enviar(`/api/familia/${id}`, ficha),
  borrar: id => enviar(`/api/familia/${id}/borrar`),
  foto: async id => `/familia/${id}.jpg`,
})
