import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { ACCION, FASE, INPUT, MANDO } from '../core/compartido/eventos.js'
import { normalizarAccion } from '../core/entrada/acciones.js'
import { cargarApps, cargarJuegos } from '../core/servidor/registro.js'
import { Salas } from '../core/servidor/salas.js'
import { Sesion } from '../core/servidor/sesion.js'
import { montar as montarCarton } from '../apps/bingo/player.js'

const absoluta = relativa => fileURLToPath(new URL(relativa, import.meta.url))
const apps = await cargarApps(absoluta('../apps/'))
const registro = await cargarJuegos(absoluta('../apps/buzzi/minijuegos/'))
const voto = valor => ({ tipo: INPUT.VOTO, valor })
const texto = valor => ({ tipo: INPUT.TEXTO, valor })
const apuntar = (x, y) => ({ tipo: INPUT.APUNTAR, x, y })
const carga = fase => ({ tipo: INPUT.CARGAR, fase })

function preparar(t, app, cantidad) {
  const dirDatos = mkdtempSync(join(tmpdir(), 'buzzi-c6-'))
  const errores = t.mock.method(console, 'error', () => {})
  let sesion
  t.after(() => {
    try { sesion?.cerrar() }
    finally { rmSync(dirDatos, { recursive: true, force: true }) }
    assert.deepEqual(errores.mock.calls.map(llamada => llamada.arguments), [], 'La app registró un fallo.')
  })
  const perfiles = new Map(Array.from({ length: cantidad }, (_, i) => {
    const id = 'mando-c6-' + i
    return [id, { id, nombre: 'Perfil sintético ' + i, control: i ? 'normal' : 'sencillo', nivel: 'adulto' }]
  }))
  const ids = [...perfiles.keys()]
  let hora = 0
  const salas = new Salas({ perfiles, fecha: () => hora })
  const sala = salas.crear({ codigo: 'ABCD' })
  const credenciales = new Map(ids.map(id => {
    const union = salas.unirse({ sala: sala.codigo, perfilId: id })
    assert.equal(union.ok, true)
    return [id, union.tokenDispositivo]
  }))
  sesion = new Sesion({
    sala, apps, registro, partidaRapida: [], dirDatos, ahora: () => hora, aleatorio: () => .42,
  })
  sesion.presentador = { decir() {}, limpiar() {}, tick() {} }
  const host = () => sesion.estadoHost()
  sesion.accion(ACCION.EMPEZAR)
  assert.equal(host().fase, FASE.MENU)
  for (let i = 0; i < apps.size && host().seleccion !== app; i++) {
    sesion.accion(ACCION.MENU_MOVER, { dx: 1 })
  }
  assert.equal(host().seleccion, app)
  sesion.accion(ACCION.MENU_OK)
  assert.equal(host().fase, FASE.PREPARAR)
  if (app === 'buzzi') sesion.accion(ACCION.OPCIONES_APP, { modo: 'manual', juegos: ['el-mentiroso'] })
  sesion.accion(ACCION.MENU_OK)
  assert.equal(host().fase, FASE.EXPLICACION)
  for (const id of ids) sesion.entendido(id)
  assert.equal(host().fase, FASE.JUGANDO)
  const avanzar = ms => { hora += ms; sesion.tick() }
  if (app === 'buzzi') {
    assert.equal(host().faseJuego, FASE.CORTINILLA)
    avanzar(2500)
    assert.equal(host().faseJuego, FASE.EXPLICACION)
    for (const id of ids) sesion.entendido(id)
    assert.equal(host().faseJuego, FASE.JUGANDO)
    assert.equal(host().juego.id, 'el-mentiroso')
  } else assert.equal(host().juego.id, app)
  return {
    ids, host, avanzar,
    estado: () => host().juego.estado,
    mando: id => sesion.estadoJugador(id),
    restantes: coleccion => sesion.contenido.restante(coleccion),
    puntos: () => host().jugadores.map(jugador => jugador.puntos),
    enviar(id, dato) {
      const entrada = normalizarAccion(dato)
      assert.ok(entrada)
      sesion.input(id, entrada, hora)
    },
    desconectar(id) {
      salas.desconectar(sala, id)
      sesion.cambioJugadores()
      assert.equal(host().jugadores.find(jugador => jugador.id === id).conectado, false)
    },
    reconectar(id) {
      const union = salas.unirse({ sala: sala.codigo, perfilId: id, tokenDispositivo: credenciales.get(id) })
      assert.equal(union.ok, true)
      assert.equal(union.jugadorId, id)
      sesion.cambioJugadores()
      assert.deepEqual(host().jugadores.map(({ id }) => id), ids)
      assert.equal(sesion.estadoJugador(id).yo.conectado, true)
    },
  }
}

test('Bingo digital 30: recargar Sencillo conserva la línea y no vuelve a pagarla', t => {
  const p = preparar(t, 'bingo', 2)
  const [id] = p.ids
  assert.equal(p.estado().bolas, 30)
  assert.equal(p.mando(id).yo.control, 'sencillo')
  const anterior = globalThis.document
  function nodo() {
    return { hijos: [], style: { setProperty() {} }, classList: { add() {} },
      setAttribute(k, v) { this[k] = v },
      addEventListener(tipo, fn) { this[tipo] = fn },
      replaceChildren(...hijos) { this.hijos = hijos } }
  }
  globalThis.document = { createElement: nodo }
  t.after(() => { globalThis.document = anterior })
  function montar() {
    const raiz = nodo()
    const vista = montarCarton(raiz, { enviar: entrada => p.enviar(id, entrada) })
    vista.actualizar(p.mando(id))
    const [, , carton, controles] = raiz.hijos
    return { vista, carton, linea: controles.hijos[0], bingo: controles.hijos[1] }
  }
  const inicio = p.mando(id).mando
  assert.equal(inicio.automatico, true)
  const completa = () => inicio.carton.some(fila => fila.every(n => p.estado().salidos.includes(n)))
  for (let i = 0; i < 30 && !completa(); i++) p.avanzar(4500)
  assert.ok(completa())
  const antes = montar()
  assert.equal(antes.linea.disabled, false)
  antes.linea.click()
  const cobrado = p.mando(id).mando
  assert.equal(cobrado.lineaCantada, true)
  assert.deepEqual(p.puntos(), [50, 0])
  antes.vista.desmontar()
  p.desconectar(id)
  p.avanzar(500)
  p.reconectar(id)
  const nuevo = montar()
  assert.deepEqual(p.mando(id).mando, cobrado)
  assert.deepEqual(nuevo.carton.hijos.map(c => Number(c.textContent)), inicio.carton.flat())
  assert.deepEqual(nuevo.carton.hijos.filter(c => c['aria-pressed'] === 'true').map(c => Number(c.textContent)).sort(),
    [...cobrado.marcados].sort())
  assert.equal(nuevo.linea.disabled, true)
  assert.equal(nuevo.bingo.disabled, false)
  // Reenvío directo para comprobar el servidor incluso con el botón desactivado.
  p.enviar(id, { tipo: INPUT.ELEGIR, valor: 'linea' })
  assert.deepEqual(p.puntos(), [50, 0])
  assert.deepEqual(p.mando(id).mando, cobrado)
  nuevo.vista.desmontar()
  t.diagnostic('Cartón y marcas intactos. Línea deshabilitada, Bingo disponible. 50 → 50 puntos.')
})
