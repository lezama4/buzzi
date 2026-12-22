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
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, movil ? .75 : 1))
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
    const eje = THREE.MathUtils.clamp(figura.position.x * .5, -.35, .35)
    const ojo = { x: eje, y: 4.4, z: -actual.distancia + 8 }
    const mira = { x: eje, y: 0, z: -actual.distancia - 7 }
    const reducida = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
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
      for (const [id, figura] of corredores) figura.userData.marcador.visible = id === vista.id
      actualizarIndicador(vista, camara, corredores.get(vista.id), actual)
      // Cada cámara ve las señales próximas a su corredor, no las del líder o rezagado.
      for (const m of monedas) m.visible = m.userData.distancia > actual.distancia - 2
      for (const senal of senales) senal.visible = estado.fase === 'corriendo' && senalVisible(senal.userData.distancia, actual.distancia)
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
    const poses = distribuirCoincidentes(estado.corredores, interpolador, ahora)
    for (const c of estado.corredores) {
      const actual = interpolador.leer(c.id, ahora)
      const malla = corredores.get(c.id)
      if (!actual || !malla) continue
      const pose = poses.get(c.id) ?? { desplazamiento: 0, escala: 1 }
      const x = carrilX(actual.carril) + pose.desplazamiento
      malla.scale.setScalar(pose.escala)
      let y = 0
      const inicio = saltos.get(c.id)
      if (inicio !== undefined) {
        const t = (tiempo - inicio) / DURACION_SALTO
        if (t >= 1) saltos.delete(c.id)
        else y = Math.sin(Math.PI * t) * 1.4
      }
      malla.position.set(x, y, -actual.distancia)
      const parado = c.llegada !== null && c.llegada !== undefined
      const paso = parado ? 0 : Math.sin(tiempo * 14)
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
      construirPista(nuevo.pista)
      camaras.clear()
      interpolador.entradas.clear()
    }
    const ids = new Set(nuevo.corredores.map(c => c.id))
    for (const [id, malla] of corredores) {
      if (ids.has(id)) continue
      quitarGrupo(escena, malla)
      corredores.delete(id)
      camaras.delete(id)
    }
    for (const c of nuevo.corredores) {
      if (!corredores.has(c.id)) {
        const malla = crearCorredor(escena, c.color || '#ffffff')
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
    desmontar() { renderer.render = renderizar; escena.liberar() },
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
  titulo.textContent = '🏁 HUIDA POR CARRILES'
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
          elemento.append(nombre)
          return { id: c.id, elemento, nombre }
        })
        lista = document.createElement('ol')
        lista.className = 'carriles-multiclasificacion'
        const ranking = document.createElement('div')
        ranking.className = 'carriles-multiranking'
        ranking.append(lista)
        cuadricula.replaceChildren(...celdas.map(c => c.elemento), ...(orden.length === 5 ? [ranking] : []))
        mundo.vistas(celdas)
      }
      for (const celda of celdas) {
        const c = estado.corredores.find(corredor => corredor.id === celda.id)
        const progreso = estado.modo === 'monedas' ? `🪙 ${c.monedas}` : `${Math.round(c.distancia)} / ${estado.pista.meta} m · 🪙 ${c.monedas}`
        celda.nombre.textContent = `${c.plaza + 1} · ${c.nombre || 'Jugador'} · Carril ${c.carril + 1} · ${progreso}`
      }
      if (lista && orden.length === 5) {
        lista.replaceChildren(...ordenarMarcador(estado).map((c, i) => {
          const fila = document.createElement('li')
          const dato = estado.modo === 'monedas' ? `🪙 ${c.monedas}` : `${Math.round(c.distancia)} m`
          fila.textContent = `${i + 1} · ${c.nombre || 'Jugador'} · ${dato}`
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
