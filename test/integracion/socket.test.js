import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { io } from 'socket.io-client'
import { ACCION, EV, FASE, MANDO } from '../../core/compartido/eventos.js'
import { arrancar } from '../../core/servidor/index.js'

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

for (const cantidad of [3, 5]) {
  test('Socket.IO: partida, recuperación y podio con ' + cantidad + ' mandos', { timeout: 12000 }, async (t) => {
    const app = await arrancar({ puerto: 0, dirJuegos: 'test/fixtures/minijuegos' })
    const origen = 'http://127.0.0.1:' + app.puerto
    const sockets = []
    t.after(async () => {
      for (const socket of sockets) socket.disconnect()
      await app.cerrar()
    })
    async function conectar() {
      const socket = io(origen, { autoConnect: false, reconnection: false, transports: ['websocket'] })
      sockets.push(socket)
      const conectado = once(socket, 'connect', { signal: AbortSignal.timeout(3000) })
      socket.connect()
      await conectado
      return socket
    }

    let tele = await conectar()
    const { sala, ok, urls } = await tele.timeout(2000).emitWithAck(EV.HOST_CREAR_SALA, {})
    assert.equal(ok, true)
    assert.match(sala, /^[A-HJ-NP-Z]{4}$/)
    assert.equal(new URL(urls.play).searchParams.get('sala'), sala)
    if (cantidad === 3) {
      const apps = await (await fetch(origen + '/api/apps')).json()
      assert.deepEqual(apps.map(({ id }) => id), ['buzzi'])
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
    const tarjetas = await tele.timeout(2000).emitWithAck(EV.JUGADOR_PERFILES, { sala })
    assert.equal(tarjetas.perfiles.length, 5)
    const ids = tarjetas.perfiles.slice(0, cantidad).map(({ id }) => id)
    for (let i = 0; i < cantidad; i++) {
      const mando = await conectar()
      mandos.push(mando)
      const estado = esperar(mando, EV.JUGADOR_ESTADO, (e) => e.fase === FASE.SALA)
      const ack = await mando.timeout(2000).emitWithAck(EV.JUGADOR_UNIRSE, {
        sala, perfilId: ids[i], dispositivoId: 'mando-' + i,
      })
      assert.equal(ack.ok, true)
      const unido = await estado
      assert.equal(unido.yo.id, ids[i])
      assert.equal(unido.esAnfitrion, i === 0)
    }

    tele.disconnect()
    tele = await conectar()
    const recuperada = esperar(tele, EV.HOST_ESTADO, (e) => e.sala === sala)
    const recuperacion = await tele.timeout(2000).emitWithAck(EV.HOST_CREAR_SALA, { sala })
    assert.equal(recuperacion.sala, sala)
    const estadoRecuperado = await recuperada
    assert.equal(estadoRecuperado.jugadores.length, cantidad)
    assert.equal(estadoRecuperado.nombreJuego, 'BUZZI')
    assert.equal(estadoRecuperado.plataforma, 'Juegos en Casa')

    const menu = esperar(tele, EV.HOST_ESTADO, e => e.fase === FASE.MENU)
    // El orden por socket permite comprobar el rechazo antes de empezar con el anfitrión.
    mandos[1].emit(EV.ANFITRION_ACCION, { accion: ACCION.EMPEZAR })
    const ajeno = await mandos[1].timeout(2000).emitWithAck(EV.JUGADOR_UNIRSE, { sala: '????' })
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
    const cortinilla = esperar(tele, EV.HOST_ESTADO, e => e.fase === FASE.JUGANDO && e.faseJuego === FASE.CORTINILLA)
    for (const mando of mandos) mando.emit(EV.JUGADOR_ENTENDIDO, {})
    assert.equal((await cortinilla).juego.rondaFinal, true)

    const explicacion = esperar(tele, EV.HOST_ESTADO, e => e.faseJuego === FASE.EXPLICACION)
    if (cantidad === 5) tele.emit(EV.HOST_ACCION, { accion: ACCION.SIGUIENTE })
    await explicacion

    const jugando = esperar(mandos[0], EV.JUGADOR_ESTADO, e => e.faseJuego === FASE.JUGANDO)
    for (const mando of mandos) mando.emit(EV.JUGADOR_ENTENDIDO, {})
    assert.equal((await jugando).mando.modo, MANDO.PULSADOR)
    const puntuado = esperar(mandos[0], EV.JUGADOR_ESTADO, (e) => e.yo.puntos === 20)
    const pulsado = esperar(tele, EV.HOST_ESTADO, (e) => e.juego?.estado?.pulsaciones === 1)
    const antes = Date.now()
    mandos[0].emit(EV.JUGADOR_INPUT, { tipo: 'pulsar', t: 1 })
    await puntuado
    assert.ok((await pulsado).juego.estado.ultima >= antes)

    const sucesor = esperar(tele, EV.HOST_ESTADO, (e) => e.anfitrionId === ids[1])
    mandos[0].disconnect()
    await sucesor
    mandos[0] = await conectar()
    const vuelve = esperar(mandos[0], EV.JUGADOR_ESTADO, (e) => e.fase === FASE.JUGANDO)
    const ocupado = await mandos[0].timeout(2000).emitWithAck(EV.JUGADOR_UNIRSE, {
      sala, perfilId: ids[0], dispositivoId: 'intruso',
    })
    assert.deepEqual(ocupado, { ok: false, error: 'perfil-ocupado' })
    const ack = await mandos[0].timeout(2000).emitWithAck(EV.JUGADOR_UNIRSE, {
      sala, perfilId: ids[0], dispositivoId: 'mando-0',
    })
    assert.equal(ack.ok, true)
    const jugador = await vuelve
    assert.equal(jugador.yo.puntos, 20)
    assert.equal(jugador.yo.nombre, tarjetas.perfiles[0].nombre)
    assert.equal(jugador.esAnfitrion, false)

    const marcador = esperar(tele, EV.HOST_ESTADO, (e) => e.faseJuego === FASE.MARCADOR)
    mandos[0].emit(EV.JUGADOR_INPUT, { tipo: 'pulsar' })
    mandos[0].emit(EV.JUGADOR_INPUT, { tipo: 'pulsar' })
    assert.equal((await marcador).marcador[0].puntos, 60)
    const podio = esperar(tele, EV.HOST_ESTADO, (e) => e.fase === FASE.RESULTADOS)
    mandos[1].emit(EV.ANFITRION_ACCION, { accion: ACCION.SIGUIENTE })
    assert.equal((await podio).marcador[0].jugadorId, ids[0])
    const volver = esperar(tele, EV.HOST_ESTADO, e => e.fase === FASE.MENU)
    mandos[1].emit(EV.ANFITRION_ACCION, { accion: ACCION.SIGUIENTE })
    await volver

    const intruso = await conectar()
    mandos[2].emit(EV.ANFITRION_ACCION, { accion: ACCION.LIBERAR_PERFIL, datos: { perfilId: ids[0] } })
    const sinCambios = await mandos[2].timeout(2000).emitWithAck(EV.JUGADOR_PERFILES, { sala })
    assert.equal(sinCambios.perfiles.find(({ id }) => id === ids[0]).ocupado, true)
    const intento = await intruso.timeout(2000).emitWithAck(EV.JUGADOR_UNIRSE, {
      sala, perfilId: ids[0], dispositivoId: 'nuevo',
    })
    assert.equal(intento.error, 'perfil-ocupado')
    const liberado = esperar(mandos[0], EV.JUGADOR_EVENTO, e => e.tipo === 'perfil-liberado')
    mandos[1].emit(EV.ANFITRION_ACCION, { accion: ACCION.LIBERAR_PERFIL, datos: { perfilId: ids[0] } })
    await liberado
    assert.deepEqual(await intruso.timeout(2000).emitWithAck(EV.JUGADOR_UNIRSE, {
      sala, perfilId: ids[0], dispositivoId: 'nuevo',
    }), { ok: true })
  })
}
