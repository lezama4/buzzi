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
const ELEVACION = 55 * Math.PI / 180

const lambert = color => new THREE.MeshLambertMaterial({ color })
const basico = color => new THREE.MeshBasicMaterial({ color })

function caja(w, h, d, material, x = 0, y = 0, z = 0) {
  const pieza = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  pieza.position.set(x, y, z)
  return pieza
}

// Libera geometrías, materiales y texturas de una escena.
function liberar(escena) {
  escena.traverse(objeto => {
    objeto.geometry?.dispose()
    for (const material of [].concat(objeto.material ?? [])) {
      material.map?.dispose()
      material.dispose()
    }
    objeto.dispose?.()
  })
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
  lienzo.width = lienzo.height = 64
  const c = lienzo.getContext('2d')
  c.fillStyle = color
  c.font = 'bold 40px sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(texto, 32, 34)
  return new THREE.CanvasTexture(lienzo)
}

function numero(cache, texto, color, lado) {
  const clave = texto + color
  if (!cache.has(clave)) cache.set(clave, new THREE.MeshBasicMaterial({ map: textura(texto, color), transparent: true }))
  return new THREE.Mesh(new THREE.PlaneGeometry(lado, lado), cache.get(clave))
}

// Reparto decorativo fijo (nada de azar: no afecta al juego y las pruebas lo prohíben).
const repartir = n => (Math.sin(n * 12.9898) * 43758.5453) % 1 * .5 + .5

function suavizar(dt, velocidad = 3) { return 1 - Math.exp(-dt * velocidad) }

// ───────────── Recinto ferial nocturno (feria, tómbola, tickets, premios) ─────────────
function crearRecinto(motor, estado, el) {
  const q = motor.ajustes
  const escena = new THREE.Scene()
  escena.background = new THREE.Color(NOCHE)
  escena.fog = new THREE.Fog(NOCHE, 18, 48)
  escena.add(new THREE.HemisphereLight('#8fa4ff', '#3a2440', 1.2))
  const sol = new THREE.DirectionalLight('#ffd9a8', .9)
  sol.position.set(-4, 8, 6)
  escena.add(sol)
  const camara = new THREE.PerspectiveCamera(48, 1, .1, 80)
  const suelo = new THREE.Mesh(new THREE.PlaneGeometry(80, 50), lambert('#2d2a4a'))
  suelo.rotation.x = -Math.PI / 2
  escena.add(suelo)

  const lista = estado.etapa === 'feria' ? estado.atracciones : [{ id: 'globos' }, { id: 'diana' }, { id: 'camellos' }]
  const separacion = 5.4
  const casetas = new THREE.Group()
  const posX = i => (i - (lista.length - 1) / 2) * separacion
  lista.forEach((atraccion, i) => {
    const color = COLOR_CASETA[atraccion.id] ?? '#ffffff'
    const g = new THREE.Group()
    g.position.x = posX(i)
    g.add(caja(4, 1.1, 1.4, lambert('#5a3a3a'), 0, .55, 0), caja(4, 3, .2, lambert('#3b3560'), 0, 1.5, -.8),
      caja(.15, 3.3, .15, lambert('#d9c7a0'), -1.9, 1.65, .6), caja(.15, 3.3, .15, lambert('#d9c7a0'), 1.9, 1.65, .6),
      caja(3.4, .75, .15, basico(color), 0, 3.85, -.4))
    for (let k = 0; k < 8; k++) {
      const franja = caja(.5, .1, 1.7, lambert(k % 2 ? '#fff2d6' : color), -1.75 + k * .5, 3.25, .05)
      franja.rotation.x = .3
      g.add(franja)
    }
    if (atraccion.id === 'globos') {
      for (let k = 0; k < 7; k++) {
        const globo = new THREE.Mesh(new THREE.SphereGeometry(.28, 8, 6), lambert(COLORES_JUGADOR[k % 5]))
        globo.position.set(-1.5 + k * .5, 1.9 + (k % 2) * .5, -.6)
        g.add(globo)
      }
    } else if (atraccion.id === 'diana') {
      for (const [r, c, z] of [[.8, '#c65868', 0], [.55, '#f5e5c1', .02], [.3, '#253c5c', .04], [.1, '#ef8280', .06]]) {
        const disco = new THREE.Mesh(new THREE.CylinderGeometry(r, r, .06, 20), lambert(c))
        disco.rotation.x = Math.PI / 2
        disco.position.set(0, 1.9, -.65 + z)
        g.add(disco)
      }
    } else if (atraccion.id === 'camellos') {
      for (const x of [-1.1, 0, 1.1]) {
        const c = camello(COLORES_JUGADOR[Math.round(x + 1.1)])
        c.grupo.scale.setScalar(.55)
        c.grupo.position.set(x, 1.1, 0)
        g.add(c.grupo)
      }
    } else {
      for (const [x, c] of [[-1, '#ff9ad5'], [0, '#6bc7ff'], [1, '#ffd166']]) g.add(caja(.7, .6, .6, lambert(c), x, 1.4, 0))
    }
    casetas.add(g)
  })
  escena.add(casetas)

  // Guirnaldas: dos cables a lo ancho y otro entre cada par de postes.
  const ancho = posX(lista.length - 1) + 2.8
  const luces = []
  const hileras = [[-ancho, 3.9, 1.8, ancho, 3.9, 1.8, 1.1, 26], [-ancho, 4.6, -1.6, ancho, 4.6, -1.6, 1.3, 26]]
  for (const [x0, y0, z0, x1, y1, z1, caida, n] of hileras) {
    const { cable, puntos } = guirnalda(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1), caida, n)
    escena.add(cable)
    luces.push(...puntos)
  }
  // Noria al fondo, con bombillas en el aro.
  const noria = new THREE.Group()
  noria.position.set(ancho * .7 + 2, 5.2, -12)
  noria.add(new THREE.Mesh(new THREE.TorusGeometry(4, .08, 4, 28), lambert('#c9b8ff')))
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
  escena.add(caja(.3, 5.4, .3, lambert('#8f7fb8'), noria.position.x, 2.6, -12.2))

  const lucesFeria = bombillas(luces, q.bombillas)
  escena.add(lucesFeria.malla)
  // Estrellas.
  const estrellas = new Float32Array(150 * 3)
  for (let i = 0; i < 150; i++) estrellas.set([(repartir(i) - .5) * 90, 8 + repartir(i + 200) * 20, -20 - repartir(i + 400) * 10], i * 3)
  const cielo = new THREE.BufferGeometry()
  cielo.setAttribute('position', new THREE.BufferAttribute(estrellas, 3))
  escena.add(new THREE.Points(cielo, new THREE.PointsMaterial({ color: '#fff4d0', size: .14 })))

  // Estantería de premios para la tómbola.
  const estante = new THREE.Group()
  if (estado.etapa === 'tombola') {
    casetas.visible = false
    estante.position.z = 2
    const regalos = estado.premios ?? []
    for (let fila = 0; fila < 3; fila++) estante.add(caja(8, .15, 1.2, lambert('#6b4a3a'), 0, .9 + fila * 1.25, 0))
    estante.add(caja(.2, 4, 1.2, lambert('#6b4a3a'), -4, 2, 0), caja(.2, 4, 1.2, lambert('#6b4a3a'), 4, 2, 0),
      caja(8, 4, .1, lambert('#3b3560'), 0, 2, -.6))
    regalos.forEach((_, i) => {
      const fila = Math.floor(i / 4)
      const x = -2.7 + (i % 4) * 1.8
      const color = COLORES_JUGADOR[i % 5]
      const regalo = new THREE.Group()
      regalo.position.set(x, 1.3 + (2 - Math.min(fila, 2)) * 1.25, 0)
      regalo.add(caja(.9, .75, .75, lambert(color)), caja(.94, .12, .79, lambert('#fff2d6'), 0, 0, 0),
        caja(.12, .79, .79, lambert('#fff2d6')))
      estante.add(regalo)
    })
    escena.add(estante)
  }

  // Confeti para la entrega de premios.
  let confeti
  const trozos = 120
  const tr = Array.from({ length: trozos }, (_, i) => new THREE.Vector3((repartir(i) - .5) * 18, repartir(i + 300) * 9, -1 + repartir(i + 600) * 9))
  if (estado.etapa === 'celebracion') {
    confeti = new THREE.InstancedMesh(new THREE.BoxGeometry(.14, .02, .09), basico('#ffffff'), trozos)
    tr.forEach((_, i) => confeti.setColorAt(i, COLORES_BOMBILLA[i % 5]))
    escena.add(confeti)
  }

  // Cámara: se acerca a la caseta elegida; en otras etapas, plano general con balanceo lento.
  const posicion = new THREE.Vector3(0, 3, 12)
  const mira = new THREE.Vector3(0, 1.8, 0)
  let primera = true
  let seleccion = estado.seleccion
  const matriz = new THREE.Matrix4()
  const objetivo = { pos: new THREE.Vector3(), mira: new THREE.Vector3() }
  return {
    el: el ?? motor.plato, escena, camara,
    actualizar(dato) { seleccion = dato.seleccion },
    tick(dt, t) {
      if (estado.etapa === 'feria') {
        const x = posX(Math.max(0, lista.findIndex(({ id }) => id === seleccion)))
        objetivo.pos.set(x, 3.3, 10.6)
        objetivo.mira.set(x, 1.9, 0)
      } else if (estado.etapa === 'tombola') {
        objetivo.pos.set(0, 2.6, 8.4)
        objetivo.mira.set(0, 2.1, 2)
      } else {
        objetivo.pos.set(Math.sin(t * .18) * 3, 3.4, 11.5)
        objetivo.mira.set(Math.sin(t * .18) * 1.5, 2, 0)
      }
      const k = primera ? 1 : suavizar(dt, 2.6)
      primera = false
      posicion.lerp(objetivo.pos, k)
      mira.lerp(objetivo.mira, k)
      camara.position.copy(posicion)
      camara.lookAt(mira)
      lucesFeria.tick(t)
      lucesNoria.tick(t + 2)
      noria.rotation.z = t * .12
      cabinas.forEach((cabina, i) => {
        const a = i / 8 * Math.PI * 2
        cabina.position.set(Math.cos(a) * 4, Math.sin(a) * 4 - .4, 0)
        cabina.rotation.z = -noria.rotation.z
      })
      estante.children.forEach((hijo, i) => { if (hijo.children.length) hijo.rotation.y = Math.sin(t * .8 + i) * .25 })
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
  const tableros = new Map()
  const luces = []

  const construirDiana = grupo => {
    const w = Math.PI * 2 / disp.sectores.length
    disp.sectores.forEach((valor, i) => {
      // El servidor mide los ángulos con y hacia abajo; en 3D el eje y sube, así que se invierte el sentido.
      const desde = -(disp.giro + (i + 1) * w)
      const par = i % 2 === 0
      const sector = new THREE.Mesh(new THREE.CircleGeometry(.93, 8, desde, w), basico(par ? '#253c5c' : '#f5e5c1'))
      const premio = par ? '#3f987c' : '#c65868'
      const aro1 = new THREE.Mesh(new THREE.RingGeometry(.48, .57, 8, 1, desde, w), basico(premio))
      const aro2 = new THREE.Mesh(new THREE.RingGeometry(.84, .93, 8, 1, desde, w), basico(premio))
      aro1.position.z = aro2.position.z = .01
      const cifra = numero(cache, String(valor), par ? '#fff1db' : '#102236', .2)
      const medio = desde + w / 2
      cifra.position.set(Math.cos(medio) * .7, Math.sin(medio) * .7, .02)
      grupo.add(sector, aro1, aro2, cifra)
    })
    const bull = new THREE.Mesh(new THREE.CircleGeometry(.15, 16), basico('#3e9877'))
    const centro = new THREE.Mesh(new THREE.CircleGeometry(.08, 16), basico('#ef8280'))
    bull.position.z = .02
    centro.position.z = .03
    grupo.add(bull, centro)
  }

  const globos = new Map()
  const construirGlobos = (grupo, jugadorId) => {
    for (const g of disp.globos) {
      const cuerpo = new THREE.Mesh(new THREE.SphereGeometry(g.radio, 12, 8), lambert(COLORES_JUGADOR[g.puntos / 10 - 1]))
      cuerpo.scale.set(1, 1.15, .7)
      cuerpo.position.set(g.x, -g.y, .08)
      const cifra = numero(cache, String(g.puntos), '#142139', g.radio * 1.3)
      cifra.position.set(0, 0, g.radio * 1.06)
      cuerpo.add(cifra)
      const cuerda = new THREE.Line(new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(g.x, -g.y - g.radio * 1.15, .08), new THREE.Vector3(g.x, -g.y - g.radio * 1.15 - .24, .08)]), hilo)
      grupo.add(cuerpo, cuerda)
      globos.set(jugadorId + g.id, { cuerpo, cuerda, estallaA: 0, roto: false })
    }
  }

  estado.jugadores.forEach((jugador, i) => {
    const grupo = new THREE.Group()
    grupo.position.x = i * SEPARACION
    grupo.add(caja(4.6, 4.6, .05, lambert('#2a1d44'), 0, 0, -.05))
    if (disp.tipo === 'diana') construirDiana(grupo)
    else construirGlobos(grupo, jugador.id)
    const aro = Array.from({ length: 26 }, (_, k) => new THREE.Vector3(Math.cos(k / 26 * 6.2832) * 1.18, Math.sin(k / 26 * 6.2832) * 1.18, .05))
    const hilera = bombillas(aro, q.bombillas)
    grupo.add(hilera.malla)
    luces.push(hilera)
    escena.add(grupo)
    const camara = new THREE.PerspectiveCamera(40, 1, .1, 30)
    camara.position.set(i * SEPARACION, 0, 3.15)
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
        const primera = t.disparo === undefined
        if (tiro?.disparo !== t.disparo && tiro && tiro.x !== null) {
          const dardo = nuevoDardo()
          const destino = new THREE.Vector3(t.grupo.position.x + tiro.x, -tiro.y, .02)
          if (primera) {
            dardo.position.copy(destino)
            dardo.lookAt(destino.x, destino.y, -1)
          } else t.vuelos.push({ dardo, destino, desde: ahora })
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
      for (const hilera of luces) hilera.tick(t)
      for (const tab of tableros.values()) {
        for (const v of tab.vuelos) {
          const u = Math.min(1, (t - v.desde) / DURACION)
          const e = 1 - (1 - u) * (1 - u)
          const origen = new THREE.Vector3(v.destino.x * .6, -1.9, 2.5)
          v.dardo.position.lerpVectors(origen, v.destino, e)
          v.dardo.position.y += Math.sin(Math.PI * e) * .3
          v.dardo.lookAt(v.destino)
          v.listo = u >= 1
          if (v.listo) v.dardo.position.copy(v.destino)
        }
        tab.vuelos = tab.vuelos.filter(v => !v.listo)
      }
      for (const g of globos.values()) {
        if (!g.roto) continue
        const fase = g.estallaA < 0 ? 2 : (t - g.estallaA) / .12
        if (fase < 0) continue
        g.cuerpo.visible = g.cuerda.visible = fase < 1 && fase >= 0
        if (fase < 1) g.cuerpo.scale.set(1 + fase * .45, 1.15 + fase * .45, .7)
      }
    },
  }
}

// ───────────── Camellos: carriles 3D alineados con las filas HTML ─────────────
// Figura de madera pintada para la carrera; la decoración de la feria no usa este modelo.
function dromedarioCarrera(color) {
  const grupo = new THREE.Group()
  const pintura = lambert(color)
  const sombraPintura = lambert(new THREE.Color(color).multiplyScalar(.7))
  const oscuro = lambert('#354052')
  const metal = lambert('#c7ad79')
  function ovalo(nombre, x, y, z, rx, ry, rz, material) {
    const pieza = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), material)
    pieza.name = nombre
    pieza.position.set(x, y, z)
    pieza.scale.set(rx, ry, rz)
    grupo.add(pieza)
    return pieza
  }
  ovalo('cuerpo', -.08, .62, 0, .44, .25, .22, pintura)
  ovalo('joroba', -.12, .88, 0, .19, .23, .18, pintura)
  const cuello = new THREE.Mesh(new THREE.CylinderGeometry(.085, .13, .52, 10), pintura)
  cuello.name = 'cuello'
  cuello.position.set(.37, .85, 0)
  cuello.rotation.z = -.35
  grupo.add(cuello)
  ovalo('cabeza', .51, 1.11, 0, .18, .13, .13, pintura)
  ovalo('hocico', .70, 1.07, 0, .19, .09, .11, pintura)
  for (const z of [-.08, .08]) {
    ovalo('oreja', .46, 1.23, z, .05, .09, .04, pintura)
    ovalo('ojo', .54, 1.13, z * 1.6, .025, .028, .016, oscuro)
  }
  const cola = caja(.045, .30, .045, sombraPintura, -.49, .57, 0)
  cola.rotation.z = -.38
  grupo.add(cola)
  const manta = caja(.27, .035, .30, metal, -.10, .79, 0)
  manta.name = 'manta-mecanica'
  grupo.add(manta)
  // El patín y la sombra dejan claro que es una figura mecánica sobre su guía.
  const guia = caja(.82, .055, .14, metal, -.05, .06, 0)
  guia.name = 'patin'
  grupo.add(guia)
  const sombra = new THREE.Mesh(new THREE.CircleGeometry(.46, 24),
    new THREE.MeshBasicMaterial({ color: '#1b1420', transparent: true, opacity: .35, depthWrite: false }))
  sombra.name = 'sombra'
  sombra.rotation.x = -Math.PI / 2
  sombra.position.set(-.05, .015, 0)
  sombra.scale.set(1, .40, 1)
  grupo.add(sombra)
  const piernas = [[.19, .10], [.19, -.10], [-.31, .10], [-.31, -.10]].map(([x, z]) => {
    const pivote = new THREE.Group()
    pivote.name = 'pierna-articulada'
    pivote.position.set(x, .48, z)
    pivote.add(caja(.095, .37, .095, sombraPintura, 0, -.18, 0), caja(.14, .075, .13, oscuro, .025, -.36, 0))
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
  const luz = new THREE.Group()
  escena.add(luz)
  const fondo = caja(1, .12, 1, lambert('#513626'))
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
  const bolas = estado.jugadores.map((_, i) => {
    const bola = new THREE.Mesh(new THREE.SphereGeometry(.09, 12, 8), lambert(COLORES_JUGADOR[i % 5]))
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
    const suelo = caja(1, .06, 1, lambert(i % 2 ? '#8a6a48' : '#9c7a52'))
    const guia = caja(1, .035, .045, lambert('#3d3140'))
    guia.name = 'guia-mecanica'
    const referencias = [0, 1, 2].map(() => caja(.025, .02, 1, lambert('#f5dfb3')))
    referencias.forEach(marca => { marca.name = 'referencia-carrera' })
    const frontal = caja(1, .14, .09, borde)
    frontal.name = 'marco-relieve-frontal'
    const posterior = caja(1, .11, .08, borde)
    posterior.name = 'marco-relieve-posterior'
    const laterales = [0, 1].map(() => caja(.09, .16, 1, madera))
    const { grupo, piernas } = dromedarioCarrera(COLORES_JUGADOR[i % 5])
    const bombillas = Array.from({ length: 5 }, () => {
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
        marca.position.set(izq + (der - izq) * (indice + 1) / 4, .06, c.zfila)
        marca.scale.z = Math.max(.15, alto - .16)
      })
      c.bombillas.forEach((bombilla, indice) => {
        bombilla.position.set(izq + (der - izq) * (.08 + indice * .21), .12, c.zfila + alto * .45)
      })
      c.escala = Math.min(1.4, Math.max(.45, pista.height * 1.1 / PIXELES_POR_UNIDAD / .8))
      // El camello es alto: se retrasa un poco para que su cuerpo quede en el centro de la fila.
      c.z = c.zfila + .55 * c.escala * .84 * Math.cos(ELEVACION) / Math.sin(ELEVACION) + .02
      c.grupo.scale.set(c.escala, c.escala * .84, c.escala * .60)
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
        bolas[indice].position.z = jugador?.rodando ? -.06 + .08 * Math.sin(t * 8) : 0
        const avance = Math.max(0, Math.min(1, (jugador?.pasos ?? 0) / datos.disposicion.meta))
        const inicio = c.izq + .55 * c.escala
        const final = Math.max(inicio, c.der - .86 * c.escala)
        const objetivo = inicio + (final - inicio) * avance
        c.x = c.x === undefined ? objetivo : c.x + (objetivo - c.x) * suavizar(dt, 4)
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
export function crearMotor(plato, calidad, alFallar) {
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
  const ajustar = () => renderer.setSize(plato.clientWidth, plato.clientHeight)
  ajustar()
  const observador = new ResizeObserver(ajustar)
  observador.observe(plato)
  let destruido = false
  lienzo.addEventListener('webglcontextlost', evento => {
    evento.preventDefault()
    // Al destruir el motor nosotros forzamos la pérdida: eso no es un fallo.
    if (!destruido) alFallar?.()
  })

  let vistas = []
  let escenas = []
  let reloj = 0
  let ultimo = performance.now()
  let marco
  let cuadros = 0
  const motor = {
    plato, ajustes, zonaCamellos: null,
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
      destruido = true
      cancelAnimationFrame(marco)
      observador.disconnect()
      motor.limpiar()
      renderer.dispose()
      renderer.forceContextLoss()
      lienzo.remove()
    },
  }

  function bucle(ahora) {
    marco = requestAnimationFrame(bucle)
    const dt = Math.min(.1, (ahora - ultimo) / 1000)
    ultimo = ahora
    reloj += dt
    const cr = lienzo.getBoundingClientRect()
    // Los rectángulos de la TV ya incluyen el zoom de la escena.
    const k = cr.width ? lienzo.clientWidth / cr.width : 1
    renderer.setScissorTest(false)
    renderer.clear()
    renderer.setScissorTest(true)
    let tickDardos = false
    for (const v of vistas) {
      const r = v.el?.getBoundingClientRect()
      if (!r || r.width < 2 || r.height < 2) continue
      let x = Math.max(0, r.left - cr.left)
      let y = Math.max(0, r.top - cr.top)
      let w = Math.min(r.width, cr.width - x)
      let h = Math.min(r.height, cr.height - y)
      if (w < 2 || h < 2) continue
      if (v.esCamellos) {
        const tamano = renderer.getSize(new THREE.Vector2())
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
    }
    cuadros++
  }
  marco = requestAnimationFrame(bucle)
  return motor
}
