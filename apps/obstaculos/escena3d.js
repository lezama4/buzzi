// Vista 3D de la Carrera de obstáculos: muñecos blanditos (cápsulas) y piezas low-poly en una pista de 3 carriles.
import {
  THREE, crearEscena, crearPistaCarriles, quitarGrupo, caja3d, colocar,
  carrilX, seguirGrupo, Interpolador, liberarArbol,
} from '/core/cliente/comun/carreras3d.js'

const DURACION_SALTO = 1.0
const ETIQUETAS = { carrera: 'CARRERA', supervivencia: 'SUPERVIVENCIA', equipos: 'EQUIPOS', final: 'FINAL' }
const COLOR_PLATAFORMA = { firme: '#4f86b8', aviso: '#e8962c', caida: '#8a3a4c' }

function cilindro(escena, radio, largo, color, segmentos = 10) {
  return new THREE.Mesh(new THREE.CylinderGeometry(radio, radio, largo, segmentos), escena.material(color))
}

// Cada pieza devuelve su grupo y, si se mueve, una función que lo anima con el tiempo en segundos.
function crearPieza(escena, tipo, fase, primera = false) {
  const g = new THREE.Group()
  g.name = 'pieza-' + tipo
  let animar
  if (tipo === 'rodillo') {
    const rodillo = colocar(new THREE.Group(), 0, .65, 0, g)
    const tubo = cilindro(escena, .65, 2.4, '#e8734a')
    tubo.rotation.z = Math.PI / 2
    rodillo.add(tubo)
    for (const x of [-.7, .7]) {
      const aro = cilindro(escena, .68, .3, '#ffffff')
      aro.rotation.z = Math.PI / 2
      colocar(aro, x, 0, 0, rodillo)
    }
    animar = t => { rodillo.rotation.x = -t * 4 + fase }
  } else if (tipo === 'martillo') {
    // La señal en el suelo marca el carril afectado, también sin depender del color.
    colocar(caja3d(escena, 2.4, .06, 1.8, '#fff0bd'), 0, .04, 0, g)
    colocar(caja3d(escena, .18, .07, .65, '#20213b'), 0, .08, -.18, g)
    colocar(caja3d(escena, .18, .07, .18, '#20213b'), 0, .08, .35, g)
    colocar(caja3d(escena, .3, 3.4, .3, '#7d8aa3'), 1.2, 1.7, .6, g)
    colocar(caja3d(escena, 1.4, .3, .3, '#7d8aa3'), .5, 3.3, .6, g)
    const pivote = colocar(new THREE.Group(), 0, 3.3, 0, g)
    if (primera) {
      const soporte = colocar(caja3d(escena, .65, .18, .8, '#36466a'), 1.2, .09, .6, g)
      soporte.name = 'soporte-martillo'
    }
    colocar(caja3d(escena, .22, 2.3, .22, '#a9794d'), 0, -1.15, 0, pivote)
    if (primera) {
      const cabeza = cilindro(escena, .58, 2, '#fa765e', 14)
      cabeza.name = 'cabeza-martillo'
      cabeza.rotation.z = Math.PI / 2
      colocar(cabeza, 0, -2.4, 0, pivote)
      for (const x of [-.86, .86]) {
        const tapa = cilindro(escena, .59, .22, '#fff0bd', 14)
        tapa.rotation.z = Math.PI / 2
        colocar(tapa, x, -2.4, 0, pivote)
      }
    } else {
      colocar(caja3d(escena, 2.0, 1.1, 1.1, '#fa765e'), 0, -2.4, 0, pivote)
      for (const x of [-.7, .7]) colocar(caja3d(escena, .22, 1.12, 1.12, '#fff0bd'), x, -2.4, 0, pivote)
    }
    animar = t => { pivote.rotation.z = Math.sin(t * 2.2 + fase) * 1.1 }
  } else if (tipo === 'puerta') {
    for (const x of [-1.05, 1.05]) colocar(caja3d(escena, .3, 2.6, .35, '#6b4fb3'), x, 1.3, 0, g)
    colocar(caja3d(escena, 2.4, .4, .35, '#6b4fb3'), 0, 2.7, 0, g)
    colocar(caja3d(escena, 1.8, 2.3, .2, '#c27bff'), 0, 1.2, 0, g)
    colocar(caja3d(escena, .2, .2, .3, '#ffe27a'), .6, 1.2, .1, g)
  } else if (tipo === 'rampa') {
    const losa = colocar(caja3d(escena, 2.2, .3, 3, '#f2b964'), 0, .45, 0, g)
    losa.rotation.x = .28
    colocar(caja3d(escena, 2.25, .32, .5, '#7a4a32'), 0, .55, -.2, g).rotation.x = .28
  } else if (tipo === 'cinta') {
    colocar(caja3d(escena, 2.3, .25, 4, '#2c3340'), 0, .12, 0, g)
    const flechas = [0, 1, 2].map(() => colocar(caja3d(escena, 1.6, .06, .35, '#ffd34d'), 0, .28, 0, g))
    animar = t => flechas.forEach((f, i) => { f.position.z = ((t * 1.6 + i * 1.33) % 4) - 2 })
  } else if (tipo === 'giratoria') {
    const plato = colocar(new THREE.Group(), 0, .3, 0, g)
    plato.add(cilindro(escena, 1.25, .4, '#8f5cd6', 16))
    colocar(caja3d(escena, 2.4, .35, .3, '#ffffff'), 0, .35, 0, plato)
    animar = t => { plato.rotation.y = t * 2 + fase }
  } else {
    // Tobogán: rampa larga con bordes.
    const rampa = colocar(new THREE.Group(), 0, .5, 0, g)
    colocar(caja3d(escena, 2.2, .2, 5, '#3cc6b4'), 0, 0, 0, rampa)
    for (const x of [-1.1, 1.1]) colocar(caja3d(escena, .15, .4, 5, '#ffffff'), x, .2, 0, rampa)
    rampa.rotation.x = .12
  }
  return { grupo: g, animar }
}

function crearMuneco(escena, color, indice) {
  const g = new THREE.Group()
  g.name = 'piloto-obstaculos'
  const cuerpo = new THREE.Mesh(new THREE.CapsuleGeometry(.5, .68, 4, 10), escena.material(color))
  const blando = colocar(new THREE.Group(), 0, .95, 0, g)
  blando.add(cuerpo)
  const brazos = [-1, 1].map(lado => {
    const brazo = colocar(new THREE.Group(), lado * .4, .2, 0, blando)
    colocar(new THREE.Mesh(new THREE.CapsuleGeometry(.095, .2, 3, 6), escena.material(color)), 0, -.1, 0, brazo)
    return brazo
  })
  const pies = [-1, 1].map(lado => colocar(new THREE.Mesh(new THREE.SphereGeometry(.14, 8, 6),
    escena.material('#20213b')), lado * .22, -.69, 0, blando))
  for (const x of [-.14, .14]) {
    colocar(new THREE.Mesh(new THREE.SphereGeometry(.11, 6, 5), escena.material('#ffffff')), x, .3, -.3, blando)
    colocar(new THREE.Mesh(new THREE.SphereGeometry(.05, 5, 4), escena.material('#101820')), x, .3, -.39, blando)
  }
  const gorro = colocar(new THREE.Mesh(new THREE.ConeGeometry(.2, .4, 6), escena.material('#ffd45e')), 0, .95, 0, blando)
  gorro.visible = false
  const formas = [() => new THREE.SphereGeometry(.18, 8, 6), () => new THREE.ConeGeometry(.2, .35, 6),
    () => new THREE.BoxGeometry(.3, .3, .3), () => new THREE.OctahedronGeometry(.22), () => new THREE.CylinderGeometry(.2, .2, .14, 8)]
  const insignia = colocar(new THREE.Mesh(formas[indice % formas.length](), escena.material('#fff5d5')), 0, 1.02, 0, blando)
  const sombra = new THREE.Mesh(new THREE.CircleGeometry(.5, 10), escena.material('#000000', { opacidad: .35 }))
  sombra.rotation.x = -Math.PI / 2
  colocar(sombra, 0, .03, 0, g)
  const aro = new THREE.Mesh(new THREE.TorusGeometry(.7, .07, 6, 18), escena.material('#ffe86a', { emisivo: '#aa8800' }))
  aro.rotation.x = -Math.PI / 2
  colocar(aro, 0, .08, 0, g).visible = false
  const freno = new THREE.Mesh(new THREE.TorusGeometry(.85, .09, 6, 18), escena.material('#ff5b73', { emisivo: '#aa1030' }))
  freno.rotation.x = -Math.PI / 2
  colocar(freno, 0, .1, 0, g).visible = false
  const suelo = new THREE.Mesh(new THREE.RingGeometry(.36, .53, 18), escena.material('#fff7c0'))
  suelo.rotation.x = -Math.PI / 2
  suelo.visible = false
  g.add(suelo)
  const golpe = colocar(new THREE.Mesh(new THREE.OctahedronGeometry(.2), escena.material('#fff7c0')), .48, .55, 0, blando)
  golpe.visible = false
  g.userData = { cuerpo, blando, gorro, aro, freno, color, insignia, brazos, pies, suelo, golpe }
  return g
}

// Los desplazamientos y escalas solo separan figuras coincidentes dentro de su carril.
function distribuirCorredores(corredores, interpolador, ahora) {
  const poses = new Map()
  for (let carril = 0; carril < 3; carril++) {
    const grupo = corredores.map((corredor, indice) => ({ corredor, indice, actual: interpolador.leer(corredor.id, ahora) }))
      .filter(({ corredor, actual }) => actual && !corredor.fantasma && Math.round(actual.carril) === carril)
      .sort((a, b) => a.actual.distancia - b.actual.distancia || a.indice - b.indice)
    for (let inicio = 0; inicio < grupo.length;) {
      let fin = inicio + 1
      while (fin < grupo.length && grupo[fin].actual.distancia - grupo[fin - 1].actual.distancia < 1) fin++
      const conjunto = grupo.slice(inicio, fin).sort((a, b) => a.indice - b.indice)
      const paso = conjunto.length > 1 ? Math.min(1.2, 1.6 / (conjunto.length - 1)) : 0
      const escala = conjunto.length > 1 ? Math.min(1, paso / 1.3) : 1
      conjunto.forEach(({ corredor }, i) => poses.set(corredor.id, { desplazamiento: (i - (conjunto.length - 1) / 2) * paso, escala }))
      inicio = fin
    }
  }
  return poses
}

function decorarPrimeraPista(escena, grupo, meta) {
  const largo = meta + 70
  const centroZ = -meta / 2 + 10
  // La lámina de suelo común se sustituye solo aquí por un fondo inferior.
  grupo.children[0].visible = false
  const fondo = colocar(caja3d(escena, 80, .3, largo + 100, '#3c5777'), 0, -8, centroZ, grupo)
  fondo.name = 'fondo-inferior-piloto'
  for (const lado of [-1, 1]) {
    const plano = colocar(caja3d(escena, 14, .4, largo + 50, lado < 0 ? '#566d98' : '#6d7196'), lado * 12, -6.5, centroZ, grupo)
    plano.name = 'plano-fondo-piloto'
  }
  // Dos planos laterales forman la arena sin invadir las calles ni la vista de acción.
  const arena = new THREE.Group()
  arena.name = 'arena-lateral'
  grupo.add(arena)
  for (const lado of [-1, 1]) {
    const lateral = colocar(caja3d(escena, 2.2, 2.4, largo, '#316579'), lado * 6.1, -1.1, centroZ, arena)
    lateral.name = 'muro-lateral-arena'
    colocar(caja3d(escena, 2.35, .18, largo, '#a5d7cf'), lado * 6.1, .2, centroZ, arena)
    const grada = colocar(caja3d(escena, 5, 7, largo + 20, '#263f5c'), lado * 12.5, -2.7, centroZ, arena)
    grada.name = 'grada-lejana-arena'
    colocar(caja3d(escena, 4.5, 3.4, largo + 20, '#3a7180'), lado * 12.5, 2.4, centroZ, arena)
    colocar(caja3d(escena, .18, .35, largo + 20, '#a5d7cf'), lado * 10.1, 4.2, centroZ, arena)
    // Soportes y gradas forman parte del mismo recinto, fuera de los carriles.
    for (let z = 2; z > -meta; z -= 18) {
      const pilar = colocar(caja3d(escena, .6, 4.2, .8, '#b8d5d0'), lado * 8.3, 1, z, arena)
      pilar.name = 'soporte-arena'
      colocar(caja3d(escena, 1.8, .45, 5.2, '#4b8790'), lado * 8.3, 3.25, z, arena)
      colocar(caja3d(escena, 3.5, .45, 6, '#8ebcb5'), lado * 12.5, 4.35, z - 7, arena)
    }
  }
  const base = colocar(caja3d(escena, 9.2, 3.2, largo, '#513b87'), 0, -1.9, centroZ, grupo)
  base.name = 'plataforma-piloto'
  for (const x of [-4.25, 4.25]) {
    const borde = colocar(caja3d(escena, .45, .55, largo, '#ffbe5c'), x, .14, centroZ, grupo)
    borde.name = 'borde-piloto'
    const faldon = colocar(caja3d(escena, .16, 1.8, largo, '#be6a94'), x * 1.08, -1.45, centroZ, grupo)
    faldon.name = 'faldon-piloto'
    for (let z = 5; z > -meta; z -= 18) {
      const costilla = colocar(caja3d(escena, .25, 2.1, .6, '#ffd28a'), x * 1.09, -1.45, z, grupo)
      costilla.name = 'costilla-piloto'
    }
  }
  const arco = colocar(caja3d(escena, 8.8, .8, .45, '#f27182'), 0, 5.3, -meta, grupo)
  arco.name = 'meta-piloto'
}

// Cajas conservadoras en coordenadas de la cámara; null significa proyección incierta.
function cajaProyectada(objeto, camara, cajaMundo) {
  if (!cajaMundo) objeto.updateWorldMatrix(true, true)
  const caja = cajaMundo ?? new THREE.Box3().setFromObject(objeto)
  if (caja.isEmpty()) return undefined
  const puntos = []
  let delante = 0
  let detras = 0
  for (const x of [caja.min.x, caja.max.x]) for (const y of [caja.min.y, caja.max.y]) for (const z of [caja.min.z, caja.max.z]) {
    const mundo = new THREE.Vector3(x, y, z)
    const profundidad = mundo.clone().applyMatrix4(camara.matrixWorldInverse).z
    if (profundidad >= -camara.near) detras++
    else delante++
    puntos.push(mundo.project(camara))
  }
  if (!delante) return undefined
  if (detras) return null
  return { izquierda: Math.min(...puntos.map(p => p.x)), derecha: Math.max(...puntos.map(p => p.x)),
    abajo: Math.min(...puntos.map(p => p.y)), arriba: Math.max(...puntos.map(p => p.y)) }
}

function seCruzan(a, b) {
  return a.izquierda < b.derecha && b.izquierda < a.derecha && a.abajo < b.arriba && b.abajo < a.arriba
}

// La pista es recta: sus dos bordes proyectados son líneas que convergen en el horizonte.
function bordesPista(camara, distancia) {
  const zCerca = -distancia + 7
  const zLejos = -distancia - 150
  const punto = (x, z) => new THREE.Vector3(x, 0, z).project(camara)
  const lados = [[punto(-4.75, zCerca), punto(-4.75, zLejos)], [punto(4.75, zCerca), punto(4.75, zLejos)]]
  if (lados.flat().some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null
  return lados.map(([a, b]) => Math.abs(b.y - a.y) < .000001 ? null : y => a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y))
}

function ubicarSalto(camara, distancia, propio, bloqueos, ancho, alto) {
  const bordes = bordesPista(camara, distancia)
  if (!propio || !bordes || bordes.some(b => !b) || !ancho || !alto) return null
  const margenX = .018
  const margenY = .07
  const altoMedio = alto / 2
  const centro = Math.max(-1 + altoMedio + margenY, Math.min(1 - altoMedio - margenY, (propio.arriba + propio.abajo) / 2))
  const alturas = [centro, propio.arriba + altoMedio + margenY, propio.abajo - altoMedio - margenY,
    1 - altoMedio - margenY, -1 + altoMedio + margenY]
  const opciones = []
  for (const y of alturas) {
    const arriba = y + altoMedio
    const abajo = y - altoMedio
    if (arriba > 1 - margenY || abajo < -1 + margenY) continue
    const izqPista = Math.min(bordes[0](arriba), bordes[0](abajo))
    const derPista = Math.max(bordes[1](arriba), bordes[1](abajo))
    if (izqPista > derPista) continue
    const derechaIzq = Math.min(propio.izquierda, izqPista) - margenX
    const izquierdaDer = Math.max(propio.derecha, derPista) + margenX
    for (const izquierda of [derechaIzq - ancho, izquierdaDer]) {
      const rect = { izquierda, derecha: izquierda + ancho, abajo, arriba }
      if (rect.izquierda < -1 + margenX || rect.derecha > 1 - margenX) continue
      if (bloqueos.some(caja => seCruzan(rect, { izquierda: caja.izquierda - .01, derecha: caja.derecha + .01,
        abajo: caja.abajo - .025, arriba: caja.arriba + .025 }))) continue
      const dx = (rect.izquierda + rect.derecha - propio.izquierda - propio.derecha) / 2 * camara.aspect
      const dy = (rect.arriba + rect.abajo - propio.arriba - propio.abajo) / 2
      const distanciaPropia = Math.hypot(dx, dy)
      opciones.push({ ...rect, distanciaPropia })
    }
  }
  opciones.sort((a, b) => a.distanciaPropia - b.distanciaPropia)
  return opciones[0] ?? null
}

export default function montar3d(contenedor, _api, calidad, alPerder) {
  const distribucion = document.createElement('div')
  distribucion.className = 'obstaculos-3d-layout'
  const raiz = document.createElement('section')
  raiz.className = 'v3d-escena'
  distribucion.append(raiz)
  contenedor.append(distribucion)
  const escena = crearEscena(raiz, calidad, { fov: 62, fondo: '#3a2c58', alPerder })
  escena.scene.fog = new THREE.Fog('#3a2c58', 60, 150)
  const cabecera = document.createElement('header')
  cabecera.className = 'v3d-cabecera'
  const titulo = document.createElement('strong')
  cabecera.append(titulo)
  raiz.append(cabecera)
  const panel = document.createElement('aside')
  panel.className = 'obstaculos-3d-panel'
  const tabla = document.createElement('ol')
  tabla.className = 'obstaculos-clasificacion'
  tabla.setAttribute('aria-label', 'Clasificación provisional')
  const mensaje = document.createElement('p')
  mensaje.className = 'obstaculos-3d-aviso'
  mensaje.setAttribute('role', 'status')
  panel.append(tabla, mensaje)
  distribucion.append(panel)
  let ordenAnterior = ''
  const cuadricula = document.createElement('div')
  cuadricula.className = 'obstaculos-multivista'
  raiz.append(cuadricula)
  const celdas = new Map()
  const tamanoLogico = new THREE.Vector2()
  const renderizar = escena.renderer.render.bind(escena.renderer)
  let horaActual = 0
  escena.renderer.autoClear = false
  escena.renderer.render = mundo => {
    if (!estado || document.hidden) return
    const total = escena.canvas.getBoundingClientRect()
    escena.renderer.getSize(tamanoLogico)
    if (!total.width || !total.height || !tamanoLogico.x || !tamanoLogico.y) return
    escena.renderer.setScissorTest(false)
    escena.renderer.setViewport(0, 0, tamanoLogico.x, tamanoLogico.y)
    escena.renderer.clear()
    escena.renderer.setScissorTest(true)
    escena.scene.updateMatrixWorld(true)
    const proyectables = [...munecos.values(), ...piezas]
    const cajasMundo = new Map()
    if (celdas.size === 5 && [...celdas.values()].some(c => c.debeSaltar)) {
      for (const figura of proyectables) cajasMundo.set(figura, new THREE.Box3().setFromObject(figura))
    }
    let dibujadas = 0
    for (const [id, celda] of celdas) {
      const corredor = estado.corredores.find(c => c.id === id)
      const actual = interpolador.leer(id, horaActual)
      if (!corredor || !actual) continue
      const rect = (celdas.size === 5 && celda.ventana ? celda.ventana : celda.el).getBoundingClientRect()
      const x = (rect.left - total.left) * tamanoLogico.x / total.width
      const y = (rect.top - total.top) * tamanoLogico.y / total.height
      const ancho = rect.width * tamanoLogico.x / total.width
      const alto = rect.height * tamanoLogico.y / total.height
      const x0 = Math.max(0, x), y0 = Math.max(0, y)
      const x1 = Math.min(tamanoLogico.x, x + ancho), y1 = Math.min(tamanoLogico.y, y + alto)
      if (!ancho || !alto || x1 <= x0 || y1 <= y0) continue
      // En las cinco cámaras la franja lateral permanece fuera del encuadre.
      celda.camara.fov = celdas.size === 5 ? 54 : 62
      celda.camara.aspect = rect.width / rect.height
      celda.camara.updateProjectionMatrix()
      const lateral = carrilX(actual.carril)
      // En cinco, un pequeño acercamiento mejora la escala del corredor.
      celda.camara.position.set(lateral, celdas.size === 5 ? 4.2 : 4.4, -actual.distancia + (celdas.size === 5 ? 7.5 : 8))
      celda.camara.lookAt(lateral, 0, -actual.distancia - 7)
      celda.camara.updateMatrixWorld(true)
      if (celdas.size === 5) {
        for (const [otroId, figura] of munecos) {
          const otro = estado.corredores.find(c => c.id === otroId)
          figura.userData.aro.visible = otroId === id && Boolean(otro?.alerta) && !otro?.saltando &&
            !otro?.fantasma && Math.floor(horaActual / 1000 * 6) % 2 === 0
        }
      }
      if (celdas.size === 5 && celda.rotulo && celda.debeSaltar) {
        const figuraPropia = munecos.get(id)
        const propio = cajaProyectada(figuraPropia, celda.camara, cajasMundo.get(figuraPropia))
        const bloqueos = []
        let incierto = propio === null
        for (const figura of proyectables) {
          const caja = cajaProyectada(figura, celda.camara, cajasMundo.get(figura))
          if (caja === null) incierto = true
          else if (caja) bloqueos.push(caja)
        }
        const celdaRect = celda.el.getBoundingClientRect()
        for (const texto of [celda.nombre, celda.aviso]) {
          const r = texto.getBoundingClientRect()
          if (!r.width || !r.height) continue
          bloqueos.push({ izquierda: (r.left - rect.left) * 2 / rect.width - 1,
            derecha: (r.right - rect.left) * 2 / rect.width - 1,
            arriba: 1 - (r.top - rect.top) * 2 / rect.height,
            abajo: 1 - (r.bottom - rect.top) * 2 / rect.height })
        }
        celda.rotulo.hidden = false
        celda.rotulo.style.visibility = 'hidden'
        let posicion = null
        const formatos = celda.rotulo.dataset.formato === 'compacto' ? ['▲SALTA', '▲ SALTA'] : ['▲ SALTA', '▲SALTA']
        if (!incierto) for (const texto of formatos) {
          celda.rotulo.textContent = texto
          const textoRect = celda.rotulo.getBoundingClientRect()
          posicion = ubicarSalto(celda.camara, actual.distancia, propio, bloqueos,
            textoRect.width * 2 / rect.width, textoRect.height * 2 / rect.height)
          if (posicion) {
            celda.rotulo.dataset.formato = texto === '▲SALTA' ? 'compacto' : 'normal'
            break
          }
        }
        if (posicion) {
          const xTexto = rect.left + (posicion.izquierda + 1) * rect.width / 2
          const yTexto = rect.top + (1 - posicion.arriba) * rect.height / 2
          celda.rotulo.style.left = `${(xTexto - celdaRect.left) * 100 / celdaRect.width}%`
          celda.rotulo.style.top = `${(yTexto - celdaRect.top) * 100 / celdaRect.height}%`
          celda.rotulo.style.visibility = 'visible'
          celda.rotulo.dataset.ubicacion = 'cerca'
          celda.senal.hidden = true
        } else {
          celda.rotulo.hidden = true
          celda.rotulo.dataset.ubicacion = 'reserva'
          celda.senal.hidden = false
        }
      }
      escena.renderer.setViewport(x, tamanoLogico.y - y - alto, ancho, alto)
      escena.renderer.setScissor(x0, tamanoLogico.y - y1, x1 - x0, y1 - y0)
      escena.renderer.clear(true, true, true)
      renderizar(mundo, celda.camara)
      dibujadas++
    }
    escena.renderer.setScissorTest(false)
    escena.canvas.dataset.vistas = String(dibujadas)
    escena.canvas.dataset.jugadores = JSON.stringify([...celdas.keys()])
  }

  let estado
  let clavePista
  let grupoPista
  let animadas = []
  let piezas = []
  let pads = []
  const munecos = new Map()
  const interpolador = new Interpolador()
  const saltos = new Map()
  const aterrizajesHasta = new Map()
  const golpesHasta = new Map()

  function construirPista(pista) {
    if (grupoPista) quitarGrupo(escena, grupoPista)
    const supervivencia = pista.tipo === 'supervivencia'
    grupoPista = crearPistaCarriles(escena, {
      meta: pista.meta, suelo: '#6e5d8c', alterno: '#7b6a9b', agua: supervivencia ? '#1f3f66' : undefined,
    })
    if (pista.tipo === 'carrera') decorarPrimeraPista(escena, grupoPista, pista.meta)
    escena.scene.add(grupoPista)
    animadas = []
    piezas = []
    pads = []
    pista.obstaculos.forEach((o, i) => {
      const { grupo, animar } = crearPieza(escena, o.tipo, i * 1.7, pista.tipo === 'carrera')
      colocar(grupo, carrilX(o.carril), 0, -o.distancia, grupoPista)
      piezas.push(grupo)
      if (animar) animadas.push(animar)
    })
    for (const p of pista.plataformas || []) {
      const pad = colocar(caja3d(escena, 2.1, .35, 2.1, COLOR_PLATAFORMA.firme), carrilX(p.carril), -.1, -p.distancia, grupoPista)
      pad.userData.caida = 0
      pads.push(pad)
      piezas.push(pad)
    }
  }

  escena.alCuadro((dt, ahora) => {
    if (!estado || document.hidden) return
    horaActual = ahora
    const t = ahora / 1000
    for (const animar of animadas) animar(t)
    estado.plataformas?.forEach((p, i) => {
      const pad = pads[i]
      if (!pad) return
      pad.material = escena.material(COLOR_PLATAFORMA[p.estado] || COLOR_PLATAFORMA.firme)
      const objetivo = p.estado === 'caida' ? 1 : 0
      pad.userData.caida += (objetivo - pad.userData.caida) * Math.min(1, dt * 5)
      pad.position.y = -.1 - pad.userData.caida * 4
      pad.rotation.x = pad.userData.caida * .5
      pad.position.x = carrilX(estado.pista.plataformas[i].carril) + (p.estado === 'aviso' ? Math.sin(t * 50) * .06 : 0)
      pad.visible = pad.userData.caida < .97
    })
    const vivos = estado.corredores.filter(corredor => !corredor.fantasma)
      .map(corredor => interpolador.leer(corredor.id, ahora)?.distancia).filter(Number.isFinite)
    seguirGrupo(escena, vivos.length ? vivos : [0], dt)
    escena.camera.updateMatrixWorld()
    const poses = distribuirCorredores(estado.corredores, interpolador, ahora)
    estado.corredores.forEach((c, indice) => {
      const v = interpolador.leer(c.id, ahora)
      const m = munecos.get(c.id)
      if (!v || !m) return
      const { blando, aro, freno, gorro, cuerpo, color, insignia, brazos, pies, suelo, golpe } = m.userData
      let y = c.fantasma ? 1.1 + Math.sin(t * 3 + indice) * .25 : 0
      let estirar = 1 + Math.sin(t * 13 + indice) * .05
      if (!c.saltando) saltos.delete(c.id)
      const inicio = saltos.get(c.id)
      if (inicio !== undefined) {
        const parte = (t - inicio) / DURACION_SALTO
        if (parte >= 1) saltos.delete(c.id)
        else {
          y = Math.sin(Math.PI * parte) * 1.5
          estirar = 1.15 - Math.abs(parte - .5) * .1
        }
      }
      const pose = poses.get(c.id) ?? { desplazamiento: 0, escala: 1 }
      const x = carrilX(v.carril) + pose.desplazamiento
      m.scale.setScalar(pose.escala)
      m.position.set(x, y, -v.distancia)
      blando.scale.set(1 / Math.sqrt(estirar), estirar, 1 / Math.sqrt(estirar))
      const fant = Boolean(c.fantasma)
      const golpeReciente = estado.pista.tipo === 'carrera' && ahora < (golpesHasta.get(c.id) ?? 0)
      blando.rotation.z = golpeReciente ? .4 : c.saltando && !fant ? -.12 : 0
      brazos.forEach((brazo, i) => { brazo.rotation.z = (i ? 1 : -1) * (c.saltando && !fant ? .95 : .18) })
      pies.forEach((pie, i) => { pie.position.x = (i ? 1 : -1) * (c.saltando && !fant ? .28 : .22) })
      suelo.visible = estado.pista.tipo === 'carrera' && !fant &&
        (c.saltando || ahora < (aterrizajesHasta.get(c.id) ?? 0))
      suelo.position.y = (.06 - y) / pose.escala
      golpe.visible = golpeReciente && !fant
      if (m.userData.fantasma !== fant) {
        m.userData.fantasma = fant
        cuerpo.material = escena.material(fant ? '#dfe8ff' : color, fant ? { opacidad: .4 } : undefined)
      }
      gorro.visible = estado.pista.tipo === 'equipos' && !fant
      insignia.visible = estado.pista.tipo === 'carrera' && !fant
      if (gorro.visible) gorro.material = escena.material(c.equipo === 0 ? '#ffd45e' : '#9fd0ff')
      aro.visible = Boolean(c.alerta) && !fant && Math.floor(t * 6) % 2 === 0
      freno.visible = golpeReciente || Boolean(estado.trampas?.some(tr => tr.victimaId === c.id))
    })
  })

  return {
    actualizar(nuevo) {
      if (!nuevo?.pista) return
      const ahora = performance.now()
      const tiempo = ahora / 1000
      const clave = JSON.stringify(nuevo.pista)
      if (clave !== clavePista) {
        clavePista = clave
        construirPista(nuevo.pista)
      }
      const ids = new Set(nuevo.corredores.map(c => c.id))
      for (const [id, malla] of munecos) {
        if (ids.has(id)) continue
        quitarGrupo(escena, malla)
        munecos.delete(id)
        golpesHasta.delete(id)
        aterrizajesHasta.delete(id)
      }
      for (const c of nuevo.corredores) {
        if (!munecos.has(c.id)) {
        const m = crearMuneco(escena, c.color || '#ffffff', nuevo.corredores.indexOf(c))
          munecos.set(c.id, m)
          escena.scene.add(m)
        }
        const previo = estado?.corredores.find(p => p.id === c.id)
        if (c.saltando && !previo?.saltando) saltos.set(c.id, tiempo)
        if (nuevo.pista.tipo === 'carrera' && previo?.saltando && !c.saltando) aterrizajesHasta.set(c.id, ahora + 700)
        if (nuevo.pista.tipo === 'carrera' && previo && c.choques > previo.choques) golpesHasta.set(c.id, ahora + 1200)
        // Al empezar otra ronda la distancia vuelve a 0: se coloca de golpe, sin barrido.
        const reinicio = previo && c.distancia < previo.distancia - 5
        interpolador.fijar(c.id, { distancia: c.distancia, carril: c.carril }, ahora, { saltar: reinicio })
      }
      interpolador.conservar(ids)
      estado = nuevo
      titulo.textContent = `🏁 RONDA ${nuevo.ronda} / ${nuevo.totalRondas} · ${ETIQUETAS[nuevo.pista.tipo] || 'CARRERA'}` +
        (nuevo.pista.tipo === 'carrera' ? ` · META ${nuevo.pista.meta} m` : '')
      // El orden del podio no cambia qué cámara corresponde a cada persona.
      const orden = [...nuevo.corredores].sort((a, b) => a.puesto - b.puesto)
      const claveOrden = JSON.stringify(orden.map(c => [c.id, c.nombre, c.puesto, c.fantasma]))
      if (claveOrden !== ordenAnterior) {
        ordenAnterior = claveOrden
        tabla.replaceChildren(...orden.map(c => {
          const fila = document.createElement('li')
          fila.dataset.lider = String(c.puesto === 1)
          fila.textContent = c.puesto + '.º  ' + c.nombre + (c.fantasma ? ' 👻' : '')
          return fila
        }))
      }
      const nombreDe = id => nuevo.corredores.find(c => c.id === id)?.nombre || 'Jugador'
      const trampas = nuevo.trampas || []
      const eliminado = nuevo.corredores.find(c => c.id === nuevo.eliminadoId)?.nombre
      const amenazados = nuevo.pista.tipo === 'carrera' ? nuevo.corredores.filter(c => c.alerta && !c.saltando && !c.fantasma) : []
      const carriles = [...new Set(amenazados.map(c => ['IZQUIERDO', 'CENTRAL', 'DERECHO'][c.carril]).filter(Boolean))]
      const golpeados = nuevo.pista.tipo === 'carrera' ? nuevo.corredores.filter(c => ahora < (golpesHasta.get(c.id) ?? 0)) : []
      mensaje.textContent = nuevo.fase === 'resumen' ? (eliminado ? `👻 ${eliminado} pasa a fantasma` : '¡Todos siguen en carrera!')
        : trampas.length ? trampas.map(tr => `👻 ${nombreDe(tr.autorId)} frenó a ${nombreDe(tr.victimaId)}`).join(' · ')
          : carriles.length ? `¡SALTA AHORA! · CARRIL ${carriles.join(' / ')}`
            : golpeados.length ? `¡GOLPE! · ${golpeados.map(c => c.nombre || 'Jugador').join(' / ')}`
          : nuevo.pista.tipo === 'supervivencia' ? '⚠️ ¡Salta las plataformas que caen!'
            : nuevo.pista.tipo === 'equipos' ? '¡Cada equipo corre unido!' : '¡Salta y llega a la meta!'
      // La CPU conserva su figura y puntuación, pero no ocupa una pantalla de mando.
      const humanos = nuevo.corredores.filter(c => !c.cpu)
      const participantes = new Set(humanos.map(c => c.id))
      for (const [id, celda] of celdas) if (!participantes.has(id)) { celda.el.remove(); celdas.delete(id) }
      for (const [indice, c] of humanos.entries()) {
        let celda = celdas.get(c.id)
        if (!celda) {
          const el = document.createElement('div')
          el.className = 'obstaculos-multicelda'
          const nombre = document.createElement('strong')
          const aviso = document.createElement('span')
          el.append(nombre, aviso)
          cuadricula.append(el)
          celda = { el, nombre, aviso, camara: new THREE.PerspectiveCamera(62, 1, .1, 1800) }
          celdas.set(c.id, celda)
        }
        celda.el.dataset.plaza = String(indice)
        celda.el.dataset.jugadorId = c.id
        celda.el.style.setProperty('--color', c.color || '#fff')
        celda.nombre.textContent = (c.fantasma ? '' : c.puesto + '.º · ') + (c.nombre || 'Jugador')
        celda.el.dataset.lider = String(c.puesto === 1)
        const debeSaltar = c.alerta && !c.saltando && !c.fantasma && nuevo.fase === 'corriendo'
        celda.aviso.textContent = c.fantasma ? 'Fantasma' : c.alerta && (humanos.length !== 5 || debeSaltar)
          ? `¡SALTA! · Carril ${c.carril + 1}` : `Carril ${c.carril + 1}`
        if (humanos.length === 5) {
          if (!celda.ventana) {
            celda.ventana = document.createElement('div')
            celda.ventana.className = 'obstaculos-ventana'
            celda.senal = document.createElement('span')
            celda.senal.className = 'obstaculos-senal-propia'
            celda.senal.textContent = '▲'
            celda.senal.setAttribute('aria-hidden', 'true')
            celda.rotulo = document.createElement('span')
            celda.rotulo.className = 'obstaculos-salto-cercano'
            celda.rotulo.textContent = '▲ SALTA'
            celda.rotulo.setAttribute('aria-hidden', 'true')
            celda.el.append(celda.ventana, celda.senal, celda.rotulo)
          }
          celda.ventana.dataset.plaza = String(indice)
          if (!debeSaltar) {
            celda.senal.hidden = true
            celda.rotulo.hidden = true
            celda.rotulo.style.visibility = 'hidden'
            delete celda.rotulo.dataset.formato
          } else if (!celda.debeSaltar) {
            // Hasta la primera proyección se mantiene la señal segura de reserva.
            celda.senal.hidden = false
            celda.rotulo.hidden = true
            celda.rotulo.style.visibility = 'hidden'
          }
          celda.debeSaltar = debeSaltar
        } else if (celda.ventana) {
          celda.ventana.remove()
          celda.senal.remove()
          celda.rotulo.remove()
          delete celda.ventana
          delete celda.senal
          delete celda.rotulo
        }
      }
      cuadricula.dataset.cantidad = String(celdas.size)
      distribucion.dataset.cantidad = String(celdas.size)
      const destinoAviso = celdas.size === 5 ? cuadricula : distribucion
      if (panel.parentNode !== destinoAviso) destinoAviso.append(panel)
    },
    desmontar() {
      escena.alCuadro = () => {}
      escena.renderer.render = renderizar
      liberarArbol(escena.scene)
      escena.liberar()
      distribucion.remove()
    },
  }
}
