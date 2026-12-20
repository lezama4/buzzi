import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { io } from 'socket.io-client'
import { ACCION, EV, FASE, MANDO } from '../../core/compartido/eventos.js'
import { arrancar } from '../../core/servidor/index.js'
import { nucleoGenerado } from '../ayudas/frases-generadas.js'

function esperar(socket, evento, cumple) {
  return new Promise((resolve, reject) => {
    const limite = setTimeout(() => {
      socket.off(evento, recibir)
      reject(new Error('No llegó ' + evento + ' con el estado esperado'))
    }, 4500)
    function recibir(estado) {
      if (!cumple(estado)) return
      clearTimeout(limite)
      socket.off(evento, recibir)
      resolve(estado)
    }
    socket.on(evento, recibir)
  })
}

async function leerBanco(tipo) {
  return JSON.parse(await readFile(new URL(`../../core/presentador/frases/${tipo}.json`, import.meta.url), 'utf8'))
}

for (const cantidad of [3, 5]) {
  test('Socket.IO: partida, recuperación y podio con ' + cantidad + ' mandos', { timeout: 12000 }, async (t) => {
    const dirDatos = await mkdtemp(join(tmpdir(), 'buzzi-socket-'))
    const dirDatosAnterior = process.env.BUZZI_DATOS
    process.env.BUZZI_DATOS = dirDatos
    const iniciar = puerto => arrancar({ puerto, dirDatos, dirJuegos: 'test/fixtures/minijuegos' })
    const sockets = []
    let app
    t.after(async () => {
      try {
        for (const socket of sockets) socket.disconnect()
        await app?.cerrar()
        await rm(dirDatos, { recursive: true, force: true })
      } finally {
        if (dirDatosAnterior === undefined) delete process.env.BUZZI_DATOS
        else process.env.BUZZI_DATOS = dirDatosAnterior
      }
    })
    app = await iniciar(0)
    const origen = 'http://127.0.0.1:' + app.puerto
    async function conectar() {
      const socket = io(origen, { autoConnect: false, reconnection: false, transports: ['websocket'] })
      sockets.push(socket)
      const conectado = once(socket, 'connect', { signal: AbortSignal.timeout(3000) })
      socket.connect()
      await conectado
      return socket
    }

    let tele = await conectar()
    const { sala, ok, urls, tokenTele } = await tele.timeout(2000).emitWithAck(EV.HOST_CREAR_SALA, {})
    assert.equal(ok, true)
    assert.match(tokenTele, /^[a-f0-9]{32}$/)
    assert.match(sala, /^[A-HJ-NP-Z]{4}$/)
    assert.equal(new URL(urls.play).searchParams.get('sala'), sala)
    if (cantidad === 3) {
      const apps = await (await fetch(origen + '/api/apps')).json()
      assert.deepEqual(apps.map(({ id }) => id), [
        'buzzi', 'bingo', 'quien-es-quien', 'penaltis', 'parchis', 'obstaculos', 'carriles', 'karts', 'barracas',
      ])
      assert.equal((await fetch(origen + '/apps/buzzi/server.js')).status, 404)
      assert.equal((await fetch(origen + '/apps/buzzi/manifest.json')).status, 200)
      const catalogo = await (await fetch(origen + '/api/minijuegos')).json()
      assert.deepEqual(catalogo.map(({ id }) => id), ['eco'])
      const eco = '/apps/buzzi/minijuegos/eco'
      for (const ruta of ['/core/compartido/eventos.js', '/socket.io/socket.io.js',
        '/core/cliente/comun/estilo.css', eco + '/meta.json', eco + '/host.js', eco + '/host.css']) {
        assert.equal((await fetch(origen + ruta)).status, 200, ruta)
      }
      for (const [ruta, modulo] of [['/host', '/core/cliente/host/host.js'], ['/play?sala=' + sala, '/core/cliente/play/play.js']]) {
        const shell = await fetch(origen + ruta)
        assert.equal(shell.status, 200)
        assert.ok((await shell.text()).includes(modulo))
        assert.equal((await fetch(origen + modulo)).status, 200)
      }
      for (const ruta of [eco + '/server.js', '/api/juegos', '/apps/buzzi/data/que-es-esto/elementos.json']) {
        assert.equal((await fetch(origen + ruta)).status, 404, ruta)
      }
      const mandoOpcional = await fetch(origen + eco + '/player.js')
      assert.equal(mandoOpcional.status, 404)
      assert.equal(await mandoOpcional.text(), 'Not Found')
      const qr = await fetch(origen + '/qr.svg?texto=' + encodeURIComponent(urls.play))
      assert.match(qr.headers.get('content-type'), /image\/svg\+xml/)
      assert.match(await qr.text(), /<svg/)
    }
    const mandos = []
    const tokens = []
    const tarjetas = await tele.timeout(2000).emitWithAck(EV.JUGADOR_PERFILES, { sala })
    assert.equal(tarjetas.perfiles.length, 5)
    const ids = tarjetas.perfiles.slice(0, cantidad).map(({ id }) => id)
    for (let i = 0; i < cantidad; i++) {
      const mando = await conectar()
      mandos.push(mando)
      const estado = esperar(mando, EV.JUGADOR_ESTADO, (e) => e.fase === FASE.SALA)
      const ack = await mando.timeout(2000).emitWithAck(EV.JUGADOR_UNIRSE, {
        sala, perfilId: ids[i],
      })
      assert.equal(ack.ok, true)
      assert.match(ack.tokenDispositivo, /^[a-f0-9]{32}$/)
      tokens.push(ack.tokenDispositivo)
      const unido = await estado
      assert.equal(unido.yo.id, ids[i])
      assert.equal(unido.esAnfitrion, i === 0)
    }

    tele.disconnect()
    tele = await conectar()
    const recuperada = esperar(tele, EV.HOST_ESTADO, (e) => e.sala === sala)
    const recuperacion = await tele.timeout(2000).emitWithAck(EV.HOST_CREAR_SALA, { sala, tokenTele })
    assert.equal(recuperacion.sala, sala)
    assert.equal(recuperacion.tokenTele, tokenTele)
    const estadoRecuperado = await recuperada
    assert.equal(estadoRecuperado.jugadores.length, cantidad)
    assert.equal(estadoRecuperado.nombreJuego, 'KabiBuzzi')
    assert.equal(estadoRecuperado.plataforma, 'KabiGames')

    const menu = esperar(tele, EV.HOST_ESTADO, e => e.fase === FASE.MENU)
    // El orden por socket permite comprobar el rechazo antes de empezar con el anfitrión.
    mandos[1].emit(EV.ANFITRION_ACCION, { accion: ACCION.EMPEZAR })
    const ajeno = await mandos[1].timeout(2000).emitWithAck(EV.JUGADOR_UNIRSE, {
      sala: sala === 'AAAA' ? 'BBBB' : 'AAAA', perfilId: ids[1],
    })
    assert.equal(ajeno.error, 'sala-no-existe')
    mandos[0].emit(EV.ANFITRION_ACCION, { accion: ACCION.EMPEZAR })
    await menu

    const preparar = esperar(tele, EV.HOST_ESTADO, e => e.fase === FASE.PREPARAR)
    mandos[0].emit(EV.ANFITRION_ACCION, { accion: ACCION.MENU_OK })
    await preparar
    mandos[0].emit(EV.ANFITRION_ACCION, { accion: ACCION.OPCIONES_APP, datos: { modo: 'manual', juegos: ['eco'] } })
    const explicarApp = esperar(tele, EV.HOST_ESTADO, e => e.fase === FASE.EXPLICACION)
    mandos[0].emit(EV.ANFITRION_ACCION, { accion: ACCION.MENU_OK })
    await explicarApp

    let faseTele
    tele.on(EV.HOST_ESTADO, ({ fase }) => { faseTele = fase })
    const comentario = fase => esperar(tele, EV.HOST_EVENTO,
      ({ tipo, datos }) => tipo === EV.PRESENTADOR && datos?.texto && faseTele === fase)
    const inicio = cantidad === 3 ? comentario(FASE.JUGANDO) : undefined
    const cortinilla = esperar(tele, EV.HOST_ESTADO, e => e.fase === FASE.JUGANDO && e.faseJuego === FASE.CORTINILLA)
    for (const mando of mandos) mando.emit(EV.JUGADOR_ENTENDIDO, {})
    const [estadoCortinilla, comentarioInicio] = await Promise.all([cortinilla, inicio])
    assert.equal(estadoCortinilla.juego.rondaFinal, true)
    let rimas
    if (comentarioInicio) {
      const { datos } = comentarioInicio
      rimas = await leerBanco('rimas')
      const frasesInicio = (await leerBanco('inicio')).map(({ texto }) => texto)
      // La frase puede ser del banco o compuesta por el generador local.
      assert.ok([...frasesInicio, ...(rimas[datos.jugadorId] ?? [])].includes(datos.texto) ||
        nucleoGenerado('inicio', datos.texto), 'La tele recibió una frase de inicio')
    }

    const explicacion = esperar(tele, EV.HOST_ESTADO, e => e.faseJuego === FASE.EXPLICACION)
    if (cantidad === 5) tele.emit(EV.HOST_ACCION, { accion: ACCION.SIGUIENTE })
    await explicacion

    const jugando = esperar(mandos[0], EV.JUGADOR_ESTADO, e => e.faseJuego === FASE.JUGANDO)
    for (const mando of mandos) mando.emit(EV.JUGADOR_ENTENDIDO, {})
    assert.equal((await jugando).mando.modo, MANDO.PULSADOR)
    const puntuado = esperar(mandos[0], EV.JUGADOR_ESTADO, (e) => e.yo.puntos === 20)
    const pulsado = esperar(tele, EV.HOST_ESTADO, (e) => e.juego?.estado?.pulsaciones === 1)
    const antes = performance.now()
    mandos[0].emit(EV.JUGADOR_INPUT, { tipo: 'pulsar', t: 1 })
    await puntuado
    const { ultima } = (await pulsado).juego.estado
    assert.ok(ultima >= antes && ultima <= performance.now())

    const sucesor = esperar(tele, EV.HOST_ESTADO, (e) => e.anfitrionId === ids[1])
    mandos[0].disconnect()
    await sucesor
    mandos[0] = await conectar()
    const vuelve = esperar(mandos[0], EV.JUGADOR_ESTADO, (e) => e.fase === FASE.JUGANDO)
    const ocupado = await mandos[0].timeout(2000).emitWithAck(EV.JUGADOR_UNIRSE, {
      sala, perfilId: ids[0],
    })
    assert.deepEqual(ocupado, { ok: false, error: 'perfil-ocupado' })
    const ack = await mandos[0].timeout(2000).emitWithAck(EV.JUGADOR_UNIRSE, {
      sala, perfilId: ids[0], tokenDispositivo: tokens[0],
    })
    assert.equal(ack.ok, true)
    assert.equal(ack.tokenDispositivo, tokens[0])
    const jugador = await vuelve
    assert.equal(jugador.yo.puntos, 20)
    assert.equal(jugador.yo.nombre, tarjetas.perfiles[0].nombre)
    assert.equal(jugador.esAnfitrion, false)

    const marcador = esperar(tele, EV.HOST_ESTADO, (e) => e.faseJuego === FASE.MARCADOR)
    mandos[0].emit(EV.JUGADOR_INPUT, { tipo: 'pulsar' })
    mandos[0].emit(EV.JUGADOR_INPUT, { tipo: 'pulsar' })
    assert.equal((await marcador).marcador[0].puntos, 60)
    const podio = esperar(tele, EV.HOST_ESTADO, (e) => e.fase === FASE.RESULTADOS)
    const comentarioPodio = cantidad === 3 ? comentario(FASE.RESULTADOS) : undefined
    mandos[1].emit(EV.ANFITRION_ACCION, { accion: ACCION.SIGUIENTE })
    // Eco termina antes de que el presentador pueda volver a hablar.
    const [resultados, frasePodio] = await Promise.all([podio, comentarioPodio])
    assert.equal(resultados.marcador[0].jugadorId, ids[0])
    if (frasePodio) {
      const { datos } = frasePodio
      const frasesPodio = (await leerBanco('podio')).map(({ texto }) => texto
        .replaceAll('{nombre}', tarjetas.perfiles[0].nombre).replaceAll('{puntos}', '60'))
      assert.ok([...frasesPodio, ...rimas[ids[0]]].includes(datos.texto) || nucleoGenerado('podio', datos.texto),
        'La tele recibió una frase de podio')
    }
    const volver = esperar(tele, EV.HOST_ESTADO, e => e.fase === FASE.MENU)
    mandos[1].emit(EV.ANFITRION_ACCION, { accion: ACCION.SIGUIENTE })
    await volver

    if (cantidad === 3) {
      const checkpoint = JSON.parse(await readFile(join(dirDatos, 'sesion.json'), 'utf8'))
      assert.equal(checkpoint.formato, 1)
      assert.equal(checkpoint.sala, sala)
      assert.equal(checkpoint.puntosNoche[ids[0]], 60)
      const puerto = app.puerto
      await app.cerrar()
      app = await iniciar(puerto)
      const salud = await (await fetch(origen + '/salud')).json()
      assert.equal(salud.checkpoint, true)
      tele = await conectar()
      const restaurada = esperar(tele, EV.HOST_ESTADO, e => e.fase === FASE.MENU)
      const recuperada = await tele.timeout(2000).emitWithAck(EV.HOST_CREAR_SALA, { sala, tokenTele })
      const anterior = await restaurada
      assert.equal(recuperada.tokenTele, tokenTele)
      assert.deepEqual(recuperada.urls, urls)
      assert.deepEqual(anterior.jugadores.map(({ id, conectado }) => [id, conectado]), ids.map(id => [id, false]))
      assert.equal(anterior.puntosNoche[ids[0]], 60)
      assert.ok(!JSON.stringify(anterior).includes(tokenTele))
      for (const i of [1, 0, 2]) {
        mandos[i] = await conectar()
        const recuperado = esperar(mandos[i], EV.JUGADOR_ESTADO, e => e.fase === FASE.MENU)
        const ack = await mandos[i].timeout(2000).emitWithAck(EV.JUGADOR_UNIRSE, {
          sala, perfilId: ids[i], tokenDispositivo: tokens[i],
        })
        assert.equal(ack.tokenDispositivo, tokens[i])
        const mando = await recuperado
        assert.equal(mando.yo.id, ids[i])
        assert.equal(mando.yo.puntos, i === 0 ? 60 : 0)
        assert.ok(!JSON.stringify(mando).includes(tokens[i]))
      }
    }

    const intruso = await conectar()
    mandos[2].emit(EV.ANFITRION_ACCION, { accion: ACCION.LIBERAR_PERFIL, datos: { perfilId: ids[0] } })
    const sinCambios = await mandos[2].timeout(2000).emitWithAck(EV.JUGADOR_PERFILES, { sala })
    assert.equal(sinCambios.perfiles.find(({ id }) => id === ids[0]).ocupado, true)
    const intento = await intruso.timeout(2000).emitWithAck(EV.JUGADOR_UNIRSE, {
      sala, perfilId: ids[0],
    })
    assert.equal(intento.error, 'perfil-ocupado')
    const liberado = esperar(mandos[0], EV.JUGADOR_EVENTO, e => e.tipo === 'perfil-liberado')
    mandos[1].emit(EV.ANFITRION_ACCION, { accion: ACCION.LIBERAR_PERFIL, datos: { perfilId: ids[0] } })
    await liberado
    const alta = await intruso.timeout(2000).emitWithAck(EV.JUGADOR_UNIRSE, { sala, perfilId: ids[0] })
    assert.equal(alta.ok, true)
    assert.match(alta.tokenDispositivo, /^[a-f0-9]{32}$/)
    assert.notEqual(alta.tokenDispositivo, tokens[0])
  })
}

test('registra el RTT de un mando que responde al ping', { timeout: 5000 }, async t => {
  const dirDatos = await mkdtemp(join(tmpdir(), 'buzzi-ping-'))
  const app = await arrancar({ puerto: 0, dirDatos, intervaloPing: 20 })
  const origen = 'http://127.0.0.1:' + app.puerto
  const tele = io(origen, { reconnection: false })
  const mando = io(origen, { reconnection: false })
  t.after(async () => {
    tele.disconnect()
    mando.disconnect()
    await app.cerrar()
    await rm(dirDatos, { recursive: true, force: true })
  })
  await Promise.all([once(tele, 'connect'), once(mando, 'connect')])
  const { sala } = await tele.timeout(2000).emitWithAck(EV.HOST_CREAR_SALA, {})
  mando.on(EV.PING, (_datos, ack) => ack())
  const { ok } = await mando.timeout(2000).emitWithAck(EV.JUGADOR_UNIRSE, { sala, perfilId: 'leire' })
  assert.equal(ok, true)
  const limite = performance.now() + 2000
  while (!app.latencia('leire') && performance.now() < limite) {
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  assert.ok(app.latencia('leire')?.muestras >= 1)
})
