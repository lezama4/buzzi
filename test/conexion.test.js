import assert from 'node:assert/strict'
import test from 'node:test'
import { direccion, elegirPuerta, recogerEquipaje, salidaSinCandado } from '../core/cliente/play/conexion.js'

const HTTP = 'http://192.168.1.5:3000'
const HTTPS = 'https://juegos.ejemplo.test'
const PERFIL = { sala: 'ABCD', perfilId: 'leire', tokenDispositivo: 'a'.repeat(32) }

function almacen(datos = {}) {
  const mapa = new Map(Object.entries(datos))
  return { getItem: clave => mapa.get(clave) ?? null, setItem: (clave, valor) => mapa.set(clave, valor), mapa }
}

function ventana(url, { respuestas = {}, guardado = {}, seguro = url.startsWith('https:') } = {}) {
  const destino = new URL(url)
  const v = {
    isSecureContext: seguro, localStorage: almacen(guardado), sessionStorage: almacen(), pedidos: [], cambio: null,
    location: { protocol: destino.protocol, pathname: destino.pathname, search: destino.search, hash: destino.hash, replace: a => { v.cambio = a } },
    history: { replaceState: (_a, _b, ruta) => { v.location.hash = ''; v.ruta = ruta } },
    async fetch(ruta) {
      v.pedidos.push(ruta)
      const respuesta = respuestas[ruta]
      if (!respuesta) throw new TypeError('Failed to fetch')
      return { ok: true, json: async () => respuesta }
    },
  }
  return v
}
const guardado = { 'jec:sala': PERFIL.sala, 'jec:perfilId': PERFIL.perfilId, 'jec:tokenDispositivo': PERFIL.tokenDispositivo }

test('si la puerta con candado es este mismo portátil, pasa a ella con su perfil', async () => {
  const v = ventana(HTTP + '/play?sala=ABCD', { guardado, respuestas: {
    '/api/conexion': { id: '1', http: HTTP, https: HTTPS }, [HTTPS + '/api/conexion']: { id: '1' } } })
  assert.deepEqual(await elegirPuerta(v), { cambiando: true, salida: null })
  assert.ok(v.cambio.startsWith(HTTPS + '/play?sala=ABCD#'))
  // Al otro lado se recupera el perfil y la dirección queda limpia.
  const alli = ventana(v.cambio, { respuestas: { '/api/conexion': { id: '1', http: HTTP } } })
  assert.deepEqual(await elegirPuerta(alli), { cambiando: false, salida: HTTP })
  assert.equal(alli.localStorage.getItem('jec:tokenDispositivo'), PERFIL.tokenDispositivo)
  assert.equal(alli.ruta, '/play?sala=ABCD')
})

test('si no hay candado, no responde o es otro portátil, se queda donde siempre', async () => {
  const casos = [
    {}, { '/api/conexion': { id: '1', http: HTTP, https: null } }, { '/api/conexion': { id: '1', http: HTTP, https: HTTPS } },
    { '/api/conexion': { id: '1', http: HTTP, https: HTTPS }, [HTTPS + '/api/conexion']: { id: '2' } },
  ]
  for (const respuestas of casos) {
    const v = ventana(HTTP + '/play?sala=ABCD', { respuestas })
    assert.deepEqual(await elegirPuerta(v), { cambiando: false, salida: null })
    assert.equal(v.cambio, null)
  }
})

test('quien vuelve a la puerta normal conserva el perfil y no rebota', async () => {
  const alli = ventana(HTTPS + '/play?sala=ABCD', { guardado })
  const vuelta = salidaSinCandado(HTTP, alli)
  const v = ventana(vuelta, { respuestas: { '/api/conexion': { id: '1', http: HTTP, https: HTTPS }, [HTTPS + '/api/conexion']: { id: '1' } } })
  assert.deepEqual(await elegirPuerta(v), { cambiando: false, salida: null })
  assert.equal(v.cambio, null)
  assert.equal(v.localStorage.getItem('jec:perfilId'), 'leire')
})

test('un # ajeno, roto o enorme se ignora', () => {
  for (const hash of ['#perfil=no-json', '#perfil=' + encodeURIComponent('{"sala":1}'), '#perfil=' + encodeURIComponent(JSON.stringify({ ...PERFIL, sala: 'x'.repeat(99) })), '#seccion']) {
    const v = ventana(HTTP + '/play' + hash)
    recogerEquipaje(v)
    assert.equal(v.localStorage.mapa.size, 0)
  }
  assert.equal(direccion(HTTP, { pathname: '/play', search: '' }), HTTP + '/play')
})
