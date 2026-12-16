import { deepStrictEqual, strictEqual } from 'node:assert'
import test from 'node:test'
import { INPUT, MANDO } from '../../core/compartido/eventos.js'
import { adaptarMando } from '../../core/entrada/mandos.js'

test('el modo sencillo conserva el estado y usa un botón de pulsación rápida', () => {
  const mando = { modo: MANDO.PULSADOR, texto: '¡PULSA!', hecho: true }
  deepStrictEqual(adaptarMando(mando, 'sencillo'), {
    ...mando,
    sencillo: { tipo: 'accion', input: { tipo: INPUT.PULSAR } },
  })
  strictEqual(mando.sencillo, undefined)
})

test('el modo sencillo conserva el botón de entendido', () => {
  const mando = { modo: MANDO.ENTENDIDO, texto: 'Mira la tele', icono: '👀' }
  deepStrictEqual(adaptarMando(mando, 'sencillo'), {
    ...mando,
    sencillo: { tipo: 'entendido' },
  })
})

test('el modo sencillo presenta solo colores habilitados y mantiene sus valores', () => {
  const mando = { modo: MANDO.COLORES, etiquetas: ['Mar', 'Sol'], deshabilitados: [1, 3] }
  deepStrictEqual(adaptarMando(mando, 'sencillo').sencillo, {
    tipo: 'opciones',
    rapido: true,
    opciones: [
      { texto: 'Mar', nombre: 'Mar, azul', clase: 'color-azul', input: { tipo: INPUT.COLOR, valor: 0 } },
      { texto: 'verde', nombre: 'verde', clase: 'color-verde', input: { tipo: INPUT.COLOR, valor: 2 } },
    ],
  })
})

test('el modo sencillo transforma las opciones de voto en acciones válidas', () => {
  const mando = { modo: MANDO.VOTAR, opciones: [{ valor: 'leire', etiqueta: 'Leire', avatar: '🦊' }, null] }
  deepStrictEqual(adaptarMando(mando, 'sencillo').sencillo, {
    tipo: 'opciones',
    opciones: [{ texto: '🦊 Leire', input: { tipo: INPUT.VOTO, valor: 'leire' } }],
  })
})

test('el modo sencillo propone respuestas de texto o permite omitir sin teclado', () => {
  const mando = { modo: MANDO.ESCRIBIR, maxLength: 3, sugerencias: ['gatos', ' ', null] }
  deepStrictEqual(adaptarMando(mando, 'sencillo').sencillo, {
    tipo: 'opciones',
    opciones: [{ texto: 'gatos', input: { tipo: INPUT.TEXTO, valor: 'gat' } }],
  })
  deepStrictEqual(adaptarMando({ modo: MANDO.ESCRIBIR }, 'sencillo').sencillo, { tipo: 'omitir' })
})

test('el control normal, de movimiento y los modos pendientes conservan su modelo', () => {
  const mando = { modo: MANDO.COLORES, deshabilitados: [1] }
  const pendiente = { modo: MANDO.CRUCETA }
  strictEqual(adaptarMando(mando, 'normal'), mando)
  strictEqual(adaptarMando(mando, 'movimiento'), mando)
  strictEqual(adaptarMando(pendiente, 'sencillo'), pendiente)
})
