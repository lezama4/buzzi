// Vista 3D de la Huida por carriles: pista en perspectiva con trenes, vallas, barreras, túneles y monedas.
import {
  THREE, crearEscena, crearPistaCarriles, quitarGrupo, caja3d, colocar,
  carrilX, suavizar, Interpolador,
} from '/core/cliente/comun/carreras3d.js'

const DURACION_SALTO = 1.0

function crearObstaculo(escena, tipo) {
  const g = new THREE.Group()
  if (tipo === 'valla') {
    colocar(caja3d(escena, 2.2, .35, .3, '#ffffff'), 0, .75, 0, g)
    colocar(caja3d(escena, 2.2, .35, .31, '#ff8a2a'), 0, .4, 0, g)
    for (const x of [-1, 1]) colocar(caja3d(escena, .2, .95, .3, '#d9dde6'), x, .45, 0, g)
  } else if (tipo === 'barrera') {
    colocar(caja3d(escena, 2.2, 1.7, .6, '#d83a52'), 0, .85, 0, g)
    colocar(caja3d(escena, 2.25, .3, .62, '#ffffff'), 0, 1.2, 0, g)
    colocar(caja3d(escena, 2.25, .3, .62, '#ffffff'), 0, .45, 0, g)
    // La X refuerza la barrera en el mundo, en la misma posición que el obstáculo.
    const aviso = colocar(caja3d(escena, 1, .7, .12, '#20213b'), 0, 2.08, .36, g)
    aviso.name = 'senal-barrera-volumen'
    for (const giro of [-Math.PI / 4, Math.PI / 4]) {
      const trazo = colocar(caja3d(escena, .09, .66, .05, '#fff8e6'), 0, 2.08, .44, g)
      trazo.rotation.z = giro
    }
  } else if (tipo === 'tren') {
    colocar(caja3d(escena, 2.1, 2.6, 5.5, '#3b82d6'), 0, 1.4, 0, g)
    colocar(caja3d(escena, 2.14, .6, 4.6, '#cfe6ff'), 0, 1.9, 0, g)
    colocar(caja3d(escena, 1.9, .5, .1, '#ffe27a'), 0, .9, 2.78, g)
  } else {
    // Túnel: dos columnas y un dintel con el hueco oscuro.
    for (const x of [-1.05, 1.05]) colocar(caja3d(escena, .5, 2.6, 2.6, '#8c95a6'), x, 1.3, 0, g)
    colocar(caja3d(escena, 2.6, .7, 2.6, '#8c95a6'), 0, 2.6, 0, g)
    colocar(caja3d(escena, 1.6, 2.2, .1, '#1a2030'), 0, 1.1, -1, g)
  }
  return g
}

// Perfil frontal estable: una moneda nunca queda de canto al girar.
function crearMoneda(escena) {
  const moneda = new THREE.Group()
  moneda.name = 'moneda-huida'
  const contorno = new THREE.Mesh(new THREE.CircleGeometry(.78, 24), escena.material('#fff5d6'))
  const borde = new THREE.Mesh(new THREE.CircleGeometry(.68, 24), escena.material('#1a1725'))
  const cara = new THREE.Mesh(new THREE.CircleGeometry(.54, 24), escena.material('#ffe47a', { emisivo: '#6b4c00' }))
  borde.position.z = .01
  cara.position.z = .02
  moneda.add(contorno, borde, cara)
  colocar(caja3d(escena, .14, .66, .025, '#1a1725'), 0, 0, .04, moneda)
  return moneda
}

// Placas junto al suelo: X = obstáculo, círculo = moneda, flecha = tramo sin obstáculo.
function crearPlaca(escena, tipo, carril, distancia) {
  const placa = new THREE.Group()
  placa.name = 'senal-huida'
  placa.userData = { tipo, carril, distancia }
  placa.position.set(carrilX(carril), .38, -Math.max(.1, distancia - .6))
  placa.rotation.x = -.82
  const fondo = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.05), escena.material('#111a2b'))
  placa.add(fondo)
  const trazo = (w, h, x, y, giro = 0) => {
    const pieza = colocar(caja3d(escena, w, h, .04, '#fff8e6'), x, y, .03, placa)
    pieza.rotation.z = giro
  }
  if (tipo === 'obstaculo') {
    trazo(.12, .78, 0, 0, Math.PI / 4)
    trazo(.12, .78, 0, 0, -Math.PI / 4)
  } else if (tipo === 'moneda') {
    const circulo = new THREE.Mesh(new THREE.RingGeometry(.24, .33, 18), escena.material('#fff8e6'))
    circulo.position.z = .04
    placa.add(circulo)
  } else {
    trazo(.12, .64, 0, -.06)
    trazo(.12, .38, -.12, .20, -Math.PI / 4)
    trazo(.12, .38, .12, .20, Math.PI / 4)
  }
  return placa
}

function crearSenales(escena, pista) {
  const placas = []
  // La flecha solo describe los cinco metros previos y el punto de esa barrera.
  for (const distancia of new Set(pista.obstaculos.map(o => o.distancia))) {
    for (let carril = 0; carril < 3; carril++) {
      const bloqueado = pista.obstaculos.some(o => o.carril === carril && o.distancia >= distancia - 5 && o.distancia <= distancia + 2)
      placas.push(crearPlaca(escena, bloqueado ? 'obstaculo' : 'libre', carril, distancia))
    }
  }
  for (const moneda of pista.monedas) placas.push(crearPlaca(escena, 'moneda', moneda.carril, moneda.distancia))
  return placas
}

function senalVisible(distancia, referencia) {
  return distancia > referencia && distancia <= referencia + 32
}

// Separa visualmente a quienes coinciden sin sacarlos de su carril real.
function distribuirCoincidentes(corredores, interpolador, ahora) {
  const poses = new Map()
  for (let carril = 0; carril < 3; carril++) {
    const grupo = corredores.map((corredor, indice) => ({ corredor, indice, actual: interpolador.leer(corredor.id, ahora) }))
      .filter(p => p.actual && Math.round(p.actual.carril) === carril)
      .sort((a, b) => a.actual.distancia - b.actual.distancia || a.indice - b.indice)
    for (let inicio = 0; inicio < grupo.length;) {
      let fin = inicio + 1
      while (fin < grupo.length && grupo[fin].actual.distancia - grupo[fin - 1].actual.distancia < 1) fin++
      const conjunto = grupo.slice(inicio, fin).sort((a, b) => a.indice - b.indice)
      const paso = conjunto.length > 1 ? Math.min(.86, 1.8 / (conjunto.length - 1)) : 0
      const escala = conjunto.length > 1 ? Math.min(1, paso / .82) : 1
      conjunto.forEach(({ corredor }, i) => poses.set(corredor.id, { desplazamiento: (i - (conjunto.length - 1) / 2) * paso, escala }))
      inicio = fin
    }
  }
  return poses
}

function crearCorredor(escena, color) {
  const g = new THREE.Group()
  const cuerpo = colocar(caja3d(escena, .8, .95, .5, color), 0, 1.0, 0, g)
  colocar(new THREE.Mesh(new THREE.SphereGeometry(.34, 8, 6), escena.material('#ffd9b8')), 0, 1.75, 0, g)
  const piernas = [-.2, .2].map(x => colocar(caja3d(escena, .3, .6, .35, '#243049'), x, .3, 0, g))
  colocar(new THREE.Mesh(new THREE.CircleGeometry(.6, 10), escena.material('#000000', { opacidad: .35 })), 0, .03, 0, g).rotation.x = -Math.PI / 2
  const marcador = new THREE.Group()
  marcador.name = 'marcador-corredor-propio'
  for (const [interior, exterior, tono] of [[.40, .49, '#ffffff'], [.49, .58, color]]) {
    const aro = new THREE.Mesh(new THREE.RingGeometry(interior, exterior, 24), escena.material(tono))
    aro.rotation.x = -Math.PI / 2
    marcador.add(aro)
  }
  marcador.position.set(0, .06, 1.8)
  marcador.visible = false
  g.add(marcador)
  g.userData = { cuerpo, piernas, marcador }
  return g
}

// Puerto de Bruma. Todo el decorado se genera en la tele, sin descargar modelos.
// Las instancias comparten primitivas y se agrupan por tramo, no por edificio.
function tallerPuerto(escena) {
  const geo = {
    bloque: new THREE.BoxGeometry(1, 1, 1),
    redondo: new THREE.CylinderGeometry(.5, .5, 1, 12),
    copa: new THREE.IcosahedronGeometry(.5, 0),
    bola: new THREE.SphereGeometry(.5, 8, 6),
    cono: new THREE.CylinderGeometry(.32, .5, 1, 12),
  }
  const mate = escena.material('#ffffff')
  const vivo = new THREE.MeshBasicMaterial()
  const objeto = new THREE.Object3D()
  const tono = new THREE.Color()

  function construir(dibujar, pintura = mate) {
    const grupo = new THREE.Group()
    const piezas = new Map()
    dibujar((tipo, color, x, y, z, ancho, alto, largo, rx = 0, ry = 0, rz = 0) => {
      if (!piezas.has(tipo)) piezas.set(tipo, [])
      objeto.position.set(x, y, z)
      objeto.rotation.set(rx, ry, rz)
      objeto.scale.set(ancho, alto, largo)
      objeto.updateMatrix()
      piezas.get(tipo).push({ matriz: objeto.matrix.clone(), color })
    })
    for (const [tipo, lote] of piezas) {
      const malla = new THREE.InstancedMesh(geo[tipo], pintura, lote.length)
      lote.forEach(({ matriz, color }, i) => {
        malla.setMatrixAt(i, matriz)
        malla.setColorAt(i, tono.set(color))
      })
      grupo.add(malla)
    }
    return grupo
  }

  function liberar() {
    Object.values(geo).forEach(g => g.dispose())
    vivo.dispose()
  }
  return { construir, vivo, liberar }
}

function cieloDelPuerto(aspecto) {
  const cielo = document.createElement('canvas')
  cielo.width = 1024
  cielo.height = 512
  const ctx = cielo.getContext('2d')
  const gradiente = ctx.createLinearGradient(0, 0, 0, 154)
  gradiente.addColorStop(0, '#288bcf')
  gradiente.addColorStop(.67, '#93e4fb')
  gradiente.addColorStop(1, '#fff3d4')
  ctx.fillStyle = gradiente
  ctx.fillRect(0, 0, 1024, 512)
  ctx.fillStyle = '#fff8d8'
  ctx.beginPath()
  ctx.ellipse(555, 49, 39/aspecto, 19.5, 0, 0, 2 * Math.PI)
  ctx.fill()
  for (const [x, y, r] of [[144, 60, 28], [432, 70, 13], [800, 89, 15], [941, 38, 17]]) {
    ctx.fillStyle = '#ffffffce'
    for (const [dx, dy, s] of [[-1, 0, .68], [0, -.25, 1], [.94, -.05, .72], [1.65, .25, .48]]) {
      ctx.beginPath()
      ctx.ellipse(x + dx*r, y + dy*r, r*s*1.35, r*s*.72, 0, 0, Math.PI*2)
      ctx.fill()
    }
  }
  for (const [nivel, color] of [[0, '#84bcd1'], [1, '#609db3'], [2, '#4b9892']]) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, 512)
    for (let x = 0; x <= 1024; x += 16) {
      const y = 110 + nivel * 18 + 13*Math.sin(x/55 + nivel*2) + 10*Math.cos(x/31 + nivel)
      ctx.lineTo(x, y)
    }
    ctx.lineTo(1024, 512)
    ctx.fill()
  }
  const textura = new THREE.CanvasTexture(cielo)
  textura.colorSpace = THREE.SRGBColorSpace
  return textura
}

function tramoPuerto(taller, sector, detalle) {
  const fachadas = ['#ea805d', '#f0bc58', '#73cac9', '#ec967a', '#e7dcad', '#64b2d8']
  const azul = '#183757'
  const blanco = '#fff5d5'
  return taller.construir(p => {
    const bloque = (...args) => p('bloque', ...args)
    // Muelle de piedra, juntas de los tres carriles y defensas del paseo.
    bloque('#354967', 0, -.32, -12, 8.6, .62, 24)
    bloque('#188ca4', 36, -.78, -12, 64, .1, 24)
    bloque('#e4bb8c', -9, -.16, -12, 9.5, .3, 24)
    for (let j = 0; j < 6; j++) {
      const z = -j*4 - 2
      if (j % 2 === 0) bloque('#3b5271', 0, -.012, z, 7.8, .03, 4)
      for (const lado of [-1, 1]) {
        bloque(blanco, lado*1.3, .017, z, .093, .018, 2.4)
        bloque(j % 2 ? '#f65c47' : blanco, lado*4.02, .04, z, .27, .14, 4)
        bloque(azul, lado*4.36, .34, z, .17, .9, .18)
        bloque('#ffc34f', lado*4.36, .84, z, .21, .15, .22)
      }
      bloque('#72dfd4', 6.7 + (j*7+sector)%13, -.71, z, 2 + j%3, .04, .2)
    }
    for (const lado of [-1, 1]) bloque('#57b7bf', lado*4.36, .61, -12, .09, .11, 24)

    // Casas marineras con tejado de teja, balcones y toldos a rayas.
    for (let i = 0; i < 4; i++) {
      const z = -i*6-3
      const k = (sector*2 + i*5) % 6
      const h = [5.1, 7, 4.4, 6, 8, 5.7][k]
      bloque(fachadas[k], -10, h/2, z, 6, h, 5.85)
      bloque(blanco, -6.94, .42, z, .15, .8, 5.85)
      for (const lado of [-1, 1]) {
        bloque('#ba4c3b', -10, h+.47, z+lado*1.49, 6.7, .27, 3.42, lado*.36)
        bloque(azul, -6.94, h-1.42, z+lado*1.26, .2, 1.65, 1.35)
        bloque('#85cadd', -6.8, h-1.22, z+lado*1.26, .11, .94, 1.11)
      }
      bloque(blanco, -6.63, h-2.1, z, .84, .19, 4.98)
      bloque(azul, -6.92, 1.11, z, .22, 2.2, 3.6)
      if (detalle) {
        for (let j = -2; j <= 2; j++) bloque(j%2 ? '#dd4044' : blanco, -6.38, 2.33, z+j*.91, 1.6, .21, .92, 0, 0, -.23)
        bloque(blanco, -10.8, h+1, z+1.6, .64, 1.95, .7)
      }
    }
    for (const z of [-4, -15]) {
      bloque('#784444', -5.68, 1.4, z, .28, 2.8, .28)
      p('copa', '#208674', -5.68, 3.28, z, 2.48, 3.6, 2.6)
      p('copa', '#91cf52', -5.6, 4.18, z, 2.1, 2.5, 2.1)
    }
    if (sector === 2) {
      // Faro con fanal acristalado y balcón, sobre el rompeolas.
      p('copa', '#475d74', 10, -.45, -11, 10, 3.4, 12)
      for (let i = 0; i < 5; i++) {
        const d = 3.8 - i*.33
        p('redondo', i%2 ? '#df3543' : blanco, 10, 1.22+i*1.48, -11, d, 1.49, d)
      }
      p('redondo', azul, 10, 8, -11, 3.6, .38, 3.6)
      p('redondo', '#ffdb69', 10, 8.94, -11, 1.95, 1.52, 1.95)
      p('cono', '#ca3243', 10, 10, -11, 3, .77, 3)
      bloque(azul, 10, 10.77, -11, .16, 1.1, .16)
    } else {
      const x = sector === 1 ? 12 : 17
      bloque('#eb5646', x, -.28, -10, 5, .86, 2.5)
      bloque(blanco, x, .18, -10, 5.1, .2, 2.6)
      bloque(azul, x, 3.25, -10, .12, 6.3, .12)
      for (let i = 0; i < 7; i++) bloque(blanco, x+.24+i*.16, 5.45-i*.72, -10, .36+i*.32, .75, .1)
    }
    // Farolas dobles dan escala humana sin invadir el gálibo de los carriles.
    bloque(azul, 4.82, 2.19, -20, .14, 4.5, .14)
    bloque(azul, 4.57, 4.41, -20, .7, .15, .21)
    bloque('#ffedb5', 4.31, 4.18, -20, .36, .45, .36)
  })
}


// El pictograma forma parte de la pieza. No se basa en el color para explicar la acción.
function piezaPuerto(taller, tipo) {
  const oscuro = '#14253e'
  const blanco = '#fffbed'
  const rojo = '#f44242'
  const oro = '#ffb91e'
  const g = taller.construir(p => {
    const b = (...args) => p('bloque', ...args)
    if (tipo === 'moneda') {
      // Disco frontal con canto, bisel y rombo.
      const disco = (r, z, color) => p('redondo', color, 0, 0, z, r, .12, r, Math.PI/2)
      disco(2.08, 0, '#8a4306')
      disco(1.95, .08, '#fff3a1')
      disco(1.68, .15, '#ffb009')
      b('#884114', 0, 0, .23, .72, .72, .04, 0, 0, Math.PI/4)
      b('#fff6ba', 0, .04, .26, .49, .49, .04, 0, 0, Math.PI/4)
      return
    }
    for (const x of [-.87, .87]) b(oscuro, x, .18, 0, .28, .36, .65)
    if (tipo === 'valla') {
      b('#ff8038', 0, .57, 0, 2.26, .79, .37)
      for (let j = -2; j <= 2; j++) b(blanco, j*.43, .58, .2, .22, .82, .06, 0, 0, -.38)
      b(oscuro, 0, 1.18, .19, 1.36, .99, .15)
      for (const lado of [-1, 1]) b('#8affa6', lado*.225, 1.22, .29, .22, .79, .06, 0, 0, lado*.87)
      return
    }
    if (tipo === 'tren') {
      // El morro coincide con el plano de colisión, el vagón se extiende hacia el fondo.
      b('#1467ad', 0, 1.48, -2.72, 2.34, 2.58, 5.42)
      b('#f9c84e', 0, 2.84, -2.71, 2.41, .26, 5.61)
      b(oscuro, 0, 2, 0, 2.05, 1, .14)
      for (const x of [-.48,.48]) b('#54bfe8', x, 2.05, .09, .83, .67, .06)
      for (const x of [-1.17,1.17]) {
        for (const z of [-1,-2.62,-4.24]) b(oscuro, x, 2.02, z, .1, .8, 1.21)
        p('redondo', blanco, x*.69, .98, .16, .37, .1, .37, Math.PI/2)
      }
      b(oro, 0, .45, .05, 2.45, .3, .25)
    } else if (tipo === 'tunel') {
      b(oscuro, 0, 1.14, -.96, 2.43, 2.3, 1.9)
      b('#577795', 0, 2.47, -.96, 2.48, .42, 2)
      for (const x of [-1,1]) {
        b('#96b7bf', x, 1.18, .02, .38, 2.36, .17)
        b(oro, x, 1.84, .13, .22, .46, .06)
      }
      for (let j = -1; j <= 1; j++) b('#060e21', j*.52, 1, .02, .13, 2, .12)
    } else {
      b(rojo, 0, 1.02, 0, 2.23, 1.72, .6)
      for (const y of [.39,1.65]) b(blanco, 0, y, .31, 2.27, .23, .09)
      for (const x of [-1,1]) b(oro, x, 2, .04, .25, .31, .23)
    }
    b(oscuro, 0, 1.1, .41, 1.26, 1.26, .1)
    for (const giro of [-Math.PI/4,Math.PI/4]) b(blanco, 0, 1.1, .52, .23, 1.27, .06, 0, 0, giro)
  }, taller.vivo)
  g.name = tipo
  return g
}

// Pequeños mensajeros del puerto. Casco y cazadora comparten el color de la plaza;
// orejas, cresta y antenas cambian también la silueta vista desde atrás.
function mensajero(taller, color, plaza) {
  const marino = '#162341'
  const blanco = '#fff5db'
  const g = new THREE.Group()
  const cuerpo = taller.construir(p => {
    p('bola', color, 0, 1.08, 0, .96, 1.02, .74)
    p('bola', marino, 0, .74, 0, .82, .48, .68)
    p('bola', blanco, 0, 1.44, 0, .95, .22, .79)
    p('bola', marino, 0, 1.8, 0, 1.29, 1.09, 1.17)
    p('bola', color, 0, 1.91, .04, 1.32, 1.08, 1.17)
    p('bloque', marino, 0, 1.82, .584, .84, .25, .063)
    p('bloque', blanco, 0, 1.82, .628, .46, .115, .055)
    p('bloque', marino, 0, 1.06, .37, .66, .64, .22)
    p('bloque', color, 0, 1.06, .49, .55, .52, .09)
    for (const lado of [-1,1]) {
      p('bloque', blanco, lado*.094, 1.05, .55, .1, .31, .04, 0, 0, lado*.85)
      p('bola', blanco, lado*.62, 1.79, 0, .23, .39, .33)
      if (plaza === 0 || plaza === 3) {
        const altura = plaza === 0 ? .43 : .75
        p('copa', color, lado*.41, 2.35, 0, .43, altura, .42, 0, 0, -lado*.3)
        p('copa', blanco, lado*.42, 2.38, .126, .22, altura*.6, .18)
      } else if (plaza === 1) {
        p('bola', color, lado*.49, 2.29, 0, .49, .49, .4)
      } else if (plaza === 4) {
        p('bloque', marino, lado*.37, 2.48, 0, .065, .57, .065, 0, 0, -lado*.4)
        p('bola', '#ffed7d', lado*.47, 2.71, 0, .28, .28, .28)
      }
    }
    if (plaza === 2) p('copa', color, 0, 2.43, 0, .41, .72, 1.13)
  })
  g.add(cuerpo)
  const miembros = []
  for (const lado of [-1, 1]) {
    const brazo = taller.construir(p => {
      p('bola', color, 0, -.18, 0, .36, .61, .38)
      p('bola', blanco, 0, -.44, -.09, .33, .29, .38)
    })
    brazo.position.set(lado*.52, 1.31, 0)
    const pierna = taller.construir(p => {
      p('bola', marino, 0, -.21, 0, .35, .63, .37)
      p('bloque', color, 0, -.47, -.06, .37, .22, .58)
      p('bloque', blanco, 0, -.61, -.06, .39, .1, .62)
    })
    pierna.position.set(lado*.23, .7, 0)
    g.add(brazo, pierna)
    miembros.push({ brazo, pierna, lado })
  }
  g.userData = { cuerpo, miembros }
  return g
}

function animarMensajero(g, paso, salto, giro, golpe) {
  const { cuerpo, miembros } = g.userData
  cuerpo.position.y = .09*Math.abs(paso)
  cuerpo.rotation.z = paso*.065 + golpe
  g.rotation.y = -giro*.23
  for (const { brazo, pierna, lado } of miembros) {
    brazo.rotation.x = lado*paso*.95
    brazo.rotation.z = lado*(.28+salto*1.72)
    brazo.position.y = 1.31 + cuerpo.position.y
    pierna.rotation.x = -lado*paso + salto*(lado*.53+.25)
  }
}

function soltarInstancias(grupo) {
  grupo.traverse(pieza => { if (pieza.isInstancedMesh) pieza.dispose() })
}

function crearVistaPuerto(escena, calidad) {
  const taller = tallerPuerto(escena)
  let cielo, proporcion
  escena.scene.fog = new THREE.Fog('#b9e8ef', 30, 94)
  const tramos = Array.from({length: 4}, (_, i) => tramoPuerto(taller, i, calidad !== 'baja'))
  const objetos = new Map()
  const sombra = taller.construir(p => {
    p('redondo', '#20263e', 0, .057, 0, 1.63, .024, 1.04)
    for (const lado of [-1,1]) {
      p('bloque', '#ffed90', lado*.26, .07, 1.01, .64, .022, .26, 0, lado*.47)
    }
  }, taller.vivo)
  // Cerca del corredor se eleva una señal fija para que su casco no oculte el riesgo.
  const peligro = taller.construir(p => {
    p('bloque', '#18213b', 0, 0, 0, 1.24, 1.24, .12)
    for (const lado of [-1, 1]) p('bloque', '#fff9dc', 0, 0, .1, .2, 1.24, .06, 0, 0, lado*Math.PI/4)
  }, taller.vivo)
  const meta = taller.construir(p => {
    for (let i=0; i<12; i++) for (let j=0; j<2; j++) {
      p('bloque', (i+j)%2 ? '#0c2348' : '#fffcec', (i-5.5)*.65,.04,j*.65,.65,.05,.65)
    }
    for (const x of [-4,4]) p('bloque','#ffffff',x,2.4,0,.24,4.8,.24)
    p('bloque','#f6435f',0,4.9,0,8.48,.67,.41)
  })
  escena.scene.add(...tramos, sombra, meta, peligro)
  function obtener(tipo, indice) {
    if (!objetos.has(tipo)) objetos.set(tipo, [])
    const grupo = objetos.get(tipo)
    if (!grupo[indice]) {
      grupo[indice] = piezaPuerto(taller, tipo)
      escena.scene.add(grupo[indice])
    }
    return grupo[indice]
  }

  return {
    corredor: (color, plaza) => mensajero(taller, color, plaza),
    preparar(estado, id, actual, figuras, tiempo, quieto, aspecto) {
      // La imagen de cielo es común a regiones del mismo formato, el sol permanece circular.
      if (!cielo || Math.abs(proporcion - aspecto) > .05) {
        cielo?.dispose()
        proporcion = aspecto
        cielo = cieloDelPuerto(aspecto)
        escena.scene.background = cielo
      }
      // La cámara personal nunca queda detrás de un rival coincidente o de un tren pasado.
      for (const [otro, g] of figuras) g.visible = otro === id
      const d = actual.distancia
      sombra.position.set(figuras.get(id).position.x, 0, -d)
      meta.position.z = -estado.pista.meta
      meta.visible = estado.modo === 'meta' && estado.pista.meta - d < 72
      const numero = Math.floor((d-5) / 24)
      for (let i = 0; i < tramos.length; i++) {
        const tramo = numero + i
        tramos[(tramo + tramos.length) % tramos.length].position.z = -24*tramo
      }
      for (const lista of objetos.values()) for (const m of lista) m.visible = false
      peligro.visible = false
      const usados = new Map()
      for (const lote of [estado.pista.obstaculos, estado.pista.monedas]) {
        for (const o of lote) {
          const delta = o.distancia - d
          if (delta <= 0 || delta > 68) continue
          const tipo = o.tipo ?? 'moneda'
          const i = usados.get(tipo) ?? 0
          usados.set(tipo, i + 1)
          const objeto = obtener(tipo, i)
          objeto.visible = true
          const cercano = Math.abs(actual.carril - o.carril) < .57 && delta < 9
          const altura = figuras.get(id).position.y
          if (cercano && tipo !== 'moneda' && tipo !== 'valla') {
            peligro.visible = true
            peligro.position.set(carrilX(o.carril), 3.38 + altura, -o.distancia)
          }
          const recoger = cercano ? (1 - delta / 9) * (2.38 + altura) : 0
          const y = tipo === 'moneda' ? 1.35 + recoger + (quieto ? 0 : .14*Math.sin(tiempo*4+o.distancia)) : 0
          objeto.position.set(carrilX(o.carril), y, -o.distancia)
        }
      }
    },
    liberar() {
      cielo?.dispose()
      taller.liberar()
      soltarInstancias(escena.scene)
    },
  }
}

// Convierte coordenadas transformadas de pantalla a píxeles lógicos del renderer.
function calcularRegion(lienzo, ancho, alto, rect) {
  if (!lienzo.width || !lienzo.height || !ancho || !alto || !rect.width || !rect.height) return null
  const sx = ancho / lienzo.width
  const sy = alto / lienzo.height
  const izquierda = (rect.left - lienzo.left) * sx
  const arriba = (rect.top - lienzo.top) * sy
  const w = rect.width * sx
  const h = rect.height * sy
  const x0 = Math.max(0, izquierda)
  const y0 = Math.max(0, arriba)
  const x1 = Math.min(ancho, izquierda + w)
  const y1 = Math.min(alto, arriba + h)
  if (x1 <= x0 || y1 <= y0) return null
  return { vista: [izquierda, alto - arriba - h, w, h], recorte: [x0, alto - y1, x1 - x0, y1 - y0], aspecto: rect.width / rect.height }
}

// La escena es única; cada región sigue al corredor que le corresponde.
function crearMundo(contenedor, calidad, alPerder, movil = false) {
  const escena = crearEscena(contenedor, calidad, { fov: 62, fondo: '#243a5c', alPerder })
  escena.scene.fog = new THREE.Fog('#243a5c', 60, 150)
  const renderer = escena.renderer
  const puerto = movil ? null : crearVistaPuerto(escena, calidad)
  const movimiento = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  if (movil) renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, .75))
  renderer.info.autoReset = false
  renderer.autoClear = false
  const renderizar = renderer.render.bind(renderer)
  const interpolador = new Interpolador()
  const corredores = new Map()
  const camaras = new Map()
  const saltos = new Map()
  const choques = new Map()
  let grupoPista
  let clavePista
  let estado
  let monedas = []
  let obstaculos = []
  let senales = []
  let vistas = []
  let ultimoRender = 0
  let ultimoPaso = 0
  let ahoraActual = 0
  let dtActual = .016
  const tamanoLogico = new THREE.Vector2()
  const rayo = new THREE.Raycaster()
  const punto = new THREE.Vector3()
  const direccion = new THREE.Vector3()
  let desdeFps = 0
  let contador = 0

  function construirPista(pista) {
    if (grupoPista) quitarGrupo(escena, grupoPista)
    grupoPista = crearPistaCarriles(escena, { meta: pista.meta })
    // Una baranda baja y postes instanciados aportan profundidad sin ocupar carriles.
    const largo = pista.meta + 70
    const centroZ = -pista.meta / 2 + 10
    for (const lado of [-1, 1]) {
      const barra = colocar(caja3d(escena, .1, .12, largo, '#c7d9de'), lado * 4.25, .75, centroZ, grupoPista)
      barra.name = 'baranda-huida'
    }
    const cantidad = Math.ceil(largo / 12)
    const postes = new THREE.InstancedMesh(new THREE.BoxGeometry(.14, .8, .14), escena.material('#8499a4'), cantidad * 2)
    postes.name = 'postes-huida'
    const matriz = new THREE.Object3D()
    for (let i = 0; i < cantidad; i++) for (const [j, lado] of [-1, 1].entries()) {
      matriz.position.set(lado * 4.25, .38, centroZ - largo / 2 + (i + .5) * 12)
      matriz.updateMatrix()
      postes.setMatrixAt(i * 2 + j, matriz.matrix)
    }
    postes.instanceMatrix.needsUpdate = true
    grupoPista.add(postes)
    escena.scene.add(grupoPista)
    senales = crearSenales(escena, pista)
    for (const senal of senales) grupoPista.add(senal)
    obstaculos = pista.obstaculos.map(o => ({
      distancia: o.distancia,
      figura: colocar(crearObstaculo(escena, o.tipo), carrilX(o.carril), 0, -o.distancia, grupoPista),
    }))
    monedas = pista.monedas.map(m => {
      const pieza = colocar(crearMoneda(escena), carrilX(m.carril), 1.1, -m.distancia, grupoPista)
      pieza.userData.distancia = m.distancia
      return pieza
    })
  }

  function camaraDe(id, aspecto) {
    const actual = interpolador.leer(id, ahoraActual)
    const figura = corredores.get(id)
    if (!actual || !figura) return null
    let entrada = camaras.get(id)
    if (!entrada) {
      entrada = { camara: new THREE.PerspectiveCamera(62, 1, .1, 1800), mira: new THREE.Vector3(), lista: false }
      camaras.set(id, entrada)
    }
    // Mantiene al corredor reconocible sin recortar los carriles laterales.
    const eje = movil ? THREE.MathUtils.clamp(figura.position.x * .5, -.35, .35) : figura.position.x * .57
    const ojo = { x: eje, y: movil ? 4.4 : 4.05, z: -actual.distancia + (movil ? 8 : 6.35) }
    const mira = { x: eje, y: 0, z: -actual.distancia - (movil ? 7 : 9.2) }
    const reducida = movimiento?.matches
    const camara = entrada.camara
    if (!entrada.lista || reducida) {
      camara.position.set(ojo.x, ojo.y, ojo.z)
      entrada.mira.set(mira.x, mira.y, mira.z)
    } else {
      // La cámara usa la misma distancia interpolada que la figura, incluso al volver de segundo plano.
      camara.position.set(suavizar(camara.position.x, ojo.x, dtActual, 5), ojo.y, ojo.z)
      entrada.mira.set(suavizar(entrada.mira.x, mira.x, dtActual, 5), mira.y, mira.z)
    }
    entrada.lista = true
    camara.aspect = aspecto
    camara.updateProjectionMatrix()
    camara.lookAt(entrada.mira)
    camara.updateMatrixWorld()
    return camara
  }

  function actualizarIndicador(vista, camara, figura, actual) {
    const marca = vista.indicador
    marca.hidden = true
    if (!figura || estado.fase !== 'corriendo') return
    figura.updateWorldMatrix(true, false)
    punto.set(0, 1, 0).applyMatrix4(figura.matrixWorld)
    direccion.subVectors(punto, camara.position)
    const distancia = direccion.length()
    rayo.set(camara.position, direccion.normalize())
    rayo.far = Math.max(0, distancia - .01)
    const cubierto = obstaculos.some(o => {
      if (o.distancia < actual.distancia - 9 || o.distancia > actual.distancia + 2) return false
      o.figura.updateWorldMatrix(true, true)
      return rayo.intersectObject(o.figura, true).length > 0
    })
    if (!cubierto) return
    punto.project(camara)
    if (punto.z < -1 || punto.z > 1 || punto.x < -1 || punto.x > 1) return
    marca.style.left = `${Math.max(3, Math.min(97, (punto.x + 1) * 50))}%`
    marca.hidden = false
  }

  renderer.render = mundo => {
    if (!estado || globalThis.document?.hidden || ahoraActual - ultimoRender < (movil ? 66 : 33)) return
    ultimoRender = ahoraActual
    const total = escena.canvas.getBoundingClientRect()
    renderer.getSize(tamanoLogico)
    if (!total.width || !total.height || !tamanoLogico.x || !tamanoLogico.y) return
    renderer.info.reset()
    renderer.setScissorTest(false)
    renderer.setViewport(0, 0, tamanoLogico.x, tamanoLogico.y)
    renderer.clear(true, true, true)
    renderer.setScissorTest(true)
    const dibujados = []
    for (const vista of vistas) {
      const rect = vista.elemento.getBoundingClientRect()
      const region = calcularRegion(total, tamanoLogico.x, tamanoLogico.y, rect)
      if (!region) continue
      const actual = interpolador.leer(vista.id, ahoraActual)
      const camara = camaraDe(vista.id, region.aspecto)
      if (!camara || !actual) continue
      if (puerto) {
        puerto.preparar(estado, vista.id, actual, corredores, ahoraActual/1000, movimiento?.matches, region.aspecto)
      } else {
        for (const [id, figura] of corredores) figura.userData.marcador.visible = id === vista.id
        actualizarIndicador(vista, camara, corredores.get(vista.id), actual)
        // Cada cámara ve las señales próximas a su corredor, no las del líder o rezagado.
        for (const m of monedas) m.visible = m.userData.distancia > actual.distancia - 2
        for (const senal of senales) senal.visible = estado.fase === 'corriendo' && senalVisible(senal.userData.distancia, actual.distancia)
      }
      renderer.setViewport(...region.vista)
      renderer.setScissor(...region.recorte)
      renderer.clear(true, true, true)
      renderizar(mundo, camara)
      dibujados.push(vista.id)
    }
    renderer.setScissorTest(false)
    escena.canvas.dataset.contextos = '1'
    escena.canvas.dataset.vistas = String(dibujados.length)
    escena.canvas.dataset.jugadores = JSON.stringify(dibujados)
    escena.canvas.dataset.llamadas = String(renderer.info.render.calls)
    contador++
    if (!desdeFps) desdeFps = ahoraActual
    if (ahoraActual - desdeFps >= 1000) {
      escena.canvas.dataset.fpsCarriles = String(Math.round(contador * 1000 / (ahoraActual - desdeFps)))
      desdeFps = ahoraActual
      contador = 0
    }
  }

  escena.alCuadro((dt, ahora) => {
    if (globalThis.document?.hidden || ahora - ultimoPaso < (movil ? 66 : 33)) return
    dtActual = ultimoPaso ? Math.min(.1, (ahora - ultimoPaso) / 1000) : dt
    ultimoPaso = ahora
    ahoraActual = ahora
    if (!estado) return
    const tiempo = ahora / 1000
    const poses = movil ? distribuirCoincidentes(estado.corredores, interpolador, ahora) : null
    for (const c of estado.corredores) {
      const actual = interpolador.leer(c.id, ahora)
      const malla = corredores.get(c.id)
      if (!actual || !malla) continue
      const pose = poses?.get(c.id) ?? { desplazamiento: 0, escala: 1 }
      const x = carrilX(actual.carril) + pose.desplazamiento
      malla.scale.setScalar(pose.escala)
      let y = 0
      const inicio = saltos.get(c.id)
      if (inicio !== undefined) {
        const t = (tiempo - inicio) / DURACION_SALTO
        if (t >= 1) saltos.delete(c.id)
        else y = movimiento?.matches ? 1.2 : Math.sin(Math.PI * t) * 1.4
      }
      malla.position.set(x, y, -actual.distancia)
      const parado = c.llegada !== null && c.llegada !== undefined
      const paso = parado || movimiento?.matches ? 0 : Math.sin(tiempo * 14)
      if (puerto) {
        const golpe = !movimiento?.matches && tiempo - (choques.get(c.id) ?? -9) < .5
        animarMensajero(malla, paso * (1 - y/1.4), y/1.4, c.carril-actual.carril,
          golpe ? Math.sin(tiempo*29)*.25 : 0)
        continue
      }
      malla.userData.piernas[0].rotation.x = paso * .8
      malla.userData.piernas[1].rotation.x = -paso * .8
      const golpe = tiempo - (choques.get(c.id) ?? -9)
      malla.userData.cuerpo.rotation.z = golpe < .5 ? Math.sin(golpe * 40) * .3 : 0
    }
  })

  function actualizar(nuevo) {
    if (!nuevo?.pista || !Array.isArray(nuevo.corredores)) return
    const ahora = performance.now()
    const tiempo = ahora / 1000
    const clave = JSON.stringify([nuevo.pista.meta, nuevo.pista.obstaculos, nuevo.pista.monedas])
    if (clave !== clavePista) {
      clavePista = clave
      if (movil) construirPista(nuevo.pista)
      camaras.clear()
      interpolador.entradas.clear()
    }
    const ids = new Set(nuevo.corredores.map(c => c.id))
    for (const [id, malla] of corredores) {
      if (ids.has(id)) continue
      if (puerto) {
        soltarInstancias(malla)
        escena.scene.remove(malla)
      } else quitarGrupo(escena, malla)
      corredores.delete(id)
      camaras.delete(id)
    }
    for (const c of nuevo.corredores) {
      if (!corredores.has(c.id)) {
        const malla = puerto ? puerto.corredor(c.color || '#ffffff', c.plaza) : crearCorredor(escena, c.color || '#ffffff')
        malla.userData.jugadorId = c.id
        corredores.set(c.id, malla)
        escena.scene.add(malla)
      }
      const previo = estado?.corredores.find(p => p.id === c.id)
      if (c.saltando && !previo?.saltando) saltos.set(c.id, tiempo)
      if (previo && c.choques > previo.choques) choques.set(c.id, tiempo)
      interpolador.fijar(c.id, { distancia: c.distancia, carril: c.carril }, ahora)
    }
    interpolador.conservar(ids)
    estado = nuevo
  }

  return {
    actualizar,
    vistas(nuevas) {
      vistas = nuevas.map(vista => {
        const indicador = document.createElement('span')
        indicador.className = 'carriles-indicador-oculto'
        indicador.ariaHidden = 'true'
        indicador.hidden = true
        vista.elemento.append(indicador)
        return { ...vista, indicador }
      })
    },
    desmontar() {
      renderer.render = renderizar
      if (puerto) puerto.liberar()
      else soltarInstancias(escena.scene)
      escena.liberar()
    },
  }
}

function ordenarPlazas(corredores) {
  return corredores.filter(c => !c.cpu).sort((a, b) => a.plaza - b.plaza)
}

function ordenarMarcador(estado) {
  return [...estado.corredores].sort((a, b) => estado.modo === 'monedas'
    ? b.monedas - a.monedas || b.distancia - a.distancia
    : (a.llegada ?? Infinity) - (b.llegada ?? Infinity) || b.distancia - a.distancia || b.monedas - a.monedas)
}

export default function montar3d(contenedor, _api, calidad, alPerder) {
  const raiz = document.createElement('section')
  raiz.className = 'v3d-escena carriles-multivista'
  const cabecera = document.createElement('header')
  cabecera.className = 'carriles-multicabecera'
  const titulo = document.createElement('strong')
  titulo.textContent = 'PUERTO DE BRUMA'
  const objetivo = document.createElement('span')
  cabecera.append(titulo, objetivo)
  const cuadricula = document.createElement('div')
  cuadricula.className = 'carriles-multicuadricula'
  raiz.append(cabecera, cuadricula)
  contenedor.append(raiz)
  const mundo = crearMundo(raiz, calidad, alPerder)
  let clave = ''
  let celdas = []
  let lista
  return {
    actualizar(estado) {
      if (!estado?.pista) return
      const orden = ordenarPlazas(estado.corredores)
      const nuevaClave = orden.map(c => `${c.plaza}:${c.id}`).join('|')
      if (clave !== nuevaClave) {
        clave = nuevaClave
        cuadricula.dataset.cantidad = String(orden.length)
        celdas = orden.map(c => {
          const elemento = document.createElement('div')
          elemento.className = 'carriles-multicelda'
          elemento.dataset.plaza = String(c.plaza)
          elemento.dataset.jugadorId = c.id
          const nombre = document.createElement('strong')
          nombre.className = 'carriles-multinombre'
          const dato = document.createElement('span')
          dato.className = 'carriles-dato'
          const avance = document.createElement('span')
          avance.className = 'carriles-posicion'
          elemento.append(nombre, dato, avance)
          return { id: c.id, elemento, nombre, dato, avance }
        })
        lista = document.createElement('ol')
        lista.className = 'carriles-multiclasificacion'
        const ranking = document.createElement('div')
        ranking.className = 'carriles-multiranking'
        ranking.append(lista)
        cuadricula.replaceChildren(...celdas.map(c => c.elemento), ...([3,5].includes(orden.length) ? [ranking] : []))
        mundo.vistas(celdas)
      }
      const clasificacion = ordenarMarcador(estado)
      for (const celda of celdas) {
        const c = estado.corredores.find(corredor => corredor.id === celda.id)
        celda.elemento.style.setProperty('--tono', c.color || '#fff')
        const posicion = c.plaza + 1
        celda.nombre.textContent = c.nombre || 'Jugador'
        celda.avance.textContent = `Plaza ${posicion}  ·  Carril ${c.carril + 1}  ·  ${Math.round(c.distancia)} m`
        const proximo = estado.pista.obstaculos.find(o => o.carril === c.carril && o.distancia > c.distancia && o.distancia - c.distancia < 19)
        const aviso = proximo && c.llegada === null ? (proximo.tipo === 'valla' ? '↑ Valla' : '⇄ Cambia') : ''
        celda.dato.dataset.alerta = String(Boolean(aviso))
        celda.dato.textContent = aviso || (estado.modo === 'monedas' ? '🪙 ' + c.monedas : Math.round(c.distancia) + ' m')
      }
      if (lista && [3,5].includes(orden.length)) {
        lista.replaceChildren(...clasificacion.map(c => {
          const fila = document.createElement('li')
          const dato = estado.modo === 'monedas' ? `🪙 ${c.monedas}` : `${Math.round(c.distancia)} m`
          const puesto = clasificacion.findIndex(r => r.monedas === c.monedas && r.distancia === c.distancia &&
            (estado.modo === 'monedas' || r.llegada === c.llegada)) + 1
          fila.textContent = `${puesto}.º · ${c.nombre || 'Jugador'} · ${dato}`
          return fila
        }))
      }
      const segundos = Math.ceil(Math.max(0, (estado.duracionMs ?? 0) - estado.transcurrido) / 1000)
      objetivo.textContent = estado.modo === 'monedas' ? `🪙 MÁS MONEDAS · ${segundos} s` : 'Llega primero a la meta'
      mundo.actualizar(estado)
    },
    desmontar() { mundo.desmontar(); raiz.remove() },
  }
}

export function montarMando3d(contenedor, id, alPerder) {
  const superficie = document.createElement('div')
  superficie.className = 'carriles-mando-superficie'
  superficie.dataset.jugadorId = id
  contenedor.append(superficie)
  const mundo = crearMundo(superficie, 'baja', alPerder, true)
  mundo.vistas([{ id, elemento: superficie }])
  return { actualizar: mundo.actualizar, desmontar() { mundo.desmontar(); superficie.remove() } }
}
