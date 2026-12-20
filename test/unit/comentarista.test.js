import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crearComentarista } from '../../core/servidor/comentarista.js'

// Reloj inyectado y un presentador que lo acepta todo (o nada, con `acepta = false`).
function entorno({ acepta = true } = {}) {
  let hora = 0
  const dichos = []
  const jugadores = ['atxitxe', 'leire', 'amets'].map(id => ({ id, puntos: 0 }))
  const comentarista = crearComentarista({
    ahora: () => hora,
    decir: (tipo, opciones) => {
      dichos.push({ tipo, t: hora, ...opciones })
      if (acepta) comentarista.hablado()
      return acepta
    },
  })
  comentarista.empezar()
  // Avanza el reloj a pasos de 1 s, como los ticks del servidor.
  function pasar(segundos, opciones) {
    for (let i = 0; i < segundos; i++) {
      hora += 1000
      comentarista.observar(jugadores, opciones)
    }
  }
  function puntos(...valores) {
    valores.forEach((valor, i) => { jugadores[i].puntos = valor })
  }
  const tipos = () => dichos.map(({ tipo }) => tipo)
  const de = tipo => dichos.filter(dicho => dicho.tipo === tipo)
  return { comentarista, pasar, puntos, dichos, tipos, de }
}

test('comenta quién va ganando con ventaja clara y quién va último y lejos', () => {
  const { pasar, puntos, dichos } = entorno()
  pasar(1)
  puntos(100, 60, 10)
  pasar(8)
  assert.deepEqual(dichos.map(({ tipo, jugadorId, prioridad }) => [tipo, jugadorId, prioridad]), [['va-ganando', 'atxitxe', 'baja']])
  pasar(21)
  assert.deepEqual(dichos.map(({ tipo, jugadorId }) => [tipo, jugadorId]), [['va-ganando', 'atxitxe']], 'sin cambios en el marcador no hay nada nuevo que decir')
  puntos(110, 60, 10)
  pasar(7)
  assert.deepEqual(dichos.at(-1).tipo, 'va-perdiendo')
  assert.equal(dichos.at(-1).jugadorId, 'amets')
})

test('con el marcador apretado no dice que nadie vaya ganando', () => {
  const { pasar, puntos, tipos } = entorno()
  pasar(1)
  puntos(100, 95, 90)
  pasar(30)
  assert.deepEqual(tipos(), [])
})

test('remontada: cambia el líder, con prioridad normal y aunque haya un empate por el camino', () => {
  const { pasar, puntos, de } = entorno()
  pasar(1)
  puntos(50, 40, 0)
  pasar(1)
  puntos(50, 50, 0)
  pasar(1)
  puntos(50, 60, 0)
  pasar(1)
  const [remontada] = de('remontada')
  assert.equal(remontada.jugadorId, 'leire')
  assert.equal(remontada.prioridad, 'normal')
  assert.equal(de('remontada').length, 1)
})

test('una remontada que se deshace antes de poder comentarla no se dice: se comenta la de quien manda ahora', () => {
  const { comentarista, pasar, puntos, de } = entorno()
  pasar(1)
  puntos(50, 40, 0)
  // El juego acaba de comentar su marcador: el comentarista espera su turno.
  comentarista.evento('bingo-va-ganando', { jugadorId: 'atxitxe' })
  pasar(1)
  puntos(50, 60, 0)
  pasar(1)
  puntos(70, 60, 0)
  pasar(25)
  assert.deepEqual(de('remontada').map(({ jugadorId }) => jugadorId), ['atxitxe'])
})

test('rachas con los aciertos y fallos que informa el juego', () => {
  const { comentarista, pasar, puntos, de } = entorno()
  pasar(1)
  puntos(10, 10, 10)
  for (let i = 0; i < 2; i++) comentarista.evento('acierto-espectacular', { jugadorId: 'leire' })
  pasar(7)
  assert.equal(de('racha-buena').length, 0, 'dos seguidas todavía no son racha')
  comentarista.evento('acierto-espectacular', { jugadorId: 'leire' })
  for (let i = 0; i < 3; i++) comentarista.evento('fallo-tonto', { jugadorId: 'atxitxe' })
  pasar(7)
  assert.deepEqual(de('racha-buena').map(({ jugadorId }) => jugadorId), ['leire'])
  pasar(21)
  assert.deepEqual(de('racha-mala').map(({ jugadorId }) => jugadorId), ['atxitxe'])
  // Un fallo corta la racha buena: hacen falta otras tres para volver a anunciarla.
  comentarista.evento('fallo-tonto', { jugadorId: 'leire' })
  comentarista.evento('acierto-espectacular', { jugadorId: 'leire' })
  pasar(30)
  assert.equal(de('racha-buena').length, 1)
})

test('rachas por puntos cuando el juego no informa de aciertos', () => {
  const { pasar, puntos, de } = entorno()
  pasar(1)
  // Suman Atxitxe y Leire tres veces seguidas; Amets, ninguna. Marcador apretado para que solo hablen las rachas.
  puntos(1000, 1000, 1000)
  pasar(1)
  for (let i = 1; i <= 3; i++) {
    puntos(1000 + i, 1000 + i, 1000)
    pasar(1)
  }
  pasar(60)
  assert.equal(de('racha-buena').length, 1)
  assert.deepEqual(de('racha-mala').map(({ jugadorId }) => jugadorId), ['amets'])
})

test('tensión: líderes igualados cerca del final, una vez por ronda y con prioridad normal', () => {
  const { pasar, puntos, de } = entorno()
  pasar(1)
  puntos(100, 95, 20)
  pasar(25, { progreso: { ronda: 2, rondas: 5 } })
  assert.equal(de('tension').length, 0, 'lejos del final no hay tensión')
  pasar(25, { progreso: { ronda: 4, rondas: 5 } })
  assert.equal(de('tension').length, 1)
  assert.equal(de('tension')[0].prioridad, 'normal')
  assert.equal(de('tension')[0].jugadorId, 'leire')
  assert.deepEqual(de('tension')[0].datos, { ronda: 4, rondas: 5, unidad: undefined })
  pasar(60, { progreso: { ronda: 4, rondas: 5 } })
  assert.equal(de('tension').length, 1)
  pasar(25, { progreso: { ronda: 5, rondas: 5 } })
  assert.equal(de('tension').length, 2)
  // La ronda también vale si solo la dicen los eventos del juego.
  const otro = entorno()
  otro.pasar(1)
  otro.puntos(100, 100, 20)
  otro.comentarista.evento('casi', { datos: { ronda: 3, rondas: 3 } })
  otro.pasar(2)
  assert.equal(otro.de('tension').length, 1)
  assert.equal(otro.de('tension')[0].jugadorId, undefined)
})

test('aburrimiento: tras 40 s de silencio, y nunca durante una explicación', () => {
  const { comentarista, pasar, tipos } = entorno()
  pasar(39)
  assert.deepEqual(tipos(), [])
  pasar(1)
  assert.deepEqual(tipos(), ['aburrimiento'])
  // Si el presentador habla por su cuenta, el reloj del silencio vuelve a empezar.
  pasar(30)
  comentarista.hablado()
  pasar(39)
  assert.deepEqual(tipos(), ['aburrimiento'])
  pasar(60, { explicando: true })
  assert.deepEqual(tipos(), ['aburrimiento'])
  pasar(1)
  assert.deepEqual(tipos(), ['aburrimiento', 'aburrimiento'])
})

test('si el presentador descarta el comentario, insiste cada 10 s y no más', () => {
  const { pasar, puntos, tipos } = entorno({ acepta: false })
  pasar(1)
  puntos(100, 60, 50)
  pasar(40)
  assert.deepEqual(tipos().filter(tipo => tipo === 'va-ganando').length, 4)
  assert.deepEqual(tipos().filter(tipo => tipo === 'aburrimiento').length, 1)
})

test('ritmo: como mucho un comentario de marcador cada 20 s, aunque el marcador no pare', () => {
  const { pasar, puntos, dichos } = entorno()
  pasar(1)
  for (let i = 1; i <= 120; i++) {
    // El liderato cambia de manos cada 3 s y el último se descuelga.
    puntos(100 + (i % 6 < 3 ? 60 : 0) + i, 130 + i, 10)
    pasar(1)
  }
  const marcador = dichos.filter(({ tipo }) => tipo !== 'aburrimiento')
  assert.ok(marcador.length >= 4)
  for (let i = 1; i < marcador.length; i++) assert.ok(marcador[i].t - marcador[i - 1].t >= 20_000)
})

test('respeta lo que comenta el propio juego: espera 20 s tras su comentario de marcador y 6 s tras cualquier frase', () => {
  const { comentarista, pasar, puntos, dichos } = entorno()
  pasar(1)
  puntos(100, 60, 10)
  comentarista.evento('bingo-va-ganando', { jugadorId: 'atxitxe' })
  pasar(19)
  assert.equal(dichos.length, 0)
  comentarista.hablado()
  pasar(5)
  assert.equal(dichos.length, 0)
  pasar(1)
  assert.equal(dichos.length, 1)
})

test('no se ensaña con el último: nunca dos comentarios seguidos de ánimo para la misma persona', () => {
  const { pasar, puntos, dichos } = entorno()
  pasar(1)
  // Amets va último toda la partida y los de arriba, igualados: solo cabría hablar de él.
  for (let i = 1; i <= 300; i++) {
    puntos(100 + i, 100 + i, i % 2)
    pasar(1)
  }
  const paraAmets = dichos.filter(({ jugadorId }) => jugadorId === 'amets')
  assert.equal(paraAmets.filter(({ tipo }) => tipo === 'va-perdiendo').length, 1)
  const animos = dichos.filter(({ tipo }) => tipo === 'va-perdiendo' || tipo === 'racha-mala')
  for (let i = 1; i < animos.length; i++) assert.notEqual(animos[i].jugadorId, animos[i - 1].jugadorId)
})

test('no repite el mismo comentario sobre la misma persona dos veces seguidas', () => {
  const { pasar, puntos, dichos } = entorno()
  pasar(1)
  for (let i = 1; i <= 200; i++) {
    puntos(200 + i, 100, 90)
    pasar(1)
  }
  const marcador = dichos.filter(({ tipo }) => tipo !== 'aburrimiento')
  for (let i = 1; i < marcador.length; i++) assert.notEqual(marcador[i].tipo, marcador[i - 1].tipo)
  // Atxitxe suma sin parar: la racha se anuncia a las 3 y luego solo cuando se dobla.
  assert.ok(marcador.filter(({ tipo }) => tipo === 'racha-buena').length <= 7)
})
