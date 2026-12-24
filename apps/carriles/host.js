function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  if (clase) elemento.className = clase
  if (texto !== undefined) elemento.textContent = texto
  return elemento
}

const OBSTACULOS = { valla: 'Valla', barrera: 'Barrera', tren: 'Tren', tunel: 'Túnel' }
const DETRAS = 10
const DELANTE = 33

function crearMarca(tipo) {
  const marca = nodo('span', 'carriles-2d-marca')
  marca.dataset.tipo = tipo
  marca.setAttribute('role', 'img')
  marca.setAttribute('aria-label', OBSTACULOS[tipo] ?? (tipo === 'moneda' ? 'Moneda' : 'Meta'))
  if (tipo === 'moneda') marca.textContent = '●'
  return marca
}

function crearVista2d(enDemo) {
  const tarjeta = nodo('article', 'carriles-2d-tarjeta')
  const nombre = nodo('strong', 'carriles-2d-nombre')
  const datos = nodo('span', 'carriles-2d-datos')
  const rotulo = nodo('header', 'carriles-2d-rotulo')
  rotulo.append(nombre, datos)
  const pista = nodo('div', 'carriles-2d-pista')
  const vias = Array.from({ length: 3 }, (_, indice) => {
    const via = nodo('div', 'carriles-2d-via')
    via.setAttribute('aria-label', `Carril ${indice + 1}`)
    pista.append(via)
    return via
  })
  const corredor = nodo('span', 'carriles-2d-corredor')
  const dorsal = nodo('span', 'carriles-2d-dorsal')
  if (!enDemo) corredor.append(dorsal)
  corredor.setAttribute('role', 'img')
  corredor.style.left = `${100 * DETRAS / (DETRAS + DELANTE)}%`
  if (!enDemo) tarjeta.append(rotulo)
  tarjeta.append(pista)
  const marcas = new Map()
  let carrilAnterior

  return {
    tarjeta,
    actualizar(participante, estado, objetos) {
      const { color, carril, distancia, llegada, monedas, saltando, plaza } = participante
      const numero = (plaza ?? 0) + 1
      const textoNombre = `${numero} · ${participante.nombre || 'Corredor'}`
      const textoDatos = participante.empujadoPor ? `¡Empujón de ${participante.empujadoPor}!` : estado.modo === 'monedas' ? `${monedas} 🪙` : llegada != null ? '¡Meta!' : `${Math.round(distancia)} m`
      if (nombre.textContent !== textoNombre) nombre.textContent = textoNombre
      if (datos.textContent !== textoDatos) datos.textContent = textoDatos
      tarjeta.style.setProperty('--tono', color || '#ffce67')
      pista.dataset.zona = String(Math.floor(distancia / 120) % 5)
      corredor.dataset.salto = String(Boolean(saltando))
      if (!enDemo) dorsal.textContent = String(numero)
      corredor.setAttribute('aria-label', saltando ? 'Saltando' : 'Corriendo')
      if (carril !== carrilAnterior) {
        vias[carril]?.append(corredor)
        carrilAnterior = carril
      }

      const visibles = new Set()
      for (const objeto of objetos) {
        const delta = objeto.distancia - distancia
        if (delta < -DETRAS - 3 || delta > DELANTE + 3) continue
        const clave = `${objeto.tipo}:${objeto.carril}:${objeto.distancia}`
        let marca = marcas.get(clave)
        if (!marca) {
          marca = crearMarca(objeto.tipo)
          vias[objeto.carril]?.append(marca)
          marcas.set(clave, marca)
        }
        marca.style.left = `${100 * (delta + DETRAS) / (DETRAS + DELANTE)}%`
        visibles.add(clave)
      }
      for (const [clave, marca] of marcas) {
        if (visibles.has(clave)) continue
        marca.remove()
        marcas.delete(clave)
      }
    },
  }
}

function montar2d(contenedor) {
  contenedor.classList.add('app-carriles')
  const enDemo = contenedor.classList.contains('carriles-demo')
  const escena = nodo('section', 'carriles-2d')
  const cabecera = nodo('header', 'carriles-2d-cabecera')
  const objetivo = nodo('span', 'carriles-2d-objetivo')
  cabecera.append(nodo('strong', '', enDemo ? 'Salta la valla' : 'Puerto de Bruma'))
  if (!enDemo) cabecera.append(objetivo)
  const panel = nodo('div', 'carriles-2d-panel')
  const guia = nodo('aside', 'carriles-2d-guia')
  guia.append(nodo('strong', '', 'Elige tu carril'))
  for (const [tipo, texto] of [['valla', 'Salta la valla'], ['tren', 'Esquiva el tren'], ['moneda', 'Recoge monedas']]) {
    const fila = nodo('div', 'carriles-2d-ayuda')
    fila.append(crearMarca(tipo), nodo('span', '', texto))
    guia.append(fila)
  }
  escena.append(cabecera, panel)
  contenedor.replaceChildren(escena)
  const vistas = new Map()
  let participantes = ''
  let fuente
  let objetos = []

  return {
    actualizar(estado) {
      if (!estado?.pista) return
      const tiempo = Math.ceil(Math.max(0, (estado.duracionMs ?? 0) - estado.transcurrido) / 1000)
      const texto = (estado.modo === 'monedas' ? `Más monedas · ${tiempo} s` : `Meta · ${estado.pista.meta} m`) +
        (estado.nivel ? ` · Nivel ${estado.nivel} de ${estado.niveles}` : '')
      if (objetivo.textContent !== texto) objetivo.textContent = texto
      const clave = JSON.stringify([estado.modo, estado.pista])
      if (clave !== fuente) {
        fuente = clave
        objetos = [...estado.pista.obstaculos, ...estado.pista.monedas.map(moneda => ({ ...moneda, tipo: 'moneda' }))]
        if (estado.modo !== 'monedas') objetos.push({ distancia: estado.pista.meta, carril: 1, tipo: 'meta' })
      }
      const corredores = [...estado.corredores].sort((a, b) => (a.plaza ?? 0) - (b.plaza ?? 0))
      const ids = corredores.map(c => c.id)
      const siguiente = JSON.stringify(ids)
      if (siguiente !== participantes) {
        participantes = siguiente
        for (const id of vistas.keys()) if (!ids.includes(id)) vistas.delete(id)
        for (const id of ids) if (!vistas.has(id)) vistas.set(id, crearVista2d(enDemo))
        panel.dataset.cantidad = String(ids.length)
        panel.replaceChildren(...ids.map(id => vistas.get(id).tarjeta), ...(!enDemo && ids.length % 2 ? [guia] : []))
      }
      corredores.forEach(c => vistas.get(c.id).actualizar(c, estado, objetos))
    },
    desmontar() {
      vistas.clear()
      contenedor.replaceChildren()
    },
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
      cargar3d: () => import('/apps/carriles/escena3d.js').then(modulo => modulo.default),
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
  vista.actualizar({
    modo: 'meta', transcurrido: 4000,
    pista: {
      meta: 600,
      obstaculos: [{ distancia: 131, carril: 1, tipo: 'valla' }], monedas: [],
    },
    corredores: [
      { id: 'demo-sol', plaza: 0, nombre: 'Sol', color: '#ffcb57', carril: 1, distancia: 124, monedas: 0, saltando: true },
    ],
  })
  return { desmontar() { contenedor.classList.remove('carriles-demo'); vista.desmontar() } }
}
