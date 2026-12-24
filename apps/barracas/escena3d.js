// Vista 3D de la tele de Barracas (three.js). Solo dibuja: el servidor sigue mandando.
// Un único lienzo WebGL cubre el plato y cada "vista" pinta su escena en el hueco de un
// elemento HTML (scissor), así los rótulos, nombres y tickets siguen siendo HTML encima.
import * as THREE from '/core/cliente/vendor/three/three.module.js'

// Ajustes por calidad. `bombillas` es la fracción de bombillas que se dibujan.
const AJUSTES = {
  alta: { pixeles: 1.5, aa: true, bombillas: 1 },
  media: { pixeles: 1, aa: true, bombillas: .6 },
  baja: { pixeles: .7, aa: false, bombillas: .35 },
}
const NOCHE = '#0b1030'
const COLORES_BOMBILLA = ['#ff6b6b', '#ffd166', '#6bf0a8', '#6bc7ff', '#d28bff'].map(c => new THREE.Color(c))
const COLORES_JUGADOR = ['#fa826a', '#8dd8f5', '#ffcf70', '#a8eab9', '#d2adff']
const COLOR_CASETA = { globos: '#fa826a', diana: '#8dd8f5', camellos: '#ffcf70', tombola: '#ff9ad5' }
const PIXELES_POR_UNIDAD = 100
const ELEVACION = 32 * Math.PI / 180

const lambert = color => new THREE.MeshLambertMaterial({ color })
const basico = color => new THREE.MeshBasicMaterial({ color })

function caja(w, h, d, material, x = 0, y = 0, z = 0) {
  const pieza = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  pieza.position.set(x, y, z)
  return pieza
}

// Una misma escena comparte recursos entre jugadores; cada uno se libera una sola vez.
function liberar(escena) {
  const geometrias = new Set(), materiales = new Set(), texturas = new Set()
  escena.traverse(objeto => {
    if (objeto.geometry) geometrias.add(objeto.geometry)
    const lista = Array.isArray(objeto.material) ? objeto.material : objeto.material ? [objeto.material] : []
    for (const material of lista) {
      materiales.add(material)
      if (material.map) texturas.add(material.map)
    }
    objeto.dispose?.()
  })
  for (const textura of texturas) textura.dispose()
  for (const material of materiales) material.dispose()
  for (const geometria of geometrias) geometria.dispose()
}

// Hilera de bombillas de colores que parpadean suave (una sola malla instanciada).
function bombillas(puntos, fraccion) {
  const usadas = puntos.filter((_, i) => i % Math.round(1 / fraccion) === 0 || fraccion >= 1)
  const malla = new THREE.InstancedMesh(new THREE.SphereGeometry(.065, 6, 4), basico('#ffffff'), usadas.length)
  const matriz = new THREE.Matrix4()
  const color = new THREE.Color()
  usadas.forEach((p, i) => {
    malla.setMatrixAt(i, matriz.makeTranslation(p.x, p.y, p.z))
    malla.setColorAt(i, color.copy(COLORES_BOMBILLA[i % 5]))
  })
  return {
    malla,
    tick(t) {
      for (let i = 0; i < usadas.length; i++) {
        const brillo = .45 + .55 * (.5 + .5 * Math.sin(t * 1.8 + i * 1.7))
        malla.setColorAt(i, color.copy(COLORES_BOMBILLA[i % 5]).multiplyScalar(brillo))
      }
      malla.instanceColor.needsUpdate = true
    },
  }
}

// Cable con bombillas entre dos puntos, con la panza de una guirnalda.
function guirnalda(a, b, caida, n) {
  const puntos = Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n
    return new THREE.Vector3().lerpVectors(a, b, u).setY(a.y + (b.y - a.y) * u - caida * 4 * u * (1 - u))
  })
  const cable = new THREE.Line(new THREE.BufferGeometry().setFromPoints(puntos), new THREE.LineBasicMaterial({ color: '#2b2440' }))
  return { cable, puntos }
}

function camello(color) {
  const g = new THREE.Group()
  const cuerpo = lambert(color)
  const oscuro = lambert(new THREE.Color(color).multiplyScalar(.6))
  g.add(caja(.75, .34, .32, cuerpo, 0, .62, 0), caja(.26, .2, .26, cuerpo, -.05, .88, 0),
    caja(.13, .42, .16, cuerpo, .42, .85, 0), caja(.3, .15, .17, cuerpo, .58, 1.06, 0),
    caja(.06, .22, .06, oscuro, -.4, .6, 0))
  const piernas = [[.27, .11], [.27, -.11], [-.27, .11], [-.27, -.11]].map(([x, z]) => {
    const pivote = new THREE.Group()
    pivote.position.set(x, .46, z)
    pivote.add(caja(.09, .46, .09, oscuro, 0, -.23, 0))
    g.add(pivote)
    return pivote
  })
  return { grupo: g, piernas }
}

// Número en un lienzo pequeño, para pegarlo en globos y sectores.
function textura(texto, color) {
  const lienzo = document.createElement('canvas')
  lienzo.width = lienzo.height = 128
  const c = lienzo.getContext('2d')
  c.fillStyle = color
  c.font = '900 102px sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(texto, 64, 68, 87)
  const mapa = new THREE.CanvasTexture(lienzo)
  mapa.colorSpace = THREE.SRGBColorSpace
  return mapa
}

function numero(cache, texto, color, lado) {
  const clave = texto + color
  if (!cache.has(clave)) cache.set(clave, new THREE.MeshBasicMaterial({ map: textura(texto, color), transparent: true }))
  if (!cache.has('plano')) cache.set('plano', new THREE.PlaneGeometry(lado, lado))
  return new THREE.Mesh(cache.get('plano'), cache.get(clave))
}

// Reparto decorativo fijo (nada de azar: no afecta al juego y las pruebas lo prohíben).
const repartir = n => (Math.sin(n * 12.9898) * 43758.5453) % 1 * .5 + .5

function suavizar(dt, velocidad = 3) { return 1 - Math.exp(-dt * velocidad) }

// Una geometría por lote estático. El movimiento de la carrera sigue fuera del lote.
function loteFeria(padre, geometria, piezas, luz = false, materialCompartido = null) {
  const material = materialCompartido ?? (luz ? basico('#ffffff') : lambert('#ffffff'))
  const conjunto = new THREE.InstancedMesh(geometria, material, piezas.length)
  const forma = new THREE.Object3D()
  const color = new THREE.Color()
  piezas.forEach(([tono,x,y,z,w,h,d,giro = 0], i) => {
    forma.position.set(x,y,z)
    forma.scale.set(w,h,d)
    forma.rotation.z = giro
    forma.updateMatrix()
    conjunto.setMatrixAt(i, forma.matrix)
    conjunto.setColorAt(i, color.set(tono))
  })
  padre.add(conjunto)
  return conjunto
}

const MARFIL = '#fff1c7'
const CEREZA = '#e1484e'
const TINTA = '#182343'
const DORADO = '#ffcb52'

// Una caja bajo cada premio, en el mismo orden horizontal que las tarjetas HTML.
function escaparate(motor, estado, el) {
  const escena = new THREE.Scene()
  escena.background = new THREE.Color('#212045')
  escena.add(new THREE.HemisphereLight('#fff8e4', '#95699f', 2.15))
  const sol = new THREE.DirectionalLight('#fff6de', 2.1)
  sol.position.set(-5, 6, 4)
  escena.add(sol)
  const n = estado.premios.length
  const ancho = Math.max(1,n)*2.5
  const camara = new THREE.OrthographicCamera(-ancho/2, ancho/2, 1.16, -1.16, .1, 100)
  camara.position.set(0, 3.3, 10)
  camara.lookAt(0, 1, 0)
  const baldas = [[TINTA,0,.1,0,ancho,.2,2],[DORADO,0,.12,1,ancho,.05,.05]]
  const luces = []
  const lazos = []
  const cubo = new THREE.BoxGeometry()
  const premios = estado.premios.map((_, i) => {
    const x = (i - (n-1)/2)*2.5
    const fondo = i%2 ? '#0d5962' : '#53316a'
    // Proscenio de terciopelo y tarima de latón, una por cada premio real.
    for (const lado of [-1,1]) {
      for (let j=0; j<3; j++) {
        const color = ['#7c1745','#c92652','#f45464'][j]
        baldas.push([color,x+lado*(1.16-j*.073),1.25,-.67+j*.06,.155,2.1,.14,lado*(.06+j*.076)])
      }
      baldas.push([DORADO,x+lado*1.08,.82,-.38,.29,.085,.1,lado*.24])
      luces.push([MARFIL,x+lado*.86,1.18,-.24,.043,.12,.04],[MARFIL,x+lado*.86,1.18,-.24,.11,.041,.04])
    }
    for (let j=-3;j<=3;j++) {
      baldas.push([j%2 ? CEREZA : MARFIL,x+j*.35,2.02+.032*j*j,-.4,.36,.33,.13,j*.13])
    }
    baldas.push([TINTA,x,.18,.04,2,.15,1.44],[DORADO,x,.25,.04,1.95,.055,1.4])
    baldas.push([fondo,x,1,-1,2.44,2.5,.1],[DORADO,x-1.23,1,-.9,.05,2.6,.1])
    const grupo = new THREE.Group()
    const tono = ['#ff4e62','#32bec7','#ffab33','#be6ef9','#45bd71','#ff729f'][i%6]
    const formas = [[tono,0,0,0,1.22,.84,1.04],[tono,0,.44,0,1.32,.19,1.14],
      [MARFIL,0,.06,0,.23,.96,1.15],[MARFIL,0,.06,0,1.34,.96,.16]]
    for (const lado of [-1,1]) {
      formas.push([DORADO,lado*.51,.43,.58,.055,.17,.025])
      formas.push([MARFIL,lado*.36,-.09,.536,.16,.16,.02,Math.PI/4])
    }
    loteFeria(grupo, cubo, formas)
    grupo.position.set(x,.71,0)
    escena.add(grupo)
    for (const lado of [-1,1]) {
      lazos.push([DORADO,x+lado*.205,1.41,0,.155,.33,.2,-lado*1.03])
      lazos.push(['#c64b48',x+lado*.211,1.41,.1,.079,.218,.14,-lado*1.03])
    }
    lazos.push([MARFIL,x,1.33,.17,.13,.13,.15])
    for (let j=-2;j<=2;j++) {
      const px = x+j*.48
      luces.push([MARFIL,px,.075,1.04,.083,.083,.083])
      luces.push([j%2 ? DORADO : MARFIL,px,1.71+.038*j*j,-.72,.11,.11,.11])
    }
    return grupo
  })
  loteFeria(escena, cubo, baldas)
  loteFeria(escena, new THREE.SphereGeometry(1,8,5), lazos)
  loteFeria(escena, new THREE.SphereGeometry(1,6,3), luces, true)
  return { el, escena, camara, actualizar() {}, tick(dt,t) {
    premios.forEach((g,i) => { g.rotation.y = (i%2 ? .3 : -.3) + (motor.quieto ? 0 : .12*Math.sin(t+i)) })
  } }
}

// El mismo mapa para todas las dianas. El giro ya llega en coordenadas de pantalla.
function caraDiana(disp, calidad) {
  const lienzo = document.createElement('canvas')
  const lado = calidad.pixeles < 1 ? 512 : 1024
  lienzo.width = lienzo.height = lado
  const ctx = lienzo.getContext('2d')
  ctx.translate(lado/2, lado/2)
  ctx.scale(lado/2,lado/2)
  const paso = Math.PI*2/disp.sectores.length
  const disco = (r,color,desde=0,hasta=Math.PI*2) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0,0)
    ctx.arc(0,0,r,desde,hasta)
    ctx.fill()
  }
  disco(1,DORADO)
  disco(.975,TINTA)
  disp.sectores.forEach((valor,i) => {
    const a = disp.giro + i*paso
    const color = i%2 ? MARFIL : '#13233a'
    const banda = i%2 ? CEREZA : '#079977'
    for (const [radio,tono] of [[.93,banda],[.84,color],[.57,banda],[.48,color]]) disco(radio,tono,a,a+paso+.0008)
    ctx.fillStyle = i%2 ? TINTA : MARFIL
    ctx.save()
    ctx.scale(.001,.001)
    ctx.font = '900 263px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(valor, 704*Math.cos(a+paso/2), 704*Math.sin(a+paso/2), 290)
    ctx.restore()
  })
  disco(.15,'#13a682')
  disco(.08,'#f64050')
  const mapa = new THREE.CanvasTexture(lienzo)
  mapa.colorSpace = THREE.SRGBColorSpace
  return new THREE.MeshBasicMaterial({ map: mapa })
}

// ───────────── Recinto ferial nocturno (feria, tómbola, tickets, premios) ─────────────
function crearRecinto(motor, estado, el) {
  if (estado.etapa === 'tombola') return escaparate(motor, estado, el)
  const q = motor.ajustes
  const escena = new THREE.Scene()
  escena.background = new THREE.Color(NOCHE)
  escena.fog = new THREE.Fog(NOCHE, 18, 48)
  escena.add(new THREE.HemisphereLight('#fff8e9', '#946392', 2.35))
  const sol = new THREE.DirectionalLight('#ffdfae', 1.8)
  sol.position.set(-4, 8, 6)
  escena.add(sol)
  const feria = estado.etapa === 'feria'
  const camara = feria ? new THREE.OrthographicCamera(-12, 12, 2.75, -2.75, .1, 80)
    : new THREE.PerspectiveCamera(48, 1, .1, 80)
  const suelo = new THREE.Mesh(new THREE.PlaneGeometry(80, 50), lambert('#2d2a4a'))
  suelo.rotation.x = -Math.PI / 2
  escena.add(suelo)

  const lista = estado.etapa === 'feria' ? estado.atracciones : [{ id: 'globos' }, { id: 'diana' }, { id: 'camellos' }]
  const separacion = 5.4
  const casetas = new THREE.Group()
  const posX = i => (i - (lista.length - 1) / 2) * separacion
  const cubo = new THREE.BoxGeometry()
  const perla = new THREE.SphereGeometry(1, 8, 5)
  lista.forEach((atraccion, i) => {
    const color = COLOR_CASETA[atraccion.id] ?? '#ffffff'
    const g = new THREE.Group()
    g.position.x = posX(i)
    const tablas = [[TINTA,0,1.94,-.81,4.24,2.88,.18],['#67304d',0,.52,0,4,.93,1.4],
      [color,0,.55,.72,3.8,.66,.08],[DORADO,0,1,.05,4.38,.12,1.65],
      [TINTA,0,.87,.81,4.34,.1,.1],[DORADO,0,.12,.72,4.18,.16,.2]]
    const lamparas = []
    for (const lado of [-1,1]) {
      tablas.push([DORADO,lado*2,2,.5,.18,2.9,.26])
      tablas.push([CEREZA,lado*1.78,2,-.48,.26,2.4,.16,lado*.15])
      tablas.push([MARFIL,lado*.97,4.04,0,2.34,.11,.36,-lado*.38])
      for (let j=0; j<6; j++) lamparas.push([MARFIL,lado*2,1.3+j*.31,.68,.069,.069,.069])
    }
    for (let j=-4; j<=4; j++) {
      const tono = j%2 ? MARFIL : color
      const x = j*.49
      tablas.push([tono,x,3.56,0,.5,.78,1.95],[tono,x,3.16,1,.49,.3,.13])
      tablas.push([tono,x,3.87-.09*Math.abs(j),0,.5,.76-.18*Math.abs(j),.25])
      tablas.push([j%2 ? TINTA : MARFIL,j*.386,.52,.78,.26,.26,.04,Math.PI/4])
      lamparas.push([DORADO,x,3.54,1.03,.095,.095,.095])
      lamparas.push([tono,x,3.02,1.045,.246,.15,.092])
    }
    tablas.push([DORADO,0,4.61,0,.43,.43,.22,Math.PI/4])
    loteFeria(g, cubo, tablas)
    loteFeria(g, perla, lamparas, true)
    if (atraccion.id === 'globos') {
      for (let k = 0; k < 7; k++) {
        const globo = new THREE.Mesh(new THREE.SphereGeometry(.28, 8, 6), lambert(COLORES_JUGADOR[k % 5]))
        globo.scale.set(.74, 1.13, 1)
        globo.position.set(-1.41 + k * .47, 1.6 + (k % 2) * .76, -.15)
        g.add(globo)
      }
    } else if (atraccion.id === 'diana') {
      for (const [r, c, z] of [[.8, '#c65868', 0], [.55, '#f5e5c1', .02], [.3, '#253c5c', .04], [.1, '#ef8280', .06]]) {
        const disco = new THREE.Mesh(new THREE.CylinderGeometry(r, r, .06, 20), lambert(c))
        disco.rotation.x = Math.PI / 2
        disco.scale.x = .76
        disco.position.set(0, 1.98, -.65 + z)
        g.add(disco)
      }
    } else if (atraccion.id === 'camellos') {
      for (const x of [-1.1, 0, 1.1]) {
        const c = camello(COLORES_JUGADOR[Math.round(x + 1.1)])
        c.grupo.scale.setScalar(.85)
        c.grupo.position.set(x - .1, 1.16, 0)
        g.add(c.grupo)
      }
    } else {
      const regalos = []
      for (const [x, c] of [[-1, '#ff9ad5'], [0, '#6bc7ff'], [1, '#ffd166']]) {
        regalos.push([c,x,1.55,0,.81,.9,.72],[MARFIL,x,1.58,.38,.16,.98,.08],
          [c,x,2,.05,.95,.18,.82],[DORADO,x,2.22,0,.3,.3,.3,Math.PI/4])
      }
      loteFeria(g,cubo,regalos)
    }
    casetas.add(g)
  })
  escena.add(casetas)

  // Guirnaldas por detrás de los toldos, fuera de las tarjetas.
  const ancho = feria ? 18 : posX(lista.length - 1) + 2.8
  const luces = []
  const hileras = feria
    ? [[-ancho, 5.7, -2, ancho, 5.7, -2, 1.37, 86], [-ancho, 6, -5, ancho, 6, -5, 1.9, 60]]
    : [[-ancho, 3.9, 1.8, ancho, 3.9, 1.8, 1.1, 26], [-ancho, 4.6, -1.6, ancho, 4.6, -1.6, 1.3, 26]]
  for (const [x0, y0, z0, x1, y1, z1, caida, n] of hileras) {
    const { cable, puntos } = guirnalda(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1), caida, n)
    escena.add(cable)
    luces.push(...puntos)
  }
  // Noria al fondo, con bombillas en el aro.
  const noria = new THREE.Group()
  noria.position.set(ancho * .7 + 2, 5.2, -12)
  noria.add(new THREE.Mesh(new THREE.TorusGeometry(4, .08, 4, 28), lambert('#c9b8ff')))
  const radios = []
  for (let i=0; i<6; i++) radios.push([DORADO,0,0,0,.073,8,.06,Math.PI*i/6])
  loteFeria(noria,cubo,radios,true)
  const cabinas = []
  for (let k = 0; k < 8; k++) {
    const cabina = caja(.6, .6, .5, lambert(COLORES_JUGADOR[k % 5]))
    cabinas.push(cabina)
    noria.add(cabina)
  }
  const aro = Array.from({ length: 24 }, (_, i) => new THREE.Vector3(Math.cos(i / 24 * 6.2832) * 4, Math.sin(i / 24 * 6.2832) * 4, .1))
  const lucesNoria = bombillas(aro, q.bombillas)
  noria.add(lucesNoria.malla)
  escena.add(noria)
  const soporte = caja(.3, 5.4, .3, lambert('#8f7fb8'), noria.position.x, 2.6, -12.2)
  escena.add(soporte)

  if (feria) {
    // Recorte de tejados y ventanas iluminadas bajo la noria.
    const villa = []
    for (let i=-18; i<=18; i++) {
      const h = 1.1 + 1.32 * repartir(i)
      villa.push(['#563966',i,h/2,-7,1,h,.4])
      for (let k=0; k<3; k++) villa.push([k%2 ? MARFIL : DORADO,i-.28+k*.28,h-.35,-6.76,.14,.21,.08])
    }
    loteFeria(escena,cubo,villa,true)
    noria.scale.setScalar(.545)
    soporte.scale.y = .48
    soporte.position.set(0, 1.26, -6.1)
  }
  const lucesFeria = bombillas(luces, q.bombillas)
  escena.add(lucesFeria.malla)
  // Estrellas.
  const estrellas = new Float32Array(150 * 3)
  for (let i = 0; i < 150; i++) {
    const y = feria ? 1 + repartir(i + 200) * 3.7 : 8 + repartir(i + 200) * 20
    estrellas.set([(repartir(i) - .5) * (feria ? 36 : 90), y, feria ? -9 : -20 - repartir(i + 400) * 10], i * 3)
  }
  const cielo = new THREE.BufferGeometry()
  cielo.setAttribute('position', new THREE.BufferAttribute(estrellas, 3))
  escena.add(new THREE.Points(cielo, new THREE.PointsMaterial({ color: '#fff4d0', size: feria ? 2 : .14 })))

  // Confeti para la entrega de premios.
  let confeti
  const trozos = 120
  const tr = Array.from({ length: trozos }, (_, i) => new THREE.Vector3((repartir(i) - .5) * 18, repartir(i + 300) * 9, -1 + repartir(i + 600) * 9))
  if (estado.etapa === 'celebracion' && !motor.quieto) {
    confeti = new THREE.InstancedMesh(new THREE.BoxGeometry(.14, .02, .09), basico('#ffffff'), trozos)
    tr.forEach((_, i) => confeti.setColorAt(i, COLORES_BOMBILLA[i % 5]))
    escena.add(confeti)
  }

  // El paseo queda fijo. Solo el plano general de resultados admite balanceo.
  const posicion = new THREE.Vector3(0, 3, 12)
  const mira = new THREE.Vector3(0, 1.8, 0)
  let primera = true
  let seleccion = estado.seleccion
  const matriz = new THREE.Matrix4()
  const objetivo = { pos: new THREE.Vector3(), mira: new THREE.Vector3() }
  return {
    el: el ?? motor.plato, escena, camara,
    actualizar(dato) { seleccion = dato.seleccion },
    tick(dt, t, rect) {
      if (motor.quieto) t = 0
      if (feria) {
        // La caseta queda encima de su tarjeta, incluso después de abrir la tómbola.
        const anchoVista = 5.5 * rect.width / rect.height
        const hueco = anchoVista / lista.length
        camara.left = -anchoVista / 2
        camara.right = anchoVista / 2
        camara.updateProjectionMatrix()
        casetas.children.forEach((g, i) => {
          g.position.x = (i - (lista.length - 1)/2) * hueco
          const activa = lista[i].id === seleccion
          g.scale.set(Math.min(1.38,hueco/5), activa ? 1.07 : .96, 1)
        })
        noria.position.set(hueco * (lista.length/2 - 1), 2.42, -5.8)
        soporte.position.x = noria.position.x
        objetivo.pos.set(0, 3.24, 10.6)
        objetivo.mira.set(0, 2.62, 0)
      } else {
        objetivo.pos.set(Math.sin(t * .18) * 3, 3.4, 11.5)
        objetivo.mira.set(Math.sin(t * .18) * 1.5, 2, 0)
      }
      const k = primera || motor.quieto ? 1 : suavizar(dt, 2.6)
      primera = false
      posicion.lerp(objetivo.pos, k)
      mira.lerp(objetivo.mira, k)
      camara.position.copy(posicion)
      camara.lookAt(mira)
      if (!motor.quieto) {
        lucesFeria.tick(t)
        lucesNoria.tick(t + 2)
      }
      noria.rotation.z = t * .12
      cabinas.forEach((cabina, i) => {
        const a = i / 8 * Math.PI * 2
        cabina.position.set(Math.cos(a) * 4, Math.sin(a) * 4 - .4, 0)
        cabina.rotation.z = -noria.rotation.z
      })

      if (confeti) {
        tr.forEach((p, i) => {
          p.y -= dt * 1.4
          if (p.y < 0) p.y = 9
          confeti.setMatrixAt(i, matriz.makeRotationFromEuler(new THREE.Euler(t * 2 + i, t + i * 2, 0)).setPosition(p))
        })
        confeti.instanceMatrix.needsUpdate = true
      }
    },
  }
}

// ───────────── Dardos: un tablero 3D por jugador ─────────────
function crearDardos(motor, huecos, estado) {
  const q = motor.ajustes
  const escena = new THREE.Scene()
  escena.background = new THREE.Color('#1a1635')
  escena.add(new THREE.HemisphereLight('#ffffff', '#8a6a90', 3.4))
  const sol = new THREE.DirectionalLight('#fff0d0', 2)
  sol.position.set(0, 3, 6)
  escena.add(sol)
  const cache = new Map()
  const disp = estado.disposicion
  const hilo = new THREE.LineBasicMaterial({ color: '#cde4e4' })
  const SEPARACION = 6
  const distanciaCamara = 3.15
  const tableros = new Map()
  const luces = []

  const disco = disp.tipo === 'diana' ? new THREE.CircleGeometry(1, 64) : null
  const caratula = disco ? caraDiana(disp, q) : null
  const formaGlobo = disco ? null : new THREE.SphereGeometry(1, 10, 7)
  const tonos = new Map()

  const globos = new Map()
  const lotesCuerdas = []
  const actualizarCuerdas = lote => {
    let cantidad = 0
    for (const globo of lote.globos) {
      if (!globo.hiloVisible) continue
      const y = -globo.y - globo.radio * 1.15
      lote.posiciones.setXYZ(cantidad++, globo.x, y, .08)
      lote.posiciones.setXYZ(cantidad++, globo.x, y - .24, .08)
    }
    lote.geometria.setDrawRange(0, cantidad)
    lote.posiciones.needsUpdate = true
    lote.sucio = false
  }
  const construirGlobos = (grupo, jugadorId) => {
    const geometria = new THREE.BufferGeometry()
    const posiciones = new THREE.BufferAttribute(new Float32Array(disp.globos.length * 6), 3)
    posiciones.setUsage(THREE.DynamicDrawUsage)
    geometria.setAttribute('position', posiciones)
    const lote = { geometria, posiciones, globos: [], sucio: true }
    lotesCuerdas.push(lote)
    for (const g of disp.globos) {
      if (!tonos.has(g.puntos)) tonos.set(g.puntos, new THREE.MeshPhongMaterial({
        color: ['#ff577d','#59cdff','#ffbf22'][g.puntos/10-1], shininess: 42, specular: '#a29bb4',
      }))
      const cuerpo = new THREE.Mesh(formaGlobo, tonos.get(g.puntos))
      cuerpo.scale.set(g.radio, 1.15*g.radio, .7*g.radio)
      cuerpo.position.set(g.x, -g.y, .08)
      const cifra = numero(cache, String(g.puntos), '#142139', 2)
      // Acercar el rótulo a la cámara sin descentrarlo por paralaje en los globos laterales.
      const frente = 1.09
      const factor = frente * cuerpo.scale.z / (distanciaCamara - cuerpo.position.z)
      cifra.position.set(-g.x * factor / cuerpo.scale.x, g.y * factor / cuerpo.scale.y, frente)
      cuerpo.add(cifra)
      grupo.add(cuerpo)
      const globo = { cuerpo, x: g.x, y: g.y, radio: g.radio, hiloVisible: true, lote, estallaA: 0, roto: false }
      lote.globos.push(globo)
      globos.set(jugadorId + g.id, globo)
    }
    actualizarCuerdas(lote)
    const cuerdas = new THREE.LineSegments(geometria, hilo)
    cuerdas.name = 'cuerdas-globos'
    grupo.add(cuerdas)
  }

  estado.jugadores.forEach((jugador, i) => {
    const grupo = new THREE.Group()
    grupo.position.x = i * SEPARACION
    grupo.add(caja(4.6, 4.6, .05, lambert('#152543'), 0, 0, -.05))
    if (disco) grupo.add(new THREE.Mesh(disco, caratula))
    else construirGlobos(grupo, jugador.id)
    const aro = Array.from({ length: 32 }, (_, k) => {
      const t = k*Math.PI/16
      const r = disco ? 1.065 : 1.04/Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t)))
      return new THREE.Vector3(Math.cos(t)*r, Math.sin(t)*r, .025)
    })
    const hilera = bombillas(aro, q.bombillas)
    grupo.add(hilera.malla)
    luces.push(hilera)
    escena.add(grupo)
    const camara = new THREE.PerspectiveCamera(40, 1, .1, 30)
    camara.position.set(i * SEPARACION, 0, distanciaCamara)
    tableros.set(jugador.id, { grupo, camara, i, disparo: undefined, dardos: [], vuelos: [] })
  })

  const nuevoDardo = () => {
    const d = new THREE.Group()
    const metal = lambert('#d8dde8')
    const rojo = lambert('#e0505a')
    const punta = new THREE.Mesh(new THREE.ConeGeometry(.025, .14, 6), metal)
    punta.rotation.x = -Math.PI / 2
    punta.position.z = -.07
    const fuste = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .3, 6), rojo)
    fuste.rotation.x = Math.PI / 2
    fuste.position.z = -.29
    d.add(punta, fuste, caja(.2, .005, .12, rojo, 0, 0, -.45), caja(.005, .2, .12, rojo, 0, 0, -.45))
    return d
  }

  const vistas = estado.jugadores.map(jugador => {
    const t = tableros.get(jugador.id)
    return {
      el: huecos.get(jugador.id), escena, camara: t.camara,
      actualizar() {},
    }
  })
  let ahora = 0
  const DURACION = .38
  return {
    escena, vistas,
    actualizar(dato) {
      for (const jugador of dato.jugadores) {
        const t = tableros.get(jugador.id)
        if (!t) continue
        const tiro = jugador.ultimo
        // En la primera instantánea (p. ej. al reconectar) el dardo aparece ya clavado.
        const primera = motor.quieto || t.disparo === undefined
        if (tiro?.disparo !== t.disparo && tiro && tiro.x !== null) {
          const dardo = nuevoDardo()
          const destino = new THREE.Vector3(t.grupo.position.x + tiro.x, -tiro.y, .02)
          if (primera) {
            dardo.position.copy(destino)
            dardo.lookAt(destino.x, destino.y, -1)
          } else {
            const origen = new THREE.Vector3(destino.x * .6, -1.9, 2.5)
            t.vuelos.push({ dardo, destino, origen, desde: ahora })
          }
          escena.add(dardo)
          t.dardos.push(dardo)
        }
        t.disparo = tiro?.disparo ?? 0
        for (const id of jugador.rotos ?? []) {
          const g = globos.get(jugador.id + id)
          if (g && !g.roto) {
            g.roto = true
            g.estallaA = primera ? -1 : ahora + DURACION
          }
        }
      }
    },
    tick(dt, t) {
      ahora = t
      if (!motor.quieto) for (const hilera of luces) hilera.tick(t)
      for (const tab of tableros.values()) {
        let pendientes = 0
        for (const v of tab.vuelos) {
          const u = Math.min(1, (t - v.desde) / DURACION)
          const e = 1 - (1 - u) * (1 - u)
          v.dardo.position.lerpVectors(v.origen, v.destino, e)
          v.dardo.position.y += Math.sin(Math.PI * e) * .3
          v.dardo.lookAt(v.destino)
          v.listo = u >= 1
          if (v.listo) v.dardo.position.copy(v.destino)
          else tab.vuelos[pendientes++] = v
        }
        tab.vuelos.length = pendientes
      }
      for (const g of globos.values()) {
        if (!g.roto) continue
        const fase = g.estallaA < 0 ? 2 : (t - g.estallaA) / .12
        if (fase < 0) continue
        const visible = fase < 1 && fase >= 0
        g.cuerpo.visible = visible
        if (g.hiloVisible !== visible) { g.hiloVisible = visible; g.lote.sucio = true }
        if (fase < 1) g.cuerpo.scale.set(1 + fase * .45, 1.15 + fase * .45, .7).multiplyScalar(g.radio)
      }
      for (const lote of lotesCuerdas) if (lote.sucio) actualizarCuerdas(lote)
    },
  }
}

// ───────────── Camellos: carriles 3D alineados con las filas HTML ─────────────
// Figura de madera pintada para la carrera; la decoración de la feria no usa este modelo.
function dromedarioCarrera(color, moldes) {
  const grupo = new THREE.Group()
  const oscuro = '#261a3d'
  const piel = '#f2b16e'
  // Cuerpo ocre, silla y penacho del color del jugador. La cara mira hacia la meta.
  const volumenes = [
    [piel,-.08,.61,0,.465,.26,.23],
    [color,-.08,.7,0,.395,.27,.25],
    [color,-.12,.889,0,.213,.23,.197],
    [piel,.342,.818,0,.127,.393,.116,-.42],
    [piel,.516,1.094,0,.203,.144,.139],
    ['#ffda9d',.698,1.035,0,.183,.095,.118,-.09],
    [color,.505,1.213,0,.174,.059,.145],
    [color,.442,1.272,0,.072,.118,.074,.54],
    [DORADO,.431,.735,.12,.064,.067,.058],
  ]
  for (const z of [-1,1]) {
    volumenes.push([piel,.39,1.2,z*.084,.054,.1,.047,.45],
      [MARFIL,.565,1.136,z*.124,.063,.065,.037],
      [oscuro,.582,1.149,z*.152,.035,.046,.023],
      [oscuro,.796,1.065,z*.074,.029,.017,.024])
  }
  loteFeria(grupo, moldes.esfera, volumenes, false, moldes.material)
  loteFeria(grupo, moldes.cubo, [
    [oscuro,-.49,.549,0,.05,.32,.045,-.38],
    [color,-.12,.618,0,.56,.331,.503],
    [MARFIL,-.12,.48,0,.57,.047,.519],
    [DORADO,-.12,.648,.261,.162,.162,.04,Math.PI/4],
    [color,.36,.867,0,.249,.075,.27,-.37],
    [oscuro,.728,1,.112,.13,.018,.024,.125],
    [DORADO,-.05,.06,0,.87,.067,.16],
  ], false, moldes.material)
  const piernas = [[.19,.10],[.19,-.10],[-.31,.10],[-.31,-.10]].map(([x,z]) => {
    const pivote = new THREE.Group()
    pivote.position.set(x,.48,z)
    loteFeria(pivote, moldes.cubo, [[piel,0,-.18,0,.093,.37,.09],[oscuro,.025,-.36,0,.16,.085,.131]], false, moldes.material)
    grupo.add(pivote)
    return pivote
  })
  return { grupo, piernas }
}

function crearCamellos(motor, calles, estado, zona) {
  const escena = new THREE.Scene()
  escena.background = new THREE.Color('#291d30')
  escena.add(new THREE.HemisphereLight('#ffffff', '#8a7060', 2.8))
  const sol = new THREE.DirectionalLight('#ffe6b8', 1.1)
  sol.position.set(-3, 8, 4)
  escena.add(sol)
  const luzCalida = new THREE.DirectionalLight('#ffc77a', .25)
  luzCalida.name = 'luz-calida-camellos'
  luzCalida.position.set(1, 5, 3)
  escena.add(luzCalida)
  const camara = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 200)
  camara.position.set(0, 50 * Math.sin(ELEVACION), 50 * Math.cos(ELEVACION))
  camara.lookAt(0, 0, 0)
  const fondo = caja(1, .12, 1, lambert('#251d3c'))
  fondo.name = 'fondo-caseta-camellos'
  escena.add(fondo)
  const geometriaBombilla = new THREE.SphereGeometry(.052, 8, 6)
  const materialBombilla = basico('#ffd16a')

  const mostrador = new THREE.Group()
  mostrador.name = 'mostrador-bolas'
  const madera = lambert('#a2683a')
  const borde = lambert('#f2c583')
  const baseMostrador = caja(1, .16, .42, madera)
  const frenteMostrador = caja(1, .09, .06, madera, 0, .1, .18)
  frenteMostrador.name = 'frente-madera-camellos'
  const vetaClara = lambert('#d99e61')
  const vetaOscura = lambert('#75401f')
  const vetas = [
    caja(1, .012, .012, vetaClara, 0, .125, .215),
    caja(1, .012, .012, vetaOscura, 0, .085, .216),
  ]
  mostrador.add(baseMostrador, frenteMostrador, ...vetas)
  const moldes = { esfera: new THREE.SphereGeometry(1, 9, 6), cubo: new THREE.BoxGeometry(), material: lambert('#ffffff') }
  const colores = estado.jugadores.map((j, i) => calles.get(j.id)?.color || COLORES_JUGADOR[i%5])
  const bolas = estado.jugadores.map((_, i) => {
    const bola = new THREE.Mesh(new THREE.SphereGeometry(.09, 10, 6), lambert(colores[i]))
    bola.name = 'bola-mostrador'
    mostrador.add(bola)
    return bola
  })
  escena.add(mostrador)

  // Una sola línea de meta atraviesa todas las guías paralelas.
  const meta = new THREE.Group()
  meta.name = 'meta-camellos'
  meta.add(caja(.20, .14, 1, lambert('#fff2d0')))
  for (let tramo = 0; tramo < 8; tramo += 2) {
    meta.add(caja(.20, .025, .125, lambert('#17243a'), 0, .085, -.5 + (tramo + .5) / 8))
  }
  escena.add(meta)

  const carriles = estado.jugadores.map((jugador, i) => {
    const marco = caja(1, .32, 1, lambert('#78472b'))
    const suelo = caja(1, .06, 1, lambert(i % 2 ? '#286979' : '#337e84'))
    const guia = caja(1, .035, .045, lambert('#3d3140'))
    guia.name = 'guia-mecanica'
    const referencias = Array.from({ length: 9 }, () => caja(.025, .02, 1, lambert('#f5dfb3')))
    referencias.forEach(marca => { marca.name = 'referencia-carrera' })
    const frontal = caja(1, .14, .09, borde)
    frontal.name = 'marco-relieve-frontal'
    const posterior = caja(1, .11, .08, borde)
    posterior.name = 'marco-relieve-posterior'
    const laterales = [0, 1].map(() => caja(.09, .16, 1, madera))
    const { grupo, piernas } = dromedarioCarrera(colores[i], moldes)
    const bombillas = Array.from({ length: 10 }, () => {
      const bombilla = new THREE.Mesh(geometriaBombilla, materialBombilla)
      bombilla.name = 'luz-camellos'
      return bombilla
    })
    marco.name = 'marco-camellos'
    grupo.name = 'corredor-camello'
    grupo.userData.jugadorId = jugador.id
    escena.add(marco, suelo, guia, frontal, posterior, ...laterales, grupo, ...referencias, ...bombillas)
    return { id: jugador.id, marco, suelo, guia, frontal, posterior, laterales, grupo, piernas, referencias, bombillas, x: undefined, mueve: false }
  })
  let medida = 0
  const medir = rect => {
    const centro = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    camara.left = -rect.width / 2 / PIXELES_POR_UNIDAD
    camara.right = rect.width / 2 / PIXELES_POR_UNIDAD
    camara.top = rect.height / 2 / PIXELES_POR_UNIDAD
    camara.bottom = -rect.height / 2 / PIXELES_POR_UNIDAD
    camara.updateProjectionMatrix()
    fondo.scale.set(rect.width / PIXELES_POR_UNIDAD, 1, rect.height / PIXELES_POR_UNIDAD / Math.sin(ELEVACION))
    fondo.position.set(0, -.38, 0)
    const primera = calles.get(carriles[0]?.id)?.avance.getBoundingClientRect()
    const ultima = calles.get(carriles.at(-1)?.id)?.avance.getBoundingClientRect()
    if (primera && ultima) {
      const ancho = (primera.right - primera.left) / PIXELES_POR_UNIDAD
      const centroX = ((primera.left + primera.right) / 2 - centro.x) / PIXELES_POR_UNIDAD
      const zEnPantalla = (pantalla, y) => ((pantalla - centro.y) / PIXELES_POR_UNIDAD + y * Math.cos(ELEVACION)) / Math.sin(ELEVACION)
      mostrador.position.set(centroX, .12, zEnPantalla(ultima.top + ultima.height + 35, .12))
      baseMostrador.scale.x = ancho
      frenteMostrador.scale.x = ancho
      vetas.forEach(veta => { veta.scale.x = ancho })
      bolas.forEach((bola, i) => bola.position.set(-ancho / 2 + ancho * (i + .5) / bolas.length, .18, 0))
      const inicioMeta = zEnPantalla(primera.top, 0)
      const finMeta = zEnPantalla(ultima.top + ultima.height, 0)
      meta.scale.z = Math.max(.15, Math.abs(finMeta - inicioMeta))
      meta.position.set((primera.right - centro.x) / PIXELES_POR_UNIDAD - .07, .02, (inicioMeta + finMeta) / 2)
    }
    for (const c of carriles) {
      const pista = calles.get(c.id)?.avance.getBoundingClientRect()
      if (!pista) continue
      const fila = pista.top + pista.height / 2
      // Todas las guías comparten el mismo anclaje horizontal de la caseta.
      const izq = ((primera?.left ?? pista.left) - centro.x) / PIXELES_POR_UNIDAD
      const der = ((primera?.right ?? pista.right) - centro.x) / PIXELES_POR_UNIDAD
      const alto = Math.max(.3, pista.height * 1.15 / PIXELES_POR_UNIDAD / Math.sin(ELEVACION))
      c.zfila = (fila - centro.y) / PIXELES_POR_UNIDAD / Math.sin(ELEVACION)
      c.izq = izq
      c.der = der
      c.marco.scale.set(der - izq, 1, alto)
      c.marco.position.set((izq + der) / 2, -.17, c.zfila)
      c.suelo.scale.set(Math.max(.02, der - izq - .16), 1, Math.max(.15, alto - .16))
      c.suelo.position.set((izq + der) / 2, .02, c.zfila)
      c.guia.scale.x = Math.max(.02, der - izq - .16)
      c.guia.position.set((izq + der) / 2, .075, c.zfila)
      for (const [pieza, lado] of [[c.frontal, 1], [c.posterior, -1]]) {
        pieza.scale.x = der - izq
        const margen = lado < 0 ? .18 : .05
        const altura = lado > 0 ? 0 : .13
        const retroceso = lado > 0 ? .045 : 0
        pieza.position.set((izq + der) / 2, altura, c.zfila + lado * Math.max(.05, alto / 2 - margen) - retroceso)
      }
      c.laterales.forEach((pieza, indice) => {
        pieza.scale.z = alto
        pieza.position.set(indice ? der - .045 : izq + .045, .10, c.zfila)
      })
      c.referencias.forEach((marca, indice) => {
        marca.position.set(izq + (der - izq) * (indice + 1) / 10, .06, c.zfila)
        marca.scale.z = Math.max(.15, alto - .16)
      })
      c.bombillas.forEach((bombilla, indice) => {
        bombilla.position.set(izq + (der - izq) * (.05 + indice * .1), .12, c.zfila + alto * .45)
      })
      // Se limita también por ancho para que queden salida y meta aunque solo corran dos.
      const altura = Math.min(2.12, pista.height / PIXELES_POR_UNIDAD / 1.2)
      c.escala = Math.min(altura * 1.12, (der - izq) * .31)
      // El camello es alto: se retrasa un poco para que su cuerpo quede en el centro de la fila.
      c.z = c.zfila + .69 * altura * Math.cos(ELEVACION) / Math.sin(ELEVACION) + .02
      c.grupo.scale.set(c.escala, altura, altura * .75)
    }
  }
  let datos = estado
  return {
    escena, el: zona, camara, esCamellos: true,
    actualizar(dato) { datos = dato },
    tick(dt, t, rect) {
      if (medida++ % 20 === 0) medir(rect)
      for (const [indice, c] of carriles.entries()) {
        if (c.izq === undefined) continue
        const jugador = datos.jugadores.find(({ id }) => id === c.id)
        bolas[indice].position.z = jugador?.rodando && !motor.quieto ? -.06 + .08 * Math.sin(t * 8) : 0
        const avance = Math.max(0, Math.min(1, (jugador?.pasos ?? 0) / datos.disposicion.meta))
        const inicio = c.izq + .55 * c.escala
        const final = Math.max(inicio, c.der - .92 * c.escala)
        const objetivo = inicio + (final - inicio) * avance
        c.x = motor.quieto || c.x === undefined ? objetivo : c.x + (objetivo - c.x) * suavizar(dt, 4)
        c.mueve = Math.abs(objetivo - c.x) > .01
        c.grupo.position.set(c.x, 0, c.z)
        const paso = c.mueve ? Math.sin(t * 12) * .6 : 0
        c.piernas.forEach((p, k) => { p.rotation.z = k % 2 ? -paso : paso })
        c.grupo.position.y = c.mueve ? Math.abs(Math.sin(t * 12)) * .01 : 0
      }
    },
  }
}

// ───────────── Motor: lienzo único, calidad y bucle ─────────────
export function crearMotor(plato, calidad, alFallar, alPintar) {
  const ajustes = AJUSTES[calidad]
  let renderer
  try {
    renderer = new THREE.WebGLRenderer({ antialias: ajustes.aa, alpha: true, powerPreference: 'high-performance' })
  } catch {
    return null
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, ajustes.pixeles))
  renderer.setClearColor(0x000000, 0)
  const lienzo = renderer.domElement
  lienzo.className = 'barracas-lienzo3d'
  lienzo.setAttribute('aria-hidden', 'true')
  plato.prepend(lienzo)
  // El tamaño en pantalla lo manda el CSS: con medidas fijas, el lienzo se saldría al volver a medir la escena.
  const ajustar = () => renderer.setSize(plato.clientWidth, plato.clientHeight, false)
  ajustar()
  const observador = new ResizeObserver(ajustar)
  observador.observe(plato)
  let destruido = false
  const contextoPerdido = evento => {
    evento.preventDefault()
    // Al destruir el motor nosotros forzamos la pérdida: eso no es un fallo.
    if (!destruido) alFallar?.()
  }
  lienzo.addEventListener('webglcontextlost', contextoPerdido)

  let vistas = []
  let escenas = []
  let reloj = 0
  let ultimo = performance.now()
  let marco
  let cuadros = 0
  const tamanoLogico = new THREE.Vector2()
  const reducir = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  const motor = {
    plato, ajustes, zonaCamellos: null,
    get quieto() { return Boolean(reducir?.matches) },
    cuadros: () => cuadros,
    limpiar() {
      for (const escena of new Set(escenas)) liberar(escena)
      vistas = []
      escenas = []
    },
    // Cada constructor devuelve la vista; el host la actualiza con cada estado del servidor.
    recinto(estado, el) { return this.anadir(crearRecinto(this, estado, el)) },
    dardos(huecos, estado) {
      const vista = crearDardos(this, huecos, estado)
      escenas.push(vista.escena)
      vistas.push(...vista.vistas.map(v => ({ ...v, tick: vista.tick })))
      return vista
    },
    camellos(zona, calles, estado) {
      return this.anadir(crearCamellos(this, calles, estado, zona))
    },
    anadir(vista) {
      vistas.push(vista)
      escenas.push(vista.escena)
      return vista
    },
    destruir() {
      if (destruido) return
      destruido = true
      cancelAnimationFrame(marco)
      observador.disconnect()
      lienzo.removeEventListener('webglcontextlost', contextoPerdido)
      motor.limpiar()
      renderer.dispose()
      renderer.forceContextLoss()
      lienzo.remove()
    },
  }

  function bucle(ahora) {
    if (destruido) return
    const dt = Math.min(.1, (ahora - ultimo) / 1000)
    ultimo = ahora
    reloj += dt
    const cr = lienzo.getBoundingClientRect()
    // Los rectángulos de la TV ya incluyen el zoom de la escena.
    const k = cr.width ? lienzo.clientWidth / cr.width : 1
    renderer.setScissorTest(false)
    renderer.clear()
    renderer.setScissorTest(true)
    let dibujadas = 0
    for (const v of vistas) {
      const r = v.el?.getBoundingClientRect()
      if (!r || r.width < 2 || r.height < 2) continue
      let x = Math.max(0, r.left - cr.left)
      let y = Math.max(0, r.top - cr.top)
      let w = Math.min(r.width, cr.width - x)
      let h = Math.min(r.height, cr.height - y)
      if (w < 2 || h < 2) continue
      if (v.esCamellos) {
        const tamano = renderer.getSize(tamanoLogico)
        const izq = (r.left - cr.left) * tamano.x / cr.width
        const arriba = (r.top - cr.top) * tamano.y / cr.height
        const ancho = r.width * tamano.x / cr.width
        const alto = r.height * tamano.y / cr.height
        const x0 = Math.max(0, izq)
        const y0 = Math.max(0, arriba)
        const x1 = Math.min(tamano.x, izq + ancho)
        const y1 = Math.min(tamano.y, arriba + alto)
        if (x1 <= x0 || y1 <= y0) continue
        renderer.setViewport(izq, tamano.y - arriba - alto, ancho, alto)
        renderer.setScissor(x0, tamano.y - y1, x1 - x0, y1 - y0)
      } else {
        renderer.setViewport(x * k, (cr.height - y - h) * k, w * k, h * k)
        renderer.setScissor(x * k, (cr.height - y - h) * k, w * k, h * k)
      }
      if (v.camara.isPerspectiveCamera) {
        v.camara.aspect = w / h
        v.camara.updateProjectionMatrix()
      }
      // Los tableros de dardos comparten escena: el tick (animaciones) solo corre una vez por cuadro.
      if (v.escena.userData.tick === reloj) { /* ya animada */ } else {
        v.escena.userData.tick = reloj
        v.tick(dt, reloj, r)
      }
      renderer.render(v.escena, v.camara)
      dibujadas++
    }
    cuadros++
    if (dibujadas > 0) alPintar?.(ahora, lienzo)
    if (!destruido) marco = requestAnimationFrame(bucle)
  }
  marco = requestAnimationFrame(bucle)
  return motor
}
