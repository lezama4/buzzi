import assert from 'node:assert/strict'
import test from 'node:test'
import { generarCircuito } from '../apps/karts/circuito.js'
import { demo as demoKarts, montar as montarKarts } from '../apps/karts/host.js'
import { demo as demoCarriles, montar as montarCarriles } from '../apps/carriles/host.js'

function preparar(t, reducir = false) {
  let hora = 0
  let id = 0
  const cuadros = new Map()
  const operaciones = []
  const contexto = new Proxy({}, {
    get(objeto, propiedad) {
      if (propiedad in objeto) return objeto[propiedad]
      if (propiedad === 'createLinearGradient') return () => ({ addColorStop() {} })
      return (...args) => operaciones.push([propiedad, ...args])
    },
  })
  const crear = etiqueta => {
    const clases = new Set()
    const atributos = new Map()
    return {
      etiqueta, children: [], dataset: {}, clientWidth: 1000, clientHeight: 500,
      style: { setProperty(nombre, valor) { this[nombre] = valor } },
      classList: { add: valor => clases.add(valor), remove: valor => clases.delete(valor), contains: valor => clases.has(valor) },
      append(...hijos) {
        for (const hijo of hijos) {
          hijo.remove()
          this.children.push(hijo)
          hijo.padre = this
        }
      },
      remove() {
        if (!this.padre) return
        this.padre.children = this.padre.children.filter(hijo => hijo !== this)
        this.padre = null
      },
      replaceChildren(...hijos) {
        for (const hijo of this.children.slice()) hijo.remove()
        this.append(...hijos)
      },
      setAttribute(nombre, valor) { atributos.set(nombre, valor) },
      atributo: nombre => atributos.get(nombre),
      getContext(tipo) {
        assert.equal(tipo, '2d', 'No se pide WebGL')
        return contexto
      },
    }
  }
  const emular = (clave, valor) => {
    const previo = Object.getOwnPropertyDescriptor(globalThis, clave)
    Object.defineProperty(globalThis, clave, { configurable: true, value: valor })
    t.after(() => previo ? Object.defineProperty(globalThis, clave, previo) : delete globalThis[clave])
  }
  t.mock.method(performance, 'now', () => hora)
  emular('document', { createElement: crear })
  emular('matchMedia', () => ({ matches: reducir }))
  emular('requestAnimationFrame', fn => { cuadros.set(++id, fn); return id })
  emular('cancelAnimationFrame', clave => cuadros.delete(clave))
  return {
    operaciones, cuadros, contenedor: crear('main'),
    avanzar(hasta) {
      hora = hasta
      for (const [clave, fn] of [...cuadros]) {
        cuadros.delete(clave)
        fn(hora)
      }
    },
  }
}

function porClase(padre, clase) {
  return padre.children.flatMap(nodo => (nodo.className?.split(' ').includes(clase) ? [nodo] : []).concat(porClase(nodo, clase)))
}

const participantes = cantidad => Array.from({ length: cantidad }, (_, i) => ({
  id: 'mando-' + i, plaza: i, nombre: 'Alias de prueba ' + (i + 1), color: i % 2 ? '#f65d58' : '#59c9ee',
  carril: i % 3, distancia: 122, monedas: i, llegada: null,
}))

test('Karts encuadra el trazado real con una sola escala y distingue pilotos que coinciden', t => {
  const p = preparar(t)
  const vista = montarKarts(p.contenedor)
  let semilla = 17
  const circuito = generarCircuito(() => (semilla = semilla * 48271 % 2147483647) / 2147483647)
  const clasificacion = participantes(2).map(piloto => ({ ...piloto, vuelta: 1, lateral: 0 }))
  const estado = { circuito, clasificacion, cronometro: 800, etapa: 'carrera', peligros: [], vueltas: 3, resultados: [] }
  vista.actualizar(estado)
  const lienzo = porClase(p.contenedor, 'karts-lienzo')[0]
  assert.deepEqual([lienzo.width, lienzo.height], [1000, 500])
  const [, escala, , , escalaY, x0, y0] = p.operaciones.find(([nombre]) => nombre === 'setTransform')
  assert.equal(escala, escalaY)
  const xs = circuito.puntos.map(punto => punto.x * escala + x0)
  const ys = circuito.puntos.map(punto => punto.y * escala + y0)
  assert.ok(Math.min(...xs) > 40 * escala && Math.max(...xs) < 1000 - 40 * escala)
  assert.ok(Math.min(...ys) > 40 * escala && Math.max(...ys) < 500 - 40 * escala)
  assert.ok(Math.max(...ys) - Math.min(...ys) + 97 * escala > 440)
  assert.deepEqual(p.operaciones.filter(([nombre, x, y]) => nombre === 'translate' && x === 0 && Math.abs(y) === 24),
    [['translate', 0, -24], ['translate', 0, 24]])
  assert.deepEqual(porClase(p.contenedor, 'karts-puesto').map(n => n.textContent), ['Puesto 1º', 'Puesto 2º'])
  assert.deepEqual(porClase(p.contenedor, 'karts-vuelta').map(n => n.textContent), ['Vuelta 1/3', 'Vuelta 1/3'])
  vista.actualizar({ ...estado, clasificacion: [{ ...clasificacion[0], distancia: 142 }, clasificacion[1]] })
  assert.equal(p.cuadros.size, 1)
  p.avanzar(100)
  assert.equal(p.cuadros.size, 0, 'No hay RAF sin desplazamiento que interpolar')
  vista.desmontar()
  assert.equal(p.contenedor.children.length, 0)
})

for (const reducir of [true, false]) {
  test(reducir ? 'Karts salta la interpolación con movimiento reducido' : 'Karts cancela el cuadro pendiente al salir', t => {
    const p = preparar(t, reducir)
    const vista = montarKarts(p.contenedor)
    const circuito = generarCircuito(() => .5)
    const clasificacion = participantes(2).map(piloto => ({ ...piloto, vuelta: 1, lateral: 0 }))
    const estado = { circuito, clasificacion, cronometro: 800, etapa: 'carrera', peligros: [], vueltas: 3, resultados: [] }
    vista.actualizar(estado)
    vista.actualizar({ ...estado, clasificacion: [{ ...clasificacion[0], distancia: 152 }, clasificacion[1]] })
    assert.equal(p.cuadros.size, reducir ? 0 : 1)
    vista.desmontar()
    assert.equal(p.cuadros.size, 0)
  })
}

test('Huida conserva una vista propia y tres vías por participante con 2, 3 y 5', t => {
  const p = preparar(t)
  const vista = montarCarriles(p.contenedor)
  const pista = {
    meta: 600, obstaculos: [{ distancia: 125, carril: 0, tipo: 'tren' }, { distancia: 251, carril: 1, tipo: 'valla' }],
    monedas: [{ distancia: 133, carril: 1 }],
  }
  for (const cantidad of [2, 3, 5]) {
    const corredores = participantes(cantidad)
    vista.actualizar({ pista, modo: 'meta', transcurrido: 5000, corredores })
    const panel = porClase(p.contenedor, 'carriles-2d-panel')[0]
    assert.equal(panel.dataset.cantidad, String(cantidad))
    const tarjetas = porClase(panel, 'carriles-2d-tarjeta')
    assert.equal(tarjetas.length, cantidad)
    for (const tarjeta of tarjetas) {
      assert.equal(porClase(tarjeta, 'carriles-2d-via').length, 3)
      assert.equal(porClase(tarjeta, 'carriles-2d-corredor').length, 1)
      assert.deepEqual(porClase(tarjeta, 'carriles-2d-marca').map(n => n.dataset.tipo), ['tren', 'moneda'])
    }
    assert.deepEqual(porClase(panel, 'carriles-2d-dorsal').map(n => n.textContent),
      corredores.map(c => String(c.plaza + 1)))
    const final = corredores.map(c => ({ ...c, distancia: 590, carril: 2, saltando: true }))
    vista.actualizar({ pista, modo: 'meta', transcurrido: 5000, corredores: final })
    assert.equal(porClase(panel, 'carriles-2d-tarjeta')[0], tarjetas[0], 'No desmonta al cambiar de carril')
    assert.ok(porClase(tarjetas[0], 'carriles-2d-marca').some(n => n.dataset.tipo === 'meta'))
    const ultimaVia = porClase(tarjetas[0], 'carriles-2d-via')[2]
    assert.equal(porClase(ultimaVia, 'carriles-2d-corredor')[0].dataset.salto, 'true')
    vista.actualizar({ pista, modo: 'monedas', duracionMs: 75000, transcurrido: 60000, corredores: final })
    assert.equal(porClase(tarjetas[0], 'carriles-2d-marca').length, 0)
    assert.equal(porClase(p.contenedor, 'carriles-2d-objetivo')[0].textContent, 'Más monedas · 15 s')
  }
  vista.desmontar()
  assert.equal(p.contenedor.children.length, 0)
})

test('las dos demos se presentan en navegador sin importación 3D ni bucles', t => {
  const p = preparar(t)
  t.mock.method(globalThis, 'setInterval', () => assert.fail('La demo no inicia intervalos'))
  const previo = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {} })
  t.after(() => previo ? Object.defineProperty(globalThis, 'window', previo) : delete globalThis.window)
  const karts = demoKarts(p.contenedor)
  assert.equal(porClase(p.contenedor, 'karts-titulo')[0].textContent, 'Pasa por la caja')
  assert.equal(porClase(p.contenedor, 'karts-panel').length, 0)
  assert.equal(p.operaciones.filter(([nombre]) => nombre === 'roundRect').length, 1)
  assert.equal(p.operaciones.filter(([nombre]) => nombre === 'fillText').length, 0)
  karts.desmontar()
  const carriles = demoCarriles(p.contenedor)
  assert.equal(porClase(p.contenedor, 'carriles-2d-cabecera')[0].children[0].textContent, 'Salta la valla')
  assert.equal(porClase(p.contenedor, 'carriles-2d-tarjeta').length, 1)
  assert.equal(porClase(p.contenedor, 'carriles-2d-rotulo').length, 0)
  assert.deepEqual(porClase(p.contenedor, 'carriles-2d-marca').map(n => n.dataset.tipo), ['valla'])
  assert.equal(porClase(p.contenedor, 'carriles-2d-corredor')[0].dataset.salto, 'true')
  assert.equal(p.cuadros.size, 0)
  carriles.desmontar()
  assert.equal(p.contenedor.children.length, 0)
})
