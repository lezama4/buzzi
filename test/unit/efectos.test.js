import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { crearEfectos, efectoEn, EFECTOS, efectosDelCambio, hayPrisa } from '../../core/cliente/host/efectos.js'

test('todo lo que manda el servidor tiene sonido en su juego', () => {
  const carpeta = new URL('../../apps/buzzi/minijuegos/', import.meta.url)
  for (const id of readdirSync(carpeta)) {
    const codigo = readFileSync(new URL(id + '/server.js', carpeta), 'utf8')
    for (const linea of codigo.split('\n').filter(linea => linea.includes("'sonido'"))) {
      const nombres = [...linea.split('nombre:')[1].matchAll(/'([a-z]+)'/g)].map(([, nombre]) => nombre)
      for (const nombre of nombres.filter(nombre => !['caida', 'perfecta'].includes(nombre))) {
        assert.ok(EFECTOS[efectoEn(id, nombre)], id + ' · ' + nombre)
      }
    }
  }
  assert.equal(efectoEn('caja-fuerte', 'acierto'), 'puerta')
  assert.equal(efectoEn('penaltis', 'acierto'), 'acierto')
})

test('cada acción que se ve suena a lo suyo', () => {
  const luz = { fase: 'luz', objetivo: 1, resultados: [] }
  assert.deepEqual(efectosDelCambio('cazador', { ...luz, fase: 'espera' }, luz), ['luz'])
  assert.deepEqual(efectosDelCambio('simon-dice', { color: null, paso: 0 }, { color: 2, paso: 1 }), ['color2'])
  // Dos veces seguidas el mismo color, sin apagón de por medio, también suena dos veces.
  assert.deepEqual(efectosDelCambio('simon-dice', { color: 2, paso: 0 }, { color: 2, paso: 1 }), ['color2'])
  assert.deepEqual(efectosDelCambio('isla-que-se-hunde', { fase: 'trampa' }, { fase: 'caida', eliminadoId: 'x' }), ['hundir', 'chapoteo'])
  assert.deepEqual(efectosDelCambio('garabato', { fase: 'dibujando', listos: 1 }, { fase: 'dibujando', listos: 2 }), ['listo'])
  assert.deepEqual(efectosDelCambio('garabato', { fase: 'votando' }, { fase: 'resultado' }), ['tachan'])
  assert.deepEqual(efectosDelCambio('garabato', { fase: 'votando', segundos: 4 }, { fase: 'votando', segundos: 3 }), ['tic'])
  assert.deepEqual(efectosDelCambio('garabato', undefined, { fase: 'votando' }), [])
})

test('callan los juegos de escuchar y un estado incompleto no rompe la tele', t => {
  for (const id of ['tararea', 'voces-locas', 'cuenta-a-ciegas', 'cosquillas', 'infla-el-globo']) {
    assert.deepEqual(efectosDelCambio(id, { fase: 'a', segundos: 4, listos: 0 }, { fase: 'a', segundos: 3, listos: 1 }), [], id)
  }
  t.mock.method(console, 'warn', () => {})
  assert.deepEqual(efectosDelCambio('caja-fuerte', {}, {}), [])
})

test('la prisa solo es de los últimos segundos de juego', () => {
  assert.equal(hayPrisa({ fase: 'jugando', restante: 5 }), true)
  assert.equal(hayPrisa({ fase: 'jugando', restante: 6 }), false)
  assert.equal(hayPrisa({ fase: 'resultado', segundos: 3 }), false)
  assert.equal(hayPrisa({ fase: 'preparacion', restante: 2 }), false)
  assert.equal(hayPrisa(undefined), false)
  assert.equal(hayPrisa({ fase: 'jugando', restante: 3 }, 'ponlo-asi'), false)
})

test('sin audio no se toca nada', () => {
  assert.doesNotThrow(() => crearEfectos({ salida: () => null }).tocar('acierto'))
})
