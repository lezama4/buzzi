import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import * as THREE from '../core/cliente/vendor/three/three.module.js'
import { resolverTiro } from '../apps/penaltis/server.js'

test('la parada central conserva el contacto y deja muestras del portero y balón sin tapar', async () => {
  const three = new URL('../core/cliente/vendor/three/three.module.js', import.meta.url).href
  const fuente = (await readFile(new URL('../apps/penaltis/escena3d.js', import.meta.url), 'utf8'))
    .replace("'/core/cliente/vendor/three/three.module.js'", `'${three}'`) +
    '\nexport { crearMunieco, animarFiguras, CAMARA };'
  const vista = await import('data:text/javascript;base64,' + Buffer.from(fuente).toString('base64'))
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
