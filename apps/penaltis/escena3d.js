// San Mamés al anochecer. Un único fondo de portería y una cámara compartida.
// El servidor manda: aquí solo se dibuja lo que ya calcula (trayectoria, rebote, resultado).
import * as THREE from '/core/cliente/vendor/three/three.module.js'

// La repetición es visual y no modifica el reloj ni la física del servidor.
const SALIDA_MS = 120
const VUELO_MS = 780
const REBOTE_MS = 360
const ESCALA_TIEMPO = 1.35
const LLEGADA_MS = SALIDA_MS + VUELO_MS
const REPETICION_DESDE_MS = 1280
const REPETICION_VELOCIDAD = 1.65
const REPETICION_FIN_MS = 1300

const ANCHO_PORTERIA = 7.32
const ALTO_PORTERIA = 2.44
const PENALTI_Z = 11
const RADIO_BALON = 0.11
const CAMARA = { ojo: [1.65, 1.44, 20.85], objetivo: [-1.05, 1.93, 0], fov: 27.5 }
const CAMARA_REPETICION = { ojo: [8, 2.4, 24.5], objetivo: [-1, 1, 5], fov: 28 }
const CAMARA_PORTERO = { ojo: [-7, 1.8, 1], objetivo: [0, 1, 6], fov: 75 }

// Lo que cambia entre niveles: resolución, bordes suaves, público y detalle de las redes.
export const CALIDADES = {
  alta: { pixeles: 1.5, suave: true, publico: 1, red: 16, segmentos: 20 },
  media: { pixeles: 1, suave: false, publico: 0.5, red: 10, segmentos: 12 },
  baja: { pixeles: 0.6, suave: false, publico: 0.18, red: 6, segmentos: 8 },
}

const PALETA_PUBLICO = [0xca233b, 0xb91d32, 0xe9ddd5, 0x932039, 0xfff0e2, 0x2a2a3c, 0xa3122d, 0x71879c]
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
  return new THREE.MeshStandardMaterial({ color, roughness: .78, metalness: .02 })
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

// Una malla indexada comparte los cruces de los hilos. El marco no se desplaza.
function redDeFondo(w, alto, fondo, n, materialRed) {
  const puntos = []
  const indices = []
  const columnas = n * 3 + 1
  for (let fila = 0; fila <= n; fila++) {
    for (let col = 0; col < columnas; col++) {
      const i = puntos.length / 3
      puntos.push(w * (2 * col / (columnas - 1) - 1), alto * fila / n, fondo)
      if (col) indices.push(i - 1, i)
      if (fila) indices.push(i - columnas, i)
    }
  }
  const geo = new THREE.BufferGeometry()
  const pos = new THREE.Float32BufferAttribute(puntos, 3)
  geo.setAttribute('position', pos)
  geo.setIndex(indices)
  const red = new THREE.LineSegments(geo, materialRed)
  let enTension = false
  red.actualizar = (ms, impacto) => {
    const t = ms - LLEGADA_MS - REBOTE_MS * .45
    const activa = impacto != null && t > 0 && t < 560
    if (!activa && !enTension) return
    const pulso = activa ? Math.sin(t / 72) * (1 - t / 560) ** 2 : 0
    materialRed.opacity = .34 + Math.abs(pulso) * .34
    for (let i = columnas; i < pos.count - columnas; i++) {
      if (i % columnas === 0 || i % columnas === columnas - 1) continue
      const x = puntos[3 * i]
      const y = puntos[3 * i + 1]
      const dx = x - (impacto?.x ?? 0)
      const dy = y - (impacto?.y ?? 0)
      const tension = pulso * Math.exp(-1.6 * (dx * dx + dy * dy))
      pos.setXYZ(i, x - dx * tension * .65, y - dy * tension * .65, fondo - 1.55 * tension)
    }
    enTension = activa
    pos.needsUpdate = true
  }
  return red
}

function crearPorteria(calidad) {
  const grupo = new THREE.Group()
  const blanco = new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: .36, metalness: .16 })
  const radio = 0.071
  for (const lado of [-1, 1]) {
    const palo = new THREE.Mesh(new THREE.CylinderGeometry(radio, radio, ALTO_PORTERIA, 8), blanco)
    palo.position.set(lado * ANCHO_PORTERIA / 2, ALTO_PORTERIA / 2, 0)
    grupo.add(palo)
  }
  const larguero = new THREE.Mesh(new THREE.CylinderGeometry(radio, radio, ANCHO_PORTERIA + radio * 2, 8), blanco)
  larguero.rotation.z = Math.PI / 2
  larguero.position.set(0, ALTO_PORTERIA, 0)
  grupo.add(larguero)
  const red = new THREE.LineBasicMaterial({ color: 0xe8f4ff, transparent: true, opacity: 0.34 })
  const w = ANCHO_PORTERIA / 2
  const fondo = -2
  const alto = 1.9
  const n = calidad.red
  const malla = redDeFondo(w, alto, fondo, n, red.clone())
  grupo.add(malla)
  grupo.actualizarRed = malla.actualizar
  grupo.add(panelRed([-w, ALTO_PORTERIA, 0], [w, ALTO_PORTERIA, 0], [w, alto, fondo], [-w, alto, fondo], n / 2, red))
  grupo.add(panelRed([-w, 0, 0], [-w, 0, fondo], [-w, alto, fondo], [-w, ALTO_PORTERIA, 0], n / 2, red))
  grupo.add(panelRed([w, 0, 0], [w, 0, fondo], [w, alto, fondo], [w, ALTO_PORTERIA, 0], n / 2, red))
  return grupo
}

function crearCesped() {
  const grupo = new THREE.Group()
  grupo.name = 'cesped-estadio'
  // Franjas y grano sobre una única superficie: sin solapes al alejarse la cámara.
  const ancho = 1024
  const alto = 512
  const texeles = new Uint8Array(ancho * alto * 4)
  const azar = crearAzar(1942)
  for (let fila = 0; fila < alto; fila++) {
    const corte = Math.floor(fila / 61) % 2 ? 1 : .86
    for (let columna = 0; columna < ancho; columna++) {
      const i = (fila * ancho + columna) * 4
      const trama = .9 + .2 * azar() + .03 * Math.sin(columna * .41)
      const borde = (columna - ancho / 2) / (ancho / 2)
      const luz = corte * trama * (1 - .38 * borde * borde)
      texeles[i] = 45 * luz
      texeles[i+1] = 143 * luz
      texeles[i+2] = 77 * luz
      texeles[i+3] = 255
    }
  }
  const tapiz = new THREE.DataTexture(texeles, ancho, alto)
  tapiz.colorSpace = THREE.SRGBColorSpace
  tapiz.magFilter = THREE.LinearFilter
  tapiz.minFilter = THREE.LinearMipmapLinearFilter
  tapiz.generateMipmaps = true
  tapiz.needsUpdate = true
  const superficie = plano(78, 40, 0xffffff, 0, 0, 9)
  superficie.material.map = tapiz
  superficie.material.addEventListener('dispose', () => tapiz.dispose())
  grupo.add(superficie)
  const pintura = new THREE.MeshBasicMaterial({ color: 0xf2fff6 })
  const liston = new THREE.PlaneGeometry()
  function linea(ancho, fondo, x, z) {
    const marca = new THREE.Mesh(liston, pintura)
    marca.scale.set(ancho, fondo, 1)
    marca.position.set(x, .02, z)
    marca.rotation.x = -Math.PI / 2
    return marca
  }
  const g = 0.14
  grupo.add(linea(70, g, 0, 0))
  grupo.add(linea(40.3, g, 0, 16.5), linea(g, 16.5, -20.15, 8.25), linea(g, 16.5, 20.15, 8.25))
  grupo.add(linea(18.3, g, 0, 5.5), linea(g, 5.5, -9.15, 2.75), linea(g, 5.5, 9.15, 2.75))
  const punto = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), pintura)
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

function lote(padre, nombre, lista, geo, mat) {
  const piezas = new THREE.InstancedMesh(geo, mat, lista.length)
  piezas.name = nombre
  const tono = new THREE.Color()
  lista.forEach(([matriz, color], i) => {
    piezas.setMatrixAt(i, matriz)
    piezas.setColorAt(i, tono.setHex(color))
  })
  padre.add(piezas)
  return piezas
}

// Fondo elíptico en perspectiva forzada: dos anillos de grada y una cubierta en vuelo.
// El frente de la cercha queda sobre la primera fila, no detrás del graderío.
function crearGradas(calidad) {
  const grupo = new THREE.Group()
  grupo.name = 'fondo-de-la-catedral'
  const sectores = Array.from({ length: 3 }, () => ({
    aficion: new THREE.Group(), bufandas: new THREE.Group(), cuerpos: [], caras: [], telas: [],
  }))
  const azar = crearAzar(1913)
  const vigas = [], luces = []
  const forma = new THREE.Object3D()
  const punto = (a, rx, rz, y) => new THREE.Vector3(rx * Math.sin(a), y, 21 - rz * Math.cos(a))
  function unir(lista, p, q, ancho, alto, color) {
    forma.position.lerpVectors(p, q, .5)
    forma.lookAt(q)
    forma.scale.set(ancho, alto, p.distanceTo(q) + .014)
    forma.updateMatrix()
    lista.push([forma.matrix.clone(), color])
  }
  const paso = Math.PI / 36
  const chapa = [], tintes = []
  const metal = 0xe1e8ed
  const sombra = 0x24334b
  function panel(p, q, r, s, color) {
    const c = new THREE.Color(color)
    for (const v of [p, q, s, q, r, s]) {
      chapa.push(v.x, v.y, v.z)
      tintes.push(c.r, c.g, c.b)
    }
  }
  function borde(a, t) {
    const vuelo = 6.68 + 1.15 * Math.sin(a) ** 2
    return punto(a, 24 + 24 * t, 24.35 + 17.45 * t,
      vuelo + (8.47 - vuelo) * t + .45 * Math.sin(t * Math.PI))
  }

  for (let i = -16; i < 16; i++) {
    const a = i * paso
    const b = a + paso
    function tramo(r, y, espesor, altura, color, lista = vigas) {
      unir(lista, punto(a, r + 5, r, y), punto(b, r + 5, r, y), espesor, altura, color)
    }
    // Zócalo oscuro detrás de la red. Los accesos y pasillos rompen el patrón de filas.
    tramo(26.65, .35, .15, .70, 0x122238)
    tramo(26.65, .69, .18, .042, i % 3 ? 0xf2484b : 0xe5e6ed, luces)
    for (let fila = 0; fila < 15; fila++) {
      const arriba = fila >= 7
      const nivel = arriba ? fila - 7 : fila
      const y = arriba ? 4.12 + nivel * .43 : .64 + nivel * .35
      const r = (arriba ? 32.8 : 27.4) + nivel * .78
      const acceso = (i + 17) % 5 === 0 && nivel < 3
      tramo(r, y - .26, .86, .52, acceso ? 0x172034 : 0x531323)
      tramo(r, y, .82, .09, acceso ? 0x161b2a : fila % 3 ? 0xbb1631 : 0x8c132b)
      if (acceso) {
        tramo(r - .42, y + .24, .1, .6, 0x0b1626)
        continue
      }
      const escalera = i % 3 === 0
      if (escalera) {
        const inicio = punto(a, r + 5, r, y + .04)
        unir(vigas, inicio, inicio.clone().lerp(punto(b, r+5, r, y+.04), .24), .83, .09, 0xbbafb0)
      }
      const cantidad = Math.round((r + 5) * paso / (calidad.publico < .4 ? .85 : .49))
      for (let j = 0; j < cantidad; j++) {
        const f = (j + .5) / cantidad
        if (escalera && f < .29) continue
        forma.position.copy(punto(a + paso * f, r + 5, r, y + .28 + azar() * .13))
        const color = PALETA_PUBLICO[Math.floor(azar() * PALETA_PUBLICO.length)]
        const alta = azar() < .22
        forma.rotation.set(0, -a, (azar() - .5) * .32)
        forma.scale.set(.19, alta ? .33 : .245, .145)
        forma.updateMatrix()
        const sector = sectores[(i + 16 + fila + j) % sectores.length]
        sector.cuerpos.push([forma.matrix.clone(), color])
        forma.position.y += alta ? .34 : .26
        forma.scale.set(.109, .129, .11)
        forma.updateMatrix()
        sector.caras.push([forma.matrix.clone(), azar() < .55 ? 0x452a29 : 0xb77b5c])
        // Bufandas levantadas en distintas filas de la grada.
        if (alta && j % 3 === 1) {
          const centro = forma.position.clone()
          centro.y += .20
          const lado = new THREE.Vector3(.36 * Math.cos(a), i % 2 ? .06 : -.06, .36 * Math.sin(a))
          const izq = centro.clone().sub(lado)
          const der = centro.clone().add(lado)
          const hombro = forma.position.clone()
          hombro.y -= .17
          unir(sector.telas, hombro, izq, .075, .075, color)
          unir(sector.telas, hombro, der, .075, .075, color)
          unir(sector.telas, izq, der, .055, .155, 0xfff3da)
          unir(sector.telas, izq.lerp(centro, .36), der.lerp(centro, .36), .07, .16, 0xe5163d)
        }
      }
    }

    // Palcos retranqueados, cristaleras y pasarela roja.
    tramo(32.75, 3.60, .65, 1.12, 0x172232)
    tramo(32.18, 3.24, .32, .20, 0xba102a)
    tramo(32.12, 3.37, .1, .036, 0xff6163, luces)
    tramo(32.46, 4.04, .76, .13, 0xd4cdc7)
    for (let k = 0; k < 4; k++) {
      const cristal = f => punto(a + f*paso, 37.25, 32.25, 3.73)
      unir(luces, cristal(k/4+.018), cristal((k+1)/4-.018), .06, .23,
        azar() < .38 ? 0xffd69a : 0x456082)
    }

    // Membrana marfil y cerchas radiales de cordones separados con diagonales.
    const inferior = u => borde(a,u).add(new THREE.Vector3(0, -.18 - .66*u, 0))
    for (let k = 0; k < 4; k++) {
      const t = k / 4
      panel(borde(a,t), borde(b,t), borde(b,t+.25), borde(a,t+.25),
        [0xe3e6e3, 0xc3cdd5, 0xa8b5c4, 0x8997aa][k])
      unir(vigas, borde(a,t), borde(a,t+.25), .16, .15, metal)
      unir(vigas, inferior(t), inferior(t+.25), .105, .11, 0x596a83)
      unir(vigas, inferior(t), borde(a,t+.125), .065, .065, sombra)
      unir(vigas, borde(a,t+.125), inferior(t+.25), .065, .065, sombra)
      unir(vigas, inferior(t), borde(a,t), .07, .07, metal)
      if (k === 2) unir(vigas, inferior(t), borde(b,t).add(new THREE.Vector3(0,-.51,0)), .09, .09, metal)
    }
    unir(vigas, borde(a,0), borde(b,0), .25, .31, metal)
    const labio = angulo => borde(angulo,0).add(new THREE.Vector3(0,-.18,.04))
    unir(luces, labio(a), labio(b), .12, .07, 0xf1fbff)
    const carril = u => borde(a + paso*u,.13).add(new THREE.Vector3(0,-.54,0))
    unir(vigas, carril(0), carril(1), .32, .24, sombra)
    if (i % 3 !== 0) {
      for (let f = 0; f < 6; f++) {
        const foco = u => carril(u).add(new THREE.Vector3(0,-.08,.18))
        unir(luces, foco(.05 + f*.15), foco(.15 + f*.15), .12, .15, 0xfff2d8)
      }
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(chapa, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(tintes, 3))
  const cubierta = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }))
  cubierta.name = 'cubierta-grada'
  grupo.add(cubierta)
  const lotes = []
  function grada(padre, nombre, lista, geo, mat) {
    const malla = lote(padre, nombre, lista, geo, mat)
    lotes.push({ malla, lista })
  }
  const esfera = new THREE.SphereGeometry(1, 5, 3)
  const tela = new THREE.BoxGeometry()
  const mate = new THREE.MeshLambertMaterial()
  const vivo = new THREE.MeshBasicMaterial()
  grada(grupo, 'estructura-y-cerchas', vigas, tela, mate)
  grada(grupo, 'luces-de-cornisa', luces, tela, vivo)
  for (const sector of sectores) {
    grupo.add(sector.aficion)
    sector.aficion.add(sector.bufandas)
    grada(sector.aficion, 'aficion', sector.cuerpos, esfera, mate)
    grada(sector.aficion, 'cabezas', sector.caras, esfera, mate)
    grada(sector.bufandas, 'bufandas', sector.telas, tela, vivo)
  }

  // La cámara es fija. Compactar al cambiar de tamaño evita enviar la parte de la
  // grada que nunca entra en pantalla. El margen incluye el salto y la bufanda.
  function encuadrar(camara) {
    const matriz = new THREE.Matrix4().multiplyMatrices(camara.projectionMatrix, camara.matrixWorldInverse)
    const frustum = new THREE.Frustum().setFromProjectionMatrix(matriz)
    const limite = new THREE.Sphere()
    const tono = new THREE.Color()
    for (const { malla, lista } of lotes) {
      let visibles = 0
      for (const [transformacion, color] of lista) {
        limite.center.setFromMatrixPosition(transformacion)
        limite.radius = transformacion.getMaxScaleOnAxis() + .5
        if (!frustum.intersectsSphere(limite)) continue
        malla.setMatrixAt(visibles, transformacion)
        malla.setColorAt(visibles++, tono.setHex(color))
      }
      malla.count = visibles
      malla.instanceMatrix.needsUpdate = true
      malla.instanceColor.needsUpdate = true
      malla.boundingSphere = null
    }
  }
  function animar(ahora, ms, celebra) {
    sectores.forEach(({ aficion, bufandas }, i) => {
      const fase = ahora / 480 + i * 2.1
      const progreso = limitar((ms - LLEGADA_MS - i * 48) / 360, 0, 1)
      const salto = celebra && progreso < 1 ? Math.sin(Math.PI * progreso) : 0
      aficion.position.y = .035 * Math.sin(fase) + .21 * salto
      bufandas.position.y = .065 * Math.sin(fase * 1.3) + .12 * salto
    })
  }
  return { grupo, animar, encuadrar }
}

function cieloAbierto() {
  const geo = new THREE.SphereGeometry(125, 32, 48)
  const colores = []
  const horizonte = new THREE.Color(0xffbd99)
  const noche = new THREE.Color(0x295397)
  for (let i = 0; i < geo.attributes.position.count; i++) {
    const t = limitar((geo.attributes.position.getY(i) / 125 - .11) * 5.3, 0, 1)
    const tono = horizonte.clone().lerp(noche, Math.sqrt(t))
    colores.push(tono.r, tono.g, tono.b)
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colores, 3))
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }))
}

// Rasgos de juguete hechos en el plató. Los rasgos fijos comparten una llamada de dibujo.
function crearCabeza(portero, piel) {
  const cabeza = new THREE.Group()
  cabeza.name = 'cabeza'
  cabeza.position.y = 1.81
  cabeza.rotation.y = portero ? 0 : Math.PI
  const partes = []
  const forma = new THREE.Object3D()
  const pelo = portero ? 0x341e28 : 0x48212a
  function pieza(color, x, y, z, ancho, alto, fondo, giro = 0) {
    forma.position.set(x, y, z)
    forma.scale.set(ancho, alto, fondo)
    forma.rotation.z = giro
    forma.updateMatrix()
    partes.push([forma.matrix.clone(), color])
  }
  pieza(piel, 0, 0, 0, .224, .226, .215)
  pieza(piel, 0, -.046, .035, .209, .176, .18)
  pieza(0xe98a63, 0, -.043, .209, .034, .024, .026)
  for (const lado of [-1, 1]) {
    const x = lado * .083
    pieza(piel, lado * .213, -.038, -.008, .041, .063, .038)
    pieza(0xfffaf0, x, 0, .194, .049, .064, .022)
    pieza(0x171727, x, -.003, .212, .032, .049, .018)
    pieza(0xffffff, x - .012, .017, .23, .011, .013, .006)
    pieza(pelo, x, .076, .191, .066, .016, .014, lado * .19)
    pieza(0xe77b5c, lado * .139, -.068, .155, .04, .019, .01, -lado * .18)
  }
  pieza(pelo, 0, .092, -.073, .246, .19, .211)
  pieza(pelo, 0, .01, -.132, .217, .164, .107)
  if (portero) {
    for (let i = 0; i < 9; i++) {
      const t = i * 2 * Math.PI / 9
      pieza(i % 2 ? pelo : 0x502d35, .168 * Math.sin(t), .167 + .024 * Math.cos(3 * t),
        .134 * Math.cos(t), .096, .112, .091)
    }
  } else {
    for (let i = -1; i <= 1; i++) {
      pieza(i === 0 ? 0x793d31 : 0x5d2f29, .116 * i, .204 + .032 * i, .05,
        .119, .116, .184, -.54)
    }
    pieza(0x843d2b, .048, .202, .14, .197, .071, .078, .36)
  }
  lote(cabeza, 'rasgos', partes, new THREE.SphereGeometry(1, 12, 8), new THREE.MeshStandardMaterial())
  const sonrisa = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), material(0x45182b))
  const dientes = new THREE.Mesh(new THREE.SphereGeometry(.83, 8, 5), material(0xfffbee))
  dientes.scale.set(.92, .36, .35)
  dientes.position.set(0, .35, .89)
  sonrisa.add(dientes)
  sonrisa.position.set(0, -.109, .2)
  cabeza.add(sonrisa)
  return { cabeza, sonrisa }
}

// Figura articulada original; las extremidades mantienen longitudes humanas aproximadas.
function crearMunieco(colorCamiseta, esPortero) {
  const raiz = new THREE.Group()
  const cuerpo = new THREE.Group()
  cuerpo.scale.setScalar(1.04)
  raiz.add(cuerpo)
  const camiseta = material(new THREE.Color(colorCamiseta))
  const pantalon = material(esPortero ? 0x12223c : 0x202442)
  const tono = esPortero ? 0xcf7853 : PIEL
  const piel = material(tono)
  const media = material(esPortero ? 0x263344 : 0xf8f8f2)
  const bota = material(esPortero ? 0xffc42c : 0x242034)
  const guante = esPortero ? material(0xffeb73) : piel
  const ribete = material(esPortero ? 0x14283b : 0xfff5dc)
  const bola = new THREE.SphereGeometry(1, 12, 8)
  const moldes = new Map()
  const cilindro = (nombre, radio1, radio2, largo, mat, y, padre) => {
    if (!moldes.has(nombre)) moldes.set(nombre, new THREE.CylinderGeometry(radio1, radio2, largo, 10))
    const pieza = new THREE.Mesh(moldes.get(nombre), mat)
    pieza.name = nombre
    pieza.position.y = y
    padre.add(pieza)
    return pieza
  }
  const pierna = x => {
    const cadera = new THREE.Group()
    cadera.position.set(x, .92, 0)
    cuerpo.add(cadera)
    cilindro('muslo', .103, .087, .22, piel, -.317, cadera)
    cilindro('pernera', .125, .115, .28, pantalon, -.129, cadera)
    cilindro('bajo', .117, .116, .035, camiseta, -.26, cadera)
    const rodilla = new THREE.Group()
    rodilla.name = 'rodilla'
    rodilla.position.y = -.42
    cadera.add(rodilla)
    cilindro('pantorrilla', .08, .055, .39, media, -.19, rodilla)
    cilindro('vuelta', .084, .081, .056, camiseta, -.052, rodilla)
    cilindro('tobillo', .065, .061, .044, camiseta, -.37, rodilla)
    const pie = new THREE.Mesh(bola, bota)
    pie.scale.set(.097, .067, .198)
    pie.name = 'pie'
    pie.position.set(0, -.435, esPortero ? .07 : -.075)
    rodilla.add(pie)
    return { cadera, rodilla, pie }
  }
  const izquierda = pierna(-.13)
  const derecha = pierna(.13)
  // Los perfiles de costura evitan el corte recto del cilindro en cuello y cintura.
  const perfil = [[.244,.87],[.267,.9],[.263,.97],[.247,1],[.292,1.31],
    [.321,1.45],[.312,1.515],[.258,1.558],[.118,1.6]]
  const forma = new THREE.LatheGeometry(perfil.map(([r,y]) => new THREE.Vector2(r, y)), 24)
  const torso = new THREE.Mesh(forma, camiseta)
  torso.name = 'torso'
  torso.scale.z = .64
  cuerpo.add(torso)
  // Las bandas siguen las costuras de la camiseta, sin invadir el dorsal ni las mangas.
  const franjas = new THREE.LatheGeometry(perfil.map(([r,y]) => new THREE.Vector2(r + .003, y)), 24)
  const indicesPorGajo = 6 * (perfil.length - 1)
  franjas.setIndex(Array.from(franjas.index.array).filter((_, i) => {
    const gajo = Math.floor(i / indicesPorGajo) % 12
    return gajo === 1 || gajo === 2 || gajo === 9 || gajo === 10
  }))
  const rayas = new THREE.Mesh(franjas, material(0xfffcf4))
  rayas.scale.copy(torso.scale)
  rayas.visible = false
  cuerpo.add(rayas)
  // Dos franjas en V sobre el pecho, sin emblemas. El dorsal ocupa la otra cara.
  const frente = esPortero ? 0 : Math.PI
  const galon = new THREE.LatheGeometry([1.235, 1.292, 1.327, 1.355].map(y =>
    new THREE.Vector2(.29 + (y - 1.235) * .21, y)), 16, frente - 1.1, 2.2)
  const vertices = galon.attributes.position
  for (let i = 0; i < vertices.count; i++) {
    vertices.setY(i, vertices.getY(i) + Math.abs(vertices.getX(i)) * .45)
  }
  // De los tres tramos entre anillos se deja vacío el central.
  galon.setIndex(Array.from(galon.index.array).filter((_, i) => Math.floor(i / 6) % 3 !== 1))
  const pecho = new THREE.Mesh(galon, ribete)
  pecho.scale.z = .655
  cuerpo.add(pecho)
  const cuello = cilindro('cuello-camiseta', .123, .16, .038, ribete, 1.593, cuerpo)
  cuello.scale.z = .88
  const numero = new THREE.Group()
  numero.position.set(0, 1.237, esPortero ? -.191 : .191)
  numero.rotation.x = esPortero ? -.095 : .095
  const tinta = 0xfffcde
  const trazos = esPortero ? [[0,0,.056,.29],[-.04,.12,.064,.043]]
    : [[0,.145,.166,.043],[0,.008,.166,.043],[0,-.145,.166,.043],
      [.065,0,.044,.29],[-.065,.08,.044,.15]]
  const dorsal = []
  for (const [x,y,w,h] of trazos) {
    for (const borde of [true,false]) {
      const matriz = new THREE.Matrix4().makeScale(w + (borde ? .022 : 0), h + (borde ? .022 : 0), .006)
      matriz.setPosition(x, y, (esPortero ? -1 : 1) * (borde ? .006 : .014))
      dorsal.push([matriz, borde ? 0x28213d : tinta])
    }
  }
  lote(numero, 'dorsal', dorsal, new THREE.BoxGeometry(), new THREE.MeshBasicMaterial())
  cuerpo.add(numero)
  for (const lado of [-1, 1]) {
    const banda = new THREE.Mesh(new THREE.LatheGeometry(perfil.map(([r,y]) =>
      new THREE.Vector2(r + .006, y)), 4, lado * Math.PI / 2 - .33, .66), ribete)
    banda.scale.z = .64
    cuerpo.add(banda)
  }
  cilindro('cintura', .232, .21, .14, pantalon, .854, cuerpo).scale.z = .63
  const mangaColor = camiseta.clone()
  const brazo = x => {
    const hombro = new THREE.Group()
    hombro.position.set(x, 1.48, 0)
    cuerpo.add(hombro)
    const manga = new THREE.Mesh(bola, mangaColor)
    manga.scale.set(.117, .137, .13)
    hombro.add(manga)
    cilindro('brazo-superior', .115, .088, .26, mangaColor, -.135, hombro)
    cilindro('bocamanga', .096, .092, .04, ribete, -.249, hombro)
    const codo = new THREE.Group()
    codo.name = 'codo'
    codo.position.y = -.30
    hombro.add(codo)
    cilindro('antebrazo', .077, .058, .29, esPortero ? camiseta : piel, -.12, codo)
    cilindro('muñequera', .073, .07, .056, ribete, -.218, codo)
    const mano = new THREE.Mesh(bola, esPortero ? guante : piel)
    mano.scale.setScalar(esPortero ? .118 : .082)
    mano.scale.y *= 1.2
    mano.name = 'mano'
    mano.position.y = -.29
    codo.add(mano)
    return { hombro, codo, mano }
  }
  const brazoI = brazo(-.286)
  const brazoD = brazo(.286)
  cilindro('cuello', .065, .075, .13, piel, 1.58, cuerpo)
  const { cabeza, sonrisa } = crearCabeza(esPortero, tono)
  cuerpo.add(cabeza)
  const sombra = new THREE.Group()
  // Sombras de contacto y penumbra del foco principal, sin mapa de sombras por fotograma.
  const penumbra = new THREE.Mesh(new THREE.CircleGeometry(1,24),
    new THREE.MeshBasicMaterial({ color: 0x091b29, transparent: true, opacity: .21, depthWrite: false }))
  penumbra.rotation.order = 'YXZ'
  penumbra.rotation.set(-Math.PI/2, .38, 0)
  penumbra.position.set(-.22, -.006, -.48)
  penumbra.scale.set(.245,.85,1)
  sombra.add(penumbra)
  sombra.name = 'sombra-jugador'
  for (const [radio, opacidad] of [[.48, .18], [.27, .32]]) {
    const disco = new THREE.Mesh(new THREE.CircleGeometry(radio, 18),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: opacidad, depthWrite: false }))
    disco.rotation.x = -Math.PI / 2
    disco.scale.y = .6
    sombra.add(disco)
  }
  return { raiz, cuerpo, piernaIzq: izquierda.cadera, piernaDer: derecha.cadera,
    rodillaIzq: izquierda.rodilla, rodillaDer: derecha.rodilla, pieDer: derecha.pie,
    brazoIzq: brazoI.hombro, brazoDer: brazoD.hombro, codoIzq: brazoI.codo, codoDer: brazoD.codo,
    brazos: [brazoI, brazoD], contacto: new THREE.Vector3(),
    manoIzq: brazoI.mano, manoDer: brazoD.mano, camiseta, mangaColor, pecho, torso, rayas, sombra, numero, cabeza, sonrisa }
}

// Camino del balón: puntos {ms, p} que la animación recorre en línea recta entre cada par.
export function construirCamino(tiro) {
  const camino = []
  const trayectoria = tiro.trayectoria ?? []
  const conContacto = ['poste', 'larguero', 'parada'].includes(tiro.resultado)
  // En una parada el balón queda ante los guantes, no oculto dentro del portero.
  const zFinal = tiro.resultado === 'parada' ? 0.8 : conContacto ? 0.16 : 0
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
        p: new THREE.Vector3(metrosX(punto.x), metrosY(punto.y), zFinal + 2 * s) })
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

function animarFiguras(lanzador, portero, ms, ahora, tiroActual) {
  const resting = !tiroActual
  const resultado = tiroActual?.resultado
  const festejo = suavizar((ms - LLEGADA_MS - 60) / 300)
  const gol = resultado === 'gol' ? festejo : 0
  const parada = resultado === 'parada' ? festejo : 0
  const fallo = resultado === 'fuera' || resultado === 'poste' || resultado === 'larguero' ? festejo : parada
  // Lanzador: sale de la zona de espera y golpea el balón.
  const carrera = suavizar(ms / 160)
  lanzador.raiz.position.set(resting ? -2.3 : -2.3 + carrera * 2.3, 0, resting ? 12.6 : 12.6 - carrera * 1.4)
  const golpe = resting ? 0 : limitar((ms - 20) / 170, 0, 1)
  lanzador.piernaDer.rotation.x = resting ? 0 : -0.7 + golpe * 1.9 - limitar((ms - 260) / 400, 0, 1) * 1.1
  lanzador.piernaIzq.rotation.x = resting ? 0 : 0.2 - carrera * 0.3
  lanzador.rodillaDer.rotation.x = resting ? .06 : -Math.sin(golpe * Math.PI) * .75
  lanzador.rodillaIzq.rotation.x = resting ? .06 : .18 * carrera
  lanzador.codoIzq.rotation.x = resting ? 0 : -.3 * carrera
  lanzador.codoDer.rotation.x = resting ? 0 : -.45 * carrera
  lanzador.cuerpo.rotation.y = resting ? -.30 : -.30 * (1 - carrera)
  lanzador.cuerpo.rotation.x = resting ? -.045 : -.04 * (1 - golpe)
  lanzador.piernaIzq.rotation.z = resting ? -.09 : 0
  lanzador.piernaDer.rotation.z = resting ? .09 : 0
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
  // El giro nace en los pies: descontamos la proyección del torso y reservamos
  // el alcance del brazo. Así ni el guante exterior ni el aterrizaje cruzan el palo.
  const vuelo = salto * (1 - gol - parada)
  const angulo = -limitar(objetivoX / 3.2, -1, 1) * 1.15 * vuelo
  const hombro = portero.brazoDer.position
  const escala = portero.cuerpo.scale.x
  const largoBrazo = -portero.codoDer.position.y - portero.manoDer.position.y + portero.manoDer.scale.y
  const margen = escala * (hombro.x * Math.cos(angulo) + largoBrazo) + .09
  const limite = ANCHO_PORTERIA / 2 - margen
  const dx = limitar(objetivoX * salto, -limite, limite) + escala * hombro.y * Math.sin(angulo)
  const altura = Math.max(0, objetivoY - 1) * vuelo * .9
  portero.raiz.position.set(resting ? Math.sin(ahora / 420) * .25 : dx, altura, .55)
  portero.raiz.rotation.z = angulo
  // Solo el reloj local: la mirada nunca sigue el objetivo privado de ningún mando.
  const aire = resting ? Math.sin(ahora / 470) : 0
  portero.cuerpo.scale.y = escala * (1 + aire * .028)
  portero.cabeza.rotation.y = resting ? Math.sin(ahora / 560) * .46 : 0
  const manos = resting ? .92 + aire * .13 : .5 + salto * 2.3
  portero.brazoIzq.rotation.z = -manos
  portero.brazoDer.rotation.z = manos
  portero.piernaIzq.rotation.z = resting ? -.22 : -.15 * salto
  portero.piernaDer.rotation.z = resting ? .22 : .15 * salto
  portero.rodillaIzq.rotation.x = .18 * salto
  portero.rodillaDer.rotation.x = -.35 * salto
  portero.codoIzq.rotation.x = -.28 * salto
  portero.codoDer.rotation.x = -.28 * salto
  if (tiroActual?.resultado === 'parada') {
    // La parada acerca ambos guantes al punto de contacto ya calculado por el servidor.
    portero.raiz.updateMatrixWorld(true)
    const destino = portero.cuerpo.worldToLocal(portero.contacto.set(objetivoX, objetivoY, .55))
    const alcance = suavizar((ms - 300) / 400)
    for (const { hombro: brazo, codo } of portero.brazos) {
      const lado = Math.sign(brazo.position.x)
      const angulo = Math.atan2(destino.x + lado * .08 - brazo.position.x, brazo.position.y - destino.y)
      brazo.rotation.z += (angulo - brazo.rotation.z) * alcance
      codo.rotation.x *= 1 - alcance
    }
  }
  // El pie termina el golpe y da un paso lateral antes del contacto con la red.
  // El mismo paso en ambos lados evita dar una pista de la dirección del tiro.
  const paso = resting || resultado === 'tiempo' ? 0 : limitar((ms - 155) / 620, 0, 1)
  lanzador.raiz.position.x -= 1.98 * paso * paso * (3 - 2 * paso)
  const apoyo = Math.sin(Math.PI * paso)
  lanzador.piernaIzq.rotation.z -= .34 * apoyo
  lanzador.piernaDer.rotation.z += .27 * apoyo
  const saltoFinal = ms >= LLEGADA_MS + 415 ? 0 : Math.sin(Math.PI * Math.max(0, ms - LLEGADA_MS - 70) / 345)
  lanzador.raiz.position.y = saltoFinal * gol * .25
  lanzador.cuerpo.rotation.y -= gol * 2.76
  lanzador.piernaIzq.rotation.z -= gol * .32
  lanzador.piernaDer.rotation.z += gol * .25
  lanzador.rodillaDer.rotation.x += gol * .72
  lanzador.brazoIzq.rotation.z -= gol * 1.74
  lanzador.brazoDer.rotation.z += gol * 2.4
  // Tras el fallo, manos a la cabeza. No se anima una falta de respuesta.
  lanzador.cabeza.rotation.x = -.32 * fallo - .08 * gol
  lanzador.brazoIzq.rotation.z -= fallo * 2.38
  lanzador.brazoDer.rotation.z += fallo * 2.38
  lanzador.codoIzq.rotation.z = -1.65 * fallo
  lanzador.codoDer.rotation.z = 1.65 * fallo
  lanzador.sonrisa.scale.set(.066, .012 + .032 * gol, .017)
  portero.raiz.position.y += saltoFinal * parada * .19
  portero.brazoIzq.rotation.z += (-2.35 - portero.brazoIzq.rotation.z) * parada
  portero.brazoDer.rotation.z += (2.35 - portero.brazoDer.rotation.z) * parada
  portero.brazoIzq.rotation.z += gol * 2.4
  portero.brazoDer.rotation.z -= gol * 2.4
  portero.sonrisa.scale.set(.068, .012 + .035 * parada, .017)
  portero.cabeza.rotation.x = gol * .34 + aire * .09
  colocarSombra(lanzador)
  colocarSombra(portero)
}

function colocarSombra(figura) {
  const { x, y, z } = figura.raiz.position
  figura.sombra.position.set(x, .03, z)
  figura.sombra.scale.setScalar(1 + y * .3)
}

function colocarCamara(camara, enRepeticion) {
  const plano = enRepeticion ? CAMARA_REPETICION : CAMARA
  camara.position.set(...plano.ojo)
  camara.lookAt(...plano.objetivo)
  if (camara.fov !== plano.fov) {
    camara.fov = plano.fov
    camara.updateProjectionMatrix()
  }
}

export function crearEscena3d(contenedor, nombreCalidad = 'media', { alFallar, alPintar } = {}) {
  const calidad = CALIDADES[nombreCalidad] ?? CALIDADES.media
  const lienzo = document.createElement('canvas')
  lienzo.className = 'penal-lienzo'
  lienzo.setAttribute?.('role', 'img')
  lienzo.setAttribute?.('aria-label', 'Campo de penaltis: vista compartida')
  // Si no hay WebGL esto lanza y el llamador vuelve a la vista 2D.
  const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: calidad.suave, powerPreference: 'high-performance' })
  // Acotado: con calidad baja se renderiza a menos resolución que el lienzo.
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, calidad.pixeles))
  const escena = new THREE.Scene()
  escena.background = new THREE.Color(0x325687)
  escena.fog = new THREE.Fog(0x414765, 30, 124)
  escena.add(new THREE.HemisphereLight(0xfff8f2, 0x71839e, 1.34))
  const luz = new THREE.DirectionalLight(0xfff3dd, 1.80)
  luz.position.set(8, 30, 20)
  escena.add(luz)
  const relleno = new THREE.DirectionalLight(0xbde5ff, 1.15)
  relleno.position.set(-12, 10, -10)
  escena.add(relleno)
  const camara = new THREE.PerspectiveCamera(34, 2, 0.5, 220)

  const porteria = crearPorteria(calidad)
  escena.add(crearCesped(), porteria, cieloAbierto())
  const gradas = crearGradas(calidad)
  escena.add(gradas.grupo)

  const lanzador = crearMunieco(0xcccccc, false)
  const portero = crearMunieco(0xcccccc, true)
  lanzador.raiz.name = 'tirador-repeticion'
  portero.raiz.name = 'portero-repeticion'
  escena.add(lanzador.raiz, portero.raiz, lanzador.sombra, portero.sombra)
  const balon = new THREE.Mesh(new THREE.SphereGeometry(RADIO_BALON, calidad.segmentos, calidad.segmentos / 2 | 0),
    new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x333333 }))
  balon.name = 'balon-repeticion'
  const sombraBalon = new THREE.Mesh(new THREE.CircleGeometry(0.16, 10), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4 }))
  sombraBalon.rotation.x = -Math.PI / 2
  // El balón se dibuja algo más grande que el real para que se vea desde el sofá.
  balon.scale.setScalar(1.6)
  const manchas = new THREE.InstancedMesh(new THREE.CircleGeometry(.045, 5),
    new THREE.MeshBasicMaterial({ color: 0x202733 }), 6)
  const mancha = new THREE.Object3D()
  let indice = 0
  for (const [x, y, z] of [[0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, -1]]) {
    mancha.position.set(x, y, z).multiplyScalar(RADIO_BALON * 1.004)
    mancha.lookAt(x * 2, y * 2, z * 2)
    mancha.updateMatrix()
    manchas.setMatrixAt(indice++, mancha.matrix)
  }
  balon.add(manchas)
  escena.add(balon, sombraBalon)
  const estelaGeometria = new THREE.BufferGeometry()
  estelaGeometria.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18), 3))
  const estela = new THREE.Line(estelaGeometria, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthTest: false }))
  const contacto = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.32, 24),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, side: THREE.DoubleSide, depthTest: false }))
  estela.renderOrder = contacto.renderOrder = 2
  escena.add(estela, contacto)

  const rotuloRepeticion = document.createElement('span')
  rotuloRepeticion.className = 'penal-repeticion'
  rotuloRepeticion.textContent = '⏪ REPETICIÓN'
  rotuloRepeticion.hidden = true
  contenedor.append(lienzo, rotuloRepeticion)
  lienzo.dataset.vistas = '1'

  // --- estado de la animación ---
  let rondaReposo = null
  let rondaAnimada = null
  let camino = []
  let tiroActual = null
  let inicio = 0
  let inicioRepeticion = null
  let repeticionHecha = false
  const preferencia = globalThis.window?.matchMedia?.('(prefers-reduced-motion: reduce)')
  let reducido = Boolean(preferencia?.matches)
  let reproduccion = null
  const posBalon = new THREE.Vector3()
  const puntoEstela = new THREE.Vector3()
  const spot = new THREE.Vector3(0, RADIO_BALON, PENALTI_Z)
  let desmontado = false
  let cuadro = 0
  let fpsDesde = performance.now()
  let fpsCuenta = 0
  let ancho = 0
  let alto = 0
  lienzo.dataset.postprocesado = 'base'

  function colorear(figura, jugador) {
    const elegido = jugador?.futbolista
    // Las mangas conservan el color de la plaza incluso con equipación elegida.
    figura.mangaColor.color.set(jugador?.color || '#cccccc')
    figura.mangaColor.emissive.copy(figura.mangaColor.color).multiplyScalar(.16)
    figura.camiseta.color.set(elegido && figura !== portero ? '#b92534' : jugador?.color || '#cccccc')
    figura.camiseta.emissive.copy(figura.camiseta.color).multiplyScalar(.16)
    const clave = elegido ? `${elegido.id}:${elegido.nombre}:${elegido.dorsal}` : ''
    if (figura.claveFutbolista === clave) return
    figura.claveFutbolista = clave
    figura.rayas.visible = Boolean(elegido)
    figura.numero.visible = !elegido
    figura.pecho.visible = !elegido
    if (figura.rotulo) {
      figura.cuerpo.remove(figura.rotulo)
      figura.rotulo.traverse(pieza => pieza.geometry?.dispose())
      figura.texturaRotulo?.dispose()
      figura.materialRotulo?.dispose()
      figura.rotulo = null
    }
    if (!elegido) return
    const lienzoNombre = document.createElement('canvas')
    lienzoNombre.width = 512
    lienzoNombre.height = 256
    const contexto = lienzoNombre.getContext('2d')
    if (!contexto) { figura.numero.visible = true; return }
    contexto.textAlign = 'center'
    contexto.textBaseline = 'middle'
    contexto.fillStyle = '#fffdf4'
    contexto.strokeStyle = '#182431'
    contexto.lineWidth = 13
    contexto.lineJoin = 'round'
    contexto.font = 'bold 42px sans-serif'
    contexto.strokeText(elegido.nombre, 256, 52, 460)
    contexto.fillText(elegido.nombre, 256, 52, 460)
    if (elegido.dorsal != null) {
      contexto.font = 'bold 150px sans-serif'
      contexto.strokeText(String(elegido.dorsal), 256, 160, 440)
      contexto.fillText(String(elegido.dorsal), 256, 160, 440)
    }
    figura.texturaRotulo = new THREE.CanvasTexture(lienzoNombre)
    figura.texturaRotulo.colorSpace = THREE.SRGBColorSpace
    figura.materialRotulo = new THREE.MeshBasicMaterial({ map: figura.texturaRotulo, transparent: true,
      depthWrite: false, side: THREE.DoubleSide })
    figura.rotulo = new THREE.Group()
    for (const lado of [-1, 1]) {
      const placa = new THREE.Mesh(new THREE.PlaneGeometry(.48, .34), figura.materialRotulo)
      placa.position.set(0, 1.29, lado * .208)
      if (lado < 0) placa.rotation.y = Math.PI
      figura.rotulo.add(placa)
    }
    figura.cuerpo.add(figura.rotulo)
  }

  function reposar() {
    tiroActual = null
    camino = []
    inicioRepeticion = null
    reproduccion = null
    repeticionHecha = false
    rotuloRepeticion.hidden = true
    balon.position.copy(spot)
    lienzo.dataset.balonPublico = JSON.stringify(spot.toArray())
  }

  function iniciarTiro(tiro) {
    tiroActual = tiro
    camino = tiro.resultado === 'tiempo' ? [] : construirCamino(tiro)
    inicio = performance.now()
    inicioRepeticion = null
    reproduccion = null
    rotuloRepeticion.hidden = true
    reducido = Boolean(preferencia?.matches)
    repeticionHecha = reducido || !camino.length
    // Con movimiento reducido se salta directamente a la pose final.
    if (reducido) inicio -= 5000
  }

  // Pone a los muñecos y el balón en la pose del instante `ms` del tiro.
  function pose(ms, ahora) {
    const resting = !tiroActual
    animarFiguras(lanzador, portero, ms, reducido ? 0 : ahora, tiroActual)
    const gol = tiroActual?.resultado === 'gol'
    porteria.actualizarRed(ms, gol && !reducido ? camino.at(-2)?.p : null)
    gradas.animar(reducido ? 0 : ahora, ms, gol || tiroActual?.resultado === 'parada')

    // Balón.
    if (!resting && camino.length) posicionEnCamino(camino, ms, posBalon)
    else posBalon.copy(spot)
    balon.position.copy(posBalon)
    // La escala compensa la distancia para que el contacto se pueda seguir en la tele.
    const distancia = limitar((PENALTI_Z - posBalon.z) / PENALTI_Z, 0, 1)
    balon.scale.setScalar(1.6 + distancia * 1.4)
    estela.visible = !reducido && !resting && camino.length > 1 && ms >= SALIDA_MS && ms <= LLEGADA_MS + REBOTE_MS
    if (estela.visible) {
      const posiciones = estelaGeometria.attributes.position
      for (let i = 0; i < posiciones.count; i++) {
        posicionEnCamino(camino, Math.max(SALIDA_MS, ms - (posiciones.count - 1 - i) * 32), puntoEstela)
        posiciones.setXYZ(i, puntoEstela.x, puntoEstela.y, puntoEstela.z)
      }
      posiciones.needsUpdate = true
    }
    const impacto = !resting && (tiroActual.resultado === 'poste' || tiroActual.resultado === 'larguero' || tiroActual.resultado === 'parada')
      && ms >= LLEGADA_MS && ms < LLEGADA_MS + 220 && !reducido
    contacto.visible = impacto
    if (impacto) {
      posicionEnCamino(camino, LLEGADA_MS, puntoEstela)
      contacto.position.copy(puntoEstela)
      contacto.quaternion.copy(camara.quaternion)
      contacto.material.opacity = 1 - (ms - LLEGADA_MS) / 220
    }
    balon.rotation.x = reducido ? 0 : -ms * 0.012
    balon.rotation.z = reducido ? 0 : ms * 0.006
    sombraBalon.position.set(posBalon.x, 0.03, posBalon.z)
    sombraBalon.scale.setScalar(limitar(1.2 - posBalon.y * 0.25, 0.4, 1.2))
  }

  function redimensionar() {
    const w = contenedor.clientWidth
    const h = contenedor.clientHeight
    if (!w || !h || (w === ancho && h === alto)) return
    ancho = w
    alto = h
    renderer.setSize(w, h, false)
    camara.aspect = w / h
    colocarCamara(camara, false)
    camara.updateProjectionMatrix()
    camara.updateMatrixWorld(true)
    gradas.encuadrar(camara)
    lienzo.dataset.camaras = JSON.stringify([{ rol: 'compartida', ojo: camara.position.toArray(),
      orientacion: camara.quaternion.toArray(), aspecto: camara.aspect, fov: camara.fov }])
  }

  function fotograma() {
    if (desmontado) return
    cuadro = requestAnimationFrame(fotograma)
    const ahora = performance.now()
    redimensionar()
    let ms = tiroActual ? (ahora - inicio) / ESCALA_TIEMPO : 0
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
    if (ancho && alto) {
      renderer.setScissorTest(false)
      renderer.setViewport(0, 0, ancho, alto)
      renderer.clear()
      renderer.render(escena, camara)
      if (tiroActual || !lienzo.dataset.balonPublico) {
        lienzo.dataset.balonPublico = '[' + balon.position.x + ',' + balon.position.y + ',' + balon.position.z + ']'
      }
      alPintar?.(ahora, lienzo)
    }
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
      lienzo.dataset.plazas = String(estado.plazas?.length ?? 0)
      lienzo.dataset.jugadores = JSON.stringify((estado.plazas ?? []).map(plaza => plaza.id))
      const jugadores = estado.jugadores ?? []
      colorear(lanzador, jugadores.find(j => j.id === estado.tiradorId))
      colorear(portero, jugadores.find(j => j.id === estado.porteroId))
      const tiro = estado.fase === 'resultado' ? estado.ultimo : null
      lienzo.dataset.faseVisual = tiro ? 'resultado' : 'preparar'
      lienzo.dataset.resultadoVisual = tiro?.resultado ?? ''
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
      lanzador.texturaRotulo?.dispose()
      portero.texturaRotulo?.dispose()
      const recursos = new Set()
      escena.traverse(objeto => {
        if (objeto.isInstancedMesh) objeto.dispose()
        if (objeto.geometry) recursos.add(objeto.geometry)
        const materiales = Array.isArray(objeto.material) ? objeto.material : [objeto.material]
        for (const m of materiales) if (m) recursos.add(m)
      })
      for (const recurso of recursos) recurso.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      lienzo.remove()
      rotuloRepeticion.remove()
    },
  }
}
