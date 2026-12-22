import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crearVoz, duracionEstimada } from '../../core/cliente/host/voz.js'

// speechSynthesis falso con reloj manual: cada frase «dura» lo que diga `duracion` y avisa con onend.
function entorno({ voces = [{ localService: true, lang: 'es-ES' }], duracion = duracionEstimada, avisaFin = true } = {}) {
  let hora = 0
  let silencio = false
  let ultimoId = 0
  const temporizadores = new Map()
  const habladas = []
  let sonando
  const sintesis = {
    getVoices: () => voces,
    speak(mensaje) {
      // Dos frases a la vez sería justo el fallo que la cola debe impedir.
      assert.equal(sonando, undefined, `se pisa «${sonando?.mensaje.text}» con «${mensaje.text}»`)
      sonando = { mensaje, fin: hora + duracion(mensaje.text) }
      habladas.push({ t: hora, texto: mensaje.text, voz: mensaje.voice })
    },
    cancel() {
      const cortada = sonando
      sonando = undefined
      if (cortada) habladas.at(-1).cortada = hora
      cortada?.mensaje.onerror?.()
    },
  }
  const voz = crearVoz({
    sintesis, crearMensaje: text => ({ text }), silenciada: () => silencio, ahora: () => hora,
    programar(funcion, ms) {
      temporizadores.set(++ultimoId, { funcion, t: hora + ms })
      return ultimoId
    },
    cancelar: id => temporizadores.delete(id),
  })
  // Avanza el reloj de milisegundo en milisegundo disparando finales de frase y temporizadores.
  function avanzar(ms) {
    for (const fin = hora + ms; hora < fin;) {
      hora++
      if (sonando && hora >= sonando.fin) {
        const { mensaje } = sonando
        sonando = undefined
        if (avisaFin) mensaje.onend?.()
      }
      for (const [id, { funcion, t }] of [...temporizadores]) {
        if (hora < t || !temporizadores.delete(id)) continue
        funcion()
      }
    }
  }
  return { voz, avanzar, habladas, textos: () => habladas.map(({ texto }) => texto), silenciar: valor => { silencio = valor } }
}

const CORTO = 'Comentario corto.'
const LARGO = 'Este comentario es larguísimo y no cabe de ninguna manera antes de que salga la siguiente bola del bombo.'

test('el canto de la bola suena primero y el comentario espera a que termine, sin pisarse', () => {
  const { voz, avanzar, habladas } = entorno()
  voz.anunciar('¡El 15! ¡La niña bonita!', { siguienteEn: 7000 })
  voz.comentar(CORTO)
  avanzar(7000)
  assert.deepEqual(habladas.map(({ texto }) => texto), ['¡El 15! ¡La niña bonita!', CORTO])
  assert.ok(habladas[1].t >= duracionEstimada('¡El 15! ¡La niña bonita!'))
  assert.ok(habladas.every(({ voz }) => voz.localService))
})

test('un comentario que no cabe antes de la siguiente bola no empieza y caduca', () => {
  const { voz, avanzar, textos } = entorno()
  voz.anunciar('¡El 1!', { siguienteEn: 4500 })
  avanzar(2400)
  voz.comentar(LARGO)
  avanzar(2100)
  voz.anunciar('¡El 2!', { siguienteEn: 4500 })
  avanzar(4500)
  voz.anunciar('¡El 3!', { siguienteEn: 4500 })
  avanzar(4500)
  assert.deepEqual(textos(), ['¡El 1!', '¡El 2!', '¡El 3!'])
})

test('un comentario que llega tarde espera a la bola siguiente y se dice después de su canto', () => {
  const { voz, avanzar, textos } = entorno()
  voz.anunciar('¡El 1!', { siguienteEn: 4500 })
  avanzar(4300)
  voz.comentar('¡Falsa alarma! Ese bingo aún está en el horno.')
  avanzar(200)
  voz.anunciar('¡El 2!', { siguienteEn: 7000 })
  avanzar(7000)
  assert.deepEqual(textos(), ['¡El 1!', '¡El 2!', '¡Falsa alarma! Ese bingo aún está en el horno.'])
})

test('la bola espera un poco a que acabe el comentario; si se alarga, lo corta y nunca suenan a la vez', () => {
  // Acaba a tiempo: el número sale en cuanto termina el comentario.
  const breve = entorno()
  breve.voz.comentar(CORTO)
  breve.avanzar(duracionEstimada(CORTO) - 800)
  breve.voz.anunciar('¡El 7! ¡La banderita!', { siguienteEn: 4500, breve: '¡El 7!' })
  breve.avanzar(3000)
  // Ha esperado más de 700 ms: se canta solo el número para no pisar la bola siguiente.
  assert.deepEqual(breve.textos(), [CORTO, '¡El 7!'])
  assert.equal(breve.habladas[0].cortada, undefined)
  assert.equal(breve.habladas[1].t, duracionEstimada(CORTO))
  // La voz real va más lenta de lo estimado: a los 3000 ms de espera manda el número, ya sin cante.
  const lenta = entorno({ duracion: texto => 3 * duracionEstimada(texto) })
  lenta.voz.comentar(CORTO)
  lenta.avanzar(1000)
  lenta.voz.anunciar('¡El 8! ¡El muñeco de nieve!', { siguienteEn: 4500, breve: '¡El 8!' })
  lenta.avanzar(4500)
  assert.deepEqual(lenta.textos(), [CORTO, '¡El 8!'])
  assert.equal(lenta.habladas[0].cortada, 4000)
  assert.ok(lenta.habladas[1].t >= 4050)
})

test('una bola nueva sustituye al canto anterior y a la bola que aún esperaba turno', () => {
  const { voz, avanzar, textos, habladas } = entorno()
  voz.anunciar('¡El 1! ¡El primero del desayuno!', { siguienteEn: 2500 })
  avanzar(1000)
  voz.anunciar('¡El 2! ¡El patito!', { siguienteEn: 2500 })
  avanzar(10)
  voz.anunciar('¡El 3! ¡Nadando como un pez!', { siguienteEn: 2500 })
  avanzar(2500)
  assert.deepEqual(textos(), ['¡El 1! ¡El primero del desayuno!', '¡El 3! ¡Nadando como un pez!'])
  assert.equal(habladas[0].cortada, 1000)
})

test('en pausa o tras el bingo no se espera bola: el comentario largo se dice', () => {
  const { voz, avanzar, textos } = entorno()
  voz.anunciar('¡El 1!', { siguienteEn: 4500 })
  avanzar(1000)
  voz.comentar(LARGO)
  avanzar(500)
  assert.deepEqual(textos(), ['¡El 1!'])
  voz.sinPlazo()
  avanzar(100)
  assert.deepEqual(textos(), ['¡El 1!', LARGO])
  // Sin aviso de pausa, el plazo también deja de contar cuando la bola anunciada no llega.
  const otra = entorno()
  otra.voz.anunciar('¡El 1!', { siguienteEn: 2500 })
  otra.avanzar(2500)
  otra.voz.comentar(LARGO)
  otra.avanzar(1500)
  assert.deepEqual(otra.textos(), ['¡El 1!', LARGO])
})

test('en silencio no habla; al volver el sonido dice la explicación pendiente pero no bolas ni comentarios viejos', () => {
  const { voz, avanzar, textos, silenciar } = entorno()
  silenciar(true)
  voz.anunciar('Así se juega.')
  voz.comentar(CORTO)
  avanzar(3000)
  assert.deepEqual(textos(), [])
  silenciar(false)
  voz.reanudar()
  avanzar(100)
  assert.deepEqual(textos(), ['Así se juega.'])
  avanzar(5000)
  silenciar(true)
  voz.anunciar('¡El 9!', { siguienteEn: 2500 })
  avanzar(3000)
  silenciar(false)
  voz.reanudar()
  avanzar(3000)
  assert.deepEqual(textos(), ['Así se juega.'])
})

test('callar corta lo que suena, vaciar olvida también lo pendiente y sin voz local no se habla', () => {
  const { voz, avanzar, textos, habladas } = entorno()
  voz.anunciar('Una explicación bastante larga de cómo se juega a este juego.')
  voz.comentar(CORTO)
  avanzar(500)
  voz.callar()
  avanzar(8000)
  assert.equal(habladas[0].cortada, 500)
  assert.equal(habladas.length, 1)
  voz.comentar(CORTO)
  voz.anunciar('Otra explicación.')
  voz.vaciar()
  avanzar(8000)
  assert.deepEqual(textos().slice(1), [CORTO])
  const remota = entorno({ voces: [{ localService: false, lang: 'es-ES' }, { localService: true, lang: 'en-US' }] })
  remota.voz.anunciar('¡El 1!')
  remota.voz.comentar(CORTO)
  remota.avanzar(3000)
  assert.deepEqual(remota.textos(), [])
})

test('si el motor no avisa del final de la frase, la cola no se queda atascada', () => {
  const { voz, avanzar, textos } = entorno({ avisaFin: false })
  voz.comentar(CORTO)
  avanzar(2 * duracionEstimada(CORTO) + 2100)
  voz.comentar('Otro comentario.')
  avanzar(100)
  assert.deepEqual(textos(), [CORTO, 'Otro comentario.'])
})

test('avisa de cuándo empieza y acaba de verdad una explicación, también si se corta o no hay voz', () => {
  const avisos = []
  const oir = { alEmpezar: () => avisos.push('empieza'), alTerminar: () => avisos.push('acaba') }
  const { voz, avanzar } = entorno()
  voz.anunciar('Así se juega.', oir)
  assert.deepEqual(avisos, ['empieza'])
  avanzar(5000)
  assert.deepEqual(avisos, ['empieza', 'acaba'])
  voz.anunciar('Una explicación que se corta.', oir)
  voz.vaciar()
  assert.deepEqual(avisos, ['empieza', 'acaba', 'empieza', 'acaba'])
  const muda = entorno({ voces: [] })
  muda.voz.anunciar('Nadie la oirá.', oir)
  muda.avanzar(5000)
  assert.equal(avisos.length, 4)
  assert.equal(muda.voz.disponible(), false)
})
