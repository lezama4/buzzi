function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

const ICONOS = { valla: '🚧', barrera: '🧱', tren: '🚆', tunel: '🚇' }

function montar2d(contenedor) {
  contenedor.classList.add('app-carriles')
  const escena = nodo('section', 'carriles-escena')
  const cabecera = nodo('header', 'carriles-cabecera')
  const titulo = nodo('strong', '', '🏁 HUIDA POR CARRILES')
  const objetivo = nodo('span', 'carriles-objetivo')
  const prototipo = nodo('span', 'carriles-prototipo', 'PROTOTIPO 2D')
  cabecera.append(titulo, objetivo, prototipo)
  const pista = nodo('div', 'carriles-pista')
  pista.setAttribute('aria-label', 'Pista de tres carriles')
  const carriles = Array.from({ length: 3 }, (_, indice) => {
    const carril = nodo('div', 'carriles-via')
    carril.setAttribute('aria-label', `Carril ${indice + 1}`)
    pista.append(carril)
    return carril
  })
  const participantes = nodo('div', 'carriles-participantes')
  escena.append(cabecera, pista, participantes)
  contenedor.replaceChildren(escena)
  let clavePista
  const fichas = new Map()
  return {
    actualizar(estado) {
      if (!estado?.pista) return
      const monedas = estado.modo === 'monedas'
      objetivo.hidden = !monedas
      if (monedas) {
        const segundos = Math.ceil(Math.max(0, estado.duracionMs - estado.transcurrido) / 1000)
        objetivo.textContent = `🪙 MÁS MONEDAS · ${segundos} s`
      }
      const clave = JSON.stringify(estado.pista)
      if (clave !== clavePista) {
        clavePista = clave
        for (let carril = 0; carril < 3; carril++) {
          const objetos = []
          for (const obstaculo of estado.pista.obstaculos) {
            if (obstaculo.carril !== carril) continue
            const marca = nodo('span', 'carriles-obstaculo', ICONOS[obstaculo.tipo] || '■')
            marca.style.left = `${obstaculo.distancia / estado.pista.meta * 100}%`
            marca.setAttribute('aria-label', obstaculo.tipo)
            objetos.push(marca)
          }
          for (const moneda of estado.pista.monedas) {
            if (moneda.carril !== carril) continue
            const marca = nodo('span', 'carriles-moneda', '●')
            marca.style.left = `${moneda.distancia / estado.pista.meta * 100}%`
            marca.setAttribute('aria-label', 'Moneda')
            objetos.push(marca)
          }
          carriles[carril].replaceChildren(...objetos)
        }
      }
      const ids = new Set(estado.corredores.map(corredor => corredor.id))
      for (const [id, ficha] of fichas) {
        if (!ids.has(id)) { ficha.remove(); fichas.delete(id) }
      }
      estado.corredores.forEach((corredor, indice) => {
        let ficha = fichas.get(corredor.id)
        if (!ficha) {
          ficha = nodo('span', 'carriles-corredor')
          fichas.set(corredor.id, ficha)
        }
        ficha.classList.toggle('carriles-saltando', Boolean(corredor.saltando))
        ficha.textContent = corredor.avatar || '🏃'
        ficha.style.left = `${Math.max(1, Math.min(98, corredor.distancia / estado.pista.meta * 100))}%`
        ficha.style.top = `${22 + indice * 14}%`
        ficha.style.setProperty('--color-corredor', corredor.color || '#ffffff')
        ficha.setAttribute('aria-label', corredor.nombre || 'Corredor')
        if (ficha.parentElement !== carriles[corredor.carril]) carriles[corredor.carril].append(ficha)
      })
      participantes.replaceChildren(...estado.corredores.map(corredor => {
        const ficha = nodo('div', 'carriles-participante')
        ficha.style.setProperty('--color-corredor', corredor.color || '#fff')
        ficha.append(nodo('strong', '', `${corredor.avatar || '🏃'} ${corredor.nombre || 'Jugador'}`),
          nodo('span', '', monedas ? `🪙 ${corredor.monedas} ${corredor.monedas === 1 ? 'moneda' : 'monedas'}`
            : `${Math.round(corredor.distancia)} / ${estado.pista.meta} m · 🪙 ${corredor.monedas}`))
        return ficha
      }))
    },
    desmontar() { fichas.clear(); contenedor.replaceChildren() },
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
      nombre: 'Huida', montar2d,
      cargar3d: () => import('/core/cliente/comun/carriles3d.js').then(modulo => modulo.default),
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
  contenedor.classList.add('carriles-demo')
  const vista = montar2d(contenedor)
  vista.actualizar({ pista: { meta: 600, obstaculos: [{ distancia: 320, carril: 0, tipo: 'valla' },
    { distancia: 420, carril: 2, tipo: 'barrera' }], monedas: [{ distancia: 360, carril: 1 }] },
    corredores: [{ nombre: 'Jugador', avatar: '⭐', color: '#ffc965', carril: 1, distancia: 220, monedas: 1 }] })
  return { desmontar() { contenedor.classList.remove('carriles-demo'); vista.desmontar() } }
}
