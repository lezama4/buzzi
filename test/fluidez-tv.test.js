import test from 'node:test'
import assert from 'node:assert/strict'
import { crearAjusteCalidad } from '../core/cliente/comun/carreras-vista.js'

function bancada(t, inicial = 'alta') {
  const antes = globalThis.document
  const pagina = new EventTarget()
  pagina.hidden = false
  globalThis.document = pagina
  t.after(() => { globalThis.document = antes })
  const cambios = []
  const ajuste = crearAjusteCalidad(null, inicial, calidad => cambios.push(calidad))
  ajuste.actualizar({ fase: 'corriendo' })
  t.after(ajuste.detener)
  let hora = 0
  t.mock.method(performance, 'now', () => hora)
  function cuadros(cantidad, intervalo = 100) {
    for (let i = 0; i < cantidad; i++) {
      hora += intervalo
      ajuste.alPintar(performance.now())
    }
  }
  cuadros(1, 0)
  return { cambios, ajuste, cuadros, pagina }
}

test('calentamiento y tres ventanas lentas por nivel, sin subidas ni saltos', t => {
  const { cuadros, cambios } = bancada(t)
  cuadros(49)
  assert.deepEqual(cambios, [])
  cuadros(1)
  assert.deepEqual(cambios, ['media'])
  cuadros(200, 16)
  assert.deepEqual(cambios, ['media'])
  cuadros(42)
  assert.deepEqual(cambios, ['media', 'baja'])
  cuadros(100)
  assert.deepEqual(cambios, ['media', 'baja', '2d'])
})

test('20 fps sostenidos, un tirón, pausa larga y ventanas lentas no contiguas no degradan', t => {
  const { cuadros, cambios } = bancada(t)
  cuadros(150, 50)
  cuadros(1, 600)
  cuadros(120, 25)
  cuadros(20)
  cuadros(100, 25)
  cuadros(20)
  cuadros(1, 2000)
  cuadros(45)
  assert.deepEqual(cambios, [])
})

test('una pestaña oculta, incluso sin RAF, y las pausas invalidan el muestreo', t => {
  const { pagina, cuadros, ajuste, cambios } = bancada(t)
  for (const pausa of [{ pausa: true }, { pausado: true }, { fase: 'resumen' }, { etapa: 'tickets' }]) {
    cuadros(44)
    ajuste.actualizar(pausa)
    cuadros(70)
    ajuste.actualizar({ fase: 'corriendo' })
  }
  cuadros(44)
  pagina.hidden = true
  pagina.dispatchEvent(new Event('visibilitychange'))
  pagina.hidden = false
  pagina.dispatchEvent(new Event('visibilitychange'))
  cuadros(45)
  pagina.hidden = true
  cuadros(90)
  pagina.hidden = false
  cuadros(50)
  assert.deepEqual(cambios, [])
  cuadros(1)
  assert.deepEqual(cambios, ['media'])
})

test('intervención manual y desmontaje: ni más ajustes ni reapertura al cambiar de ronda', t => {
  const { cuadros, ajuste, cambios } = bancada(t)
  cuadros(50)
  ajuste.detener()
  ajuste.actualizar({ fase: 'corriendo' })
  cuadros(500)
  assert.deepEqual(cambios, ['media'])
})

test('Penaltis pospone el cambio hasta el siguiente tiro sin reiniciar la repetición', t => {
  const { cuadros, ajuste, cambios } = bancada(t, 'media')
  ajuste.actualizar({ fase: 'preparar' })
  cuadros(40)
  ajuste.actualizar({ fase: 'resultado' })
  cuadros(25)
  assert.deepEqual(cambios, [])
  ajuste.actualizar({ fase: 'preparar' })
  cuadros(1)
  assert.deepEqual(cambios, ['baja'])
})
