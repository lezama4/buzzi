// Vista 3D de los Karts: el circuito que genera el servidor, visto desde arriba en perspectiva inclinada.
// Mundo: x = x del circuito 2D, z = y del circuito 2D (misma escala), y = altura.
import {
  THREE, crearEscena, crearEtiquetas, quitarGrupo, caja3d, colocar, suavizar, Interpolador, liberarArbol,
} from './carreras3d.js'

const MEDIO_ASFALTO = 36
const MEDIO_BORDE = 42
const PASOS = 280

function crono(ms) {
  const segundos = Math.floor(ms / 1000)
  return Math.floor(segundos / 60) + ':' + String(segundos % 60).padStart(2, '0')
}

// Cinta que sigue la trazada: dos vértices por muestra, a ±medio ancho del centro.
function cinta(escena, circuito, posicion, medio, y, colorDe) {
  const lateral = medio / 21
  const posiciones = []
  const colores = []
  const indices = []
  for (let i = 0; i <= PASOS; i++) {
    const distancia = circuito.longitud * i / PASOS
    const a = posicion(circuito, distancia, -lateral)
    const b = posicion(circuito, distancia, lateral)
    posiciones.push(a.x, y, a.y, b.x, y, b.y)
    const color = new THREE.Color(colorDe(i))
    colores.push(color.r, color.g, color.b, color.r, color.g, color.b)
    if (i < PASOS) indices.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2)
  }
  const geometria = new THREE.BufferGeometry()
  geometria.setAttribute('position', new THREE.Float32BufferAttribute(posiciones, 3))
  geometria.setAttribute('color', new THREE.Float32BufferAttribute(colores, 3))
  geometria.setIndex(indices)
  geometria.computeVertexNormals()
  const material = new (escena.basico ? THREE.MeshBasicMaterial : THREE.MeshLambertMaterial)({ vertexColors: true, side: THREE.DoubleSide })
  return new THREE.Mesh(geometria, material)
}

function azarSemilla(texto) {
  let semilla = 0
  for (const letra of texto) semilla = (semilla * 31 + letra.charCodeAt(0)) >>> 0
  return () => (semilla = (semilla * 48271) % 2147483647) / 2147483647
}

function construirCircuito(escena, circuito, posicion) {
  const g = new THREE.Group()
  colocar(caja3d(escena, 1800, 1, 1400, '#2c6b4f'), 440, -1, 300, g)
  g.add(cinta(escena, circuito, posicion, MEDIO_BORDE, .1, i => (Math.floor(i / 3) % 2 ? '#e24b4b' : '#f7f1e6')))
  g.add(cinta(escena, circuito, posicion, MEDIO_ASFALTO, .4, i => (i % 8 < 4 ? '#3a4552' : '#404b59')))
  g.add(cinta(escena, circuito, posicion, 1.6, .6, i => (i % 6 < 3 ? '#9fb0bf' : '#3d4854')))

  // Parrilla de salida a cuadros.
  const salida = posicion(circuito, 0, 0)
  const parrilla = new THREE.Group()
  for (let fila = 0; fila < 2; fila++) for (let col = 0; col < 8; col++) {
    colocar(caja3d(escena, 6, .3, MEDIO_ASFALTO * 2 / 8, (fila + col) % 2 ? '#101820' : '#ffffff'), fila * 6 - 3, .7, (col - 3.5) * MEDIO_ASFALTO * 2 / 8, parrilla)
  }
  parrilla.position.set(salida.x, 0, salida.y)
  parrilla.rotation.y = -salida.angulo
  g.add(parrilla)

  // Árboles low-poly lejos de la pista (instanciados: dos llamadas de dibujo en total).
  const muestras = Array.from({ length: 120 }, (_, i) => posicion(circuito, circuito.longitud * i / 120, 0))
  const azar = azarSemilla(circuito.id)
  const arboles = []
  for (let intento = 0; intento < 400 && arboles.length < 34; intento++) {
    const x = 10 + azar() * 860
    const z = 10 + azar() * 560
    if (muestras.every(m => Math.hypot(m.x - x, m.y - z) > 70)) arboles.push([x, z])
  }
  const copas = new THREE.InstancedMesh(new THREE.ConeGeometry(11, 30, 6), escena.material('#1f8a52'), arboles.length)
  const troncos = new THREE.InstancedMesh(new THREE.CylinderGeometry(2.5, 3, 10, 5), escena.material('#7a5232'), arboles.length)
  const matriz = new THREE.Matrix4()
  arboles.forEach(([x, z], i) => {
    copas.setMatrixAt(i, matriz.setPosition(x, 25, z))
    troncos.setMatrixAt(i, matriz.setPosition(x, 5, z))
  })
  g.add(copas, troncos)

  const animados = []
  for (const e of circuito.elementos) {
    const { x, y, angulo } = posicion(circuito, e.distancia, e.lateral)
    const pieza = new THREE.Group()
    pieza.position.set(x, 0, y)
    pieza.rotation.y = -angulo
    if (e.tipo === 'charco') {
      const charco = new THREE.Mesh(new THREE.CircleGeometry(15, 14), escena.material('#3d9be0', { opacidad: .85 }))
      charco.rotation.x = -Math.PI / 2
      charco.scale.y = .65
      colocar(charco, 0, .9, 0, pieza)
    } else if (e.tipo === 'rampa') {
      const losa = colocar(caja3d(escena, 24, 3, 22, '#f2b964'), 0, 4, 0, pieza)
      losa.rotation.z = .22
      for (const z of [-5, 5]) colocar(caja3d(escena, 24.2, 3.2, 3, '#7a4a32'), 0, 4, z, pieza).rotation.z = .22
    } else {
      const cubo = colocar(caja3d(escena, 11, 11, 11, '#6edef1', { emisivo: '#1a7f99' }), 0, 12, 0, pieza)
      animados.push(cubo)
    }
    g.add(pieza)
  }
  g.userData.animados = animados
  return g
}

function crearKart(escena, color) {
  const g = new THREE.Group()
  colocar(caja3d(escena, 24, 6, 13, color), 0, 6, 0, g)
  colocar(caja3d(escena, 9, 4, 11, color), 13, 5, 0, g)
  colocar(caja3d(escena, 7, 5, 8, '#f5ffff'), -3, 11, 0, g)
  colocar(new THREE.Mesh(new THREE.SphereGeometry(4, 8, 6), escena.material('#ffd9b8')), -3, 17, 0, g)
  for (const x of [-8, 9]) for (const z of [-8.5, 8.5]) {
    const rueda = colocar(new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 4, 8), escena.material('#10151f')), x, 4.2, z, g)
    rueda.rotation.x = Math.PI / 2
  }
  colocar(caja3d(escena, 3, 8, 16, '#10151f'), -13, 9, 0, g)
  const escudo = colocar(new THREE.Mesh(new THREE.SphereGeometry(18, 12, 8), escena.material('#9ff6ff', { opacidad: .35 })), 0, 9, 0, g)
  escudo.visible = false
  g.userData.escudo = escudo
  return g
}

export default function montar3d(contenedor, _api, calidad, alPerder, posicion) {
  const plato = document.createElement('section')
  plato.className = 'karts-plato'
  const cabecera = document.createElement('header')
  cabecera.className = 'karts-cabecera'
  const titulo = Object.assign(document.createElement('strong'), { className: 'karts-titulo', textContent: 'Karts' })
  const subtitulo = Object.assign(document.createElement('span'), { className: 'karts-rotulo', textContent: '' })
  const reloj = Object.assign(document.createElement('span'), { className: 'karts-reloj' })
  cabecera.append(titulo, subtitulo, reloj)
  const zona = document.createElement('div')
  zona.className = 'karts-escena'
  const mapa = document.createElement('figure')
  mapa.className = 'karts-mapa'
  const caja = document.createElement('div')
  caja.className = 'v3d-escena v3d-karts'
  const anuncio = document.createElement('div')
  anuncio.className = 'karts-anuncio'
  mapa.append(caja, anuncio)
  const panel = document.createElement('aside')
  panel.className = 'karts-panel'
  const marcador = Object.assign(document.createElement('h2'), { className: 'karts-posiciones', textContent: 'POSICIONES' })
  const lista = Object.assign(document.createElement('ol'), { className: 'karts-lista' })
  const leyenda = Object.assign(document.createElement('p'), { className: 'karts-leyenda', textContent: '◇ Caja · ▰ Rampa · ● Charco' })
  panel.append(marcador, lista, leyenda)
  zona.append(mapa, panel)
  plato.append(cabecera, zona)
  contenedor.append(plato)

  const escena = crearEscena(caja, calidad, { fov: 42, fondo: '#12344a', alPerder })
  const etiquetas = crearEtiquetas(caja, escena)
  const interpolador = new Interpolador()
  const karts = new Map()
  const peligros = []
  let estado
  let grupoCircuito
  let idCircuito
  let clave

  // Cámara fija, alta e inclinada, que encuadra todo el circuito.
  escena.camera.position.set(440, 430, 300 + 345)
  escena.camera.lookAt(440, 0, 310)

  escena.alCuadro((dt, ahora) => {
    if (!estado) return
    const tiempo = ahora / 1000
    for (const cubo of grupoCircuito?.userData.animados ?? []) {
      cubo.rotation.y = tiempo * 2
      cubo.position.y = 12 + Math.sin(tiempo * 3) * 2
    }
    const ids = new Set()
    estado.clasificacion.forEach((k, indice) => {
      ids.add(k.id)
      const v = interpolador.leer(k.id, ahora)
      const malla = karts.get(k.id)
      if (!v || !malla) return
      const { x, y, angulo } = posicion(estado.circuito, v.distancia, v.lateral)
      malla.position.x = x
      malla.position.z = y
      malla.position.y = suavizar(malla.position.y, k.aire ? 11 : 0, dt, 12)
      malla.rotation.y = -angulo
      malla.userData.escudo.visible = Boolean(k.escudo)
      etiquetas.poner(k.id, `${indice + 1} ${k.nombre || ''}`, k.color || '#fff', new THREE.Vector3(x, malla.position.y + 30 + (indice % 2) * 14, y))
    })
    etiquetas.conservar(ids)
    estado.peligros.forEach((p, i) => {
      const malla = peligros[i]
      if (!malla) return
      const destino = posicion(estado.circuito, p.distancia, p.lateral)
      const lejos = Math.hypot(malla.position.x - destino.x, malla.position.z - destino.y) > 80
      const k = lejos ? 1000 : 22
      malla.position.x = suavizar(malla.position.x, destino.x, dt, k)
      malla.position.z = suavizar(malla.position.z, destino.y, dt, k)
    })
  })

  function ajustarPeligros(lista_) {
    while (peligros.length < lista_.length) {
      const malla = new THREE.Mesh(new THREE.SphereGeometry(6, 8, 6), escena.material('#ffffff'))
      malla.position.y = 6
      escena.scene.add(malla)
      peligros.push(malla)
    }
    peligros.forEach((malla, i) => {
      malla.visible = i < lista_.length
      if (i >= lista_.length) return
      const platano = lista_[i].tipo === 'platano'
      malla.material = escena.material(platano ? '#ffd95b' : '#f2fbff')
      malla.scale.set(platano ? 1.3 : 1, platano ? .6 : 1, platano ? 1.3 : 1)
    })
  }

  return {
    actualizar(nuevo) {
      if (!nuevo?.circuito) return
      const ahora = performance.now()
      if (nuevo.circuito.id !== idCircuito) {
        idCircuito = nuevo.circuito.id
        if (grupoCircuito) quitarGrupo(escena, grupoCircuito)
        grupoCircuito = construirCircuito(escena, nuevo.circuito, posicion)
        escena.scene.add(grupoCircuito)
        interpolador.entradas.clear()
      }
      const ids = new Set(nuevo.clasificacion.map(k => k.id))
      for (const [id, malla] of karts) {
        if (ids.has(id)) continue
        quitarGrupo(escena, malla)
        karts.delete(id)
      }
      for (const k of nuevo.clasificacion) {
        if (!karts.has(k.id)) {
          const malla = crearKart(escena, k.color || '#ffffff')
          karts.set(k.id, malla)
          escena.scene.add(malla)
        }
        interpolador.fijar(k.id, { distancia: k.distancia, lateral: k.lateral }, ahora)
      }
      estado = nuevo
      ajustarPeligros(nuevo.peligros)
      reloj.textContent = crono(nuevo.cronometro)
      anuncio.hidden = nuevo.etapa === 'carrera'
      anuncio.textContent = nuevo.etapa === 'salida' ? String(nuevo.salida) : '¡META!'
      const posiciones = nuevo.clasificacion.map(({ id, vuelta, llegada }) => [id, vuelta, llegada])
      const siguienteClave = JSON.stringify([posiciones, nuevo.resultados])
      if (siguienteClave === clave) return
      clave = siguienteClave
      lista.replaceChildren(...nuevo.clasificacion.map((kart, i) => {
        const fila = document.createElement('li')
        fila.className = 'karts-fila'
        const puesto = nuevo.resultados.find(r => r.jugadorId === kart.id)?.puesto ?? i + 1
        const vuelta = kart.llegada !== null ? 'META' : nuevo.etapa === 'meta' ? 'Sin meta' : `${kart.vuelta}/${nuevo.vueltas}`
        const a = Object.assign(document.createElement('strong'), { className: 'karts-puesto', textContent: `${puesto}º` })
        const b = Object.assign(document.createElement('span'), { className: 'karts-nombre', textContent: `${kart.avatar || '●'} ${kart.nombre}` })
        const c = Object.assign(document.createElement('small'), { className: 'karts-vuelta', textContent: vuelta })
        fila.append(a, b, c)
        fila.style.borderLeftColor = kart.color
        return fila
      }))
    },
    desmontar() {
      escena.alCuadro = () => {}
      etiquetas.liberar()
      liberarArbol(escena.scene)
      escena.liberar()
      plato.remove()
    },
  }
}
