// Vista 3D de la Carrera de obstáculos: muñecos blanditos (cápsulas) y piezas low-poly en una pista de 3 carriles.
import {
  THREE, crearEscena, crearEtiquetas, crearFichas, crearPistaCarriles, quitarGrupo, caja3d, colocar,
  carrilX, seguirGrupo, Interpolador, liberarArbol,
} from './carreras3d.js'

const DURACION_SALTO = 1.0
const ETIQUETAS = { carrera: 'CARRERA', supervivencia: 'SUPERVIVENCIA', equipos: 'EQUIPOS', final: 'FINAL' }
const COLOR_PLATAFORMA = { firme: '#4f86b8', aviso: '#e8962c', caida: '#8a3a4c' }

function cilindro(escena, radio, largo, color, segmentos = 10) {
  return new THREE.Mesh(new THREE.CylinderGeometry(radio, radio, largo, segmentos), escena.material(color))
}

// Cada pieza devuelve su grupo y, si se mueve, una función que lo anima con el tiempo en segundos.
function crearPieza(escena, tipo, fase) {
  const g = new THREE.Group()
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
    colocar(caja3d(escena, .3, 3.4, .3, '#7d8aa3'), 1.2, 1.7, .6, g)
    colocar(caja3d(escena, 1.4, .3, .3, '#7d8aa3'), .5, 3.3, .6, g)
    const pivote = colocar(new THREE.Group(), 0, 3.3, 0, g)
    colocar(caja3d(escena, .22, 2.3, .22, '#a9794d'), 0, -1.15, 0, pivote)
    colocar(caja3d(escena, 1.1, .9, .9, '#c9ced8'), 0, -2.4, 0, pivote)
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

function crearMuneco(escena, color) {
  const g = new THREE.Group()
  const cuerpo = new THREE.Mesh(new THREE.CapsuleGeometry(.38, .55, 4, 8), escena.material(color))
  const blando = colocar(new THREE.Group(), 0, .95, 0, g)
  blando.add(cuerpo)
  for (const x of [-.14, .14]) {
    colocar(new THREE.Mesh(new THREE.SphereGeometry(.11, 6, 5), escena.material('#ffffff')), x, .3, -.3, blando)
    colocar(new THREE.Mesh(new THREE.SphereGeometry(.05, 5, 4), escena.material('#101820')), x, .3, -.39, blando)
  }
  const gorro = colocar(new THREE.Mesh(new THREE.ConeGeometry(.2, .4, 6), escena.material('#ffd45e')), 0, .95, 0, blando)
  gorro.visible = false
  const sombra = new THREE.Mesh(new THREE.CircleGeometry(.5, 10), escena.material('#000000', { opacidad: .35 }))
  sombra.rotation.x = -Math.PI / 2
  colocar(sombra, 0, .03, 0, g)
  const aro = new THREE.Mesh(new THREE.TorusGeometry(.7, .07, 6, 18), escena.material('#ffe86a', { emisivo: '#aa8800' }))
  aro.rotation.x = -Math.PI / 2
  colocar(aro, 0, .08, 0, g).visible = false
  const freno = new THREE.Mesh(new THREE.TorusGeometry(.85, .09, 6, 18), escena.material('#ff5b73', { emisivo: '#aa1030' }))
  freno.rotation.x = -Math.PI / 2
  colocar(freno, 0, .1, 0, g).visible = false
  g.userData = { cuerpo, blando, gorro, aro, freno, color }
  return g
}

export default function montar3d(contenedor, _api, calidad, alPerder) {
  const raiz = document.createElement('section')
  raiz.className = 'v3d-escena'
  contenedor.append(raiz)
  const escena = crearEscena(raiz, calidad, { fov: 62, fondo: '#3a2c58', alPerder })
  escena.scene.fog = new THREE.Fog('#3a2c58', 60, 150)
  const cabecera = document.createElement('header')
  cabecera.className = 'v3d-cabecera'
  const titulo = document.createElement('strong')
  cabecera.append(titulo)
  raiz.append(cabecera)
  const mensaje = document.createElement('p')
  mensaje.className = 'v3d-mensaje'
  mensaje.setAttribute('role', 'status')
  raiz.append(mensaje)
  const etiquetas = crearEtiquetas(raiz, escena)
  const fichas = crearFichas(raiz)

  let estado
  let clavePista
  let grupoPista
  let animadas = []
  let pads = []
  const munecos = new Map()
  const interpolador = new Interpolador()
  const saltos = new Map()

  function construirPista(pista) {
    if (grupoPista) quitarGrupo(escena, grupoPista)
    const supervivencia = pista.tipo === 'supervivencia'
    grupoPista = crearPistaCarriles(escena, {
      meta: pista.meta, suelo: '#6e5d8c', alterno: '#7b6a9b', agua: supervivencia ? '#1f3f66' : undefined,
    })
    escena.scene.add(grupoPista)
    animadas = []
    pads = []
    pista.obstaculos.forEach((o, i) => {
      const { grupo, animar } = crearPieza(escena, o.tipo, i * 1.7)
      colocar(grupo, carrilX(o.carril), 0, -o.distancia, grupoPista)
      if (animar) animadas.push(animar)
    })
    for (const p of pista.plataformas || []) {
      const pad = colocar(caja3d(escena, 2.1, .35, 2.1, COLOR_PLATAFORMA.firme), carrilX(p.carril), -.1, -p.distancia, grupoPista)
      pad.userData.caida = 0
      pads.push(pad)
    }
  }

  escena.alCuadro((dt, ahora) => {
    if (!estado) return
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
    const vivos = []
    const ids = new Set()
    estado.corredores.forEach((c, indice) => {
      ids.add(c.id)
      const v = interpolador.leer(c.id, ahora)
      const m = munecos.get(c.id)
      if (!v || !m) return
      const { blando, aro, freno, gorro, cuerpo, color } = m.userData
      if (!c.fantasma) vivos.push(v.distancia)
      let y = c.fantasma ? 1.1 + Math.sin(t * 3 + indice) * .25 : 0
      let estirar = 1 + Math.sin(t * 13 + indice) * .05
      const inicio = saltos.get(c.id)
      if (inicio !== undefined) {
        const parte = (t - inicio) / DURACION_SALTO
        if (parte >= 1) saltos.delete(c.id)
        else {
          y = Math.sin(Math.PI * parte) * 1.5
          estirar = 1.15 - Math.abs(parte - .5) * .1
        }
      }
      const x = carrilX(v.carril) + (indice % 3 - 1) * .5
      m.position.set(x, y, -v.distancia)
      blando.scale.set(1 / Math.sqrt(estirar), estirar, 1 / Math.sqrt(estirar))
      const fant = Boolean(c.fantasma)
      if (m.userData.fantasma !== fant) {
        m.userData.fantasma = fant
        cuerpo.material = escena.material(fant ? '#dfe8ff' : color, fant ? { opacidad: .4 } : undefined)
      }
      gorro.visible = estado.pista.tipo === 'equipos' && !fant
      if (gorro.visible) gorro.material = escena.material(c.equipo === 0 ? '#ffd45e' : '#9fd0ff')
      aro.visible = Boolean(c.alerta) && !fant && Math.floor(t * 6) % 2 === 0
      freno.visible = Boolean(estado.trampas?.some(tr => tr.victimaId === c.id))
      etiquetas.poner(c.id, c.nombre || 'Jugador', c.color || '#fff', new THREE.Vector3(x, y + 2.4 + (indice % 2) * .8, -v.distancia))
    })
    seguirGrupo(escena, vivos.length ? vivos : [0], dt)
    etiquetas.conservar(ids)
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
      }
      for (const c of nuevo.corredores) {
        if (!munecos.has(c.id)) {
          const m = crearMuneco(escena, c.color || '#ffffff')
          munecos.set(c.id, m)
          escena.scene.add(m)
        }
        const previo = estado?.corredores.find(p => p.id === c.id)
        if (c.saltando && !previo?.saltando) saltos.set(c.id, tiempo)
        // Al empezar otra ronda la distancia vuelve a 0: se coloca de golpe, sin barrido.
        const reinicio = previo && c.distancia < previo.distancia - 5
        interpolador.fijar(c.id, { distancia: c.distancia, carril: c.carril }, ahora, { saltar: reinicio })
      }
      interpolador.conservar(ids)
      estado = nuevo
      titulo.textContent = `🏁 RONDA ${nuevo.ronda} / ${nuevo.totalRondas} · ${ETIQUETAS[nuevo.pista.tipo] || 'CARRERA'}`
      const nombreDe = id => nuevo.corredores.find(c => c.id === id)?.nombre || 'Jugador'
      const trampas = nuevo.trampas || []
      const eliminado = nuevo.corredores.find(c => c.id === nuevo.eliminadoId)?.nombre
      mensaje.textContent = nuevo.fase === 'resumen' ? (eliminado ? `👻 ${eliminado} pasa a fantasma` : '¡Todos siguen en carrera!')
        : trampas.length ? trampas.map(tr => `👻 ${nombreDe(tr.autorId)} frenó a ${nombreDe(tr.victimaId)}`).join(' · ')
          : nuevo.pista.tipo === 'supervivencia' ? '⚠️ ¡Salta las plataformas que caen!'
            : nuevo.pista.tipo === 'equipos' ? '¡Cada equipo corre unido!' : '¡Salta y llega a la meta!'
      fichas.pintar(nuevo.corredores.map((c, indice) => {
        let detalle = c.fantasma ? 'Fantasma' : `${Math.round(c.distancia)} / ${nuevo.pista.meta} m`
        if (nuevo.pista.tipo === 'equipos' && !c.fantasma) detalle += c.equipo === 0 ? ' · Sol' : ' · Luna'
        if (trampas.some(tr => tr.victimaId === c.id)) detalle += ' · ¡FRENADO!'
        return { id: c.id, color: c.color, fantasma: c.fantasma, titulo: `${indice + 1} · ${c.fantasma ? '👻' : c.avatar || '🏃'} ${c.nombre || 'Jugador'}`, detalle }
      }))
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
