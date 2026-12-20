import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

class ElementoFalso {
  constructor(tipo) {
    this.tipo = tipo
    this.children = []
    this.atributos = {}
    this.style = {}
    this.classList = { add() {}, remove() {} }
    this.textContent = ''
  }
  append(...elementos) { this.children.push(...elementos) }
  replaceChildren(...elementos) { this.children = [...elementos] }
  setAttribute(nombre, valor) { this.atributos[nombre] = valor }
}

async function cargarVista() {
  const codigo = readFileSync(new URL('../apps/parchis/host.js', import.meta.url), 'utf8')
    .replace("'/core/compartido/eventos.js'", `'${new URL('../core/compartido/eventos.js', import.meta.url).href}'`)
  return import('data:text/javascript;base64,' + Buffer.from(codigo).toString('base64'))
}

test('la forma y descripción identifican al propietario sin alterar las fichas', async t => {
  const previo = globalThis.document
  globalThis.document = { createElement: tipo => new ElementoFalso(tipo), createElementNS: (_ns, tipo) => new ElementoFalso(tipo) }
  t.after(() => { globalThis.document = previo })
  const { montar } = await cargarVista()
  for (const colores of [4, 6]) {
    const cantidad = colores === 4 ? 4 : 5
    const anillo = colores === 4 ? 68 : 102
    const jugadores = Array.from({ length: cantidad }, (_, i) => ({
      id: 's' + i, nombre: 'Jugador ' + (i + 1), fichas: i === 0 ? [17, -1] : i === 1 ? [0, -1] : i === 2 ? [7, 7] : [-1, -1],
    }))
    const estado = { colores, anillo, meta: anillo + 7, turno: 0, fase: 'elegir', dado: 5,
      bono: 0, ganador: null, reglas: { seguras: true }, jugadores }
    const original = structuredClone(estado)
    const raiz = new ElementoFalso('div')
    montar(raiz).actualizar(estado)
    assert.deepEqual(estado, original)
    const escena = raiz.children[0]
    const tablero = escena.children[0].children[0]
    const panel = escena.children[1]
    const lista = panel.children[4].children.map(fila => fila.children[0])
    const fichas = tablero.children.flatMap((elemento, indice, todos) =>
      elemento.tipo === 'circle' && elemento.atributos.r === '10'
        ? [{ base: elemento, forma: todos[indice + 1], numero: todos[indice + 2] }] : [])
    const pareja = fichas.slice(0, 2)
    const barrera = fichas.slice(4, 6)
    assert.deepEqual(pareja.map(ficha => ficha.numero.textContent), ['1', '1'])
    assert.deepEqual(barrera.map(ficha => ficha.numero.textContent), ['1', '2'])
    assert.equal(Number(pareja[1].base.atributos.cx) - Number(pareja[0].base.atributos.cx), 21)
    assert.equal(pareja[0].base.atributos.cy, pareja[1].base.atributos.cy)
    for (const [indice, ficha] of pareja.entries()) {
      const nombre = ficha.forma.atributos['data-forma']
      assert.equal(nombre, lista[indice].children[1].atributos['data-forma'])
      assert.equal(ficha.base.atributos['aria-label'], `Jugador ${indice + 1}, ficha 1, ${nombre}`)
      assert.equal(lista[indice].atributos['aria-label'], `Forma: ${nombre}`)
    }
    assert.notEqual(pareja[0].forma.atributos['data-forma'], pareja[1].forma.atributos['data-forma'])
    for (const ficha of barrera) assert.equal(ficha.forma.atributos['data-forma'], lista[2].children[1].atributos['data-forma'])
    assert.equal(new Set(lista.map(icono => icono.children[1].atributos['data-forma'])).size, cantidad)
    // H27 · La chapa de cada fila nombra el color de SUS fichas y va pintada con ese mismo color.
    const nombres = ['Amarillo', 'Azul', 'Rojo', 'Verde', 'Morado', 'Naranja']
    panel.children[4].children.forEach((fila, indice) => {
      const chapa = fila.children[2]
      assert.equal(chapa.textContent, nombres[indice])
      assert.equal(chapa.style.background, fila.children[0].children[0].atributos.fill)
      const ficha = fichas.find(({ base }) => base.atributos['aria-label'].startsWith(`Jugador ${indice + 1},`))
      assert.equal(ficha.base.atributos.fill, chapa.style.background)
    })
    // El turno (jugador 0) enseña su ficha con forma, su nombre y la misma chapa.
    assert.equal(panel.children[1].children.at(-1).textContent, 'Amarillo')
  }
})

test('cada ficha mantiene dueño, forma y número sin taparse en casa, barrera y meta', async t => {
  const previo = globalThis.document
  globalThis.document = { createElement: tipo => new ElementoFalso(tipo), createElementNS: (_ns, tipo) => new ElementoFalso(tipo) }
  t.after(() => { globalThis.document = previo })
  const { montar } = await cargarVista()
  const raiz = new ElementoFalso('div')
  const vista = montar(raiz)
  for (const colores of [4, 6]) {
    const anillo = colores * 17
    const meta = anillo + 7
    const cantidad = Math.min(5, colores)
    // Rotar los cuatro números por casa, pareja en barrera y meta, y probar varias llegadas.
    const posiciones = [-1, 7, 7, meta]
    const casos = posiciones.map((_, i) => posiciones.slice(i).concat(posiciones.slice(0, i)))
    casos.push([meta, meta, meta, -1])
    for (const caso of casos) {
      const jugadores = Array.from({ length: cantidad }, (_, i) => ({
        nombre: 'Alias ' + (i + 1), fichas: [...caso],
      }))
      vista.actualizar({ jugadores, colores, anillo, meta, turno: 0, fase: 'tirar', ganador: null })
      const [mesa, panel] = raiz.children[0].children
      const nodos = mesa.children[0].children
      const fichas = nodos.filter(n => n.atributos.role === 'img')
      const enlaces = nodos.filter(n => n.tipo === 'line')
      assert.equal(enlaces.length, cantidad)
      assert.equal(fichas.length, cantidad * 4)
      const centros = []
      for (const [i, jugador] of jugadores.entries()) {
        const [icono, etiqueta, , total] = panel.children[4].children[i].children
        const simbolo = icono.children[1].atributos['data-forma']
        assert.ok(etiqueta.textContent.includes(jugador.nombre))
        assert.equal(total.textContent, caso.filter(p => p === meta).length + '/4')
        for (let numero = 1; numero <= 4; numero++) {
          const nombre = jugador.nombre + ', ficha ' + numero + ', ' + simbolo
          const base = fichas.find(n => n.atributos['aria-label'] === nombre)
          assert.ok(base, nombre)
          const indice = nodos.indexOf(base)
          assert.equal(nodos[indice + 1].atributos['data-forma'], simbolo)
          assert.equal(nodos[indice + 2].textContent, String(numero))
          const { cx, cy, r } = base.atributos
          if (numero === caso.lastIndexOf(meta) + 1) {
            assert.equal(enlaces[i].atributos.x2, cx)
            assert.equal(enlaces[i].atributos.y2, cy)
          }
          for (const otra of centros) {
            const distancia = Math.hypot(cx - otra.cx, cy - otra.cy)
            assert.ok(distancia >= Number(r) + Number(otra.r),
              nombre + ' y ' + otra['aria-label'] + ': centros a ' + distancia + ' unidades')
          }
          centros.push(base.atributos)
        }
      }
    }
  }
  vista.desmontar()
})
