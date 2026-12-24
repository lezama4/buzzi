import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { crearNan, describirPartida, leerClaveNan, leerFrases } from '../core/servidor/nan.js'

const jugadores = [{ id: 'amets', nombre: 'Amets', puesto: 1, racha: 3, puntos: 200 }, { id: 'leire', nombre: 'Leire', puesto: 2, racha: -2, puntos: 80 }]
const frase = (texto, tipo = 'va-ganando', jugador = 'J1') => ({ tipo, jugador, texto })
const chat = contenido => ({ choices: [{ message: { content: contenido } }] })

function preparar(t, responder, clave = 'NAN_API_KEY=clave-de-prueba-123\n', modelos) {
  const carpetaConfig = mkdtempSync(join(tmpdir(), 'nan-'))
  t.after(() => rmSync(carpetaConfig, { recursive: true, force: true }))
  if (clave) writeFileSync(join(carpetaConfig, '.env'), 'CLOUDFLARE_DNS_API_TOKEN=otra\n' + clave)
  const llamadas = []
  let hora = 0
  const nan = crearNan({ url: 'https://nan.invalid/v1', dirDatos: carpetaConfig, carpetaConfig, modelos, ahora: () => hora,
    pedir: async (ruta, opciones) => {
      llamadas.push({ ruta, ...opciones })
      const [codigo, cuerpo] = responder(ruta)
      return { ok: codigo === 200, status: codigo, json: async () => cuerpo }
    } })
  return { nan, llamadas, avanzar: ms => { hora += ms } }
}

test('pide frases sin mandar nombres ni ids y los pone al recibirlas', async t => {
  const p = preparar(t, ruta => ruta.endsWith('/models') ? [200, { data: [{ id: 'text-embedding' }, { id: 'modelo-chat' }] }]
    : [200, chat('Claro:\n```json\n' + JSON.stringify([frase('¡{J1} va como un cohete y {J2} busca las llaves!')]) + '\n```')])
  const frases = await p.nan.frases({ jugadores }, 'Simón dice')
  assert.deepEqual(frases, [{ tipo: 'va-ganando', jugadorId: 'amets', texto: '¡Amets va como un cohete y Leire busca las llaves!', tono: 'chiste' }])
  const enviado = p.llamadas.map(({ ruta, body }) => ruta + (body ?? '')).join()
  assert.doesNotMatch(enviado, /amets|leire|200|clave-de-prueba/i)
  assert.equal(JSON.parse(p.llamadas[1].body).model, 'modelo-chat')
  assert.deepEqual(p.nan.estado, { estado: 'listo', modelo: 'modelo-chat', detalle: null, recibidas: 1 })
  assert.doesNotMatch(JSON.stringify(p.nan.estado), /clave-de-prueba/)
  // Como mucho una petición por minuto.
  assert.deepEqual(await p.nan.frases({ jugadores }, 'x'), [])
  assert.equal(p.llamadas.length, 2)
  p.avanzar(60_000)
  assert.equal((await p.nan.frases({ jugadores }, 'x')).length, 1)
})

test('sin clave no llama a nadie; con error descansa y nunca lanza', async t => {
  const sin = preparar(t, () => [200, {}], '')
  assert.deepEqual(await sin.nan.frases({ jugadores }, 'x'), [])
  assert.equal(sin.llamadas.length, 0)
  for (const [codigo, estado] of [[401, 'clave'], [429, 'servicio'], [500, 'servicio']]) {
    const p = preparar(t, () => [codigo, { error: 'clave-de-prueba-123' }])
    assert.deepEqual(await p.nan.frases({ jugadores }, 'x'), [])
    assert.equal(p.nan.estado.estado, estado)
    assert.doesNotMatch(JSON.stringify(p.nan.estado), /clave-de-prueba/)
    p.avanzar(120_000)
    await p.nan.frases({ jugadores }, 'x')
    assert.equal(p.llamadas.length, 1)
  }
})

test('descarta lo que no tiene forma, lo feo, las cifras y los jugadores inventados', () => {
  const leer = lista => leerFrases(JSON.stringify(lista), jugadores)
  assert.deepEqual(leer([frase('¡Vaya {J1}, idiota!'), frase('{J1} lleva 300 puntos'), frase('{J5} vuela'), frase('Hola', 'inventado'),
    frase('Hola', 'va-ganando', 'J7'), { tipo: 'va-ganando', jugador: 'J1' }, null, 'x']), [])
  assert.deepEqual(leerFrases('no hay json', jugadores), [])
  assert.deepEqual(leerFrases('[roto', jugadores), [])
  assert.deepEqual(leer([frase('¡Esto está que arde!', 'empate', null), frase('{J1} empata', 'empate', null), frase('Sola', 'va-ganando', null)]),
    [{ tipo: 'empate', texto: '¡Esto está que arde!', tono: 'chiste' }])
  assert.equal(leerFrases('<think>[1]</think>' + JSON.stringify([frase('¡Ánimo, {J2}!', 'va-perdiendo', 'J2')]), jugadores)[0].texto, '¡Ánimo, Leire!')
})

test('la clave se lee solo de su línea y la descripción no lleva nombres', () => {
  assert.equal(leerClaveNan('A=1\nNAN_API_KEY="nan-abc.def_123"\r\n'), 'nan-abc.def_123')
  assert.equal(leerClaveNan('OTRA=nan-abc.def_123'), null)
  assert.equal(leerClaveNan('NAN_API_KEY=con espacios dentro'), null)
  assert.equal(describirPartida({ jugadores }, 'Cazador'), 'Juego: Cazador.\nJ1: puesto 1, lleva 3 aciertos seguidos\nJ2: puesto 2, lleva 2 fallos seguidos')
})

test('usa el modelo preferido que haya y no coge otro cualquiera, que podría ser caro', async t => {
  const probar = async ids => {
    const p = preparar(t, ruta => ruta.endsWith('/models') ? [200, { data: ids.map(id => ({ id })) }] : [200, chat('[]')],
      undefined, ['gemma4', 'qwen3.8-flash'])
    await p.nan.frases({ jugadores }, 'x')
    return p.nan.estado
  }
  assert.equal((await probar(['claude-opus-5-5', 'qwen3.8-flash', 'gemma4'])).modelo, 'gemma4')
  assert.equal((await probar(['glm5.3', 'google/gemma4-31b'])).modelo, 'google/gemma4-31b')
  assert.equal((await probar(['glm5.3', 'qwen3.8-flash'])).modelo, 'qwen3.8-flash')
  assert.deepEqual(await probar(['claude-opus-5-5']), { estado: 'sin-modelo', modelo: null, detalle: null, recibidas: 0 })
})

test('la clave se comprueba sin jugar, y ponerla o cambiarla se nota sin reiniciar', async t => {
  const carpetaConfig = mkdtempSync(join(tmpdir(), 'nan-'))
  t.after(() => rmSync(carpetaConfig, { recursive: true, force: true }))
  const usadas = []
  const nan = crearNan({ url: 'https://nan.invalid/v1', dirDatos: carpetaConfig, carpetaConfig, modelos: ['gemma4'], ahora: () => 0,
    pedir: async (_ruta, { headers }) => {
      usadas.push(headers.Authorization)
      const ok = headers.Authorization.endsWith('clave-buena-123')
      return { ok, status: ok ? 200 : 401, json: async () => ({ data: [{ id: 'gemma4' }] }) }
    } })
  const poner = clave => writeFileSync(join(carpetaConfig, '.env'), 'NAN_API_KEY=' + clave + '\n')
  assert.equal(nan.estado.estado, 'comprobando')
  await nan.comprobar()
  assert.equal(nan.estado.estado, 'sin-clave')
  poner('clave-mala-12345')
  await nan.comprobar()
  await nan.comprobar()
  assert.equal(nan.estado.estado, 'clave')
  assert.equal(usadas.length, 1, 'no insiste con la que ya falló')
  poner('clave-buena-123')
  await nan.comprobar()
  await nan.comprobar()
  assert.deepEqual(nan.estado, { estado: 'preparada', modelo: 'gemma4', detalle: null, recibidas: 0 })
  assert.equal(usadas.length, 2)
})
