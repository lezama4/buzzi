// Base común de la vista 3D de las carreras (Huida por carriles, Karts y Carrera de obstáculos).
// Vive en core/cliente/comun porque el servidor solo publica el host.js/host.css de cada app, y las tres
// teles necesitan compartir este código. El servidor sigue mandando: aquí solo se dibuja.
import * as THREE from '/core/cliente/vendor/three/three.module.js'

import { crearFichas } from './carreras-vista.js'

export { THREE, crearFichas }

// pr = tope del pixel ratio. Sin sombras en ningún nivel: el portátil usa gráfica integrada.
const PERFILES = { alta: { pr: 1.5, antialias: true }, media: { pr: 1, antialias: false }, baja: { pr: .6, antialias: false } }

// ───────── Escena ─────────

// Crea renderer, cámara, luces y bucle dentro de `caja` (un elemento con tamaño propio).
// Lanza si WebGL no está disponible: quien llama cae a 2D.
export function crearEscena(caja, calidad, { fov = 50, fondo = '#101a33', alPerder } = {}) {
  const perfil = PERFILES[calidad] || PERFILES.media
  const renderer = new THREE.WebGLRenderer({ antialias: perfil.antialias, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, perfil.pr))
  const canvas = renderer.domElement
  canvas.className = 'v3d-canvas'
  caja.prepend(canvas)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(fondo)
  const camera = new THREE.PerspectiveCamera(fov, 16 / 9, .1, 1800)
  scene.add(new THREE.HemisphereLight('#ffffff', '#5a6a88', 1.6))
  const sol = new THREE.DirectionalLight('#fff3dd', 1.5)
  sol.position.set(-30, 60, 40)
  scene.add(sol)

  const basico = calidad === 'baja'
  const materiales = new Map()
  // Un material por color; en calidad baja sin luces (MeshBasic), mucho más barato.
  function material(color, { opacidad = 1, emisivo } = {}) {
    const clave = `${color}|${opacidad}|${emisivo || ''}`
    if (!materiales.has(clave)) {
      const opciones = { color, transparent: opacidad < 1, opacity: opacidad }
      if (emisivo && !basico) opciones.emissive = emisivo
      materiales.set(clave, basico ? new THREE.MeshBasicMaterial(opciones) : new THREE.MeshLambertMaterial(opciones))
    }
    return materiales.get(clave)
  }

  const tareas = []
  let cuadro
  let ultimo = performance.now()
  let desdeFps = ultimo
  let frames = 0
  const escena = { scene, camera, renderer, canvas, material, caja, fps: 0, basico, muerta: false }
  function ajustar() {
    const ancho = caja.clientWidth
    const alto = caja.clientHeight
    if (!ancho || !alto) return
    renderer.setSize(ancho, alto, false)
    camera.aspect = ancho / alto
    camera.updateProjectionMatrix()
  }
  const observador = new ResizeObserver(ajustar)
  observador.observe(caja)
  ajustar()
  function bucle(ahora) {
    cuadro = requestAnimationFrame(bucle)
    const dt = Math.min(.1, (ahora - ultimo) / 1000)
    ultimo = ahora
    for (const tarea of tareas) tarea(dt, ahora)
    renderer.render(scene, camera)
    frames++
    if (ahora - desdeFps >= 1000) {
      escena.fps = Math.round(frames * 1000 / (ahora - desdeFps))
      frames = 0
      desdeFps = ahora
    }
  }
  cuadro = requestAnimationFrame(bucle)
  function contextoPerdido(evento) {
    evento.preventDefault()
    if (!escena.muerta) alPerder?.()
  }
  canvas.addEventListener('webglcontextlost', contextoPerdido)
  escena.alCuadro = tarea => tareas.push(tarea)
  // Libera geometrías, materiales y el contexto WebGL: se llama siempre al salir del juego.
  escena.liberar = () => {
    escena.muerta = true
    // El cambio de calidad retira el contexto anterior de forma intencionada.
    canvas.removeEventListener('webglcontextlost', contextoPerdido)
    cancelAnimationFrame(cuadro)
    observador.disconnect()
    liberarArbol(scene)
    for (const pieza of materiales.values()) pieza.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
    canvas.remove()
  }
  return escena
}

// Libera todo lo colgado de `raiz` (geometrías y materiales propios; los compartidos se liberan dos veces sin daño).
export function liberarArbol(raiz) {
  raiz.traverse((objeto) => {
    objeto.geometry?.dispose()
    const materiales = [].concat(objeto.material || [])
    for (const pieza of materiales) {
      if (pieza.map) pieza.map.dispose()
      pieza.dispose()
    }
  })
}

// Quita un grupo de la escena y libera sus geometrías (los materiales cacheados los libera la escena).
export function quitarGrupo(escena, grupo) {
  escena.scene.remove(grupo)
  grupo.traverse(objeto => objeto.geometry?.dispose())
}

export function caja3d(escena, ancho, alto, largo, color, opciones) {
  return new THREE.Mesh(new THREE.BoxGeometry(ancho, alto, largo), escena.material(color, opciones))
}

export function colocar(objeto, x = 0, y = 0, z = 0, padre) {
  objeto.position.set(x, y, z)
  padre?.add(objeto)
  return objeto
}

export const suavizar = (actual, objetivo, dt, k = 4) => actual + (objetivo - actual) * (1 - Math.exp(-k * dt))

// ───────── Interpolación entre estados del servidor ─────────

// Guarda, por id, el valor anterior y el nuevo. `leer` mezcla entre ambos durante lo que tarda en llegar
// el siguiente estado (se mide, así sigue el ritmo real del servidor).
export class Interpolador {
  constructor() {
    this.entradas = new Map()
  }

  fijar(id, valores, ahora, { saltar = false } = {}) {
    const previa = this.entradas.get(id)
    if (!previa || saltar) {
      this.entradas.set(id, { desde: { ...valores }, hasta: { ...valores }, t0: ahora, dur: previa?.dur ?? 100 })
      return
    }
    const dur = Math.max(40, Math.min(250, previa.dur * .7 + (ahora - previa.t0) * .3))
    this.entradas.set(id, { desde: this.leer(id, ahora), hasta: { ...valores }, t0: ahora, dur })
  }

  leer(id, ahora) {
    const entrada = this.entradas.get(id)
    if (!entrada) return undefined
    const parte = Math.max(0, Math.min(1, (ahora - entrada.t0) / entrada.dur))
    const salida = {}
    for (const clave of Object.keys(entrada.hasta)) {
      const a = entrada.desde[clave]
      const b = entrada.hasta[clave]
      salida[clave] = typeof b === 'number' && typeof a === 'number' ? a + (b - a) * parte : b
    }
    return salida
  }

  conservar(ids) {
    for (const id of [...this.entradas.keys()]) if (!ids.has(id)) this.entradas.delete(id)
  }
}

// ───────── Rótulos HTML sobre la escena 3D ─────────

// Nombre y color de cada jugador, proyectados sobre su figura. HTML, no texturas: nítido y barato.
export function crearEtiquetas(caja, escena) {
  const capa = document.createElement('div')
  capa.className = 'v3d-etiquetas'
  caja.append(capa)
  const etiquetas = new Map()
  const vector = new THREE.Vector3()
  // Posición proyectada de cada rótulo visible en este fotograma: separar() los recoloca sin solapes.
  const puestos = new Map()
  // Corredores pegados: cada rótulo sube por encima de los ya colocados que pisaría (orden fijo, sin bailes).
  function separar() {
    const colocados = []
    for (const [id, puesto] of puestos) {
      const etiqueta = etiquetas.get(id)
      if (!etiqueta) continue
      const ancho = etiqueta.offsetWidth
      const alto = etiqueta.offsetHeight
      let y = puesto.y
      for (let vuelta = 0; vuelta < colocados.length; vuelta++) {
        const choque = colocados.find(otro => Math.abs(otro.x - puesto.x) < (otro.ancho + ancho) / 2 && Math.abs(otro.y - y) < alto)
        if (!choque) break
        y = choque.y - alto - 2
      }
      colocados.push({ x: puesto.x, y, ancho })
      etiqueta.style.transform = `translate(${puesto.x.toFixed(1)}px, ${Math.max(alto, y).toFixed(1)}px) translate(-50%, -100%)`
    }
    puestos.clear()
  }
  return {
    poner(id, texto, color, posicion, visible = true) {
      let etiqueta = etiquetas.get(id)
      if (!etiqueta) {
        etiqueta = document.createElement('span')
        etiqueta.className = 'v3d-etiqueta'
        capa.append(etiqueta)
        etiquetas.set(id, etiqueta)
      }
      if (etiqueta.textContent !== texto) etiqueta.textContent = texto
      etiqueta.style.setProperty('--c', color)
      vector.copy(posicion).project(escena.camera)
      const dentro = visible && vector.z < 1 && Math.abs(vector.x) < 1.1 && Math.abs(vector.y) < 1.1
      etiqueta.hidden = !dentro
      if (dentro) {
        const x = (vector.x * .5 + .5) * caja.clientWidth
        const y = (-vector.y * .5 + .5) * caja.clientHeight
        puestos.set(id, { x, y })
      }
    },
    conservar(ids) {
      separar()
      for (const [id, etiqueta] of etiquetas) {
        if (ids.has(id)) continue
        etiqueta.remove()
        etiquetas.delete(id)
      }
    },
    liberar() { capa.remove(); etiquetas.clear() },
  }
}

// ───────── Cámara de seguimiento y pista de carriles (Huida y Obstáculos) ─────────

export const ANCHO_CARRIL = 2.6
export const carrilX = carril => (carril - 1) * ANCHO_CARRIL

// Cámara trasera que intenta mostrar a todos: se aleja y sube según la separación entre primero y último.
export function seguirGrupo(escena, distancias, dt) {
  if (!distancias.length) return
  const delante = Math.max(...distancias)
  const detras = Math.min(...distancias)
  const separacion = Math.min(46, delante - detras)
  const centro = (delante + detras) / 2
  const objetivo = { z: -centro + 8 + separacion * .7, y: 4.4 + separacion * .4, mirar: -centro - 7 - separacion * .12 }
  const c = escena.camara ??= { ...objetivo }
  for (const clave of Object.keys(objetivo)) c[clave] = suavizar(c[clave], objetivo[clave], dt, 3)
  escena.camera.position.set(0, c.y, c.z)
  escena.camera.lookAt(0, 0, c.mirar)
}

// Suelo, rayas de carril, listones para notar la velocidad y arco de meta. Devuelve el grupo.
export function crearPistaCarriles(escena, { meta, suelo = '#4a5a70', alterno = '#566882', borde = '#e9eef7', agua }) {
  const grupo = new THREE.Group()
  const ancho = ANCHO_CARRIL * 3
  const largo = meta + 70
  const centroZ = -meta / 2 + 10
  colocar(caja3d(escena, 90, .2, largo + 100, agua || '#2f6a55'), 0, -.5, centroZ, grupo)
  colocar(caja3d(escena, ancho, .3, largo, agua ? '#33516f' : suelo, agua ? { opacidad: .55 } : undefined), 0, -.15, centroZ, grupo)
  // Listones alternos: dan sensación de velocidad al pasar bajo la cámara.
  const liston = new THREE.InstancedMesh(new THREE.BoxGeometry(ancho, .05, 3), escena.material(alterno), Math.ceil(meta / 6))
  const matriz = new THREE.Matrix4()
  for (let i = 0; i < liston.count; i++) liston.setMatrixAt(i, matriz.setPosition(0, .02, -i * 6))
  grupo.add(liston)
  for (const x of [-ANCHO_CARRIL * 1.5, -ANCHO_CARRIL * .5, ANCHO_CARRIL * .5, ANCHO_CARRIL * 1.5]) {
    const borde_ = x === -ANCHO_CARRIL * 1.5 || x === ANCHO_CARRIL * 1.5
    colocar(caja3d(escena, borde_ ? .35 : .12, borde_ ? .8 : .06, largo, borde_ ? borde : '#c7d2e6'), x, borde_ ? .25 : .05, centroZ, grupo)
  }
  // Salida
  colocar(caja3d(escena, ancho, .06, .6, '#ffffff'), 0, .06, 1.2, grupo)
  // Meta: arco con cuadros y banda a ras de suelo.
  const cuadros = new THREE.Group()
  for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) {
    colocar(caja3d(escena, ancho / 12, .06, .5, (i + j) % 2 ? '#101820' : '#ffffff'), -ancho / 2 + ancho / 24 + i * ancho / 12, .06, -meta + j * .5 - .25, cuadros)
  }
  grupo.add(cuadros)
  for (const x of [-ancho / 2 - .4, ancho / 2 + .4]) colocar(caja3d(escena, .5, 5, .5, '#f1f4fa'), x, 2.5, -meta, grupo)
  colocar(caja3d(escena, ancho + 1.4, 1.1, .5, '#e7416b'), 0, 5, -meta, grupo)
  colocar(caja3d(escena, ancho + 1.4, .4, .52, '#ffffff'), 0, 5, -meta, grupo)
  return grupo
}

