import test from 'node:test'
import assert from 'node:assert/strict'
import { pintarMarcador } from '../core/cliente/host/plato.js'

function nodo() {
  return {
    hijos: [], dataset: {}, style: { setProperty() {} },
    append(...hijos) { this.hijos.push(...hijos) },
    replaceChildren(...hijos) { this.hijos = hijos },
  }
}

test('el resumen conserva los puestos por tickets sin destacar una victoria inexistente', t => {
  const anterior = globalThis.document
  globalThis.document = { createElement: nodo }
  t.after(() => { globalThis.document = anterior })
  const jugadores = ['A', 'B', 'C'].map(id => ({ id, nombre: id }))
  const lista = nodo()
  const tabla = [3, 3, 1].map((tickets, i) => ({
    jugadorId: jugadores[i].id, puesto: i < 2 ? 1 : 3, tickets, puntos: tickets, victoriaCarrera: false,
  }))
  pintarMarcador(lista, tabla, jugadores, true, true)
  assert.deepEqual(lista.hijos.map(fila => fila.hijos[0].textContent), ['1.º', '1.º', '3.º'])
  assert.deepEqual(lista.hijos.map(fila => fila.hijos[3].textContent), ['3 tickets', '3 tickets', '1 ticket'])
  assert.ok(lista.hijos.every(fila => !fila.className))

  const llegada = tabla.map((fila, i) => i < 2
    ? { ...fila, tickets: 20, puntos: 20, victoriaCarrera: true } : fila)
  pintarMarcador(lista, llegada, jugadores, true)
  assert.deepEqual(lista.hijos.map(fila => fila.hijos[0].textContent), ['1.º', '1.º', '3.º'])
  assert.equal(lista.hijos[0].className, 'escalon')
  assert.equal(lista.hijos[1].hijos[3].textContent, '20 tickets')

  // La siguiente atracción no hereda ni el rótulo ni el estado de Camellos.
  pintarMarcador(lista, [{ jugadorId: 'B', puesto: 1, tickets: 7, puntos: 7 }], jugadores, true)
  assert.equal(lista.hijos[0].className, 'escalon')
  assert.equal(lista.hijos[0].hijos[3].textContent, '7 pts')
})
