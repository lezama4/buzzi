// Vista 3D de la Carrera de obstáculos: personajes y piezas originales en una pista de tres carriles.
import {
  THREE, crearEscena, crearPistaCarriles, quitarGrupo, caja3d, colocar,
  carrilX, seguirGrupo, Interpolador, liberarArbol,
} from '/core/cliente/comun/carreras3d.js'

const DURACION_SALTO = 1.0
const CELEBRACION_MS = 1500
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
    const tapaRodillo = new THREE.CylinderGeometry(.72, .72, .12, 10)
    for (const x of [-1.22, 1.22]) {
      const tapa = new THREE.Mesh(tapaRodillo, escena.material('#304b6a'))
      tapa.name = 'tope-rodillo'
      tapa.rotation.z = Math.PI / 2
      colocar(tapa, x, 0, 0, rodillo)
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
    const marca = colocar(new THREE.Mesh(new THREE.OctahedronGeometry(.22), escena.material('#28304a')), 0, -2.4, .58, pivote)
    marca.name = 'marca-martillo'
    animar = t => { pivote.rotation.z = Math.sin(t * 2.2 + fase) * 1.1 }
  } else if (tipo === 'puerta') {
    for (const x of [-1.05, 1.05]) colocar(caja3d(escena, .3, 2.6, .35, '#6b4fb3'), x, 1.3, 0, g)
    colocar(caja3d(escena, 2.4, .4, .35, '#6b4fb3'), 0, 2.7, 0, g)
    const panel = colocar(new THREE.Group(), 0, 1.2, 0, g)
    colocar(caja3d(escena, 1.8, 2.3, .2, '#c27bff'), 0, 0, 0, panel)
    colocar(caja3d(escena, .2, .2, .3, '#ffe27a'), .6, 0, .1, panel)
    for (const angulo of [-.6, .6]) {
      const aspa = colocar(caja3d(escena, .14, 1.6, .04, '#fff4d0'), 0, 0, .12, panel)
      aspa.name = 'aspa-puerta'
      aspa.rotation.z = angulo
    }
    animar = t => { panel.rotation.y = Math.sin(t * 2 + fase) * .035 }
  } else if (tipo === 'rampa') {
    const losa = colocar(caja3d(escena, 2.2, .3, 3, '#f2b964'), 0, .45, 0, g)
    losa.rotation.x = .28
    for (const z of [-.9, .9]) {
      const franja = colocar(caja3d(escena, 1.35, .04, .18, '#fff4d0'), 0, .17, z, losa)
      franja.name = 'franja-rampa'
    }
    colocar(caja3d(escena, 2.25, .32, .5, '#7a4a32'), 0, .55, -.2, g).rotation.x = .28
  } else if (tipo === 'cinta') {
    colocar(caja3d(escena, 2.3, .25, 4, '#2c3340'), 0, .12, 0, g)
    for (const x of [-1.05, 1.05]) {
      const guia = colocar(caja3d(escena, .16, .25, 4, '#a4f0e2'), x, .26, 0, g)
      guia.name = 'guia-cinta'
    }
    const forma = new THREE.Shape()
    forma.moveTo(-.65, .25); forma.lineTo(0, -.45); forma.lineTo(.65, .25)
    forma.lineTo(.25, .25); forma.lineTo(.25, .55); forma.lineTo(-.25, .55); forma.closePath()
    const geometria = new THREE.ShapeGeometry(forma)
    geometria.rotateX(-Math.PI / 2)
    const flechas = [0, 1, 2].map(() => colocar(new THREE.Mesh(geometria, escena.material('#fff7bf')), 0, .28, 0, g))
    animar = t => flechas.forEach((f, i) => { f.position.z = ((t * 1.6 + i * 1.33) % 4) - 2 })
  } else if (tipo === 'giratoria') {
    const plato = colocar(new THREE.Group(), 0, .3, 0, g)
    plato.add(cilindro(escena, 1.25, .4, '#8f5cd6', 16))
    colocar(caja3d(escena, 2.4, .35, .3, '#ffffff'), 0, .35, 0, plato)
    const pivotes = new THREE.InstancedMesh(new THREE.SphereGeometry(.15, 6, 4), escena.material('#ffe174'), 4)
    pivotes.name = 'balizas-giratoria'
    const matriz = new THREE.Matrix4()
    for (let i = 0; i < 4; i++) pivotes.setMatrixAt(i, matriz.makeTranslation(Math.cos(i * Math.PI / 2), .35, Math.sin(i * Math.PI / 2)))
    pivotes.instanceMatrix.needsUpdate = true
    plato.add(pivotes)
    animar = t => { plato.rotation.y = t * 2 + fase }
  } else {
    // Tobogán: rampa larga con bordes.
    const rampa = colocar(new THREE.Group(), 0, .5, 0, g)
    colocar(caja3d(escena, 2.2, .2, 5, '#3cc6b4'), 0, 0, 0, rampa)
    for (const x of [-1.1, 1.1]) colocar(caja3d(escena, .15, .4, 5, '#ffffff'), x, .2, 0, rampa)
    for (const z of [-1.5, 0, 1.5]) {
      const franja = colocar(caja3d(escena, 1.1, .035, .12, '#184b66'), 0, .12, z, rampa)
      franja.name = 'franja-tobogan'
    }
    rampa.rotation.x = .12
  }
  return { grupo: g, animar }
}

function crearMuneco(escena, color, indice) {
  const g = new THREE.Group()
  g.name = 'piloto-obstaculos'
  // Casco, tronco corto y extremidades separadas forman una silueta legible desde atrás.
  const cuerpo = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 7), escena.material(color))
  cuerpo.scale.set(.36, .39, .31)
  const blando = colocar(new THREE.Group(), 0, .95, 0, g)
  blando.add(cuerpo)
  const casco = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 7), escena.material(color))
  casco.scale.set(.40, .37, .36)
  colocar(casco, 0, .58, 0, blando)
  const cintaCasco = colocar(caja3d(escena, .53, .13, .06, '#24334d'), 0, .56, .35, blando)
  cintaCasco.name = 'cinta-casco'
  colocar(caja3d(escena, .30, .055, .07, '#fff4d0'), 0, .57, .39, blando)
  const mochila = colocar(caja3d(escena, .42, .42, .16, '#24334d'), 0, -.02, .32, blando)
  mochila.name = 'mochila-corredor'
  colocar(caja3d(escena, .28, .10, .03, '#fff4d0'), 0, -.04, .42, blando)
  const brazos = [-1, 1].map(lado => {
    const brazo = colocar(new THREE.Group(), lado * .48, .18, 0, blando)
    colocar(new THREE.Mesh(new THREE.CapsuleGeometry(.14, .30, 2, 6), escena.material(color)), 0, -.16, 0, brazo)
    colocar(new THREE.Mesh(new THREE.SphereGeometry(.15, 6, 4), escena.material('#fff4d0')), lado * .06, -.40, 0, brazo)
    return brazo
  })
  const pies = [-1, 1].map(lado => {
    const pierna = colocar(new THREE.Group(), lado * .22, -.34, 0, blando)
    colocar(new THREE.Mesh(new THREE.CapsuleGeometry(.12, .23, 2, 6), escena.material(color)), 0, -.14, 0, pierna)
    const zapato = new THREE.Mesh(new THREE.SphereGeometry(1, 6, 4), escena.material('#20213b'))
    zapato.scale.set(.18, .12, .24)
    colocar(zapato, 0, -.36, -.08, pierna)
    return pierna
  })
  const gorro = colocar(new THREE.Mesh(new THREE.ConeGeometry(.2, .4, 6), escena.material('#ffd45e')), 0, 1.04, 0, blando)
  gorro.visible = false
  const formas = [() => new THREE.SphereGeometry(.23, 8, 6), () => new THREE.ConeGeometry(.24, .38, 6),
    () => new THREE.BoxGeometry(.36, .30, .30), () => new THREE.OctahedronGeometry(.27), () => new THREE.CylinderGeometry(.24, .24, .16, 8)]
  const insignia = colocar(new THREE.Mesh(formas[indice % formas.length](), escena.material('#fff5d5')), 0, 1.09, 0, blando)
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
  const celebracion = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.12), escena.material('#ffe174'), 4)
  celebracion.name = 'celebracion-meta'
  const matrizCelebracion = new THREE.Matrix4()
  for (let i = 0; i < 4; i++) {
    const angulo = i * Math.PI / 2
    celebracion.setMatrixAt(i, matrizCelebracion.makeTranslation(Math.cos(angulo) * .65, 2.05 + (i % 2) * .28, Math.sin(angulo) * .45))
  }
  celebracion.instanceMatrix.needsUpdate = true
  celebracion.visible = false
  g.add(celebracion)
  g.userData = { cuerpo, casco, blando, gorro, aro, freno, color, insignia, brazos, pies, suelo, golpe, celebracion }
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

// Soportes repetidos comparten geometría y una llamada por material.
function instanciarCajas(escena, grupo, nombre, dimensiones, color, posiciones) {
  const piezas = new THREE.InstancedMesh(new THREE.BoxGeometry(...dimensiones), escena.material(color), posiciones.length)
  piezas.name = nombre
  const matriz = new THREE.Matrix4()
  posiciones.forEach(([x, y, z], indice) => {
    matriz.makeTranslation(x, y, z)
    piezas.setMatrixAt(indice, matriz)
  })
  piezas.instanceMatrix.needsUpdate = true
  grupo.add(piezas)
}

// La meta del motor común llega como 24 cajas inmóviles; se agrupa solo si conserva ese contrato.
function agruparCuadrosMeta(pista, meta) {
  const cuadros = pista.children.find(grupo => grupo.isGroup && grupo.children.length === 24 &&
    grupo.children.every(pieza => pieza.isMesh && pieza.geometry?.type === 'BoxGeometry' &&
      pieza.geometry.parameters.height === .06 && pieza.geometry.parameters.depth === .5 &&
      pieza.position.y === .06 && Math.abs(pieza.position.z + meta) <= .5))
  if (!cuadros) return false
  const originales = [...cuadros.children]
  const porMaterial = new Map()
  for (const pieza of originales) {
    if (!porMaterial.has(pieza.material)) porMaterial.set(pieza.material, [])
    porMaterial.get(pieza.material).push(pieza)
  }
  if (porMaterial.size !== 2) return false
  for (const [material, piezas] of porMaterial) {
    const geometria = piezas[0].geometry
    const lote = new THREE.InstancedMesh(geometria, material, piezas.length)
    lote.name = 'cuadros-meta-instanciados'
    piezas.forEach((pieza, indice) => {
      pieza.updateMatrix()
      lote.setMatrixAt(indice, pieza.matrix)
      cuadros.remove(pieza)
      if (pieza.geometry !== geometria) pieza.geometry.dispose()
    })
    lote.instanceMatrix.needsUpdate = true
    cuadros.add(lote)
  }
  return true
}

// Recinto de concurso sobre el agua: gradas, banderines y paisaje fuera de las calles.
function decorarEntorno(escena, grupo, meta) {
  const largo = meta + 70
  const centroZ = -meta / 2 + 10
  grupo.children[0].visible = false
  const agua = colocar(caja3d(escena, 220, .2, largo + 180, '#2b92ae'), 0, -3.4, centroZ, grupo)
  agua.name = 'agua-concurso'
  const soportes = [], banderines = [], postesArco = [], travesanos = [], montanas = [], nubes = []
  for (const lado of [-1, 1]) {
    for (let fila = 0; fila < 3; fila++) {
      const grada = colocar(caja3d(escena, 1.45, .45, largo, fila % 2 ? '#f0a65e' : '#f5d894'),
        lado * (6.2 + fila * 1.4), -.45 + fila * .5, centroZ, grupo)
      grada.name = 'grada-concurso'
    }
    colocar(caja3d(escena, .22, .25, largo, '#f2f1d8'), lado * 5.2, .4, centroZ, grupo)
    for (let z = 2; z > -meta; z -= 18) {
      soportes.push([lado * 5.6, 1.7, z])
      banderines.push([lado * 5.6, 3.75, z])
    }
    for (let i = 0; i < 10; i++) {
      montanas.push([lado * (18 + i % 3 * 3), 0, -12 - i * 22, 7 + i % 3 * 2])
      if (i % 2 === 0) nubes.push([lado * (11 + i % 3 * 2), 10 + i % 3, -18 - i * 20])
    }
    for (const z of [-55, -115]) postesArco.push([lado * 5, 2.8, z])
  }
  for (const z of [-55, -115]) travesanos.push([0, 5.6, z])
  instanciarCajas(escena, grupo, 'soporte-arena', [.28, 3.4, .28], '#f4e3b1', soportes)
  instanciarCajas(escena, grupo, 'poste-arco', [.35, 5.6, .35], '#f2b75e', postesArco)
  instanciarCajas(escena, grupo, 'arco-concurso', [10.3, .35, .35], '#ff6b85', travesanos)
  const bandera = new THREE.Shape()
  bandera.moveTo(0, 0); bandera.lineTo(1.05, -.35); bandera.lineTo(0, -.7); bandera.closePath()
  const banderas = new THREE.InstancedMesh(new THREE.ShapeGeometry(bandera), escena.material('#ffffff'), banderines.length)
  banderas.name = 'banderines-concurso'
  const matriz = new THREE.Matrix4(), color = new THREE.Color()
  banderines.forEach(([x, y, z], i) => {
    matriz.makeTranslation(x, y, z)
    banderas.setMatrixAt(i, matriz)
    banderas.setColorAt(i, color.set(i % 2 ? '#ff627d' : '#ffe174'))
  })
  banderas.instanceMatrix.needsUpdate = true
  if (banderas.instanceColor) banderas.instanceColor.needsUpdate = true
  grupo.add(banderas)
  const montes = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 6), escena.material('#78afbb'), montanas.length)
  montes.name = 'montanas-concurso'
  const auxiliar = new THREE.Object3D()
  montanas.forEach(([x, y, z, alto], i) => {
    auxiliar.position.set(x, y, z)
    auxiliar.scale.set(alto * .8, alto, alto * .8)
    auxiliar.updateMatrix()
    montes.setMatrixAt(i, auxiliar.matrix)
  })
  montes.instanceMatrix.needsUpdate = true
  grupo.add(montes)
  const formasNube = nubes.flatMap(([x, y, z]) => [[x - .8, y, z], [x, y + .25, z], [x + .8, y, z]])
  const nube = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), escena.material('#f7fcff'), formasNube.length)
  nube.name = 'nubes-concurso'
  formasNube.forEach(([x, y, z], i) => {
    auxiliar.position.set(x, y, z)
    auxiliar.scale.set(1.3, .55, .7)
    auxiliar.updateMatrix()
    nube.setMatrixAt(i, auxiliar.matrix)
  })
  nube.instanceMatrix.needsUpdate = true
  grupo.add(nube)
}

function decorarPrimeraPista(escena, grupo, meta) {
  const largo = meta + 70
  const centroZ = -meta / 2 + 10
  decorarEntorno(escena, grupo, meta)
  const base = colocar(caja3d(escena, 9.2, 3.2, largo, '#513b87'), 0, -1.9, centroZ, grupo)
  base.name = 'plataforma-piloto'
  const costillas = []
  for (const x of [-4.25, 4.25]) {
    const borde = colocar(caja3d(escena, .45, .55, largo, '#ffbe5c'), x, .14, centroZ, grupo)
    borde.name = 'borde-piloto'
    colocar(caja3d(escena, .16, 1.8, largo, '#be6a94'), x * 1.08, -1.45, centroZ, grupo)
    for (let z = 5; z > -meta; z -= 18) costillas.push([x * 1.09, -1.45, z])
  }
  instanciarCajas(escena, grupo, 'costilla-piloto', [.25, 2.1, .6], '#ffd28a', costillas)
  const arco = colocar(caja3d(escena, 8.8, .8, .45, '#f27182'), 0, 5.3, -meta, grupo)
  arco.name = 'meta-piloto'
}

// La cúpula usa colores de vértice, sin textura ni carga externa.
function crearCielo() {
  const geometria = new THREE.SphereGeometry(600, 16, 8)
  const posicion = geometria.getAttribute('position')
  const colores = []
  const horizonte = new THREE.Color('#d4f1f0')
  const alto = new THREE.Color('#58bce9')
  const color = new THREE.Color()
  for (let i = 0; i < posicion.count; i++) {
    const mezcla = Math.max(0, Math.min(1, posicion.getY(i) / 420))
    color.copy(horizonte).lerp(alto, mezcla)
    colores.push(color.r, color.g, color.b)
  }
  geometria.setAttribute('color', new THREE.Float32BufferAttribute(colores, 3))
  const cielo = new THREE.Mesh(geometria, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }))
  cielo.name = 'cielo-concurso'
  return cielo
}

const ARISTAS_CAJA = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3],
  [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]]

// El recorte reutiliza vectores: se ejecuta para cada rival y cámara de la tele.
function cajaEnPantalla(caja, camara, frustum, puntos, visibles, salida) {
  if (caja.isEmpty() || !frustum.intersectsBox(caja)) return null
  for (let i = 0; i < 8; i++) {
    puntos[i].set(i & 4 ? caja.max.x : caja.min.x, i & 2 ? caja.max.y : caja.min.y,
      i & 1 ? caja.max.z : caja.min.z).applyMatrix4(camara.matrixWorldInverse)
  }
  const limite = -camara.near - .00001
  let cantidad = 0
  for (const punto of puntos) if (punto.z <= limite) visibles[cantidad++].copy(punto)
  for (const [a, b] of ARISTAS_CAJA) {
    const primero = puntos[a], segundo = puntos[b]
    if ((primero.z <= limite) === (segundo.z <= limite)) continue
    const fraccion = (limite - primero.z) / (segundo.z - primero.z)
    visibles[cantidad++].copy(primero).lerp(segundo, fraccion)
  }
  if (!cantidad) return null
  let izquierda = Infinity, derecha = -Infinity, abajo = Infinity, arriba = -Infinity
  for (let i = 0; i < cantidad; i++) {
    const punto = visibles[i].applyMatrix4(camara.projectionMatrix)
    izquierda = Math.min(izquierda, punto.x)
    derecha = Math.max(derecha, punto.x)
    abajo = Math.min(abajo, punto.y)
    arriba = Math.max(arriba, punto.y)
  }
  salida.izquierda = Math.max(-1, izquierda)
  salida.derecha = Math.min(1, derecha)
  salida.abajo = Math.max(-1, abajo)
  salida.arriba = Math.min(1, arriba)
  return salida.izquierda < salida.derecha && salida.abajo < salida.arriba ? salida : null
}

function seSolapan(a, b) {
  return a && b && a.izquierda < b.derecha && b.izquierda < a.derecha &&
    a.abajo < b.arriba && b.abajo < a.arriba
}

export default function montar3d(contenedor, _api, calidad, alPerder) {
  const distribucion = document.createElement('div')
  distribucion.className = 'obstaculos-3d-layout'
  const raiz = document.createElement('section')
  raiz.className = 'v3d-escena'
  distribucion.append(raiz)
  contenedor.append(distribucion)
  const escena = crearEscena(raiz, calidad, { fov: 62, fondo: '#d4f1f0', alPerder })
  escena.scene.fog = new THREE.Fog('#d4f1f0', 95, 220)
  escena.scene.add(crearCielo())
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
  const frustum = new THREE.Frustum()
  const matrizVista = new THREE.Matrix4()
  const cajas = new Map()
  const puntosCaja = Array.from({ length: 8 }, () => new THREE.Vector3())
  const visiblesCaja = Array.from({ length: 20 }, () => new THREE.Vector3())
  const proyeccionPropia = {}, proyeccionRival = {}
  const ocultados = []
  let celdasSucias = true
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
    for (const [id, figura] of munecos) {
      let caja = cajas.get(id)
      if (!caja) { caja = new THREE.Box3(); cajas.set(id, caja) }
      caja.setFromObject(figura.userData.blando)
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
      // La cámara usa la celda completa también con cinco participantes.
      celda.camara.fov = celdas.size === 5 ? 54 : 62
      celda.camara.aspect = rect.width / rect.height
      celda.camara.updateProjectionMatrix()
      const lateral = carrilX(actual.carril)
      // En cinco, un pequeño acercamiento mejora la escala del corredor.
      celda.camara.position.set(lateral, celdas.size === 5 ? 4.2 : 4.4, -actual.distancia + (celdas.size === 5 ? 6.8 : 7.3))
      celda.camara.lookAt(lateral, 0, -actual.distancia - 7)
      celda.camara.updateMatrixWorld(true)
      if (celdas.size === 5) {
        for (const [otroId, figura] of munecos) {
          const otro = estado.corredores.find(c => c.id === otroId)
          figura.userData.aro.visible = otroId === id && Boolean(otro?.alerta) && !otro?.saltando &&
            !otro?.fantasma && (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches || Math.floor(horaActual / 1000 * 6) % 2 === 0)
        }
      }
      // Solo un rezagado cuya proyección se superpone puede tapar la vista propia.
      ocultados.length = 0
      matrizVista.multiplyMatrices(celda.camara.projectionMatrix, celda.camara.matrixWorldInverse)
      frustum.setFromProjectionMatrix(matrizVista)
      const cajaPropia = cajaEnPantalla(cajas.get(id), celda.camara, frustum, puntosCaja, visiblesCaja, proyeccionPropia)
      if (cajaPropia) for (const [otroId, rival] of munecos) {
        const posicionRival = interpolador.leer(otroId, horaActual)
        if (otroId === id || !rival.visible || !posicionRival || posicionRival.distancia > actual.distancia) continue
        const cajaRival = cajaEnPantalla(cajas.get(otroId), celda.camara, frustum, puntosCaja, visiblesCaja, proyeccionRival)
        if (seSolapan(cajaPropia, cajaRival)) {
          rival.visible = false
          ocultados.push(rival)
        }
      }
      escena.renderer.setViewport(x, tamanoLogico.y - y - alto, ancho, alto)
      escena.renderer.setScissor(x0, tamanoLogico.y - y1, x1 - x0, y1 - y0)
      escena.renderer.clear(true, true, true)
      try {
        renderizar(mundo, celda.camara)
      } finally {
        for (const rival of ocultados) rival.visible = true
      }
      dibujadas++
    }
    escena.renderer.setScissorTest(false)
    escena.canvas.dataset.vistas = String(dibujadas)
    if (celdasSucias) {
      escena.canvas.dataset.jugadores = JSON.stringify([...celdas.keys()])
      celdasSucias = false
    }
    if (dibujadas > 0) _api?.alPintar?.(horaActual, escena.canvas)
  }

  let estado
  let clavePista
  const celebracionesHasta = new Map()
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
    if (grupoPista) {
      grupoPista.traverse(pieza => { if (pieza.isInstancedMesh) pieza.dispose() })
      quitarGrupo(escena, grupoPista)
    }
    const supervivencia = pista.tipo === 'supervivencia'
    grupoPista = crearPistaCarriles(escena, {
      meta: pista.meta, suelo: '#6e5d8c', alterno: '#7b6a9b', agua: supervivencia ? '#1f3f66' : undefined,
    })
    agruparCuadrosMeta(grupoPista, pista.meta)
    if (pista.tipo === 'carrera') decorarPrimeraPista(escena, grupoPista, pista.meta)
    else decorarEntorno(escena, grupoPista, pista.meta)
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
    const reducido = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
    for (const animar of animadas) animar(reducido ? 0 : t)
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
      const { blando, aro, freno, gorro, cuerpo, casco, color, insignia, brazos, pies, suelo, golpe, celebracion } = m.userData
      let y = c.fantasma ? 1.1 + (reducido ? 0 : Math.sin(t * 3 + indice) * .25) : 0
      let estirar = reducido ? 1 : 1 + Math.sin(t * 13 + indice) * .05
      if (!c.saltando) saltos.delete(c.id)
      const inicio = saltos.get(c.id)
      if (inicio !== undefined) {
        const parte = (t - inicio) / DURACION_SALTO
        if (parte >= 1) saltos.delete(c.id)
        else {
          y = reducido ? .9 : Math.sin(Math.PI * parte) * 1.5
          estirar = reducido ? 1 : 1.15 - Math.abs(parte - .5) * .1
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
      const celebra = !fant && ahora < (celebracionesHasta.get(c.id) ?? 0)
      celebracion.visible = celebra
      celebracion.rotation.y = reducido ? 0 : t * 2
      brazos.forEach((brazo, i) => { brazo.rotation.z = (i ? 1 : -1) * (celebra ? 1.35 : c.saltando && !fant ? .95 : .18) })
      pies.forEach((pie, i) => {
        pie.position.x = (i ? 1 : -1) * (c.saltando && !fant ? .28 : .22)
        pie.rotation.x = c.saltando && !fant ? -.35 : reducido ? 0 : Math.sin(t * 9 + i * Math.PI) * .32
      })
      suelo.visible = estado.pista.tipo === 'carrera' && !fant &&
        (c.saltando || ahora < (aterrizajesHasta.get(c.id) ?? 0))
      suelo.position.y = (.06 - y) / pose.escala
      golpe.visible = golpeReciente && !fant
      if (m.userData.fantasma !== fant) {
        m.userData.fantasma = fant
        cuerpo.material = casco.material = escena.material(fant ? '#dfe8ff' : color, fant ? { opacidad: .4 } : undefined)
      }
      gorro.visible = estado.pista.tipo === 'equipos' && !fant
      insignia.visible = estado.pista.tipo === 'carrera' && !fant
      if (gorro.visible) gorro.material = escena.material(c.equipo === 0 ? '#ffd45e' : '#9fd0ff')
      aro.visible = Boolean(c.alerta) && !fant && (reducido || Math.floor(t * 6) % 2 === 0)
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
        celebracionesHasta.clear()
        clavePista = clave
        construirPista(nuevo.pista)
      }
      const ids = new Set(nuevo.corredores.map(c => c.id))
      for (const [id, malla] of munecos) {
        if (ids.has(id)) continue
        malla.userData.celebracion.dispose()
        quitarGrupo(escena, malla)
        munecos.delete(id)
        cajas.delete(id)
        golpesHasta.delete(id)
        aterrizajesHasta.delete(id)
        celebracionesHasta.delete(id)
      }
      for (const c of nuevo.corredores) {
        if (!munecos.has(c.id)) {
        const m = crearMuneco(escena, c.color || '#ffffff', nuevo.corredores.indexOf(c))
          munecos.set(c.id, m)
          escena.scene.add(m)
        }
        const previo = estado?.corredores.find(p => p.id === c.id)
        if (estado?.ronda === nuevo.ronda && previo && previo.llegada == null && c.llegada != null) {
          celebracionesHasta.set(c.id, ahora + CELEBRACION_MS)
        }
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
      for (const [id, celda] of celdas) if (!participantes.has(id)) {
        celda.el.remove()
        celdas.delete(id)
        celdasSucias = true
      }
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
          celdasSucias = true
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
            celda.el.append(celda.ventana, celda.senal)
          }
          celda.ventana.dataset.plaza = String(indice)
          celda.senal.hidden = !debeSaltar
          celda.debeSaltar = debeSaltar
        } else if (celda.ventana) {
          celda.ventana.remove()
          celda.senal.remove()
          delete celda.ventana
          delete celda.senal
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
      cajas.clear()
      escena.scene.traverse(pieza => { if (pieza.isInstancedMesh) pieza.dispose() })
      liberarArbol(escena.scene)
      escena.liberar()
      distribucion.remove()
    },
  }
}
