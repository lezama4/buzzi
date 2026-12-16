import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { EV } from '../../core/compartido/eventos.js'
import { crearPresentador } from '../../core/presentador/index.js'
import { crearContenido } from '../../core/servidor/contenido/index.js'

const frase = (texto, tono = 'animo') => ({ texto, tono })
const perfiles = [
  { id: 'leire', nombre: 'Leire' }, { id: 'amets', nombre: 'Amets' }, { id: 'belen', nombre: 'Belén' },
  { id: 'atxitxe', nombre: 'Atxitxe' }, { id: 'koldobika', nombre: 'Koldobika' },
]

function entorno(t, { banco, aleatorio = () => 0, ...opciones } = {}) {
  const dirSaves = mkdtempSync(join(tmpdir(), 'presentador-'))
  t.after(() => rmSync(dirSaves, { recursive: true, force: true }))
  const contenido = crearContenido({ dirSaves, aleatorio })
  const mensajes = []
  const susurros = []
  let hora = 0
  const motor = crearPresentador({
    ahora: () => hora, banco, aleatorio, contenido, ...opciones,
    eventoHost: (evento, datos) => mensajes.push({ evento, ...datos }),
    eventoJugador: (id, evento, datos) => susurros.push({ id, evento, ...datos }),
  })
  function avanzar(ms) {
    hora += ms
    motor.tick()
  }
  return { motor, avanzar, mensajes, susurros, contenido }
}

const textos = mensajes => mensajes.map(({ texto }) => texto)

test('el bingo canta cada bola en el acto, sin reciclar la rima al repetir el número', t => {
  const { motor, mensajes, avanzar } = entorno(t, { banco: {}, cantes: ['Uno', 'Dos'] })
  motor.decir('numero', { datos: { numero: 2 } })
  avanzar(2500)
  motor.decir('numero', { datos: { numero: 1 } })
  avanzar(2500)
  motor.decir('numero', { datos: { numero: 2 } })
  assert.deepEqual(mensajes.map(m => m.voz), ['¡El 2! Dos', '¡El 1! Uno', '¡El 2!'])
})

test('respeta cuatro segundos, prioridad y FIFO entre frases de igual prioridad', t => {
  const { motor, avanzar, mensajes } = entorno(t, { banco: {
    inicio: [frase('Inicio')], baja: [frase('Baja')], normal: [frase('Normal')],
    primera: [frase('Primera alta')], segunda: [frase('Segunda alta')],
  } })
  motor.decir('inicio')
  motor.decir('baja', { prioridad: 'baja' })
  motor.decir('normal')
  motor.decir('primera', { prioridad: 'alta' })
  motor.decir('segunda', { prioridad: 'alta' })
  avanzar(3999)
  assert.deepEqual(textos(mensajes), ['Inicio'])
  avanzar(1)
  avanzar(4000)
  avanzar(4000)
  assert.deepEqual(textos(mensajes), ['Inicio', 'Primera alta', 'Segunda alta', 'Normal'])
})

test('una frase baja caduca exactamente a los seis segundos', t => {
  const { motor, avanzar, mensajes } = entorno(t, { banco: { baja: [frase('Baja')], normal: [frase('Normal')] } })
  motor.decir('cuenta-atras', { prioridad: 'silencio', datos: { duracion: 6000 } })
  motor.decir('baja', { prioridad: 'baja' })
  avanzar(5999)
  assert.equal(mensajes.length, 0)
  avanzar(1)
  assert.equal(mensajes.length, 0)
  motor.decir('normal')
  assert.deepEqual(textos(mensajes), ['Normal'])
})

test('el nivel de charla modifica solo las frases de prioridad baja', t => {
  for (const charla of ['poco', 'normal', 'mucho']) {
    const { motor, avanzar, mensajes } = entorno(t, { charla, aleatorio: () => 0.6, banco: {
      baja: [frase('Baja')], alta: [frase('Alta')],
    } })
    motor.decir('baja', { prioridad: 'baja' })
    avanzar(4000)
    motor.decir('alta', { prioridad: 'alta' })
    assert.deepEqual(textos(mensajes), charla === 'mucho' ? ['Baja', 'Alta'] : ['Alta'])
  }
})

test('emite 200 frases sin repetir ninguna antes de agotar su colección de veinte', t => {
  const banco = { inicio: Array.from({ length: 20 }, (_, i) => frase(`Inicio ${i}`)), final: [frase('Cierre')] }
  const { motor, avanzar, mensajes, contenido } = entorno(t, { banco })
  motor.decir('final')
  for (let i = 0; i < 200; i++) {
    avanzar(4000)
    motor.decir('inicio')
  }
  assert.equal(mensajes.length, 201)
  for (let i = 1; i < 201; i += 20) assert.equal(new Set(textos(mensajes.slice(i, i + 20))).size, 20)
  assert.equal(contenido.restante('presentador:final'), 0)
})

test('descarta plantillas incompletas sin reiniciar y sustituye los cuatro marcadores', t => {
  const { motor, avanzar, mensajes } = entorno(t, { jugadores: () => perfiles.slice(0, 2), banco: {
    empate: [frase('¡Empate!'), frase('{nombre} y {rival}: {puntos} puntos, turno {numero}.')],
  } })
  motor.decir('empate', { jugadorId: 'leire', datos: null })
  avanzar(4000)
  motor.decir('empate', { jugadorId: 'amets', datos: { rival: 'leire' } })
  assert.deepEqual(textos(mensajes), ['¡Empate!'])
  motor.decir('empate', { jugadorId: 'amets', datos: { rivalId: 'leire', puntos: 12, numero: 0 } })
  assert.deepEqual(textos(mensajes), ['¡Empate!', 'Amets y Leire: 12 puntos, turno 0.'])
})

test('en cien eventos sesgados ningún jugador supera el doble de la media de menciones', t => {
  const { motor, avanzar, mensajes } = entorno(t, { jugadores: () => perfiles, banco: {
    jugada: [frase('Buena jugada.'), frase('Juega {nombre}.')],
  } })
  for (let i = 0; i < 100; i++) {
    const indice = i < 60 ? 0 : 1 + (i % 4)
    motor.decir('jugada', { jugadorId: perfiles[indice].id })
    avanzar(4000)
  }
  const cantidades = perfiles.map(({ id }) => mensajes.filter(mensaje => mensaje.jugadorId === id).length)
  const media = cantidades.reduce((suma, cantidad) => suma + cantidad, 0) / cantidades.length
  assert.ok(cantidades.every(cantidad => cantidad > 0 && cantidad <= 2 * media), `Menciones: ${cantidades}`)
  assert.ok(mensajes.some(mensaje => mensaje.jugadorId === undefined && mensaje.texto === 'Buena jugada.'))
})

test('el silencio crítico oculta el texto activo y aplaza las frases', t => {
  const { motor, avanzar, mensajes } = entorno(t, { banco: {
    inicio: [frase('Inicio')], final: [frase('Final')],
  } })
  motor.decir('inicio', null)
  motor.decir('cuenta-atras', { prioridad: 'silencio', datos: { duracion: 5000 } })
  motor.decir('final', { prioridad: 'alta' })
  avanzar(4999)
  assert.deepEqual(textos(mensajes), ['Inicio', ''])
  avanzar(1)
  assert.deepEqual(textos(mensajes), ['Inicio', '', 'Final'])
})

test('las rimas no saltan de un perfil a otro y las pausas comparten el historial de chistes', t => {
  const { motor, avanzar, mensajes } = entorno(t, { jugadores: () => perfiles, banco: {
    inicio: [frase('Inicio general')], podio: [frase('Podio general')],
    rimas: { leire: ['Rima de Leire'], amets: ['Rima de Amets'] },
    chistes: [frase('Primer chiste', 'chiste'), frase('Segundo chiste', 'chiste')],
  } })
  motor.decir('inicio', { jugadorId: 'leire' })
  avanzar(4000)
  motor.decir('podio', { jugadorId: 'amets' })
  avanzar(4000)
  motor.decir('inicio', { jugadorId: 'atxitxe' })
  avanzar(4000)
  motor.decir('pausa')
  avanzar(4000)
  motor.decir('aburrimiento')
  assert.deepEqual(textos(mensajes), ['Rima de Leire', 'Rima de Amets', 'Inicio general', 'Segundo chiste', 'Primer chiste'])
  assert.equal(mensajes[1].animacion, 'celebrar')
})

test('una burla alude al perfil correcto y puede emitir un susurro', t => {
  const { motor, mensajes, susurros } = entorno(t, { jugadores: () => perfiles, banco: {
    fallo: [frase('{nombre} se ha confundido.', 'burla')],
  } })
  motor.decir('fallo', { jugadorId: 'amets' })
  assert.deepEqual(mensajes, [{ evento: EV.PRESENTADOR, animacion: 'burlarse', texto: 'Amets se ha confundido.', jugadorId: 'amets' }])
  assert.deepEqual(susurros, [{ evento: EV.SUSURRO, id: 'amets', texto: 'Amets se ha confundido.' }])
})

test('ignora colecciones sin cargar y un fallo de escritura no interrumpe el juego', t => {
  const { motor, contenido, mensajes } = entorno(t, { banco: { inicio: [frase('Inicio')] } })
  let reinicios = 0
  contenido.reiniciar = () => { reinicios++ }
  motor.decir('desconocido')
  assert.equal(reinicios, 0)
  contenido.mostrado = () => { throw Object.assign(new Error('Disco lleno'), { code: 'ENOSPC' }) }
  assert.doesNotThrow(() => motor.decir('inicio'))
  assert.equal(mensajes.length, 0)
})
