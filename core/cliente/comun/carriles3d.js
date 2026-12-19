// Vista 3D de la Huida por carriles: pista en perspectiva con trenes, vallas, barreras, túneles y monedas.
import {
  THREE, crearEscena, crearEtiquetas, crearFichas, crearPistaCarriles, quitarGrupo, caja3d, colocar,
  carrilX, seguirGrupo, Interpolador, liberarArbol,
} from './carreras3d.js'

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

function crearCorredor(escena, color) {
  const g = new THREE.Group()
  const cuerpo = colocar(caja3d(escena, .8, .95, .5, color), 0, 1.0, 0, g)
  colocar(new THREE.Mesh(new THREE.SphereGeometry(.34, 8, 6), escena.material('#ffd9b8')), 0, 1.75, 0, g)
  const piernas = [-.2, .2].map(x => colocar(caja3d(escena, .3, .6, .35, '#243049'), x, .3, 0, g))
  colocar(new THREE.Mesh(new THREE.CircleGeometry(.6, 10), escena.material('#000000', { opacidad: .35 })), 0, .03, 0, g).rotation.x = -Math.PI / 2
  g.userData = { cuerpo, piernas }
  return g
}

export default function montar3d(caja, _api, calidad, alPerder) {
  const raiz = document.createElement('section')
  raiz.className = 'v3d-escena'
  caja.append(raiz)
  const escena = crearEscena(raiz, calidad, { fov: 62, fondo: '#243a5c', alPerder })
  escena.scene.fog = new THREE.Fog('#243a5c', 60, 150)
  const cabecera = document.createElement('header')
  cabecera.className = 'v3d-cabecera'
  const titulo = document.createElement('strong')
  titulo.textContent = '🏁 HUIDA POR CARRILES'
  const objetivo = document.createElement('span')
  cabecera.append(titulo, objetivo)
  raiz.append(cabecera)
  const progreso = document.createElement('div')
  progreso.className = 'v3d-progreso'
  raiz.append(progreso)
  const etiquetas = crearEtiquetas(raiz, escena)
  const fichas = crearFichas(raiz)
  const puntos = new Map()

  let estado
  let clavePista
  let grupoPista
  let monedas = []
  const corredores = new Map()
  const interpolador = new Interpolador()
  const saltos = new Map()
  const choques = new Map()

  function construirPista(pista) {
    if (grupoPista) quitarGrupo(escena, grupoPista)
    grupoPista = crearPistaCarriles(escena, { meta: pista.meta })
    escena.scene.add(grupoPista)
    for (const o of pista.obstaculos) colocar(crearObstaculo(escena, o.tipo), carrilX(o.carril), 0, -o.distancia, grupoPista)
    monedas = pista.monedas.map((m) => {
      // Moneda de bloques: un cubo plano que gira.
      const pieza = colocar(caja3d(escena, .6, .6, .18, '#ffd23f', { emisivo: '#8a6a00' }), carrilX(m.carril), 1.1, -m.distancia, grupoPista)
      pieza.userData.distancia = m.distancia
      return pieza
    })
  }

  escena.alCuadro((dt, ahora) => {
    if (!estado) return
    const tiempo = ahora / 1000
    const distancias = []
    const ids = new Set()
    estado.corredores.forEach((c, indice) => {
      ids.add(c.id)
      const v = interpolador.leer(c.id, ahora)
      const malla = corredores.get(c.id)
      if (!v || !malla) return
      // Quien comparte carril se reparte un poco a lo ancho para que no se tapen.
      const x = carrilX(v.carril) + (indice % 3 - 1) * .5
      distancias.push(v.distancia)
      let y = 0
      const inicio = saltos.get(c.id)
      if (inicio !== undefined) {
        const t = (tiempo - inicio) / DURACION_SALTO
        if (t >= 1) saltos.delete(c.id)
        else y = Math.sin(Math.PI * t) * 1.4
      }
      malla.position.set(x, y, -v.distancia)
      const parado = c.llegada !== null && c.llegada !== undefined
      const paso = parado ? 0 : Math.sin(tiempo * 14)
      malla.userData.piernas[0].rotation.x = paso * .8
      malla.userData.piernas[1].rotation.x = -paso * .8
      const golpe = tiempo - (choques.get(c.id) ?? -9)
      malla.userData.cuerpo.rotation.z = golpe < .5 ? Math.sin(golpe * 40) * .3 : 0
      malla.rotation.y = 0
      etiquetas.poner(c.id, c.nombre || 'Jugador', c.color || '#fff', new THREE.Vector3(x, y + 2.5 + (indice % 2) * .8, -v.distancia))
    })
    const minimo = distancias.length ? Math.min(...distancias) : 0
    for (const m of monedas) {
      m.rotation.y = tiempo * 3
      m.visible = m.userData.distancia > minimo - 2
    }
    seguirGrupo(escena, distancias, dt)
    etiquetas.conservar(ids)
  })

  return {
    actualizar(nuevo) {
      if (!nuevo?.pista) return
      const ahora = performance.now()
      const tiempo = ahora / 1000
      const clave = `${nuevo.pista.meta}|${nuevo.pista.obstaculos.length}|${nuevo.pista.obstaculos[0]?.distancia}|${nuevo.pista.obstaculos.at(-1)?.carril}|${nuevo.pista.monedas[0]?.carril}`
      if (clave !== clavePista) {
        clavePista = clave
        construirPista(nuevo.pista)
      }
      const ids = new Set(nuevo.corredores.map(c => c.id))
      for (const [id, malla] of corredores) {
        if (ids.has(id)) continue
        quitarGrupo(escena, malla)
        corredores.delete(id)
      }
      for (const c of nuevo.corredores) {
        if (!corredores.has(c.id)) {
          const malla = crearCorredor(escena, c.color || '#ffffff')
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
      const modoMonedas = nuevo.modo === 'monedas'
      const segundos = Math.ceil(Math.max(0, (nuevo.duracionMs ?? 0) - nuevo.transcurrido) / 1000)
      objetivo.textContent = modoMonedas ? `🪙 MÁS MONEDAS · ${segundos} s` : 'Llega primero a la meta'
      fichas.pintar(nuevo.corredores.map(c => ({
        id: c.id, color: c.color, titulo: `${c.avatar || '🏃'} ${c.nombre || 'Jugador'}`,
        detalle: modoMonedas ? `🪙 ${c.monedas}` : `${Math.round(c.distancia)} / ${nuevo.pista.meta} m · 🪙 ${c.monedas}`,
      })))
      // Mini-recorrido: un punto por jugador a lo largo de la pista.
      for (const c of nuevo.corredores) {
        let punto = puntos.get(c.id)
        if (!punto) {
          punto = document.createElement('i')
          punto.className = 'v3d-punto'
          progreso.append(punto)
          puntos.set(c.id, punto)
        }
        punto.style.setProperty('--c', c.color || '#fff')
        punto.style.left = `${Math.min(100, c.distancia / nuevo.pista.meta * 100)}%`
      }
    },
    desmontar() {
      escena.alCuadro = () => {}
      etiquetas.liberar()
      fichas.liberar()
      liberarArbol(escena.scene)
      escena.liberar()
      raiz.remove()
    },
  }
}
