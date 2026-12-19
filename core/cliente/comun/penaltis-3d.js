// Vista 3D de la tele de Penaltis: estadio de noche, muñecos sencillos y balón.
// El servidor manda: aquí solo se dibuja lo que ya calcula (trayectoria, rebote, resultado).
import * as THREE from '/core/cliente/vendor/three/three.module.js'

// Vive en core/cliente/comun porque el servidor solo sirve host.js/host.css de cada app. Mismos tiempos que el sonido (host.js): golpe a los 120 ms y llegada a los 900 ms.
const SALIDA_MS = 120
const VUELO_MS = 780
const REBOTE_MS = 360
const LLEGADA_MS = SALIDA_MS + VUELO_MS
const REPETICION_DESDE_MS = 1400
const REPETICION_VELOCIDAD = 1.4
const REPETICION_FIN_MS = 1300

const ANCHO_PORTERIA = 7.32
const ALTO_PORTERIA = 2.44
const PENALTI_Z = 11
const RADIO_BALON = 0.11

// Lo que cambia entre niveles: resolución, bordes suaves, público y detalle de las redes.
export const CALIDADES = {
  alta: { pixeles: 1.5, suave: true, publico: 1, red: 16, segmentos: 20 },
  media: { pixeles: 1, suave: false, publico: 0.5, red: 10, segmentos: 12 },
  baja: { pixeles: 0.6, suave: false, publico: 0.18, red: 6, segmentos: 8 },
}

const PALETA_PUBLICO = [0xe53935, 0x1e88e5, 0xfdd835, 0xffffff, 0x43a047, 0xfb8c00, 0x8e24aa, 0x26c6da]
const PIEL = 0xf1c9a0

// Azar con semilla fija: el público siempre es el mismo y sin azar del navegador.
function crearAzar(semilla) {
  let valor = semilla
  return () => {
    valor = (Math.imul(1664525, valor) + 1013904223) >>> 0
    return valor / 4294967296
  }
}

const limitar = (v, min, max) => Math.min(max, Math.max(min, v))
const suavizar = s => 1 - (1 - limitar(s, 0, 1)) ** 3

// Coordenadas del servidor (x: 0..1 de poste a poste, y: 0 larguero, 1 césped) a metros.
const metrosX = x => (x - 0.5) * ANCHO_PORTERIA
const metrosY = y => RADIO_BALON + (1 - y) * (ALTO_PORTERIA - RADIO_BALON)

function material(color) {
  return new THREE.MeshLambertMaterial({ color })
}

function caja(ancho, alto, fondo, color, x = 0, y = 0, z = 0) {
  const malla = new THREE.Mesh(new THREE.BoxGeometry(ancho, alto, fondo), material(color))
  malla.position.set(x, y, z)
  return malla
}

function plano(ancho, fondo, color, x, y, z, basico = false) {
  const malla = new THREE.Mesh(new THREE.PlaneGeometry(ancho, fondo),
    basico ? new THREE.MeshBasicMaterial({ color }) : material(color))
  malla.rotation.x = -Math.PI / 2
  malla.position.set(x, y, z)
  return malla
}

// Rejilla de red entre cuatro esquinas (interpolación bilineal).
function panelRed(a, b, c, d, divisiones, material) {
  const [p00, p10, p11, p01] = [a, b, c, d].map(p => new THREE.Vector3(...p))
  const punto = (u, v) => p00.clone().lerp(p10, u).lerp(p01.clone().lerp(p11, u), v)
  const puntos = []
  for (let i = 0; i <= divisiones * 2; i++) {
    const u = i / (divisiones * 2)
    puntos.push(punto(u, 0), punto(u, 1))
  }
  for (let j = 0; j <= divisiones; j++) {
    const v = j / divisiones
    puntos.push(punto(0, v), punto(1, v))
  }
  return new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(puntos), material)
}

function crearPorteria(calidad) {
  const grupo = new THREE.Group()
  const blanco = material(0xf4f8ff)
  const radio = 0.06
  for (const lado of [-1, 1]) {
    const palo = new THREE.Mesh(new THREE.CylinderGeometry(radio, radio, ALTO_PORTERIA, 8), blanco)
    palo.position.set(lado * ANCHO_PORTERIA / 2, ALTO_PORTERIA / 2, 0)
    grupo.add(palo)
  }
  const larguero = new THREE.Mesh(new THREE.CylinderGeometry(radio, radio, ANCHO_PORTERIA + radio * 2, 8), blanco)
  larguero.rotation.z = Math.PI / 2
  larguero.position.set(0, ALTO_PORTERIA, 0)
  grupo.add(larguero)
  const red = new THREE.LineBasicMaterial({ color: 0xe8f4ff, transparent: true, opacity: 0.55 })
  const w = ANCHO_PORTERIA / 2
  const fondo = -2
  const alto = 1.9
  const n = calidad.red
  grupo.add(panelRed([-w, 0, fondo], [w, 0, fondo], [w, alto, fondo], [-w, alto, fondo], n, red))
  grupo.add(panelRed([-w, ALTO_PORTERIA, 0], [w, ALTO_PORTERIA, 0], [w, alto, fondo], [-w, alto, fondo], n / 2, red))
  grupo.add(panelRed([-w, 0, 0], [-w, 0, fondo], [-w, alto, fondo], [-w, ALTO_PORTERIA, 0], n / 2, red))
  grupo.add(panelRed([w, 0, 0], [w, 0, fondo], [w, alto, fondo], [w, ALTO_PORTERIA, 0], n / 2, red))
  return grupo
}

function crearCesped() {
  const grupo = new THREE.Group()
  grupo.add(plano(160, 160, 0x1b5e3a, 0, 0, 0))
  // Franjas de corte: la cámara mira a lo largo del campo, así se nota la profundidad.
  for (let i = 0; i < 14; i++) {
    if (i % 2) continue
    grupo.add(plano(70, 6, 0x23724a, 0, 0.005, 14 - i * 6 - 3))
  }
  const linea = (ancho, fondo, x, z) => plano(ancho, fondo, 0xf2fff6, x, 0.02, z, true)
  const g = 0.14
  grupo.add(linea(70, g, 0, 0))
  grupo.add(linea(40.3, g, 0, 16.5), linea(g, 16.5, -20.15, 8.25), linea(g, 16.5, 20.15, 8.25))
  grupo.add(linea(18.3, g, 0, 5.5), linea(g, 5.5, -9.15, 2.75), linea(g, 5.5, 9.15, 2.75))
  const punto = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), new THREE.MeshBasicMaterial({ color: 0xf2fff6 }))
  punto.rotation.x = -Math.PI / 2
  punto.position.set(0, 0.025, PENALTI_Z)
  grupo.add(punto)
  // Media luna del área: la parte del círculo que queda fuera del área.
  const arco = new THREE.Mesh(new THREE.RingGeometry(9.1, 9.24, 40, 1, -2.498, 1.855),
    new THREE.MeshBasicMaterial({ color: 0xf2fff6, side: THREE.DoubleSide }))
  arco.rotation.x = -Math.PI / 2
  arco.position.set(0, 0.025, PENALTI_Z)
  grupo.add(arco)
  return grupo
}

// Grada de escalones con público de bloques de colores (una sola malla instanciada).
function crearGradas(calidad) {
  const azar = crearAzar(20261219)
  const grupo = new THREE.Group()
  const hormigon = 0x2a3350
  const puestos = []
  const filas = 7
  const lados = [
    { largo: 54, dir: 'fondo' },
    { largo: 40, dir: 'izq' },
    { largo: 40, dir: 'der' },
  ]
  for (const { largo, dir } of lados) {
    for (let f = 0; f < filas; f++) {
      const alto = 0.9 + f * 0.9
      const fondo = 1.15
      const distancia = 9 + f * fondo
      let x, z, ancho, profundo
      if (dir === 'fondo') {
        x = 0; z = -distancia; ancho = largo; profundo = fondo
      } else {
        const signo = dir === 'izq' ? -1 : 1
        x = signo * (22 + f * fondo); z = 5; ancho = fondo; profundo = largo
      }
      grupo.add(caja(ancho, alto, profundo, hormigon, x, alto / 2, z))
      const paso = 0.62 / Math.max(0.15, calidad.publico)
      for (let i = -largo / 2 + 0.5; i < largo / 2; i += Math.min(paso, 3)) {
        if (azar() > calidad.publico + 0.15) continue
        const jitter = (azar() - 0.5) * 0.2
        puestos.push(dir === 'fondo'
          ? [x + i + jitter, alto + 0.35, z + 0.1]
          : [x, alto + 0.35, z + i + jitter])
      }
    }
  }
  const publico = new THREE.InstancedMesh(new THREE.BoxGeometry(0.36, 0.55, 0.3), material(0xffffff), puestos.length)
  const matriz = new THREE.Matrix4()
  const color = new THREE.Color()
  puestos.forEach((p, i) => {
    matriz.makeTranslation(p[0], p[1] + azar() * 0.1, p[2])
    publico.setMatrixAt(i, matriz)
    publico.setColorAt(i, color.setHex(PALETA_PUBLICO[Math.floor(azar() * PALETA_PUBLICO.length)]))
  })
  publico.instanceColor.needsUpdate = true
  grupo.add(publico)
  return { grupo, publico }
}

function crearFocos() {
  const grupo = new THREE.Group()
  for (const [x, z] of [[-30, -14], [30, -14], [-30, 30], [30, 30]]) {
    grupo.add(caja(0.6, 24, 0.6, 0x3a4260, x, 12, z))
    const panel = new THREE.Mesh(new THREE.BoxGeometry(5, 2.6, 0.4), new THREE.MeshBasicMaterial({ color: 0xfff6d8 }))
    panel.position.set(x, 24.6, z)
    panel.lookAt(0, 8, 8)
    grupo.add(panel)
  }
  return grupo
}

// Muñeco sencillo de bloques con el color del perfil en la camiseta.
function crearMunieco(colorCamiseta, esPortero) {
  const raiz = new THREE.Group()
  const cuerpo = new THREE.Group()
  cuerpo.scale.setScalar(1.05)
  raiz.add(cuerpo)
  const camiseta = material(new THREE.Color(colorCamiseta))
  const pantalon = material(esPortero ? 0x222831 : 0xf4f4f4)
  const pierna = (x) => {
    const pivote = new THREE.Group()
    pivote.position.set(x, 0.85, 0)
    const malla = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.85, 0.24), pantalon)
    malla.position.y = -0.42
    pivote.add(malla)
    cuerpo.add(pivote)
    return pivote
  }
  const piernaIzq = pierna(-0.14)
  const piernaDer = pierna(0.14)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.68, 0.32), camiseta)
  torso.position.y = 1.2
  cuerpo.add(torso)
  const brazo = (x) => {
    const pivote = new THREE.Group()
    pivote.position.set(x, 1.48, 0)
    const malla = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.6, 0.14), camiseta)
    malla.position.y = -0.28
    pivote.add(malla)
    if (esPortero) {
      const guante = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), material(0xffee58))
      guante.position.y = -0.62
      pivote.add(guante)
    }
    cuerpo.add(pivote)
    return pivote
  }
  const brazoIzq = brazo(-0.38)
  const brazoDer = brazo(0.38)
  const cabeza = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), material(PIEL))
  cabeza.position.y = 1.72
  cuerpo.add(cabeza)
  const pelo = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), material(0x3b2a20))
  pelo.position.y = 1.74
  cuerpo.add(pelo)
  if (esPortero) {
    // El portero mira a cámara: dos ojos para que no parezca un maniquí.
    for (const x of [-0.06, 0.06]) {
      const ojo = caja(0.035, 0.035, 0.02, 0x222222, x, 1.74, 0.155)
      cuerpo.add(ojo)
    }
  }
  const sombra = new THREE.Mesh(new THREE.CircleGeometry(0.5, 14), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 }))
  sombra.rotation.x = -Math.PI / 2
  sombra.position.y = 0.03
  raiz.add(sombra)
  return { raiz, cuerpo, piernaIzq, piernaDer, brazoIzq, brazoDer, camiseta, torso }
}

// Camino del balón: puntos {ms, p} que la animación recorre en línea recta entre cada par.
export function construirCamino(tiro) {
  const camino = []
  const trayectoria = tiro.trayectoria ?? []
  const conContacto = ['poste', 'larguero', 'parada'].includes(tiro.resultado)
  const zFinal = conContacto ? 0.16 : 0
  trayectoria.forEach((punto, i) => {
    const s = i / (trayectoria.length - 1)
    camino.push({ ms: SALIDA_MS + VUELO_MS * s,
      p: new THREE.Vector3(metrosX(punto.x), metrosY(punto.y), PENALTI_Z + (zFinal - PENALTI_Z) * s) })
  })
  const fin = camino.at(-1)?.p
  if (!fin) return camino
  if (tiro.resultado === 'fuera') {
    // El servidor recorta x e y al borde; se empuja el último punto hacia fuera del marco.
    if (tiro.x <= 0.001) fin.x -= 0.5
    else if (tiro.x >= 0.999) fin.x += 0.5
    if (tiro.y <= 0.001) fin.y += 0.5
  }
  if (tiro.resultado === 'gol') {
    const dentro = new THREE.Vector3(limitar(fin.x * 1.05, -3.3, 3.3), Math.max(RADIO_BALON, fin.y * 0.8), -1.7)
    camino.push({ ms: LLEGADA_MS + REBOTE_MS * 0.55, p: dentro.clone().lerp(fin, 0.12) })
    camino.push({ ms: LLEGADA_MS + REBOTE_MS, p: new THREE.Vector3(dentro.x * 0.97, RADIO_BALON, -1.5) })
  } else if (tiro.resultado === 'fuera') {
    const previo = camino.at(-2)?.p ?? fin
    const direccion = fin.clone().sub(previo).setLength(5)
    const lejos = fin.clone().add(direccion)
    lejos.z = limitar(lejos.z, -6, 0)
    lejos.y = Math.max(RADIO_BALON, lejos.y - 1)
    camino.push({ ms: LLEGADA_MS + REBOTE_MS, p: lejos })
  } else if (conContacto && Array.isArray(tiro.rebote) && tiro.rebote.length > 1) {
    const rebote = tiro.rebote
    rebote.slice(1).forEach((punto, i) => {
      const s = (i + 1) / (rebote.length - 1)
      camino.push({ ms: LLEGADA_MS + REBOTE_MS * s,
        p: new THREE.Vector3(metrosX(punto.x), metrosY(punto.y), 0.16 + 2 * s) })
    })
  }
  return camino
}

export function posicionEnCamino(camino, ms, destino) {
  if (!camino.length) return destino
  if (ms <= camino[0].ms) return destino.copy(camino[0].p)
  for (let i = 1; i < camino.length; i++) {
    if (ms <= camino[i].ms) {
      const s = (ms - camino[i - 1].ms) / (camino[i].ms - camino[i - 1].ms)
      return destino.copy(camino[i - 1].p).lerp(camino[i].p, s)
    }
  }
  return destino.copy(camino.at(-1).p)
}

export function crearEscena3d(contenedor, nombreCalidad = 'media', { alFallar } = {}) {
  const calidad = CALIDADES[nombreCalidad] ?? CALIDADES.media
  const lienzo = document.createElement('canvas')
  lienzo.className = 'penal-lienzo'
  // Si no hay WebGL esto lanza y el llamador vuelve a la vista 2D.
  const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: calidad.suave, powerPreference: 'high-performance' })
  // Acotado: con calidad baja se renderiza a menos resolución que el lienzo.
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, calidad.pixeles))
  const escena = new THREE.Scene()
  escena.background = new THREE.Color(0x0b1230)
  escena.fog = new THREE.Fog(0x0b1230, 50, 140)
  escena.add(new THREE.HemisphereLight(0xcfe0ff, 0x1b3a2a, 1.0))
  const luz = new THREE.DirectionalLight(0xfff2d0, 1.3)
  luz.position.set(8, 30, 20)
  escena.add(luz)
  const camara = new THREE.PerspectiveCamera(34, 2, 0.5, 220)

  escena.add(crearCesped(), crearPorteria(calidad), crearFocos())
  const gradas = crearGradas(calidad)
  escena.add(gradas.grupo)

  const lanzador = crearMunieco(0xcccccc, false)
  const portero = crearMunieco(0xcccccc, true)
  escena.add(lanzador.raiz, portero.raiz)
  const balon = new THREE.Mesh(new THREE.SphereGeometry(RADIO_BALON, calidad.segmentos, calidad.segmentos / 2 | 0),
    new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x333333 }))
  const sombraBalon = new THREE.Mesh(new THREE.CircleGeometry(0.16, 10), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4 }))
  sombraBalon.rotation.x = -Math.PI / 2
  // El balón se dibuja algo más grande que el real para que se vea desde el sofá.
  balon.scale.setScalar(1.6)
  escena.add(balon, sombraBalon)

  const rotuloRepeticion = document.createElement('span')
  rotuloRepeticion.className = 'penal-repeticion'
  rotuloRepeticion.textContent = '⏪ REPETICIÓN'
  rotuloRepeticion.hidden = true
  contenedor.append(lienzo, rotuloRepeticion)

  // --- estado de la animación ---
  let rondaReposo = null
  let rondaAnimada = null
  let camino = []
  let tiroActual = null
  let inicio = 0
  let inicioRepeticion = null
  let repeticionHecha = false
  let reducido = false
  let reproduccion = null
  const posBalon = new THREE.Vector3()
  const spot = new THREE.Vector3(0, RADIO_BALON, PENALTI_Z)
  let desmontado = false
  let cuadro = 0
  let fpsDesde = performance.now()
  let fpsCuenta = 0
  let ancho = 0
  let alto = 0

  function colorear(figura, color) {
    figura.camiseta.color.set(color || '#cccccc')
  }

  function reposar() {
    tiroActual = null
    camino = []
    inicioRepeticion = null
    repeticionHecha = false
    rotuloRepeticion.hidden = true
    balon.position.copy(spot)
  }

  function iniciarTiro(tiro) {
    tiroActual = tiro
    camino = tiro.resultado === 'tiempo' ? [] : construirCamino(tiro)
    inicio = performance.now()
    inicioRepeticion = null
    repeticionHecha = tiro.resultado !== 'gol'
    rotuloRepeticion.hidden = true
    reducido = Boolean(globalThis.window?.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    // Con movimiento reducido se salta directamente a la pose final.
    if (reducido) inicio -= 5000
  }

  // Pone a los muñecos y el balón en la pose del instante `ms` del tiro.
  function pose(ms, ahora) {
    const resting = !tiroActual
    // Lanzador: sale de la zona de espera y golpea el balón.
    const carrera = suavizar(ms / 220)
    lanzador.raiz.position.set(resting ? -2.3 : -2.3 + carrera * 0.7, 0, resting ? 12.6 : 12.6 - carrera * 0.9)
    const golpe = resting ? 0 : limitar((ms - 20) / 170, 0, 1)
    lanzador.piernaDer.rotation.x = resting ? 0 : -0.7 + golpe * 1.9 - limitar((ms - 260) / 400, 0, 1) * 1.1
    lanzador.piernaIzq.rotation.x = resting ? 0 : 0.2 - carrera * 0.3
    lanzador.brazoIzq.rotation.z = -0.25
    lanzador.brazoDer.rotation.z = 0.25
    lanzador.cuerpo.position.y = resting ? Math.sin(ahora / 500) * 0.01 : 0

    // Portero: se tira hacia donde eligió (o hacia el balón si lo para).
    let objetivoX = 0
    let objetivoY = 0.5
    if (tiroActual) {
      const destino = tiroActual.resultado === 'parada' ? tiroActual : tiroActual.parada
      objetivoX = metrosX(destino?.x ?? 0.5)
      objetivoY = metrosY(destino?.y ?? 0.5)
    }
    const salto = resting ? 0 : suavizar((ms - SALIDA_MS + 60) / 520)
    const dx = objetivoX * salto
    portero.raiz.position.set(dx + (resting ? Math.sin(ahora / 420) * 0.25 : 0), Math.max(0, (objetivoY - 1.0) * salto * 0.9), 0.55)
    portero.raiz.rotation.z = -limitar(objetivoX / 3.2, -1, 1) * 1.15 * salto
    const manos = 0.5 + salto * 2.3
    portero.brazoIzq.rotation.z = -manos
    portero.brazoDer.rotation.z = manos
    portero.piernaIzq.rotation.z = -0.15 * salto
    portero.piernaDer.rotation.z = 0.15 * salto

    // Balón.
    if (!resting && camino.length) posicionEnCamino(camino, ms, posBalon)
    else posBalon.copy(spot)
    balon.position.copy(posBalon)
    balon.rotation.x = -ms * 0.012
    balon.rotation.z = ms * 0.006
    sombraBalon.position.set(posBalon.x, 0.03, posBalon.z)
    sombraBalon.scale.setScalar(limitar(1.2 - posBalon.y * 0.25, 0.4, 1.2))
  }

  function colocarCamara(ms, enRepeticion) {
    if (enRepeticion) {
      camara.position.set(6.4, 1.5, 3.6)
      const objetivo = new THREE.Vector3(0, 1.2, -0.3).lerp(balon.position, 0.45)
      camara.lookAt(objetivo)
      return
    }
    const avance = suavizar(ms / 900)
    const impacto = ms > LLEGADA_MS && ms < LLEGADA_MS + 260 ? Math.sin(ms * 0.09) * 0.05 * (1 - (ms - LLEGADA_MS) / 260) : 0
    camara.position.set(balon.position.x * 0.12 + impacto, 2.1 + impacto, 17.4 - avance * 0.9)
    camara.lookAt(balon.position.x * 0.25, 0.7, 0)
  }

  function redimensionar() {
    const w = contenedor.clientWidth
    const h = contenedor.clientHeight
    if (!w || !h || (w === ancho && h === alto)) return
    ancho = w
    alto = h
    renderer.setSize(w, h, false)
    camara.aspect = w / h
    // La portería y su entorno (unos 12 m) deben caber a lo ancho; con lienzos muy anchos manda el mínimo (34°), que deja ver también el balón en el punto de penalti.
    camara.fov = limitar(2 * Math.atan(0.354 / camara.aspect) * 180 / Math.PI, 34, 60)
    camara.updateProjectionMatrix()
  }

  function fotograma() {
    if (desmontado) return
    cuadro = requestAnimationFrame(fotograma)
    const ahora = performance.now()
    redimensionar()
    let ms = tiroActual ? ahora - inicio : 0
    let enRepeticion = false
    if (tiroActual && !repeticionHecha && ms > REPETICION_DESDE_MS) {
      inicioRepeticion ??= ahora
      reproduccion = (ahora - inicioRepeticion) * REPETICION_VELOCIDAD
      if (reproduccion > REPETICION_FIN_MS) {
        repeticionHecha = true
        reproduccion = null
      }
    }
    if (reproduccion !== null && !repeticionHecha) {
      enRepeticion = true
      ms = reproduccion
    }
    rotuloRepeticion.hidden = !enRepeticion
    pose(ms, ahora)
    colocarCamara(ms, enRepeticion)
    // El público salta cuando es gol.
    const celebra = tiroActual?.resultado === 'gol' ? limitar((ahora - inicio - LLEGADA_MS) / 1400, 0, 1) : 1
    gradas.publico.position.y = celebra > 0 && celebra < 1 ? Math.abs(Math.sin(celebra * Math.PI * 4)) * 0.18 : 0
    renderer.render(escena, camara)
    fpsCuenta++
    if (ahora - fpsDesde >= 1000) {
      lienzo.dataset.fps = String(Math.round(fpsCuenta * 1000 / (ahora - fpsDesde)))
      fpsCuenta = 0
      fpsDesde = ahora
    }
  }

  const perdido = evento => {
    evento.preventDefault()
    alFallar?.()
  }
  lienzo.addEventListener('webglcontextlost', perdido)
  pose(0, 0)
  cuadro = requestAnimationFrame(fotograma)

  return {
    actualizar(estado) {
      if (!estado || desmontado) return
      const jugadores = estado.jugadores ?? []
      colorear(lanzador, jugadores.find(j => j.id === estado.tiradorId)?.color)
      colorear(portero, jugadores.find(j => j.id === estado.porteroId)?.color)
      const tiro = estado.fase === 'resultado' ? estado.ultimo : null
      if (tiro) {
        if (rondaAnimada !== estado.ronda) {
          rondaAnimada = estado.ronda
          rondaReposo = estado.ronda
          iniciarTiro(tiro)
        }
      } else if (rondaReposo !== estado.ronda) {
        rondaReposo = estado.ronda
        rondaAnimada = null
        reposar()
      }
    },
    desmontar() {
      desmontado = true
      cancelAnimationFrame(cuadro)
      lienzo.removeEventListener('webglcontextlost', perdido)
      escena.traverse(objeto => {
        objeto.geometry?.dispose()
        const materiales = Array.isArray(objeto.material) ? objeto.material : [objeto.material]
        materiales.forEach(m => m?.dispose())
      })
      gradas.publico.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      lienzo.remove()
      rotuloRepeticion.remove()
    },
  }
}
