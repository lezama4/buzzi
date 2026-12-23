function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

const ICONOS = { rodillo: '▰', martillo: '━', puerta: '✕', rampa: '▲' }
const PIEZAS = { cinta: '◀ CINTA', giratoria: '⟳ GIRO', tobogan: '➜ TOBOGÁN' }
const ETIQUETAS = { carrera: 'CARRERA', supervivencia: 'SUPERVIVENCIA', equipos: 'EQUIPOS', final: 'FINAL' }

function posicionHorizontal(corredor, meta) {
  return Math.max(1, Math.min(98, corredor.distancia / meta * 100))
}

function agruparCorredores(corredores, meta, ancho) {
  const grupos = new Map()
  // Reserva margen horizontal para las fichas grandes también en pistas estrechas.
  const umbral = Math.max(6, ancho > 0 ? 6400 / ancho : 0)
  for (let carril = 0; carril < 3; carril++) {
    const ordenados = corredores.map((corredor, indice) => ({ corredor, indice }))
      .filter(({ corredor }) => !corredor.fantasma && corredor.carril === carril)
      .sort((a, b) => posicionHorizontal(a.corredor, meta) - posicionHorizontal(b.corredor, meta))
    let grupo = []
    function guardar() {
      grupo.sort((a, b) => a.indice - b.indice)
      const identidad = JSON.stringify(grupo.map(({ corredor }) => corredor.id))
      grupo.forEach(({ corredor }, posicion) => grupos.set(corredor.id, { posicion, cantidad: grupo.length, identidad }))
    }
    for (const entrada of ordenados) {
      const anterior = grupo.at(-1)
      if (anterior && posicionHorizontal(entrada.corredor, meta) - posicionHorizontal(anterior.corredor, meta) > umbral) {
        guardar()
        grupo = []
      }
      grupo.push(entrada)
    }
    guardar()
  }
  return grupos
}

function montar2d(contenedor, _api, esDemo = false) {
  contenedor.classList.add('app-obstaculos')
  const escena = nodo('section', 'obstaculos-escena')
  const cabecera = nodo('header', 'obstaculos-cabecera')
  const titulo = nodo('strong', 'obstaculos-titulo')
  const prototipo = nodo('span', 'obstaculos-prototipo')
  prototipo.hidden = true
  cabecera.append(titulo, prototipo)
  const pista = nodo('div', 'obstaculos-pista')
  pista.setAttribute('aria-label', 'Circuito de obstáculos de tres carriles')
  const vias = Array.from({ length: 3 }, (_, indice) => {
    const via = nodo('div', 'obstaculos-via')
    via.setAttribute('aria-label', `Carril ${indice + 1}`)
    pista.append(via)
    return via
  })
  const mensaje = nodo('p', 'obstaculos-mensaje')
  mensaje.setAttribute('role', 'status')
  const jugadores = nodo('div', 'obstaculos-jugadores')
  mensaje.hidden = esDemo
  jugadores.hidden = esDemo
  escena.append(cabecera, pista, mensaje, jugadores)
  contenedor.replaceChildren(escena)
  let clavePista
  let rondaAnterior
  let faseAnterior
  const fichas = new Map()
  const marcasPlataforma = new Map()
  const posicionesAnteriores = new Map()
  return {
    actualizar(estado) {
      if (!estado?.pista) return
      titulo.textContent = esDemo ? '¡SALTA!' : `🏁 RONDA ${estado.ronda} / ${estado.totalRondas} · ${ETIQUETAS[estado.pista.tipo] || 'CARRERA'}`
      const nombre = estado.corredores.find(corredor => corredor.id === estado.eliminadoId)?.nombre
      const trampas = estado.trampas || []
      const nombreDe = id => estado.corredores.find(corredor => corredor.id === id)?.nombre || 'Jugador'
      mensaje.textContent = estado.fase === 'resumen' ? (nombre ? `👻 ${nombre} pasa a fantasma` : '¡Todos siguen en carrera!')
        : trampas.length ? trampas.map(trampa => `👻 ${nombreDe(trampa.autorId)} frenó a ${nombreDe(trampa.victimaId)}`).join(' · ')
          : estado.pista.tipo === 'supervivencia' ? '⚠️ ¡Salta las plataformas que caen!'
            : estado.pista.tipo === 'equipos' ? '¡Cada equipo corre unido!' : '¡Salta y llega a la meta!'
      pista.dataset.tipo = estado.pista.tipo
      const clave = JSON.stringify(estado.pista)
      const etapaEstable = clave === clavePista && estado.ronda === rondaAnterior &&
        estado.fase === 'corriendo' && faseAnterior === 'corriendo'
      if (clave !== clavePista) {
        clavePista = clave
        marcasPlataforma.clear()
        for (let carril = 0; carril < 3; carril++) {
          const objetos = estado.pista.obstaculos.filter(obstaculo => obstaculo.carril === carril).map(obstaculo => {
            const marca = nodo('span', PIEZAS[obstaculo.tipo] ? 'obstaculos-objeto obstaculos-pieza' : 'obstaculos-objeto',
              PIEZAS[obstaculo.tipo] || ICONOS[obstaculo.tipo] || '■')
            marca.dataset.tipo = obstaculo.tipo
            marca.style.left = `${obstaculo.distancia / estado.pista.meta * 100}%`
            marca.setAttribute('aria-label', PIEZAS[obstaculo.tipo] || obstaculo.tipo)
            return marca
          })
          for (const [indice, plataforma] of (estado.pista.plataformas || []).entries()) {
            if (plataforma.carril !== carril) continue
            const marca = nodo('span', 'obstaculos-plataforma', '▰')
            marca.style.left = `${plataforma.distancia / estado.pista.meta * 100}%`
            marcasPlataforma.set(indice, marca)
            objetos.push(marca)
          }
          vias[carril].replaceChildren(...objetos)
        }
      }
      for (const [indice, plataforma] of (estado.plataformas || []).entries()) {
        const marca = marcasPlataforma.get(indice)
        if (!marca) continue
        marca.dataset.estado = plataforma.estado
        marca.textContent = plataforma.estado === 'aviso' ? '⚠' : plataforma.estado === 'caida' ? '↓' : '▰'
        marca.setAttribute('aria-label', `Plataforma: ${plataforma.estado}`)
      }
      const presentes = new Set(estado.corredores.filter(corredor => !corredor.fantasma).map(corredor => corredor.id))
      for (const [id, ficha] of fichas) if (!presentes.has(id)) { ficha.remove(); fichas.delete(id) }
      for (const id of posicionesAnteriores.keys()) if (!presentes.has(id)) posicionesAnteriores.delete(id)
      const grupos = agruparCorredores(estado.corredores, estado.pista.meta, pista.clientWidth)
      estado.corredores.forEach((corredor, indice) => {
        if (corredor.fantasma) return
        const { posicion, cantidad, identidad } = grupos.get(corredor.id)
        const agrupado = cantidad > 1
        const horizontal = posicionHorizontal(corredor, estado.pista.meta)
        const anterior = posicionesAnteriores.get(corredor.id)
        // El margen entre grupos cubre movimientos pequeños aunque lleguen desfasados.
        const interpolar = etapaEstable && pista.clientWidth > 0 && anterior &&
          anterior.carril === corredor.carril && anterior.identidad === identidad &&
          Math.abs(horizontal - anterior.horizontal) * pista.clientWidth / 100 <= 10
        let ficha = fichas.get(corredor.id)
        if (!ficha) { ficha = nodo('span', 'obstaculos-corredor'); fichas.set(corredor.id, ficha) }
        // Quitar la clase no cancela una transición de CSS que ya estaba en marcha.
        if (!interpolar) ficha.getAnimations?.().filter(animacion => animacion.transitionProperty === 'left')
          .forEach(animacion => animacion.cancel())
        ficha.classList.toggle('obstaculos-interpolado', Boolean(interpolar))
        ficha.classList.toggle('obstaculos-agrupado', agrupado)
        ficha.classList.toggle('obstaculos-alerta', Boolean(corredor.alerta))
        ficha.classList.toggle('obstaculos-saltando', Boolean(corredor.saltando))
        ficha.classList.toggle('obstaculos-frenado', trampas.some(trampa => trampa.victimaId === corredor.id))
        ficha.dataset.plaza = String(indice)
        ficha.textContent = agrupado ? String(indice + 1) : corredor.avatar || '🏃'
        ficha.style.left = `${horizontal}%`
        ficha.style.top = `${(posicion + 0.5) * 100 / cantidad}%`
        ficha.style.setProperty('--cantidad-corredores', cantidad)
        ficha.style.setProperty('--color-corredor', corredor.color || '#fff')
        ficha.setAttribute('aria-label', `${indice + 1}: ${corredor.nombre || 'Corredor'}`)
        if (ficha.parentElement !== vias[corredor.carril]) vias[corredor.carril].append(ficha)
        posicionesAnteriores.set(corredor.id, { carril: corredor.carril, identidad, horizontal })
      })
      rondaAnterior = estado.ronda
      faseAnterior = estado.fase
      jugadores.replaceChildren(...estado.corredores.map((corredor, indice) => {
        const ficha = nodo('div', 'obstaculos-jugador')
        ficha.style.setProperty('--color-corredor', corredor.color || '#fff')
        const nombre = `${indice + 1} · ${corredor.fantasma ? '👻' : corredor.avatar || '🏃'} ${corredor.nombre || 'Jugador'}`
        let detalle = corredor.fantasma ? 'Fantasma' : `${Math.round(corredor.distancia)} / ${estado.pista.meta} m`
        if (estado.pista.tipo === 'equipos' && !corredor.fantasma) detalle += corredor.equipo === 0 ? ' · Sol' : ' · Luna'
        if (trampas.some(trampa => trampa.victimaId === corredor.id)) detalle += ' · ¡FRENADO!'
        ficha.append(nodo('strong', '', nombre), nodo('span', '', detalle))
        return ficha
      }))
    },
    desmontar() { fichas.clear(); posicionesAnteriores.clear(); contenedor.replaceChildren() },
  }
}

// Vista 3D con selector de calidad y caída a 2D (core/cliente/comun/carreras-vista.js). En Node
// (pruebas) solo existe la vista 2D. Si el módulo no carga, se queda la 2D: la partida no se corta.
export function montar(contenedor, api) {
  if (typeof window === 'undefined') return montar2d(contenedor, api)
  let vista
  let ultimo
  let cerrado = false
  import('/core/cliente/comun/carreras-vista.js').then((comun) => {
    if (cerrado) return
    vista = comun.montarCarrera(contenedor, api, {
      nombre: 'Obstáculos', montar2d,
      cargar3d: () => import('./escena3d.js').then(modulo => modulo.default),
    })
    if (ultimo) vista.actualizar(ultimo)
  }).catch(() => {
    if (cerrado) return
    vista = montar2d(contenedor, api)
    if (ultimo) vista.actualizar(ultimo)
  })
  return {
    actualizar(estado) { ultimo = estado; vista?.actualizar(estado) },
    evento(tipo, datos) { vista?.evento?.(tipo, datos) },
    desmontar() { cerrado = true; vista?.desmontar() },
  }
}

export function demo(contenedor) {
  contenedor.classList.add('obstaculos-demo')
  const vista = montar2d(contenedor, null, true)
  vista.actualizar({ fase: 'corriendo', ronda: 1, totalRondas: 4, eliminadoId: null,
    pista: { tipo: 'carrera', meta: 180, obstaculos: [{ distancia: 80, carril: 0, tipo: 'martillo' },
      { distancia: 120, carril: 1, tipo: 'puerta' }, { distancia: 145, carril: 2, tipo: 'rodillo' }] },
    corredores: [{ id: 'a', nombre: 'Sol', avatar: '⭐', color: '#ff5964', carril: 1, distancia: 20, fantasma: false },
      { id: 'b', nombre: 'Mar', avatar: '🌙', color: '#48aaff', carril: 0, distancia: 40, fantasma: false }] })
  return { desmontar() { contenedor.classList.remove('obstaculos-demo'); vista.desmontar() } }
}
