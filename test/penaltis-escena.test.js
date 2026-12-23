import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import * as THREE from '../core/cliente/vendor/three/three.module.js'
import { resolverTiro } from '../apps/penaltis/server.js'

async function cargarVista() {
  const three = new URL('../core/cliente/vendor/three/three.module.js', import.meta.url).href
  const fuente = (await readFile(new URL('../apps/penaltis/escena3d.js', import.meta.url), 'utf8'))
    .replace("'/core/cliente/vendor/three/three.module.js'", `'${three}'`) +
    '\nexport { crearMunieco, animarFiguras, CAMARA };'
  return import('data:text/javascript;base64,' + Buffer.from(fuente).toString('base64'))
}

test('la parada central conserva el contacto y deja muestras del portero y balón sin tapar', async () => {
  const vista = await cargarVista()
  const tiro = resolverTiro({ objetivo: { x: .5, y: .5 }, parada: { x: .5, y: .5 },
    cargaMs: 700, tiempoParada: 1200, azar: () => .5 })
  assert.equal(tiro.resultado, 'parada')
  tiro.parada = { x: .5, y: .5 }
  const camino = vista.construirCamino(tiro)
  const contacto = camino.find(punto => punto.ms === 900)
  assert.ok(contacto)
  assert.equal(contacto.p.x, 0)
  assert.ok(Math.abs(contacto.p.y - (0.11 + .5 * (2.44 - .11))) < 1e-8)
  assert.ok(Math.abs(contacto.p.z - .8) < 1e-8)
  assert.ok(camino.find(punto => punto.ms > 900).p.z > contacto.p.z, 'El rebote continúa sin salto hacia atrás')
  const lanzador = vista.crearMunieco('#eeeeee', false)
  const portero = vista.crearMunieco('#dddddd', true)
  const camara = new THREE.PerspectiveCamera(vista.CAMARA.fov, 3, .1, 220)
  camara.position.set(...vista.CAMARA.ojo)
  camara.lookAt(...vista.CAMARA.objetivo)
  camara.updateMatrixWorld()
  vista.animarFiguras(lanzador, portero, 900, 1000, tiro)
  lanzador.raiz.updateMatrixWorld(true)
  portero.raiz.updateMatrixWorld(true)
  function libre(punto, objetos, margen = 0) {
    const diferencia = punto.clone().sub(camara.position)
    const rayo = new THREE.Raycaster(camara.position, diferencia.clone().normalize(), 0, diferencia.length() - margen)
    return rayo.intersectObjects(objetos, true).length === 0
  }
  let muestrasVisibles = 0
  for (const [x, y] of [[-.24, 1.3], [0, 1.3], [.24, 1.3], [0, 1.74]]) {
    const punto = portero.cuerpo.localToWorld(new THREE.Vector3(x, y, .19))
    if (libre(punto, [lanzador.raiz])) muestrasVisibles++
  }
  assert.ok(muestrasVisibles >= 3, 'El lanzador no debe ocultar al portero en el centro')
  assert.ok(libre(contacto.p, [lanzador.raiz, portero.raiz], .11), 'El centro del balón no debe quedar tras los actores')
})

test('el tirador deja libres el balón y la red en la esquina inferior izquierda, también en repetición', async () => {
  const { crearMunieco, animarFiguras, CAMARA, construirCamino, posicionEnCamino } = await cargarVista()
  const tirador = crearMunieco('#ed2945', false)
  const portero = crearMunieco('#47dd99', true)
  const ojo = new THREE.Vector3(...CAMARA.ojo)
  function visible(p) {
    const dir = p.clone().sub(ojo)
    const rayo = new THREE.Raycaster(ojo, dir.clone().normalize(), 0, dir.length())
    return rayo.intersectObject(tirador.raiz, true).length === 0
  }
  for (const x of [.03, .1, .2, .25, .31, .49]) {
    const parada = { x: 1, y: .5 }
    const tiro = resolverTiro({ objetivo: { x, y: .91 }, parada, cargaMs: 700, tiempoParada: 900, azar: () => .5 })
    assert.equal(tiro.resultado, 'gol')
    tiro.parada = parada
    const camino = construirCamino(tiro)
    for (const ms of [900, 1000, 1100, 1180, 1260, 5000, 900]) {
      animarFiguras(tirador, portero, ms, 0, tiro)
      tirador.raiz.updateMatrixWorld(true)
      const balon = new THREE.Vector3()
      posicionEnCamino(camino, ms, balon)
      for (const dx of [-.3, 0, .3]) {
        assert.ok(visible(balon.clone().add(new THREE.Vector3(dx, 0, 0))), 'balón ' + x + ' a ' + ms)
        assert.ok(visible(new THREE.Vector3(balon.x + dx, .55, -2)), 'red ' + x + ' a ' + ms)
      }
    }
  }
})

test('la estirada y el aterrizaje quedan entre postes en los dos lados', async () => {
  const { crearMunieco, animarFiguras } = await cargarVista()
  const tirador = crearMunieco('#ed2945', false)
  const portero = crearMunieco('#47dd99', true)
  const caja = new THREE.Box3()
  for (const x of [0, .02, .98, 1]) {
    for (const y of [.04, .5, .96]) {
      for (const resultado of ['parada', 'gol', 'poste', 'fuera']) {
        const tiro = { x, y, resultado, parada: { x, y } }
        for (const ms of [200, 400, 610, 900, 980, 1020, 1110, 1250, 3700]) {
          animarFiguras(tirador, portero, ms, 0, tiro)
          portero.raiz.updateMatrixWorld(true)
          caja.setFromObject(portero.cuerpo, true)
          const extremo = Math.max(-caja.min.x, caja.max.x)
          assert.ok(extremo < 3.66, resultado + ' ' + x + ' en ' + ms + ' llegó a ' + extremo)
        }
      }
    }
  }
})

test('la espera no usa la mira privada y el gesto de fallo se limpia al cambiar de tiro', async () => {
  const { crearMunieco, animarFiguras } = await cargarVista()
  const tirador = crearMunieco('#ed2945', false)
  const portero = crearMunieco('#47dd99', true)
  const pose = (ms, ahora, tiro) => {
    animarFiguras(tirador, portero, ms, ahora, tiro)
    return [portero.cabeza.rotation.y, portero.cuerpo.scale.y, portero.brazoIzq.rotation.z]
  }
  const neutra = pose(0, 0, null)
  const espera = pose(0, 790, null)
  assert.ok(espera.every((valor, i) => valor !== neutra[i]))
  for (const resultado of ['parada', 'poste', 'larguero', 'fuera']) {
    const tiro = { x: .5, y: .5, resultado, parada: { x: 1, y: 1 } }
    pose(900, 200, tiro)
    assert.equal(Math.abs(tirador.codoIzq.rotation.z), 0)
    pose(1500, 300, tiro)
    assert.ok(tirador.codoIzq.rotation.z < -1 && tirador.codoDer.rotation.z > 1)
    assert.deepEqual(pose(0, 790, null), espera)
    assert.deepEqual(pose(0, 0, null), neutra)
    assert.equal(Math.abs(tirador.codoDer.rotation.z), 0)
  }
  pose(1500, 0, { resultado: 'tiempo' })
  assert.equal(Math.abs(tirador.codoIzq.rotation.z), 0)
})
