// Vista 3D de los Karts: el circuito del servidor con cámara de persecución.
// Mundo: x = x del circuito 2D, z = y del circuito 2D (misma escala), y = altura.
import {
  THREE, crearEscena, quitarGrupo, caja3d, colocar, suavizar, Interpolador,
} from '/core/cliente/comun/carreras3d.js'

const MEDIO_ASFALTO = 36
const MEDIO_BORDE = 42
const PASOS = 280

function mostrarBarrios(barrios, distancia, longitud, calidad) {
  const local = distancia % longitud
  const frente = calidad === 'alta' ? 370 : calidad === 'baja' ? 190 : 260
  for (const { barrio, centro } of barrios) {
    const avance = (centro - local + longitud) % longitud
    // El paisaje antiguo permanece en la distancia; solo el primer plano lleva las fachadas completas.
    barrio.visible = avance <= frente || avance >= longitud - 112
  }
}

function encuadrePersecucion(circuito, distancia, lateral, posicion, retiro = 120, altura = 48) {
  const kart = posicion(circuito, distancia, lateral)
  const delante = posicion(circuito, distancia + 75, 0)
  return {
    ojo: { x: kart.x - Math.cos(kart.angulo) * retiro, y: altura, z: kart.y - Math.sin(kart.angulo) * retiro },
    mira: { x: delante.x, y: 6, z: delante.y },
  }
}

function animarConductor(malla, kart, actual, angulo, dt, reducido) {
  const cuerpo = malla.userData.cuerpoTv
  const primeraVez = cuerpo.distancia === undefined
  const avance = primeraVez ? 0 : Math.max(0, Math.min(20, actual.distancia - cuerpo.distancia))
  const curva = primeraVez ? 0 : Math.atan2(Math.sin(angulo - cuerpo.angulo), Math.cos(angulo - cuerpo.angulo))
  const lateral = primeraVez ? 0 : actual.lateral - cuerpo.lateral
  cuerpo.distancia = actual.distancia
  cuerpo.angulo = angulo
  cuerpo.lateral = actual.lateral
  cuerpo.avance = avance
  cuerpo.giro = reducido ? 0 : suavizar(cuerpo.giro, THREE.MathUtils.clamp(curva * 20 - lateral * 5, -.8, .8), dt, 10)
  cuerpo.piloto.rotation.x = cuerpo.giro * .44
  cuerpo.piloto.rotation.z = reducido ? 0 : kart.aire ? .17 : kart.turbo ? -.23 : -.04
  cuerpo.volante.rotation.x = cuerpo.giro * .9
  for (const { giro, eje, delantera } of cuerpo.ruedas) {
    if (delantera) giro.rotation.y = cuerpo.giro * .44
    eje.rotation.z = reducido ? 0 : (eje.rotation.z - avance / 7.35) % (2 * Math.PI)
  }
}

function colocarCieloTv(escena) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      bruma: { value: new THREE.Color('#c1ebf8') },
      arriba: { value: new THREE.Color('#388ce0') },
      sol: { value: new THREE.Vector3(-.84, .39, .44).normalize() },
    },
    vertexShader: `
      varying vec3 rumbo;
      void main() {
        rumbo = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 rumbo;
      uniform vec3 bruma, arriba, sol;
      void main() {
        vec3 direccion = normalize(rumbo);
        float altura = smoothstep(-.095, .72, direccion.y);
        float haciaSol = max(0.0, dot(direccion, sol));
        float brillo = pow(haciaSol, 36.0) * .56 + smoothstep(.9982, .9995, haciaSol) * .9;
        gl_FragColor = vec4(mix(bruma, arriba, altura) + brillo * vec3(1., .76, .35), 1.);
        #include <colorspace_fragment>
      }
    `,
  })
  const cielo = new THREE.Mesh(new THREE.SphereGeometry(1300, 20, 12), material)
  cielo.name = 'cielo-costa-karts'
  cielo.position.set(440, 0, 290)
  cielo.renderOrder = -10
  escena.scene.add(cielo)
}

function neblinaRuedas(escena, maximo) {
  const geometria = new THREE.BufferGeometry()
  const posiciones = new THREE.BufferAttribute(new Float32Array(maximo * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const tamaños = new THREE.BufferAttribute(new Float32Array(maximo), 1).setUsage(THREE.DynamicDrawUsage)
  const fuerza = new THREE.BufferAttribute(new Float32Array(maximo), 1).setUsage(THREE.DynamicDrawUsage)
  geometria.setAttribute('position', posiciones)
  geometria.setAttribute('tamano', tamaños)
  geometria.setAttribute('fuerza', fuerza)
  geometria.setDrawRange(0, 0)
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      attribute float tamano, fuerza;
      varying float alfa;
      void main() {
        vec4 vista = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * vista;
        gl_PointSize = clamp(tamano * 660.0 / max(1.0, -vista.z), 1.0, 58.0);
        alfa = fuerza;
      }
    `,
    fragmentShader: `
      varying float alfa;
      void main() {
        vec2 punto = gl_PointCoord * 2.0 - 1.0;
        float borde = 1.0 - smoothstep(.08, 1.0, dot(punto, punto));
        gl_FragColor = vec4(.87, .83, .75, alfa * borde * borde);
        #include <colorspace_fragment>
      }
    `,
  })
  const puntos = new THREE.Points(geometria, material)
  puntos.name = 'humo-difuso-karts-tv'
  puntos.frustumCulled = false
  escena.scene.add(puntos)
  let usados = 0
  return {
    iniciar() { usados = 0 },
    nube(punto, x, y, z, tamaño, alfa) {
      if (usados >= maximo) return
      const c = Math.cos(punto.angulo)
      const s = Math.sin(punto.angulo)
      posiciones.setXYZ(usados, punto.x + c * x - s * z, y, punto.y + s * x + c * z)
      tamaños.setX(usados, tamaño)
      fuerza.setX(usados++, alfa)
    },
    terminar() {
      geometria.setDrawRange(0, usados)
      posiciones.needsUpdate = tamaños.needsUpdate = fuerza.needsUpdate = true
    },
  }
}

function efectosCosta(escena, calidad) {
  const material = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .73, depthWrite: false })
  const maximo = calidad === 'baja' ? 42 : 106
  const lote = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), material, maximo)
  lote.name = 'fx-karts-tv'
  lote.frustumCulled = false
  lote.count = 0
  lote.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  escena.scene.add(lote)
  const humo = neblinaRuedas(escena, calidad === 'baja' ? 12 : 32)
  const matriz = new THREE.Matrix4()
  const escala = new THREE.Vector3()
  const color = new THREE.Color()
  const paleta = ['#ffcc42', '#fc746d', '#59dfe0', '#fdf2d2', '#72a9ff']
  const cajas = new Map()
  const derrapes = []
  let metaDesde
  let cantidad = 0

  function emitir(origen, x, y, z, sx, sy, sz, tono) {
    if (cantidad >= maximo) return
    const c = Math.cos(origen.angulo)
    const s = Math.sin(origen.angulo)
    matriz.makeRotationY(-origen.angulo).scale(escala.set(sx, sy, sz))
    matriz.setPosition(origen.x + c * x - s * z, y, origen.y + s * x + c * z)
    lote.setMatrixAt(cantidad, matriz)
    lote.setColorAt(cantidad++, color.set(tono))
  }

  return {
    limpiar() {
      cajas.clear()
      metaDesde = undefined
    },
    iniciar(etapa, ahora, reducir) {
      cantidad = 0
      humo.iniciar()
      derrapes.length = 0
      if (etapa !== 'meta') metaDesde = undefined
      else if (metaDesde === undefined) metaDesde = ahora
      if (reducir) cajas.clear()
      else for (const [clave, destello] of cajas) if (ahora - destello.inicio > 620) cajas.delete(clave)
    },
    pasarCaja(circuito, actual, anterior, posicion, ahora) {
      const avance = actual.distancia - anterior
      if (!(avance > 0) || avance > 55) return
      for (const caja of circuito.elementos) {
        if (caja.tipo !== 'caja' || Math.abs(caja.lateral - actual.lateral) > .58) continue
        const delante = (caja.distancia - anterior % circuito.longitud + circuito.longitud) % circuito.longitud
        if (!delante || delante > avance) continue
        if (!cajas.has(caja.distancia)) cajas.set(caja.distancia, {
          punto: posicion(circuito, caja.distancia, caja.lateral),
          inicio: ahora,
        })
      }
    },
    kart(punto, kart, cuerpo, etapa, ahora) {
      if (etapa === 'meta') {
        const t = (ahora - metaDesde) / 1000
        if (t > 2.4) return
        for (let i = 0; i < (calidad === 'baja' ? 9 : 20); i++) {
          const a = i * 2.399
          const r = 9 + t * (11 + i % 7)
          emitir(punto, Math.cos(a) * r, 22 + i * .85 + 18 * t - 10 * t * t, Math.sin(a) * r,
            .9, .34, 1.47, paleta[i % paleta.length])
        }
        return
      }
      const velocidad = cuerpo.avance
      if (etapa !== 'carrera' || kart.llegada != null || velocidad < .065) return
      // Polvo y giro dependen de la pose visible; no anuncian un golpe ni una recogida autoritativa.
      const derrapa = !kart.aire && Math.abs(cuerpo.giro) > .23
      if (derrapa) derrapes.push((kart.plaza ?? 0) + 1)
      for (const lado of [-1, 1]) {
        const cola = calidad === 'baja' ? 2 : 3
        for (let i = 0; i < cola; i++) {
          const fase = (ahora / 500 + i * .381 + lado * .07 + 1) % 1
          const desvío = Math.sin(i * 2.4 + lado) * 2.5
          humo.nube(punto, -25 - fase * (kart.turbo ? 25 : 17), 4.4 + fase * (5.5 + i), lado * 6.65 + desvío * fase,
            2.6 + fase * 6.9, (kart.turbo ? .51 : .34) * (1 - fase) ** 1.6)
        }
        if (derrapa) {
          emitir(punto, -23.6, .69, lado * 12.2, 12.3, .035, .67, '#101925')
          for (let i = 0; i < 3; i++) {
            const fase = (ahora / 360 + i * .29 + lado * .12 + 1) % 1
            humo.nube(punto, -17 - fase * 25, .6 + fase * (4 + i), lado * (12.2 + fase * 7) + i * .78,
              3.2 + fase * 9.4, .60 * (1 - fase) ** 1.38)
            if (lado * cuerpo.giro > 0 && i < 2) {
              emitir(punto, -15 - fase * 17, 1.3 + fase * 2.5, lado * (12.6 + 8.6 * fase),
                2.6 + fase * 3, .17, .24, '#ffd18a')
            }
          }
        }
        if ((kart.turbo || velocidad > 4.9) && calidad !== 'baja') {
          for (let i = 0; i < 3; i++) {
            const fase = (ahora / 250 + i / 3) % 1
            emitir(punto, 32 - 78 * fase, 5 + 6.2 * (i % 2), lado * (22 + 7 * i),
              6.6 + fase * 9.2, .29, .41, kart.turbo ? '#ffe18a' : '#dcf8ff')
          }
        }
      }
    },
    terminar(ahora, lienzo) {
      for (const { punto, inicio } of cajas.values()) {
        const t = (ahora - inicio) / 620
        for (let i = 0; i < 8; i++) {
          const a = i * Math.PI / 4
          const r = 8 + 22 * t
          emitir(punto, Math.cos(a) * r, 10 + Math.sin(t * Math.PI) * 9, Math.sin(a) * r,
            2 - t, 1.7 - t, .85, i % 3 ? '#58e0ef' : '#fff1be')
        }
      }
      lienzo.dataset.derrape = derrapes.join(',')
      humo.terminar()
      lote.count = cantidad
      lote.instanceMatrix.needsUpdate = true
      if (lote.instanceColor) lote.instanceColor.needsUpdate = true
    },
  }
}

function crono(ms) {
  const segundos = Math.floor(ms / 1000)
  return Math.floor(segundos / 60) + ':' + String(segundos % 60).padStart(2, '0')
}

// Cinta que sigue la trazada: dos vértices por muestra, a ±medio ancho del centro.
function cinta(escena, circuito, posicion, medio, y, colorDe, mapa) {
  const lateral = medio / 21
  const posiciones = []
  const colores = []
  const indices = []
  const uv = []
  for (let i = 0; i <= PASOS; i++) {
    const distancia = circuito.longitud * i / PASOS
    const a = posicion(circuito, distancia, -lateral)
    const b = posicion(circuito, distancia, lateral)
    posiciones.push(a.x, y, a.y, b.x, y, b.y)
    const color = new THREE.Color(colorDe(i))
    colores.push(color.r, color.g, color.b, color.r, color.g, color.b)
    if (mapa) uv.push(distancia / 112, 0, distancia / 112, 1)
    if (i < PASOS) indices.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2)
  }
  const geometria = new THREE.BufferGeometry()
  geometria.setAttribute('position', new THREE.Float32BufferAttribute(posiciones, 3))
  geometria.setAttribute('color', new THREE.Float32BufferAttribute(colores, 3))
  geometria.setIndex(indices)
  geometria.computeVertexNormals()
  if (mapa) geometria.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  const material = new (escena.basico ? THREE.MeshBasicMaterial : THREE.MeshLambertMaterial)({
    vertexColors: true, side: THREE.DoubleSide, map: mapa ?? null,
  })
  const malla = new THREE.Mesh(geometria, material)
  malla.userData.materialCinta = true
  return malla
}

function texturaAsfalto() {
  const lado = 64
  const gris = new Uint8Array(lado * lado * 4)
  const azar = azarSemilla('grano-asfalto-costa')
  for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) {
    const trama = (Math.sin(x * Math.PI / 16) + Math.cos(x * Math.PI / 8 + y * .44)) * 1.6
    const huella = Math.min(...[15, 25, 39, 49].map(banda => Math.abs(banda + trama - y)))
    const tono = 228 + azar() * 27 - Math.max(0, 3.1 - huella) * (4 + 3 * azar())
    const i = (y * lado + x) * 4
    gris[i] = gris[i + 1] = gris[i + 2] = tono
    gris[i + 3] = 255
  }
  const mapa = new THREE.DataTexture(gris, lado, lado)
  mapa.wrapS = THREE.RepeatWrapping
  mapa.magFilter = THREE.LinearFilter
  mapa.minFilter = THREE.LinearMipmapLinearFilter
  mapa.generateMipmaps = true
  mapa.needsUpdate = true
  return mapa
}

function materialCajaEnergia() {
  const icono = [
    '0001100', '0011100', '0111000', '1111110', '0011100',
    '0011000', '0100000',
  ]
  const lado = 32
  const datos = new Uint8Array(lado * lado * 4)
  for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) {
    const borde = Math.min(x, y, lado - 1 - x, lado - 1 - y)
    const fila = Math.floor((25 - y) / 3)
    const columna = Math.floor((x - 5) / 3)
    const rayo = icono[fila]?.[columna] === '1'
    const tono = rayo ? [255, 247, 183]
      : borde < 2 ? [43, 216, 249]
        : borde < 4 ? [205, 255, 252]
          : [24, 107 + y * 1.75, 171 + y * 1.5]
    datos.set(tono, (y * lado + x) * 4)
    datos[(y * lado + x) * 4 + 3] = 255
  }
  const mapa = new THREE.DataTexture(datos, lado, lado)
  mapa.colorSpace = THREE.SRGBColorSpace
  mapa.magFilter = THREE.NearestFilter
  mapa.minFilter = THREE.LinearMipmapLinearFilter
  mapa.generateMipmaps = true
  mapa.needsUpdate = true
  return new THREE.MeshBasicMaterial({ map: mapa })
}

function azarSemilla(texto) {
  let semilla = 0
  for (const letra of texto) semilla = (semilla * 31 + letra.charCodeAt(0)) >>> 0
  return () => (semilla = (semilla * 48271) % 2147483647) / 2147483647
}

function distanciaAlTrazado(punto, puntos) {
  let minima = Infinity
  for (let i = 0; i < puntos.length; i++) {
    const a = puntos[i]
    const b = puntos[(i + 1) % puntos.length]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const longitud = dx * dx + dy * dy
    const t = longitud ? Math.max(0, Math.min(1, ((punto.x - a.x) * dx + (punto.y - a.y) * dy) / longitud)) : 0
    minima = Math.min(minima, Math.hypot(punto.x - a.x - t * dx, punto.y - a.y - t * dy))
  }
  return minima
}

// Colinas de facetas suaves, planas cerca del trazado canónico.
function envolventeCosta(circuito) {
  const centro = circuito.puntos.reduce((p, q) => ({ x: p.x + q.x, y: p.y + q.y }), { x: 0, y: 0 })
  centro.x /= circuito.puntos.length
  centro.y /= circuito.puntos.length
  const radio = Math.max(...circuito.puntos.map(p => Math.hypot(p.x - centro.x, p.y - centro.y)))
  return { ...centro, radio }
}

function fundirCostaBaja(terreno, colores, costa) {
  const posiciones = Array.from(terreno.attributes.position.array)
  const indices = Array.from(terreno.index.array)
  const faceta = new THREE.IcosahedronGeometry(1, 0)
  const barco = new THREE.BoxGeometry(1, 1, 1)
  const punto = new THREE.Vector3()
  const color = new THREE.Color()

  // El horizonte comparte el dibujo del terreno. Convertimos de mundo al plano local.
  function pieza(geometria, angulo, distancia, alto, escala, tono) {
    const giro = -angulo
    const x = costa.x + Math.cos(angulo) * distancia
    const z = costa.y + Math.sin(angulo) * distancia
    const vertices = geometria.attributes.position
    const inicio = posiciones.length / 3
    color.set(tono)
    for (let i = 0; i < vertices.count; i++) {
      punto.fromBufferAttribute(vertices, i)
      const localX = punto.x * escala[0]
      const localZ = punto.z * escala[2]
      posiciones.push(x + localX * Math.cos(giro) + localZ * Math.sin(giro) - 440,
        300 - (z - localX * Math.sin(giro) + localZ * Math.cos(giro)), alto + punto.y * escala[1])
      colores.push(color.r, color.g, color.b)
    }
    const caras = geometria.index
    const total = caras?.count ?? vertices.count
    for (let i = 0; i < total; i++) indices.push(inicio + (caras ? caras.getX(i) : i))
  }

  const vela = new THREE.BufferGeometry()
  vela.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 21, 0, 9, 0, 0], 3))
  for (let i = 0; i < 10; i++) {
    const angulo = (i + .5) * 2 * Math.PI / 10
    pieza(faceta, angulo, costa.radio + 340 + (i % 3) * 42, -8,
      [83 + (i % 3) * 13, 30 + (i % 4) * 9, 67], i % 2 ? '#589187' : '#3f7a8b')
    const distanciaNube = costa.radio + 310 + (i % 3) * 39
    const alturaNube = 93 + (i % 3) * 13
    pieza(faceta, angulo - .038, distanciaNube, alturaNube, [42, 11, 21], '#eef6ff')
    pieza(faceta, angulo + .026, distanciaNube, alturaNube + 6, [42, 16, 21], '#fffdf4')
    if (i % 2 === 0) {
      pieza(barco, angulo + .041, costa.radio + 234 + i * 6, 0, [18, 3, 7], '#d99b69')
      pieza(vela, angulo + .041, costa.radio + 234 + i * 6, 1.6, [1, 1, 1], '#fff0bd')
    }
  }
  faceta.dispose()
  barco.dispose()
  vela.dispose()
  terreno.dispose()
  const geometria = new THREE.BufferGeometry()
  geometria.setAttribute('position', new THREE.Float32BufferAttribute(posiciones, 3))
  geometria.setAttribute('color', new THREE.Float32BufferAttribute(colores, 3))
  geometria.setIndex(indices)
  return geometria
}

function crearTerreno(escena, circuito, posicion, arteTv) {
  const curva = circuito.tramos.slice(0, 3).reduce((a, b) => Math.abs(a.curva) >= Math.abs(b.curva) ? a : b)
  const centro = posicion(circuito, curva.inicio + curva.largo / 2, 0)
  const ladoMar = curva.curva >= 0 ? 1 : -1
  const geometria = new THREE.PlaneGeometry(1800, 1400, arteTv ? 72 : 60, arteTv ? 56 : 46)
  const posiciones = geometria.attributes.position
  const colores = []
  const color = new THREE.Color()
  const arena = new THREE.Color('#f3d9a1'), mar = new THREE.Color('#146080'), roca = new THREE.Color('#927f73')
  const mezcla = new THREE.Color(), espuma = new THREE.Color('#80dce0')
  const costa = envolventeCosta(circuito)
  for (let i = 0; i < posiciones.count; i++) {
    const x = posiciones.getX(i) + 440
    const y = 300 - posiciones.getY(i)
    const distancia = distanciaAlTrazado({ x, y }, circuito.puntos)
    const relieve = Math.min(1, Math.max(0, (distancia - 65) / 160))
    const ondas = .5 + .5 * Math.sin(x / 120) * Math.cos(y / 95)
    const dx = x - centro.x, dy = y - centro.y
    const longitudinal = dx * Math.cos(centro.angulo) + dy * Math.sin(centro.angulo)
    const lateral = ladoMar * (dx * Math.sin(centro.angulo) - dy * Math.cos(centro.angulo))
    let altura = -2.5 + relieve * (2 + ondas * 7)
    let tono = ondas > .62 ? '#65b6ad' : ondas < .3 ? '#377e91' : '#4a9e9e'
    // La costa se mezcla fuera de la carretera y desvanece en los extremos del tramo.
    const zona = Math.max(0, Math.min(1, (510 - Math.abs(longitudinal)) / 120)) * relieve
    if (zona > 0 && lateral > 70) {
      const agua = Math.max(0, Math.min(1, (lateral - 135) / 55)) * zona
      altura = altura * (1 - agua) + (-5 + ondas * .5) * agua
      mezcla.copy(arena).lerp(mar, agua)
      if (agua > .55 && Math.sin(longitudinal / 21 + lateral / 28) > .84) mezcla.lerp(espuma, .55)
      color.set(tono).lerp(mezcla, zona)
    } else if (zona > 0 && lateral < -100) {
      const risco = Math.max(0, Math.min(1, (-lateral - 100) / 230)) * zona
      altura += risco * (24 + ondas * 26)
      color.set(tono).lerp(roca, risco)
    } else color.set(tono)
    // La TV y el móvil comparten la paleta de mar fuera del perímetro jugable.
    const fondo = Math.hypot(x - costa.x, y - costa.y) - costa.radio
    const aguaLejana = Math.min(1, Math.max(0, (fondo - 35) / 140), Math.max(0, (distancia - 95) / 95))
    if (aguaLejana > 0) {
      altura = altura * (1 - aguaLejana) + (-5 + ondas * .5) * aguaLejana
      mezcla.copy(mar).lerp(espuma, .14 + ondas * .26)
      color.lerp(mezcla, aguaLejana)
    }
    posiciones.setZ(i, altura)
    colores.push(color.r, color.g, color.b)
  }
  if (arteTv) {
    geometria.setAttribute('color', new THREE.Float32BufferAttribute(colores, 3))
    geometria.computeVertexNormals()
  }
  const opciones = { vertexColors: true, side: THREE.DoubleSide }
  if (!escena.basico) opciones.flatShading = true
  const material = new (escena.basico ? THREE.MeshBasicMaterial : THREE.MeshLambertMaterial)(opciones)
  const terreno = arteTv
    ? dividirTerrenoTv(geometria, material)
    : new THREE.Mesh(fundirCostaBaja(geometria, colores, costa), material)
  if (!arteTv) terreno.name = 'terreno-festival'
  terreno.rotation.x = -Math.PI / 2
  terreno.position.set(440, 0, 300)
  return terreno
}

// Se comparten los vértices originales: cada cámara descarta sectores sin cambiar la superficie.
function dividirTerrenoTv(geometria, material) {
  const terreno = new THREE.Group()
  const { widthSegments: columnas, heightSegments: filas } = geometria.parameters
  const ancho = columnas / 4
  const alto = filas / 2
  const indices = geometria.index.array
  const punto = new THREE.Vector3()
  for (let y = 0; y < filas; y += alto) for (let x = 0; x < columnas; x += ancho) {
    const sector = new THREE.BufferGeometry()
    for (const [nombre, atributo] of Object.entries(geometria.attributes)) sector.setAttribute(nombre, atributo)
    const caras = []
    const limites = new THREE.Box3()
    for (let fila = y; fila < y + alto; fila++) {
      const inicio = (fila * columnas + x) * 6
      const banda = indices.subarray(inicio, inicio + ancho * 6)
      caras.push(...banda)
      for (const indice of banda) limites.expandByPoint(punto.fromBufferAttribute(geometria.attributes.position, indice))
    }
    sector.setIndex(caras)
    sector.boundingSphere = limites.getBoundingSphere(new THREE.Sphere())
    const malla = new THREE.Mesh(sector, material)
    malla.name = 'terreno-festival'
    terreno.add(malla)
  }
  return terreno
}

// Esculturas bajas de cristal y portales enanos, siempre fuera de la pista.
function crearFestival(escena, circuito, posicion, grupo) {
  const decorados = []
  const tonos = ['#9de2d1', '#e7a4ba', '#e9c989', '#9cb7ee']
  const curva = circuito.tramos.slice(0, 3).reduce((a, b) => Math.abs(a.curva) >= Math.abs(b.curva) ? a : b)
  for (let distancia = 45, i = 0; distancia < circuito.longitud; distancia += 115, i++) {
    if (distancia >= curva.inicio - 60 && distancia <= curva.inicio + curva.largo + 180) continue
    for (const lado of [-1, 1]) {
      const p = posicion(circuito, distancia, lado * (3.4 + (i % 3) * .3))
      if (distanciaAlTrazado(p, circuito.puntos) < MEDIO_BORDE + 24) continue
      const escultura = new THREE.Group()
      escultura.name = 'escultura-festival'
      escultura.position.set(p.x, 0, p.y)
      escultura.rotation.y = -p.angulo
      colocar(caja3d(escena, 15, 3, 15, '#476e7e'), 0, 1.5, 0, escultura)
      if ((i + (lado > 0 ? 1 : 0)) % 2) {
        const cristal = new THREE.Mesh(new THREE.OctahedronGeometry(8, 0), escena.material(tonos[i % tonos.length]))
        cristal.scale.set(.7, 1.25, .7)
        colocar(cristal, 0, 12, 0, escultura)
      } else {
        for (const x of [-5, 5]) colocar(caja3d(escena, 3, 13, 3, tonos[i % tonos.length]), x, 8, 0, escultura)
        colocar(caja3d(escena, 13, 3, 3, '#f8ead1'), 0, 15, 0, escultura)
      }
      grupo.add(escultura)
      decorados.push(escultura)
    }
  }
  return decorados
}

// Comprueba toda la huella contra el trazado, incluidas curvas cercanas.
function huellaLibre(circuito, punto, angulo, izquierda, derecha, atras, delante) {
  const coseno = Math.cos(angulo)
  const seno = Math.sin(angulo)
  const nx = Math.ceil((derecha - izquierda) / 5)
  const nz = Math.ceil((delante - atras) / 5)
  for (let ix = 0; ix <= nx; ix++) for (let iz = 0; iz <= nz; iz++) {
    const x = izquierda + (derecha - izquierda) * ix / nx
    const z = atras + (delante - atras) * iz / nz
    const muestra = { x: punto.x + coseno * x + seno * z, y: punto.y - seno * x + coseno * z }
    if (distanciaAlTrazado(muestra, circuito.puntos) < MEDIO_BORDE + 8) return false
  }
  return true
}

// Un mirador meteorológico y su ladera forman un único lugar, al margen de la primera curva.
function crearMirador(escena, circuito, posicion) {
  const grupo = new THREE.Group()
  grupo.name = 'mirador-valle'
  if (!circuito.tramos.length) return grupo
  const curva = circuito.tramos.slice(0, 3).reduce((a, b) => Math.abs(a.curva) >= Math.abs(b.curva) ? a : b)
  const distancia = curva.inicio + curva.largo + 90
  const preferido = curva.curva >= 0 ? 1 : -1
  let lugar
  for (const lado of [preferido, -preferido]) {
    for (const lateral of [4.5, 5, 5.5, 6, 6.5]) {
      const punto = posicion(circuito, distancia, lado * lateral)
      const angulo = -punto.angulo
      const atras = lado > 0 ? -70 : -24
      const delante = lado > 0 ? 24 : 70
      if (!huellaLibre(circuito, punto, angulo, -42, 42, atras, delante)) continue
      lugar = { punto, angulo, lado, lateral }
      break
    }
    if (lugar) break
  }
  if (!lugar) return grupo
  const { punto, angulo, lado } = lugar
  grupo.position.set(punto.x, 0, punto.y)
  grupo.rotation.y = angulo
  grupo.userData = { distancia, lado, lateral: lugar.lateral }
  const base = colocar(caja3d(escena, 54, 12, 42, '#6d716c'), 0, 3, 0, grupo)
  base.name = 'cimientos-mirador'
  const edificio = colocar(caja3d(escena, 34, 22, 22, '#e1c4a4'), -7, 20, 0, grupo)
  edificio.name = 'edificio-mirador'
  colocar(caja3d(escena, 38, 3, 26, '#805766'), -7, 32.5, 0, grupo)
  // Puerta y ventanas miran a la pista; sus bases se apoyan en la fachada.
  colocar(caja3d(escena, 7, 13, .6, '#314d60'), -15, 15.5, lado * 11.1, grupo)
  for (const x of [-4, 5]) colocar(caja3d(escena, 5, 5, .6, '#38576a'), x, 22, lado * 11.1, grupo)
  const torre = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 8, 55, 12), escena.material('#eee6d0'))
  torre.name = 'torre-mirador'
  colocar(torre, 15, 36.5, 0, grupo)
  const franja = new THREE.Mesh(new THREE.CylinderGeometry(7.1, 7.3, 7, 12), escena.material('#b95e55'))
  colocar(franja, 15, 47, 0, grupo)
  colocar(caja3d(escena, 18, 3, 18, '#495b68'), 15, 65, 0, grupo)
  const linterna = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 8, 12), escena.material('#ffe7aa', { emisivo: '#8f6c2b' }))
  linterna.name = 'linterna-faro'
  colocar(linterna, 15, 70.5, 0, grupo)
  const cupula = new THREE.Mesh(new THREE.ConeGeometry(9, 8, 12), escena.material('#ac6258'))
  colocar(cupula, 15, 78.5, 0, grupo)
  for (const [x, z, radio, alto] of [[-18, -lado * 44, 21, 20], [17, -lado * 47, 22, 25]]) {
    const ladera = new THREE.Mesh(new THREE.ConeGeometry(radio, alto, 5), escena.material('#58777d'))
    colocar(ladera, x, alto / 2 - 3, z, grupo)
    ladera.name = 'ladera-mirador'
  }
  return grupo
}

// Barrera continua y baja: no comparte forma ni colores de los objetos jugables.
function crearBarreraValle(escena, circuito, posicion, arteTv) {
  const grupo = new THREE.Group()
  grupo.name = 'barrera-valle'
  if (!circuito.tramos.length) return grupo
  const curva = circuito.tramos.slice(0, 3).reduce((a, b) => Math.abs(a.curva) >= Math.abs(b.curva) ? a : b)
  const lado = curva.curva >= 0 ? 1 : -1
  let prisma
  const transformacion = arteTv ? new THREE.Matrix4() : null
  const tono = arteTv ? new THREE.Color() : null
  let terrazas = 0
  for (let distancia = Math.max(0, curva.inicio - 48), indice = 0; distancia <= curva.inicio + curva.largo + 180; distancia += 12, indice++) {
    const punto = posicion(circuito, distancia, lado * 3.1)
    const angulo = -punto.angulo
    if (!huellaLibre(circuito, punto, angulo, -6, 6, -4, 4)) continue
    const tramo = new THREE.Group()
    tramo.name = 'tramo-barrera-valle'
    tramo.position.set(punto.x, 0, punto.y)
    tramo.rotation.y = angulo
    if (arteTv) {
      // Tres piezas idénticas a las anteriores, en un lote por tramo para conservar el descarte cercano.
      prisma ??= new THREE.BoxGeometry(1, 1, 1)
      const baranda = new THREE.InstancedMesh(prisma, escena.material('#ffffff'), 3)
      baranda.name = 'baranda-tv'
      for (let i = 0; i < 2; i++) {
        baranda.setMatrixAt(i, transformacion.makeScale(1.5, 8, 1.5).setPosition(i ? 5 : -5, 1, 0))
        baranda.setColorAt(i, tono.set('#495b68'))
      }
      baranda.setMatrixAt(2, transformacion.makeScale(12, 2, 2).setPosition(0, 4.5, 0))
      baranda.setColorAt(2, tono.set('#d7d0bc'))
      tramo.add(baranda)
    } else {
      for (const x of [-5, 5]) colocar(caja3d(escena, 1.5, 8, 1.5, '#495b68'), x, 1, 0, tramo)
      colocar(caja3d(escena, 12, 2, 2, '#d7d0bc'), 0, 4.5, 0, tramo)
    }
    // La señal de piedra pertenece al mismo paseo, sin ocupar la pista.
    if (indice % 5 === 2) {
      const senal = new THREE.Group()
      senal.name = 'senal-paseo-valle'
      colocar(caja3d(escena, 3, 12, 3, '#495b68'), 0, 3, 0, senal)
      colocar(caja3d(escena, 2, 8, 11, '#ece0c8'), 0, 11, 0, senal)
      colocar(caja3d(escena, 2.4, 2, 7, '#755a70'), -.2, 11, 0, senal)
      tramo.add(senal)
    }
    if (terrazas < 2 && indice % 5 === 2 && huellaLibre(circuito, punto, angulo, -16, 16, lado < 0 ? 11 : -39, lado < 0 ? 39 : -11)) {
      terrazas++
      const terraza = new THREE.Group()
      terraza.name = 'terraza-paseo-valle'
      terraza.position.z = -lado * 25
      colocar(caja3d(escena, 30, 6, 18, '#8a8b7b'), 0, 0, 0, terraza)
      colocar(caja3d(escena, 25, 4, 13, '#d6c6ab'), 0, 5, 0, terraza)
      colocar(caja3d(escena, 20, 4, 9, '#bda795'), 0, 9, -lado * 2, terraza)
      colocar(caja3d(escena, 15, 4, 5, '#a08c8b'), 0, 13, -lado * 4, terraza)
      tramo.add(terraza)
    }
    grupo.add(tramo)
  }
  return grupo
}

// Capas inmóviles: la costa enmarca la carrera sin ocupar calzada ni depender de la cámara.
function crearCostaTv(escena, circuito, posicion, calidad) {
  const grupo = new THREE.Group()
  grupo.name = 'horizonte-mediterraneo'
  const origen = posicion(circuito, 48, 0)
  const c = Math.cos(origen.angulo), s = Math.sin(origen.angulo)
  const mundo = (frente, lado, y) => [origen.x + c * frente + s * lado, y, origen.y + s * frente - c * lado]
  function instancias(nombre, geometria, color, datos, sinLuz = false, padre = grupo) {
    if (!datos.length) { geometria.dispose(); return }
    const material = sinLuz ? new THREE.MeshBasicMaterial({ color }) : escena.material(color)
    const lote = new THREE.InstancedMesh(geometria, material, datos.length)
    lote.name = nombre
    const m = new THREE.Matrix4(), giro = new THREE.Quaternion()
    datos.forEach(({ lugar, escala, angulo = 0, tinta }, i) => {
      giro.setFromAxisAngle(new THREE.Vector3(0, 1, 0), angulo)
      lote.setMatrixAt(i, m.compose(new THREE.Vector3(...lugar), giro, new THREE.Vector3(...escala)))
      if (tinta) lote.setColorAt(i, new THREE.Color(tinta))
    })
    padre.add(lote)
  }
  const { x: centroX, y: centroZ, radio } = envolventeCosta(circuito)
  const sectores = Array.from({ length: 10 }, (_, i) => (i + .5) * 2 * Math.PI / 10)
  const horizonte = (angulo, d, y) => [centroX + Math.cos(angulo) * d, y, centroZ + Math.sin(angulo) * d]
  const islas = [[560,-155,70,26,47], [610,-90,105,42,52], [670,18,106,32,63], [710,118,92,42,58], [650,215,76,23,41]].map(([d,l,x,y,z],i) => ({
    lugar: mundo(d,l,-9), escala: [x,y,z], tinta: i % 2 ? '#63998e' : '#407b89',
  }))
  for (const [i, angulo] of sectores.entries()) {
    islas.push({ lugar: horizonte(angulo, radio + 340 + (i % 3) * 42, -8), escala: [83 + (i % 3) * 13, 30 + (i % 4) * 9, 67],
      angulo: -angulo, tinta: i % 2 ? '#589187' : '#3f7a8b' })
    if (i % 2 === 0) islas.push({ lugar: horizonte(angulo + .15, radio + 410, -8), escala: [76, 29, 59],
      angulo: -angulo, tinta: '#408d93' })
  }
  instancias('islas-costa', new THREE.IcosahedronGeometry(1, 0), '#ffffff', islas)
  const gruposNube = [[490,-222,100], [560,-45,122], [480,140,100], [610,300,120]]
  const nubes = gruposNube.flatMap(([d,l,y]) =>
    [[-24,0,34,10,'#eef6ff'],[0,7,30,15,'#fffdf4'],[24,1,32,10,'#f7fbff']].map(([dx,dy,w,h,tinta]) =>
      ({ lugar: mundo(d,l+dx,y+dy), escala:[w,h,16], tinta })))
  for (const [i, angulo] of sectores.entries()) {
    const distancia = radio + 310 + (i % 3) * 39
    const altura = 93 + (i % 3) * 13
    for (const [giro, dy, ancho, alto, tinta] of [[-.052, 0, 40, 11, '#eef6ff'], [0, 7, 37, 17, '#fffdf4'], [.057, 1, 39, 10, '#f7fbff']]) {
      nubes.push({ lugar: horizonte(angulo + giro, distancia, altura + dy), escala: [ancho, alto, 21], angulo: -angulo, tinta })
    }
    // Otra capa, más alta y clara, deja aire entre grupos sin un horizonte desnudo.
    for (const [giro, dy, ancho, alto, tinta] of [[-.062, 0, 66, 15, '#cde4f2'], [0, 12, 62, 24, '#fffdf0'], [.055, 4, 56, 18, '#eaf7fc']]) {
      nubes.push({ lugar: horizonte(angulo + .17 + giro, radio + 470, 155 + (i % 4) * 13 + dy),
        escala: [ancho, alto, 34], angulo: -angulo, tinta })
    }
  }
  instancias('nubes-costa', new THREE.IcosahedronGeometry(1, 0), '#ffffff', nubes, true)
  const barcos = [[320,-115],[405,-172],[390,112],[485,210]].filter(([d,l]) => {
    const [x,, y] = mundo(d,l,0)
    return distanciaAlTrazado({ x,y }, circuito.puntos) > 85
  })
  const veleros = barcos.map(([d,l]) => ({ lugar: mundo(d,l,.4), escala: [15,3,7], angulo:-origen.angulo }))
  for (const [i, angulo] of sectores.entries()) if (i % 2 === 0) {
    for (const lado of [-.045, .041]) {
      veleros.push({ lugar: horizonte(angulo + lado, radio + 234 + i * 6, 0), escala: [18, 3, 7], angulo: -angulo + .3 })
    }
  }
  instancias('cascos-veleros', new THREE.BoxGeometry(1,1,1), '#d99b69', veleros)
  const vela = new THREE.BufferGeometry()
  vela.setAttribute('position', new THREE.Float32BufferAttribute([0,0,0, 0,22,0, 9,0,0, 9,0,0, 0,22,0, 0,0,0],3))
  vela.computeVertexNormals()
  instancias('velas-costa', vela, '#fff0bd', veleros.map(({ lugar: [x,y,z], angulo }, i) => ({
    lugar: [x,y+1.6,z], escala: [1, i % 2 ? 1 : .85, 1], angulo: angulo + .45,
  })))
  const postes = [], banderas = []
  const tintas = ['#ff705c','#ffd36c','#52d0bc']
  for (const distancia of [75,102,132,165,233,260,288]) for (const lado of [-1,1]) {
    const p = posicion(circuito, distancia, lado * 3.18)
    if (!huellaLibre(circuito, p, -p.angulo, -7, 7, -4, 4)) continue
    postes.push({ lugar:[p.x,8,p.y], escala:[1.1,17,1.1], angulo:-p.angulo })
    banderas.push({ lugar:[p.x+Math.cos(p.angulo)*4,15,p.y+Math.sin(p.angulo)*4], escala:[8,5,.65],
      angulo:-p.angulo, tinta:tintas[banderas.length % tintas.length] })
  }
  instancias('postes-festival', new THREE.BoxGeometry(1,1,1), '#476378', postes)
  instancias('banderines-costa', new THREE.BoxGeometry(1,1,1), '#ffffff', banderas)

  const gradas = [], publico = [], palmas = [], troncos = [], senales = [], mosaico = []
  const patron = ['#ec7261', '#fff1be', '#49aaa1', '#486bb4']
  function juntoAPista(distancia, lado, lateral, huella) {
    const p = posicion(circuito, distancia, lado * lateral)
    const angulo = -p.angulo
    if (!huellaLibre(circuito, p, angulo, ...huella)) return null
    return {
      angulo,
      lugar(x, y, z) {
        return [p.x + Math.cos(angulo) * x + Math.sin(angulo) * z, y,
          p.y - Math.sin(angulo) * x + Math.cos(angulo) * z]
      },
    }
  }
  const casetas = [], tejados = []
  // Pequeñas terrazas escalonadas durante toda la vuelta, sin cruzar el margen de seguridad.
  for (let d = 114, i = 0; d < circuito.longitud - 60; d += 137, i++) {
    const lado = i % 2 ? 1 : -1
    const huella = [-17, 18, -11, 11]
    const puesto = juntoAPista(d, lado, 3.8, huella) ?? juntoAPista(d, -lado, 4.4, huella)
    if (!puesto) continue
    casetas.push({ lugar: puesto.lugar(0, 1.4, 0), escala: [31, 3.6, 19], angulo: puesto.angulo, tinta: '#b48065' })
    for (const [x, alto, color] of [[-8, 8, '#ffe4ae'], [7, 11, '#ffd1a0']]) {
      casetas.push({ lugar: puesto.lugar(x, 3 + alto / 2, 0), escala: [12, alto, 11], angulo: puesto.angulo, tinta: color })
      tejados.push({ lugar: puesto.lugar(x, 4 + alto, 0), escala: [8.6, 4.8, 8], angulo: puesto.angulo + Math.PI / 4,
        tinta: i % 2 ? '#c36558' : '#347a83' })
    }
  }
  instancias('terrazas-costa', new THREE.BoxGeometry(1, 1, 1), '#ffffff', casetas)
  instancias('tejados-costa', new THREE.ConeGeometry(1, 1, 4), '#ffffff', tejados)
  for (const [distancia, lado] of [[122, 1], [244, -1], [418, 1], [690, -1]]) {
    const puesto = juntoAPista(distancia, lado, 4.4, [-29, 29, -19, 19]) ??
      juntoAPista(distancia, -lado, 5.3, [-29, 29, -19, 19])
    if (!puesto) continue
    for (let fila = 0; fila < 3; fila++) {
      const z = (fila - 1) * 7
      gradas.push({ lugar: puesto.lugar(0, 2.1 + fila * 2.35, z), escala: [39, 4 + fila * 4.7, 7],
        angulo: puesto.angulo, tinta: fila % 2 ? '#f5cb91' : '#dfa881' })
      for (let i = 0; i < 7; i++) {
        const x = (i - 3) * 4.5
        publico.push({ lugar: puesto.lugar(x, 6.3 + fila * 4.7, z), escala: [1.75, 2.65, 1.55],
          angulo: puesto.angulo, tinta: patron[(i + 2 * fila) % patron.length] })
      }
    }
  }
  for (const [distancia, lado] of [[52,-1], [92,1], [160,1], [225,-1], [310,1], [520,-1], [785,1]]) {
    const puesto = juntoAPista(distancia, lado, 4.25, [-10, 10, -10, 10])
    if (!puesto) continue
    troncos.push({ lugar: puesto.lugar(0, 10, 0), escala: [1.4, 20, 1.4] })
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 2 / 5
      palmas.push({ lugar: puesto.lugar(Math.cos(a) * 3.2, 20, Math.sin(a) * 3.2), escala: [5.4, 1.1, 2.6],
        angulo: -a + puesto.angulo, tinta: i % 2 ? '#3d9870' : '#89b36a' })
    }
  }
  // Azulejos originales de meta a ras de pista: indican la llegada sin pórticos en el plano.
  for (const lado of [-1, 1]) {
    const puesto = juntoAPista(0, lado, 3.65, [-4, 4, -10, 10])
    if (!puesto) continue
    senales.push({ lugar: puesto.lugar(0, 5.5, 0), escala: [2.4, 10, 18], angulo: puesto.angulo })
    for (const frente of [-1, 1]) for (let col = 0; col < 5; col++) for (let fila = 0; fila < 2; fila++) {
      mosaico.push({ lugar: puesto.lugar(frente * 1.24, 4.2 + fila * 3.4, (col - 2) * 3.25),
        escala: [.18, 3.35, 3.2], angulo: puesto.angulo, tinta: (fila + col) % 2 ? '#143756' : '#fff1cb' })
    }
  }
  instancias('gradas-calas', new THREE.BoxGeometry(1, 1, 1), '#ffffff', gradas)
  instancias('publico-calas', new THREE.IcosahedronGeometry(1, 0), '#ffffff', publico)
  instancias('troncos-paseo', new THREE.CylinderGeometry(.8, 1, 1, 5), '#a9734e', troncos)
  instancias('palmas-paseo', new THREE.IcosahedronGeometry(1, 0), '#ffffff', palmas)
  instancias('carteles-meta', new THREE.BoxGeometry(1, 1, 1), '#187785', senales)
  instancias('azulejos-meta', new THREE.BoxGeometry(1, 1, 1), '#ffffff', mosaico)
  const barrios = []
  const postesCurva = [], letrerosCurva = []
  function pieza(lote, puesto, x, y, z, sx, sy, sz, tinta, giro = 0) {
    lote.push({ lugar: puesto.lugar(x, y, z), escala: [sx, sy, sz], angulo: puesto.angulo + giro, tinta })
  }
  const fachadas = ['#e9b18a', '#f4d8a4', '#90cabc', '#f09f9d']
  const tejado = ['#b95649', '#338f91', '#4978a6']
  const lotes = [
    ['pueblo-y-muelles', () => new THREE.BoxGeometry(1, 1, 1)],
    ['tejados-paseo', () => new THREE.ConeGeometry(1, 1, 4)],
    ['toldos-paseo', () => new THREE.BoxGeometry(1, 1, 1)],
    ['postes-paseo', () => new THREE.BoxGeometry(1, 1, 1)],
    ['espectadores-grada-cubierta', () => calidad === 'alta' ? new THREE.IcosahedronGeometry(1, 0) : new THREE.OctahedronGeometry(1, 0)],
    ['letreros-paseo', () => new THREE.BoxGeometry(1, 1, 1)],
  ]
  const sectoresPaseo = new Map()
  // Dos frentes de paseo, con referencias grandes, alternan gradas, mercado y pueblo.
  for (let d = 24, i = 0; d < circuito.longitud - 18; d += 81, i++) {
    const sector = Math.floor(d / 162)
    if (!sectoresPaseo.has(sector)) sectoresPaseo.set(sector, lotes.map(() => []))
    const [edificios, techos, toldos, postesPuerto, espectadores, letreros] = sectoresPaseo.get(sector)
    for (const lado of [-1, 1]) {
      const puesto = juntoAPista(d + (lado === 1 ? 17 : 0), lado, 4.65, [-30, 30, -16, 16]) ??
        juntoAPista(d + (lado === 1 ? 17 : 0), lado, 5.34, [-30, 30, -16, 16])
      if (!puesto) continue
      const haciaPista = lado
      if ((i + (lado > 0 ? 1 : 0)) % 3 === 1) {
        pieza(edificios, puesto, 0, -2, 0, 59, 12, 32, '#7b8b91')
        for (const [x, alto, tam] of [[-18, 30, 16], [1, 43, 19], [20, 33, 15]]) {
          pieza(edificios, puesto, x, alto / 2, 0, tam, alto, 22, fachadas[(i + alto) % fachadas.length])
          pieza(techos, puesto, x, alto + 3, 0, tam * .76, 11, 17, tejado[(i + alto) % 3], Math.PI / 4)
          for (const altura of [11, 24, alto - 4]) {
            pieza(letreros, puesto, x - 3.4, altura, haciaPista * 11.15, 3.9, 5.4, .45, '#315a70')
            pieza(letreros, puesto, x + 3.4, altura, haciaPista * 11.15, 3.9, 5.4, .45, '#315a70')
          }
          pieza(toldos, puesto, x, 6, haciaPista * 14, tam * .86, 2.4, 5, '#fff4d8')
        }
      } else {
        pieza(edificios, puesto, 0, -1.5, 0, 57, 10, 28, '#578a91')
        for (let fila = 0; fila < 3; fila++) {
          const z = haciaPista * (8 - fila * 6)
          pieza(edificios, puesto, 0, 3 + fila * 2.55, z, 53, 6 + fila * 5, 6, fila % 2 ? '#f5bc80' : '#fccd98')
          const cantidad = calidad === 'alta' ? 9 : calidad === 'baja' ? 5 : 7
          for (let p = 0; p < cantidad; p++) {
            pieza(espectadores, puesto, (p / (cantidad - 1) - .5) * 45.6, 8.3 + fila * 5.05, z,
              2.1, 3.3, 1.65, patron[(i + fila + p) % patron.length])
          }
        }
        for (const x of [-25, 0, 25]) pieza(postesPuerto, puesto, x, 15.1, -3, 2.3, 31.7, 2.3, '#254c67')
        for (let p = 0; p < 6; p++) {
          pieza(toldos, puesto, (p - 2.5) * 9.5, 30.25, 0, 9.55, 2.1, 25, p % 2 ? '#fff1cb' : tejado[i % 3])
        }
      }
    }
  }
  for (const [sector, datos] of sectoresPaseo) {
    const barrio = new THREE.Group()
    barrio.name = 'sector-de-paseo'
    for (const [i, [nombre, geometria]] of lotes.entries()) {
      if (datos[i].length) instancias(nombre, geometria(), '#ffffff', datos[i], false, barrio)
    }
    if (!barrio.children.length) continue
    barrios.push({ barrio, centro: Math.min(circuito.longitud, sector * 162 + 81) })
    grupo.add(barrio)
  }
  grupo.userData.barrios = barrios

  // Balizas de lectura de la curva principal: señales con flechas en geometría, sin texto ni texturas.
  const curva = circuito.tramos.reduce((mas, tramo) => Math.abs(mas.curva) > Math.abs(tramo.curva) ? mas : tramo)
  const lado = curva.curva > 0 ? 1 : -1
  for (const d of [-48, -22, 6]) {
    const puesto = juntoAPista(curva.inicio + d, lado, 3.05, [-7, 7, -13, 13]) ??
      juntoAPista(curva.inicio + d, -lado, 3.25, [-7, 7, -13, 13])
    if (!puesto) continue
    pieza(postesCurva, puesto, 0, 9, 0, 2.5, 24, 2.5, '#26455d')
    pieza(letrerosCurva, puesto, 0, 21, 0, 2.2, 13, 24, '#182e50')
    for (const z of [-6.9, 4.4]) {
      for (const signo of [-1, 1]) {
        const [x, y, zMundo] = puesto.lugar(-1.3, 21 + signo * 2.37, z)
        const flecha = new THREE.Mesh(new THREE.BoxGeometry(.4, 2.05, 7.5), escena.material('#ffcf50', { emisivo: '#523717' }))
        flecha.rotation.order = 'YXZ'
        flecha.rotation.set(signo * lado * .72, puesto.angulo, 0)
        colocar(flecha, x, y, zMundo, grupo)
      }
    }
  }
  instancias('postes-curva-tv', new THREE.BoxGeometry(1, 1, 1), '#ffffff', postesCurva)
  instancias('carteles-curva-tv', new THREE.BoxGeometry(1, 1, 1), '#ffffff', letrerosCurva)
  return grupo
}

function construirCircuito(escena, circuito, posicion, arteTv, calidad) {
  const g = new THREE.Group()
  g.add(crearTerreno(escena, circuito, posicion, arteTv))
  if (arteTv) {
    const costa = crearCostaTv(escena, circuito, posicion, calidad)
    g.userData.barrios = costa.userData.barrios
    g.add(costa)
  }
  g.add(cinta(escena, circuito, posicion, MEDIO_BORDE, .1, i => (Math.floor(i / 3) % 2 ? '#d66c87' : '#f8e9ca')))
  const asfalto = cinta(escena, circuito, posicion, MEDIO_ASFALTO, .4,
    i => arteTv ? '#48566a' : i % 8 < 4 ? '#293e58' : '#3a5068', arteTv ? texturaAsfalto() : undefined)
  asfalto.name = 'asfalto-karts'
  g.add(asfalto)
  g.add(cinta(escena, circuito, posicion, 1.6, .6, i => (i % 6 < 3 ? '#f2d89c' : '#3a5068')))

  // Parrilla de salida a cuadros.
  const salida = posicion(circuito, 0, 0)
  const parrilla = new THREE.Group()
  const anchoCasilla = MEDIO_ASFALTO * 2 / 8
  const loteParrilla = arteTv ? new THREE.InstancedMesh(
    new THREE.BoxGeometry(6, .3, anchoCasilla), escena.material('#ffffff'), 16,
  ) : null
  const matrizParrilla = loteParrilla ? new THREE.Matrix4() : null
  const tonoParrilla = loteParrilla ? new THREE.Color() : null
  for (let fila = 0; fila < 2; fila++) for (let col = 0; col < 8; col++) {
    const color = (fila + col) % 2 ? '#101820' : '#ffffff'
    const x = fila * 6 - 3
    const z = (col - 3.5) * anchoCasilla
    if (loteParrilla) {
      const indice = fila * 8 + col
      loteParrilla.setMatrixAt(indice, matrizParrilla.makeTranslation(x, .7, z))
      loteParrilla.setColorAt(indice, tonoParrilla.set(color))
    } else colocar(caja3d(escena, 6, .3, anchoCasilla, color), x, .7, z, parrilla)
  }
  if (loteParrilla) {
    loteParrilla.name = 'parrilla-tv'
    parrilla.add(loteParrilla)
  }
  parrilla.position.set(salida.x, 0, salida.y)
  parrilla.rotation.y = -salida.angulo
  g.add(parrilla)

  // El pórtico sigue una curva real; sus soportes quedan fuera de la calzada.
  const curva = circuito.tramos.reduce((mejor, tramo) => Math.abs(tramo.curva) > Math.abs(mejor.curva) ? tramo : mejor)
  const acceso = curva.inicio + curva.largo * .15
  const centro = posicion(circuito, acceso, 0)
  const arco = new THREE.Group()
  arco.name = arteTv ? 'puente-litoral' : 'portico-karts'
  arco.position.set(centro.x, 0, centro.y)
  arco.rotation.y = -centro.angulo
  for (const lado of [-1, 1]) {
    colocar(caja3d(escena, 10, 58, 9, arteTv ? '#dcb382' : '#e44e54'), 0, 29, lado * 51, arco)
    colocar(caja3d(escena, 12, 4, 13, '#ffe4a0'), 0, 5, lado * 51, arco)
    colocar(caja3d(escena, 13, 5, 14, '#ffe4a0'), 0, 57, lado * 51, arco)
    if (arteTv) {
      for (const alto of [15, 29, 43]) colocar(caja3d(escena, 10.3, 1.45, 9.18, '#b78468'), 0, alto, lado * 51, arco)
      const linterna = new THREE.Mesh(new THREE.OctahedronGeometry(3.6), escena.material('#ffdc78', { emisivo: '#6f4118' }))
      colocar(linterna, -5.7, 37, lado * 49.8, arco)
    }
  }
  const travesanos = [
    colocar(caja3d(escena, 10, 12, 111, '#35b8c2'), 0, 63, 0, arco),
    colocar(caja3d(escena, 11, 3, 92, '#fff0bd'), 0, 63, 0, arco),
  ]
  if (arteTv) {
    travesanos.push(colocar(caja3d(escena, 30, 3.2, 114, '#cca471'), 0, 67, 0, arco))
    for (const x of [-14.45, 14.45]) {
      travesanos.push(colocar(caja3d(escena, 1.6, 2, 112, '#fff0bd'), x, 73, 0, arco))
      for (const z of [-42, -28, -14, 0, 14, 28, 42]) {
        travesanos.push(colocar(caja3d(escena, 1.3, 5.7, 1.45, '#fff1c9'), x, 70.7, z, arco))
      }
    }
    for (const z of [-36, -18, 0, 18, 36]) {
      travesanos.push(colocar(caja3d(escena, 1.1, 7.8, 1.5, '#fff1c9'), -5.9, 65.3, z, arco))
    }
  }
  for (const pieza of travesanos) pieza.material = pieza.material.clone()
  g.userData.travesanos = travesanos
  g.add(arco)
  // El relieve más ancho señala el interior sin invadir el asfalto.
  const interior = curva.curva > 0 ? -1 : 1
  for (let i = -4; i <= 8; i++) {
    for (const lado of [-1, 1]) {
      const punto = posicion(circuito, acceso + i * 12, lado * 2.05)
      const dentro = lado === interior
      const bloque = colocar(caja3d(escena, 11, dentro ? 4 : 2.5, dentro ? 7 : 4,
        i % 2 ? '#f8e9ca' : '#d66c87'), punto.x, dentro ? 2.1 : 1.4, punto.y, g)
      bloque.name = dentro ? 'bordillo-interior' : 'bordillo-exterior'
      bloque.rotation.y = -punto.angulo
    }
  }
  // Hitos cortos y a distinta distancia del interior: sin invadir la calzada.
  for (let i = -2; i <= 3; i++) {
    const punto = posicion(circuito, acceso + i * 25, interior * (3.05 + (i % 2 ? .18 : 0)))
    if (distanciaAlTrazado(punto, circuito.puntos) < MEDIO_BORDE + 10) continue
    const hito = new THREE.Group()
    hito.name = 'hito-curva'
    hito.position.set(punto.x, 0, punto.y)
    hito.rotation.y = -punto.angulo
    if (i % 2 === 0) {
      const poste = new THREE.Mesh(new THREE.CylinderGeometry(3, 4, 10, 8), escena.material('#5262a3'))
      colocar(poste, 0, 5, 0, hito)
      colocar(new THREE.Mesh(new THREE.SphereGeometry(3.2, 8, 6), escena.material('#ffe39b')), 0, 11, 0, hito)
    } else {
      colocar(caja3d(escena, 6, 8, 6, '#d87870'), 0, 4, 0, hito)
      const aro = new THREE.Mesh(new THREE.TorusGeometry(4, 1, 6, 12), escena.material('#f7d58d'))
      colocar(aro, 0, 12, 0, hito)
    }
    g.add(hito)
  }

  g.userData.decorados = crearFestival(escena, circuito, posicion, g)
  g.add(crearMirador(escena, circuito, posicion), crearBarreraValle(escena, circuito, posicion, arteTv))

  const animados = []
  let cajaTv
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
      if (arteTv) {
        charco.name = 'agua-charco'
        const reflejo = new THREE.Mesh(new THREE.RingGeometry(11, 12.5, 14), escena.material('#bdefff'))
        reflejo.rotation.x = -Math.PI / 2
        reflejo.scale.set(1, .6, 1)
        colocar(reflejo, 0, .95, 0, pieza)
      }
    } else if (e.tipo === 'rampa') {
      const losa = colocar(caja3d(escena, 24, 3, 22, '#f2b964'), 0, 4, 0, pieza)
      losa.rotation.z = .22
      if (arteTv) {
        losa.name = 'superficie-rampa'
        const guias = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, .16, 5), escena.material('#542843'), 6)
        const matriz = new THREE.Matrix4().makeRotationY(.5)
        for (let i = 0; i < guias.count; i++) {
          matriz.makeRotationY(i % 2 ? -.6 : .6)
          guias.setMatrixAt(i, matriz.setPosition(Math.floor(i / 2) * 7 - 7, 1.59, i % 2 ? -3 : 3))
        }
        losa.add(guias)
      } else for (const z of [-5, 5]) {
        colocar(caja3d(escena, 24.2, 3.2, 3, '#7a4a32'), 0, 4, z, pieza).rotation.z = .22
      }
    } else {
      if (arteTv) cajaTv ??= materialCajaEnergia()
      const objeto = arteTv
        ? new THREE.Mesh(new THREE.BoxGeometry(10.8, 10.8, 10.8), cajaTv)
        : caja3d(escena, 11, 11, 11, '#6edef1', { emisivo: '#1a7f99' })
      const cubo = colocar(objeto, 0, 12, 0, pieza)
      cubo.userData.distancia = e.distancia
      if (arteTv) {
        cubo.name = 'caja-festival'
      }
      animados.push(cubo)
    }
    g.add(pieza)
  }
  g.userData.animados = animados
  g.userData.cajaTv = cajaTv
  return g
}

// Se atenúa solo si una recta cámara-coche atraviesa físicamente el travesaño.
function ajustarPortico(camara, grupo, kart, sonda) {
  const travesanos = grupo?.userData.travesanos
  if (!travesanos?.length) return
  const { rayo, destino, direccion, impactos } = sonda
  let oculta = false
  if (kart) {
    // No se recalculan matrices de toda la pista para consultar dos travesaños.
    for (const pieza of travesanos) pieza.updateWorldMatrix(true, false)
    kart.updateWorldMatrix(true, false)
    busqueda: for (let x = -11; x <= 11; x += 11) for (let y = 5; y <= 17; y += 6) for (let z = -7; z <= 7; z += 7) {
      destino.set(x, y, z).applyMatrix4(kart.matrixWorld)
      direccion.subVectors(destino, camara.position)
      const distancia = direccion.length()
      rayo.set(camara.position, direccion.normalize())
      rayo.far = Math.max(0, distancia - .01)
      impactos.length = 0
      rayo.intersectObjects(travesanos, false, impactos)
      if (impactos.length) { oculta = true; break busqueda }
    }
  }
  for (const pieza of travesanos) {
    if (pieza.material.transparent !== oculta) pieza.material.needsUpdate = true
    pieza.material.transparent = oculta
    pieza.material.opacity = oculta ? .15 : 1
    pieza.material.depthWrite = !oculta
  }
  return oculta
}

// Oculta el rombo si su proyección pudiera pisar la silueta de otro vehículo.
function cajaEnPantalla(objeto, camara, limites) {
  objeto.updateWorldMatrix(true, false)
  const punto = new THREE.Vector3()
  const vista = new THREE.Vector3()
  let izquierda = Infinity, derecha = -Infinity, abajo = Infinity, arriba = -Infinity
  let delante = 0, detras = 0
  for (const x of limites.x) for (const y of limites.y) for (const z of limites.z) {
    punto.set(x, y, z).applyMatrix4(objeto.matrixWorld)
    const profundidad = vista.copy(punto).applyMatrix4(camara.matrixWorldInverse).z
    if (profundidad >= -.1) { detras++; continue }
    delante++
    punto.project(camara)
    izquierda = Math.min(izquierda, punto.x); derecha = Math.max(derecha, punto.x)
    abajo = Math.min(abajo, punto.y); arriba = Math.max(arriba, punto.y)
  }
  if (!delante) return { fuera: true }
  if (detras) return null
  return { izquierda, derecha, abajo, arriba }
}

function insigniaLibre(propio, rivales, camara) {
  const altura = propio.userData.insigniaPropia.position.y
  const marca = cajaEnPantalla(propio, camara, { x: [-5.2, -.8], y: [altura - 2.2, altura + 2.2], z: [-2.2, 2.2] })
  if (!marca || marca.fuera || marca.izquierda < -.96 || marca.derecha > .96 || marca.abajo < -.96 || marca.arriba > .96) return false
  for (const rival of rivales) {
    // Caja holgada que también cubre ruedas, casco y escudo.
    const caja = cajaEnPantalla(rival, camara, { x: [-22, 22], y: [-10, 37], z: [-20, 20] })
    if (!caja) return false
    if (caja.fuera) continue
    if (marca.izquierda < caja.derecha && caja.izquierda < marca.derecha && marca.abajo < caja.arriba && caja.abajo < marca.arriba) return false
  }
  return true
}

function pintarCascoBaja(geometria, tono) {
  const posiciones = geometria.attributes.position
  const marfil = new THREE.Color('#fff0d4')
  const vertice = new THREE.Color()
  const colores = []
  // La cinta marfil está en los vértices del casco existente: no añade otro dibujo.
  for (let i = 0; i < posiciones.count; i++) {
    const y = posiciones.getY(i)
    const banda = Math.max(0, 1 - Math.abs(y - 3.5) / 1.6)
    vertice.copy(tono).lerp(marfil, banda)
    colores.push(vertice.r, vertice.g, vertice.b)
  }
  geometria.setAttribute('color', new THREE.Float32BufferAttribute(colores, 3))
  return geometria
}

function cajasDelKartTv(g) {
  const { piloto, volante, ruedas } = g.userData.cuerpoTv
  const moviles = [piloto, volante, ...ruedas.map(rueda => rueda.giro)]
  const fijo = new THREE.Box3()
  const partes = [{ nodo: g, caja: fijo }]
  const caja = new THREE.Box3()
  g.updateMatrixWorld(true)
  // Se mide el modelo una vez. En carrera solo se proyectan el chasis y los seis grupos que cambian de pose.
  for (const hijo of g.children) {
    if (!moviles.includes(hijo)) fijo.union(caja.setFromObject(hijo))
  }
  for (const nodo of [piloto, volante, ...ruedas.map(rueda => rueda.eje)]) {
    partes.push({ nodo, caja: new THREE.Box3().setFromObject(nodo).translate(nodo.getWorldPosition(new THREE.Vector3()).negate()) })
  }
  g.userData.mallasTv = []
  g.traverse(nodo => {
    if (nodo.isMesh) g.userData.mallasTv.push(nodo)
  })
  return partes.map(parte => ({ ...parte, pantalla: {} }))
}

// Carrocería baja y ancha; piloto, ruedas y escape se recortan por separado desde la cámara trasera.
function equiparKartTv(escena, g, color, identidad) {
  const tono = new THREE.Color(color)
  const brillo = tono.clone().multiplyScalar(.23)
  const esmalte = escena.basico ? escena.material(color) : new THREE.MeshPhongMaterial({
    color, emissive: brillo, shininess: 54, specular: '#a2aab9',
  })
  if (!escena.basico) g.userData.esmalteTv = esmalte
  const aleta = escena.material('#' + tono.clone().lerp(new THREE.Color('#fff5df'), .24).getHexString())
  const marfil = escena.material('#fff1cd')
  const goma = escena.material('#152337')
  const grafito = escena.material('#27394f')
  const metal = escena.material('#adbec5')
  const identidadRoja = identidad % 2 === 0
  const secundario = escena.material(identidadRoja ? '#ffc25e' : '#58dfdc')
  const esfera = new THREE.SphereGeometry(1, 14, 9)
  function volumen(nombre, x, y, z, sx, sy, sz, material, padre = g) {
    const malla = new THREE.Mesh(esfera, material)
    malla.name = nombre
    malla.scale.set(sx, sy, sz)
    return colocar(malla, x, y, z, padre)
  }

  volumen('carroceria', -1, 7.2, 0, 19.5, 5.3, 10.7, esmalte)
  volumen('morro', 15.1, 7.1, 0, 7.6, 4, 8.2, esmalte)
  volumen('zaga-baja', -14.3, 7.1, 0, 7.1, 4.45, 12.2, esmalte)
  const sombraPintura = escena.material('#' + tono.clone().multiplyScalar(.34).getHexString())
  volumen('difusor', -19.2, 4.2, 0, 3.85, 2.45, 11.6, sombraPintura)
  volumen('faldón-difusor', -21.7, 3.16, 0, 2.25, 1.18, 8.8, goma)
  volumen('vivo-marfil', -19.6, 9.8, 0, 2.36, 1.07, 10.1, marfil)
  volumen('cubierta', 3.1, 11.1, 0, 11.9, 2.35, 7.1, aleta)
  for (const z of [-10.2, 10.2]) {
    volumen('pontón', -.7, 8.3, z, 11.4, 3.2, 3.38, esmalte)
    volumen('detalle-pontón', .4, 10.3, z, 8.2, .78, 2.7, marfil)
    const aletaTrasera = volumen('aleta-trasera', -17.5, 10, z, 4.12, identidadRoja ? 3.8 : 2.45, 1.34, secundario)
    aletaTrasera.rotation.z = identidadRoja ? -.34 : -.55
    volumen('canal-difusor', -21.7, 3.5, z, 1.8, 1.1, .6, goma)
    volumen('filete-zaga', -19.9, 10.09, z * .61, 2.21, .5, 2.55, secundario)
  }
  // El dorsal es geometría plana en el dorso, legible aun cuando proyecta pocos píxeles.
  volumen('placa-dorsal', -21.25, 9.15, 0, 1.25, 3.45, 4.75, grafito)
  const zigzag = identidadRoja
    ? [[-1.6,1], [-.3,2.4], [.65,2.4], [.65,-1.7], [1.5,-1.7], [1.5,-2.4], [-1.4,-2.4], [-1.4,-1.7], [-.32,-1.7], [-.32,1.3], [-1.6,.24]]
    : [[-1.8,1.5], [-1.1,2.4], [1.15,2.4], [1.83,1.55], [1.83,.5], [-.77,-1.45], [1.83,-1.45], [1.83,-2.4], [-1.83,-2.4], [-1.83,-1.32], [.78,.86], [.78,1.44], [-.64,1.44], [-.95,1.02]]
  const formaDorsal = new THREE.Shape(zigzag.map(([x, y]) => new THREE.Vector2(x, y)))
  const tintaDorsal = new THREE.MeshBasicMaterial({ color: '#fffdf1', fog: false })
  const dorsal = new THREE.Mesh(new THREE.ShapeGeometry(formaDorsal), tintaDorsal)
  g.userData.tintaDorsalTv = tintaDorsal
  dorsal.name = 'dorsal-kart'
  dorsal.rotation.y = -Math.PI / 2
  colocar(dorsal, -22.52, 9.15, 0, g)

  const piloto = colocar(new THREE.Group(), -3.2, 10.7, 0, g)
  piloto.name = 'piloto-kart'
  volumen('asiento', -6.1, 5.75, 0, 2.34, 6.35, 6, grafito)
  const torso = volumen('torso-piloto', -2.2, 5.85, 0, 4.5, 6.2, 5.4, esmalte, piloto)
  torso.rotation.z = -.35
  for (const lado of [-1, 1]) {
    const costura = volumen('costura-piloto', -5.93, 5.63, lado * 2.34, .68, 3.8, .36, marfil, piloto)
    costura.rotation.x = lado * .17
  }
  for (const lado of [-1, 1]) {
    volumen('hombro-piloto', -.9, 8.5, lado * 4.8, 3.8, 2.7, 2.8, marfil, piloto)
    const brazo = volumen('brazo-piloto', 2.3, 6.4, lado * 4.8, 5.1, 1.52, 1.6, esmalte, piloto)
    brazo.rotation.z = -.28
    volumen('guante-piloto', 6.4, 5.5, lado * 3.9, 1.65, 1.5, 1.7, grafito, piloto)
  }
  volumen('cuello-de-mono', -.9, 10.7, 0, 4.8, 1.65, 4.25, grafito, piloto)
  volumen('ribete-cuello', -.95, 10.35, 0, 4.9, .51, 4.34, secundario, piloto)
  const cabeza = colocar(new THREE.Group(), 0, 1.85, 0, piloto)
  cabeza.name = 'cabeza-kart'
  const casco = volumen('casco-piloto', .95, 14.15, 0, 7.25, 7.45, 6.8, esmalte, cabeza)
  if (!identidadRoja) casco.scale.y = 7.02
  // Una franja exterior sigue la curvatura: se lee desde detrás, no como una esfera de color plano.
  const banda = new THREE.SphereGeometry(1, 14, 4, 0, Math.PI * 2, .72, .29)
  const cinta = new THREE.Mesh(banda, marfil)
  cinta.name = 'anillo-marfil-casco'
  cinta.scale.set(7.38, 7.58, 6.92)
  colocar(cinta, .95, 14.15, 0, cabeza)
  volumen('visor-casco', 5.7, 14.4, 0, 3.3, 2.52, 6.04, grafito, cabeza)
  volumen('reflejo-visera', 7.35, 15.52, .35, 1.65, .48, 4.6, escena.material('#a8e8f4'), cabeza)
  if (identidadRoja) {
    for (const lado of [-1, 1]) {
      const oreja = volumen('oreja-casco', -.8, 19.25, lado * 5, 2.75, 4, 1.8, secundario, cabeza)
      oreja.rotation.x = lado * .33
      volumen('tapa-casco', -3.4, 14.5, lado * 5.3, 1.55, 2.26, 1.5, marfil, cabeza)
    }
    volumen('franja-casco', -5.7, 16.4, 0, 1.02, 4.4, 1.55, secundario, cabeza)
  } else {
    const cresta = volumen('cresta-casco', -.3, 20.55, 0, 5.9, 3.85, 1.52, secundario, cabeza)
    cresta.rotation.z = -.24
    for (const lado of [-1, 1]) {
      const perfil = volumen('aleta-casco', -3.6, 13.2, lado * 5.24, 2.7, 1.24, 1.9, marfil, cabeza)
      perfil.rotation.z = lado * .17
    }
  }
  const brilloCasco = volumen('reflejo-casco', -5.09, 17.35, -2.66, .64, 2.13, .59, marfil, cabeza)
  brilloCasco.rotation.z = -.41

  const volante = colocar(new THREE.Group(), 6.35, 15.9, 0, g)
  volante.name = 'volante-kart'
  const aro = new THREE.Mesh(new THREE.TorusGeometry(3.71, .59, 5, 12), grafito)
  aro.rotation.y = Math.PI / 2
  volante.add(aro)
  colocar(caja3d(escena, .8, 1.05, 7.2, '#fff1cd'), 0, 0, 0, volante)

  const radio = 7.35
  const perfil = [[0,-3.38], [5.15,-3.38], [6.65,-3.28], [radio,-2.36], [radio,2.38], [6.65,3.28], [5.15,3.38], [0,3.38]]
  const neumatico = new THREE.LatheGeometry(perfil.map(([r, y]) => new THREE.Vector2(r, y)), 14)
  const llanta = new THREE.CylinderGeometry(4.5, 4.5, .42, 12)
  const ruedas = []
  for (const x of [-12.5, 13.35]) for (const lado of [-1, 1]) {
    const giro = colocar(new THREE.Group(), x, radio, lado * 12.2, g)
    const eje = new THREE.Group()
    giro.add(eje)
    const rueda = new THREE.Mesh(neumatico, goma)
    rueda.name = 'rueda-kart'
    rueda.rotation.x = Math.PI / 2
    eje.add(rueda)
    const buje = new THREE.Mesh(llanta, marfil)
    buje.name = 'buje-kart'
    buje.rotation.x = Math.PI / 2
    colocar(buje, 0, 0, lado * 3.51, eje)
    const radios = volumen('radios-rueda', 0, 0, lado * 3.77, 3.4, .67, .22, grafito, eje)
    radios.rotation.z = lado * .4
    volumen('centro-rueda', 0, 0, lado * 3.8, 1.25, 1.25, .6, esmalte, eje)
    ruedas.push({ eje, giro, delantera: x > 0 })
  }

  for (const z of [-6.65, 6.65]) {
    const escape = new THREE.Mesh(new THREE.CylinderGeometry(1.58, 2.04, 5.4, 10), metal)
    escape.name = 'escape-kart'
    escape.rotation.z = Math.PI / 2
    colocar(escape, -20.5, 5.3, z, g)
    volumen('boca-escape', -23.23, 5.3, z, .24, 1.19, 1.19, goma)
    volumen('piloto-trasero', -20.65, 8.1, z, .72, 1.1, 2.0, escena.material('#ff7862', { emisivo: '#8a3026' }))
  }
  g.userData.cuerpoTv = { piloto, volante, ruedas, giro: 0 }
}

function equiparKartMovil(escena, g, color, identidad, materialCascoBaja, tono) {
  const pintura = escena.material(color)
  const mono = escena.material('#' + tono.clone().multiplyScalar(.37).getHexString())
  const ovalo = (nombre, x, y, z, rx, ry, rz, mat) => {
    const malla = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mat)
    malla.name = nombre
    malla.scale.set(rx, ry, rz)
    return colocar(malla, x, y, z, g)
  }
  ovalo('carroceria', 0, 6, 0, 14, 4.5, 8, pintura)
  ovalo('morro', 11, 6.5, 0, 7, 3.2, 6.5, pintura)
  const cubierta = colocar(caja3d(escena, 14, 2, 15, color), -1, 8, 0, g)
  cubierta.material = pintura
  colocar(caja3d(escena, 7, 7, 8, '#273e56'), -4, 12, 0, g)
  ovalo('torso-piloto', -4, 15, 0, 4.3, 5.2, 5.4, mono)
  const cascos = [
    () => new THREE.SphereGeometry(5.8, 14, 10),
    () => new THREE.CapsuleGeometry(4.5, 6, 4, 10),
    () => { const forma = new THREE.SphereGeometry(1, 14, 10); forma.scale(6.9, 4.5, 6.9); return forma },
    () => new THREE.CylinderGeometry(3.2, 6.4, 12, 6),
    () => new THREE.BoxGeometry(10.5, 10, 11),
  ]
  const forma = cascos[identidad % cascos.length]()
  const casco = new THREE.Mesh(pintarCascoBaja(forma, tono), materialCascoBaja)
  casco.name = 'casco-piloto'
  casco.scale.setScalar(1.1)
  colocar(casco, -3, 20.5, 0, g)
  colocar(caja3d(escena, 1.2, 3.8, 9, '#324c68'), 3.5, 20.5, 0, g)
  // Rasgos ficticios por plaza: siluetas distintas sin usar fotografías.
  const rasgos = new THREE.Group()
  rasgos.name = 'rasgos-piloto'
  g.add(rasgos)
  const pelo = (x, y, z, radio) => colocar(new THREE.Mesh(new THREE.SphereGeometry(radio, 10, 8), pintura), x, y, z, rasgos)
  switch (identidad % 5) {
    case 0:
      for (const z of [-4, 0, 4]) pelo(-3, 29, z, 3.2)
      break
    case 1:
      colocar(caja3d(escena, 9, 3, 17, color), -3, 28, 0, rasgos)
      break
    case 2:
      pelo(-3, 24, -7.5, 3)
      pelo(-3, 24, 7.5, 3)
      break
    case 3:
      colocar(caja3d(escena, 8, 6, 4, '#293b4c'), -3, 32, 0, rasgos)
      break
    case 4:
      pelo(-3, 25, 7.5, 3.2)
      break
  }
  // Respaldos físicos distintos por plaza, visibles sin depender del color.
  const respaldos = [
    () => new THREE.BoxGeometry(1.6, 8, 15),
    () => { const forma = new THREE.CapsuleGeometry(4.5, 3, 4, 10); forma.scale(.2, 1, 1.25); return forma },
    () => { const forma = new THREE.SphereGeometry(1, 14, 10); forma.scale(.8, 5, 8); return forma },
    () => { const forma = new THREE.CylinderGeometry(2.5, 7, 12, 4); forma.scale(.2, 1, 1); return forma },
    () => { const forma = new THREE.CylinderGeometry(6.7, 4, 12, 8); forma.scale(.2, 1, 1); return forma },
  ]
  const respaldo = new THREE.Mesh(respaldos[identidad % respaldos.length](), escena.material('#dce5d2'))
  respaldo.name = 'respaldo-piloto'
  colocar(respaldo, -8.8, 15, 0, g)
  respaldo.material = pintura
  for (const lado of [-1, 1]) {
    const brazo = colocar(caja3d(escena, 6, 2.6, 2.6, '#304b63'), 1, 14, lado * 4.5, g)
    brazo.rotation.y = lado * .28
  }
  const volante = colocar(new THREE.Mesh(new THREE.TorusGeometry(3, .5, 6, 12), escena.material('#203343')), 4, 14, 0, g)
  volante.rotation.y = Math.PI / 2
  const radioRueda = 5.2
  const semieje = 9
  const afuera = 2.4
  for (const x of [-9, 10]) for (const z of [-semieje, semieje]) {
    const rueda = colocar(new THREE.Mesh(new THREE.CylinderGeometry(radioRueda, radioRueda, 4.5, 12), escena.material('#111b2b')), x, radioRueda, z, g)
    rueda.name = 'rueda-kart'
    rueda.rotation.x = Math.PI / 2
    const buje = colocar(new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, .3, 10), escena.material('#f8ebcf')),
      x, radioRueda, z + Math.sign(z) * afuera, g)
    buje.name = 'buje-kart'
    buje.rotation.x = Math.PI / 2
    const guardabarros = colocar(new THREE.Mesh(new THREE.TorusGeometry(5.7, .9, 6, 14, Math.PI), pintura),
      x, radioRueda, z + Math.sign(z) * 2.45, g)
    guardabarros.name = 'guardabarros-kart'
  }
  colocar(caja3d(escena, 2, 4, 15, '#273e56'), -13, 7, 0, g)
  colocar(caja3d(escena, .8, 1.5, 12, '#ffe3a3'), -14.1, 7.5, 0, g)
}

function crearKart(escena, color, identidad, materialCascoBaja) {
  const arteTv = !materialCascoBaja
  const g = new THREE.Group()
  g.name = 'kart-festival'
  const acento = color
  const tono = new THREE.Color(color)
  if (arteTv) {
    equiparKartTv(escena, g, color, identidad)
    g.userData.cajasTv = cajasDelKartTv(g)
  } else equiparKartMovil(escena, g, color, identidad, materialCascoBaja, tono)
  const escudo = arteTv
    ? new THREE.InstancedMesh(new THREE.TorusGeometry(19, 1.1, 5, 20), escena.material('#8bfbff', { opacidad: .62, emisivo: '#2d858a' }), 2)
    : new THREE.Mesh(new THREE.SphereGeometry(19, 12, 8), escena.material('#9ff6ff', { opacidad: .35 }))
  if (arteTv) {
    escudo.setMatrixAt(0, new THREE.Matrix4().makeRotationX(Math.PI / 2 - .18))
    escudo.setMatrixAt(1, new THREE.Matrix4().makeRotationX(.38))
    const turbo = new THREE.InstancedMesh(new THREE.ConeGeometry(3.1, 18, 8), escena.material('#ffbd4b', { emisivo: '#d66012' }), 2)
    const matriz = new THREE.Matrix4().makeRotationZ(Math.PI / 2)
    for (let i = 0; i < 2; i++) turbo.setMatrixAt(i, matriz.setPosition(-8.5, 0, i ? 6.65 : -6.65))
    turbo.visible = false
    turbo.name = 'llamas-turbo'
    g.userData.turbo = turbo
    colocar(turbo, -23.2, 5.3, 0, g)
  }
  escudo.name = 'escudo-kart'
  colocar(escudo, 0, 9, 0, g)
  escudo.visible = false
  g.userData.escudo = escudo
  // La marca queda integrada en la parte trasera y respeta la profundidad de los rivales.
  const marcaPropia = new THREE.Group()
  marcaPropia.name = 'marca-kart-propio'
  if (arteTv) {
    const placa = caja3d(escena, .14, .8, 8, '#fffdf0')
    colocar(placa, -20.6, 12.35, 0, marcaPropia)
    for (const lado of [-1, 1]) {
      const trazo = caja3d(escena, .08, .47, 2.8, acento)
      trazo.rotation.x = -lado * Math.PI / 5
      colocar(trazo, -20.74, 12.35, lado * 1.05, marcaPropia)
    }
  } else {
    colocar(caja3d(escena, .08, 3.6, 12, '#fffdf0'), -14.52, 7, 0, marcaPropia)
    for (const lado of [-1, 1]) {
      const trazo = caja3d(escena, .06, .8, 4.3, '#14243b')
      trazo.rotation.x = -lado * Math.PI / 5
      colocar(trazo, -14.60, 7, lado * 1.45, marcaPropia)
      const perfil = caja3d(escena, 3.2, 12, 4, '#14243b')
      colocar(perfil, -11.5, 17, lado * 8, marcaPropia)
      const centro = caja3d(escena, .12, 9, 2.4, '#fffdf0')
      colocar(centro, -13.2, 17, lado * 8, marcaPropia)
    }
    colocar(caja3d(escena, 2, 3.4, 23, '#14243b'), -14, 11.5, 0, marcaPropia)
    colocar(caja3d(escena, .16, 1.8, 20, '#fffdf0'), -15.1, 11.5, 0, marcaPropia)
  }
  marcaPropia.visible = false
  g.add(marcaPropia)
  g.userData.marcaPropia = marcaPropia
  const formaInsignia = new THREE.OctahedronGeometry(2.2)
  let materialInsignia = escena.material('#fffdf0')
  if (arteTv) {
    const guia = formaInsignia.getAttribute('position')
    const matices = []
    const luz = new THREE.Color('#fff59d')
    const oro = new THREE.Color('#ff9f31')
    for (let i = 0; i < guia.count; i++) {
      const colorVertice = guia.getY(i) > 0 || guia.getZ(i) > 0 ? luz : oro
      matices.push(colorVertice.r, colorVertice.g, colorVertice.b)
    }
    formaInsignia.setAttribute('color', new THREE.Float32BufferAttribute(matices, 3))
    materialInsignia = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })
    g.userData.insigniaTv = materialInsignia
  }
  const insigniaPropia = new THREE.Mesh(formaInsignia, materialInsignia)
  insigniaPropia.name = 'insignia-kart-propio'
  colocar(insigniaPropia, -3, arteTv ? 39 : 44, 0, g)
  insigniaPropia.visible = false
  g.userData.insigniaPropia = insigniaPropia
  const sombra = new THREE.Mesh(new THREE.CircleGeometry(1, 20), escena.material('#000000', { opacidad: .25 }))
  sombra.name = 'sombra-kart'
  sombra.rotation.x = -Math.PI / 2
  sombra.scale.set(arteTv ? 29 : 18, arteTv ? 16 : 11, 1)
  g.userData.sombra = sombra
  return g
}

const ESPACIO_CAMARA_KART_TV = 40

function proyectarKartTv(kart, camara, sonda) {
  const partes = kart.userData.cajasTv
  const { transformacion, punto } = sonda
  for (const { nodo, caja: { min, max }, pantalla } of partes) {
    nodo.updateWorldMatrix(true, false)
    transformacion.multiplyMatrices(camara.matrixWorldInverse, nodo.matrixWorld)
    pantalla.cerca = pantalla.izquierda = pantalla.abajo = Infinity
    pantalla.lejos = pantalla.derecha = pantalla.arriba = -Infinity
    for (let i = 0; i < 8; i++) {
      punto.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z)
      punto.applyMatrix4(transformacion)
      const profundidad = -punto.z
      pantalla.cerca = Math.min(pantalla.cerca, profundidad)
      pantalla.lejos = Math.max(pantalla.lejos, profundidad)
      if (profundidad <= camara.near) continue
      punto.applyMatrix4(camara.projectionMatrix)
      pantalla.izquierda = Math.min(pantalla.izquierda, punto.x)
      pantalla.derecha = Math.max(pantalla.derecha, punto.x)
      pantalla.abajo = Math.min(pantalla.abajo, punto.y)
      pantalla.arriba = Math.max(pantalla.arriba, punto.y)
    }
  }
  return partes
}

function profundidadPrecisaTv(kart, camara, { transformacion }, extremoCercano) {
  let extremo = extremoCercano ? Infinity : -Infinity
  kart.updateWorldMatrix(true, true)
  for (const malla of kart.userData.mallasTv) {
    const { min, max } = malla.geometry.boundingBox
    const e = transformacion.multiplyMatrices(camara.matrixWorldInverse, malla.matrixWorld).elements
    const x = (e[2] >= 0) === extremoCercano ? max.x : min.x
    const y = (e[6] >= 0) === extremoCercano ? max.y : min.y
    const z = (e[10] >= 0) === extremoCercano ? max.z : min.z
    const profundidad = -(e[2] * x + e[6] * y + e[10] * z + e[14])
    extremo = extremoCercano ? Math.min(extremo, profundidad) : Math.max(extremo, profundidad)
  }
  return extremo
}

function rivalOclusorTv(rival, propio, propias, camara, sonda) {
  const ajenas = proyectarKartTv(rival, camara, sonda)
  let solapa = false
  for (const { pantalla: ajena } of ajenas) {
    if (ajena.lejos <= camara.near) continue
    // Un kart a menos de un chasis de la cámara puede llenar los bordes, aun sin pisar al propio.
    // Esto cubre además el volumen que cruza el plano cercano: sus esquinas no se pueden proyectar juntas.
    if (ajena.cerca < camara.near + ESPACIO_CAMARA_KART_TV) return true
    for (const { pantalla: propia } of propias) {
      if (ajena.cerca >= propia.lejos || propia.lejos <= camara.near) continue
      if (Math.max(ajena.izquierda, propia.izquierda, -1) < Math.min(ajena.derecha, propia.derecha, 1)
          && Math.max(ajena.abajo, propia.abajo, -1) < Math.min(ajena.arriba, propia.arriba, 1)) solapa = true
    }
  }
  // El volumen agrupado puede solapar en pantalla incluso cuando todas las piezas del rival están detrás.
  return solapa && profundidadPrecisaTv(rival, camara, sonda, true) < profundidadPrecisaTv(propio, camara, sonda, false)
}

// Composición exclusivamente local a cada cámara de TV. La restauración protege las otras vistas.
function despejarVista(propio, rivales, cajas, camara, distancia, longitud, sonda) {
  const ocultos = []
  if (!propio) return ocultos
  const volumen = { x: [-24, 23], y: [0, 37], z: [-16, 16] }
  const silueta = cajaEnPantalla(propio, camara, volumen)
  const solapa = caja => silueta && !silueta.fuera && caja && !caja.fuera &&
    silueta.izquierda < caja.derecha && caja.izquierda < silueta.derecha &&
    silueta.abajo < caja.arriba && caja.abajo < silueta.arriba
  const ocultar = objeto => {
    if (!objeto?.visible) return
    objeto.visible = false
    ocultos.push(objeto)
  }
  if (rivales.length) {
    const propias = proyectarKartTv(propio, camara, sonda)
    for (const rival of rivales) {
      if (!rivalOclusorTv(rival, propio, propias, camara, sonda)) continue
      ocultar(rival)
      ocultar(rival.userData.sombra)
    }
  }
  const ojo = new THREE.Vector3(), objeto = new THREE.Vector3()
  const profundidadPropia = propio.getWorldPosition(ojo).applyMatrix4(camara.matrixWorldInverse).z
  for (const caja of cajas) {
    const avance = (caja.userData.distancia - distancia % longitud + longitud) % longitud
    const pasoHacePoco = avance > longitud - Math.min(130, longitud / 3)
    const profundidad = caja.getWorldPosition(objeto).applyMatrix4(camara.matrixWorldInverse).z
    const tapa = profundidad > profundidadPropia - 5 && solapa(cajaEnPantalla(caja, camara, { x: [-7,7], y: [-7,7], z: [-7,7] }))
    if (pasoHacePoco || tapa) ocultar(caja)
  }
  return ocultos
}

function despejarVistaMovil(propio, rivales, cajas, camara, distancia, longitud) {
  if (!propio) return []
  const ocultos = []
  // En Baja basta separar dos coches prácticamente coincidentes, sin proyectar cajas.
  for (const rival of rivales) {
    if (rival.position.distanceToSquared(propio.position) >= 64) continue
    for (const objeto of [rival, rival.userData.sombra]) {
      if (!objeto.visible) continue
      objeto.visible = false
      ocultos.push(objeto)
    }
  }
  // Solo las cajas próximas al tramo de la cámara pueden llegar a tapar la zaga.
  const cercanas = cajas.filter(caja => {
    const avance = (caja.userData.distancia - distancia % longitud + longitud) % longitud
    return Math.min(avance, longitud - avance) <= 130
  })
  if (!cercanas.length) return ocultos
  const silueta = cajaEnPantalla(propio, camara, { x: [-17, 18], y: [0, 33], z: [-13, 13] })
  if (!silueta || silueta.fuera) return ocultos
  const punto = new THREE.Vector3()
  const profundidadPropia = propio.getWorldPosition(punto).applyMatrix4(camara.matrixWorldInverse).z
  for (const caja of cercanas) {
    if (!caja.visible || caja.getWorldPosition(punto).applyMatrix4(camara.matrixWorldInverse).z <= profundidadPropia) continue
    const proyeccion = cajaEnPantalla(caja, camara, { x: [-5.5, 5.5], y: [-5.5, 5.5], z: [-5.5, 5.5] })
    if (!proyeccion || proyeccion.fuera || silueta.izquierda >= proyeccion.derecha || proyeccion.izquierda >= silueta.derecha ||
        silueta.abajo >= proyeccion.arriba || proyeccion.abajo >= silueta.arriba) continue
    caja.visible = false
    ocultos.push(caja)
  }
  return ocultos
}

// Los buffers de instancias tienen un ciclo de vida distinto al de geometría y material.
function liberarInstancias(raiz) {
  raiz.traverse(objeto => {
    if (objeto.isInstancedMesh) objeto.dispose()
  })
}

// Una escena y un contexto; cada vista recibe su propia cámara y región del lienzo.
function crearMundo(contenedor, calidad, alPerder, posicion, movil = false, alPintar) {
  const cielo = movil ? '#83c7f1' : '#98d6f5'
  const escena = crearEscena(contenedor, calidad, { fov: 48, fondo: cielo, alPerder })
  escena.scene.fog = new THREE.Fog(cielo, movil ? 380 : 420, movil ? 1450 : 1320)
  if (!movil) {
    if (calidad !== 'baja') colocarCieloTv(escena)
    const sol = escena.scene.children.find(objeto => objeto.isDirectionalLight)
    const luzCielo = escena.scene.children.find(objeto => objeto.isHemisphereLight)
    if (sol) {
      sol.position.set(-180, 155, 95)
      sol.color.set('#fff0ce')
      sol.intensity = 2.1
    }
    if (luzCielo) {
      luzCielo.groundColor.set('#758aa3')
      luzCielo.intensity = 1.35
    }
  }
  const materialCascoBaja = movil ? new THREE.MeshBasicMaterial({ vertexColors: true }) : null
  const movimiento = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  const efectos = movil ? null : efectosCosta(escena, calidad)
  const renderer = escena.renderer
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, movil ? .75 : 1))
  renderer.info.autoReset = false
  renderer.autoClear = false
  const renderizar = renderer.render.bind(renderer)
  const sondaPortico = {
    rayo: new THREE.Raycaster(), destino: new THREE.Vector3(), direccion: new THREE.Vector3(), impactos: [],
  }
  const sondaRivales = movil ? null : { transformacion: new THREE.Matrix4(), punto: new THREE.Vector3() }
  const tamanoLogico = new THREE.Vector2()
  const interpolador = new Interpolador()
  const karts = new Map()
  const camaras = new Map()
  const peligros = []
  let formasPeligro
  let grupoCircuito
  let circuitoId
  let estado
  let vistas = []
  let ultimoRender = 0
  let ultimoPaso = 0
  let contador = 0
  let desdeFps = 0
  let dtActual = .016
  let ahoraActual = 0

  function retirar(grupo) {
    liberarInstancias(grupo)
    grupo.userData.esmalteTv?.dispose()
    grupo.userData.tintaDorsalTv?.dispose()
    grupo.userData.insigniaTv?.dispose()
    if (grupo.userData.cajaTv) {
      grupo.userData.cajaTv.map.dispose()
      grupo.userData.cajaTv.dispose()
    }
    quitarGrupo(escena, grupo)
  }

  function camaraDe(id, ancho, alto) {
    const kart = estado.clasificacion.find(c => c.id === id)
    const actual = kart && interpolador.leer(id, ahoraActual)
    if (!actual) return null
    let entrada = camaras.get(id)
    if (!entrada) {
      entrada = { camara: new THREE.PerspectiveCamera(48, 1, .1, 1800), lista: false, mira: new THREE.Vector3(), balanceo: 0 }
      camaras.set(id, entrada)
    }
    // Cinco recuadros dan menos altura: un pequeño retroceso protege los karts cercanos.
    const cinco = !movil && vistas.length === 5
    const reducida = movimiento?.matches
    const turbo = !movil && !reducida && kart.turbo
    const retiro = movil ? 105 : (cinco ? 108 : 94) + (turbo ? 11 : 0)
    const destino = encuadrePersecucion(estado.circuito, actual.distancia, actual.lateral, posicion, retiro, movil ? 43 : cinco ? 39 : 32)
    const camara = entrada.camara
    if (!entrada.lista || reducida) {
      camara.position.set(destino.ojo.x, destino.ojo.y, destino.ojo.z)
      entrada.mira.set(destino.mira.x, destino.mira.y, destino.mira.z)
    } else {
      camara.position.set(suavizar(camara.position.x, destino.ojo.x, dtActual, 5),
        suavizar(camara.position.y, destino.ojo.y, dtActual, 5), suavizar(camara.position.z, destino.ojo.z, dtActual, 5))
      entrada.mira.set(suavizar(entrada.mira.x, destino.mira.x, dtActual, 5),
        suavizar(entrada.mira.y, destino.mira.y, dtActual, 5), suavizar(entrada.mira.z, destino.mira.z, dtActual, 5))
    }
    entrada.lista = true
    camara.aspect = ancho / alto
    if (!movil) camara.fov = reducida ? 48 : suavizar(camara.fov, turbo ? 55 : 48, dtActual, 5)
    camara.updateProjectionMatrix()
    camara.lookAt(entrada.mira)
    if (!movil) {
      const giro = karts.get(id)?.userData.cuerpoTv?.giro ?? 0
      entrada.balanceo = reducida ? 0 : suavizar(entrada.balanceo, giro * .11, dtActual, 5)
      camara.rotateZ(entrada.balanceo)
    }
    camara.updateMatrixWorld()
    return camara
  }

  renderer.render = (mundo) => {
    if (!estado || globalThis.document?.hidden || ahoraActual - ultimoRender < (movil ? 66 : 33)) return
    ultimoRender = ahoraActual
    const total = escena.canvas.getBoundingClientRect()
    renderer.getSize(tamanoLogico)
    if (!total.width || !total.height || !tamanoLogico.x || !tamanoLogico.y) return
    const escalaX = tamanoLogico.x / total.width
    const escalaY = tamanoLogico.y / total.height
    renderer.info.reset()
    renderer.setScissorTest(false)
    renderer.setViewport(0, 0, tamanoLogico.x, tamanoLogico.y)
    renderer.clear(true, true, true)
    renderer.setScissorTest(true)
    let dibujadas = 0
    const dibujados = []
    const marcas = []
    for (const vista of vistas) {
      const rect = vista.elemento.getBoundingClientRect()
      const izquierda = (rect.left - total.left) * escalaX
      const arriba = (rect.top - total.top) * escalaY
      const ancho = rect.width * escalaX
      const alto = rect.height * escalaY
      const x0 = Math.max(0, izquierda)
      const y0 = Math.max(0, arriba)
      const x1 = Math.min(tamanoLogico.x, izquierda + ancho)
      const y1 = Math.min(tamanoLogico.y, arriba + alto)
      if (x1 <= x0 || y1 <= y0) continue
      const camara = camaraDe(vista.id, rect.width, rect.height)
      if (!camara) continue
      const propio = karts.get(vista.id)
      const distancia = interpolador.leer(vista.id, ahoraActual).distancia
      if (!movil) mostrarBarrios(grupoCircuito.userData.barrios, distancia, estado.circuito.longitud, calidad)
      ajustarPortico(camara, grupoCircuito, propio, sondaPortico)
      const rivales = [...karts.values()].filter(k => k !== propio)
      const despejar = movil ? despejarVistaMovil : despejarVista
      const ocultos = despejar(propio, rivales, grupoCircuito.userData.animados, camara, distancia, estado.circuito.longitud, sondaRivales)
      for (const [id, kart] of karts) {
        kart.userData.marcaPropia.visible = id === vista.id
        kart.userData.insigniaPropia.visible = false
      }
      if (propio) propio.userData.insigniaPropia.visible = insigniaLibre(propio, movil ? rivales : rivales.filter(k => k.visible), camara)
      renderer.setViewport(izquierda, tamanoLogico.y - arriba - alto, ancho, alto)
      renderer.setScissor(x0, tamanoLogico.y - y1, x1 - x0, y1 - y0)
      renderer.clear(true, true, true)
      try { renderizar(mundo, camara) } finally {
        for (const objeto of ocultos) objeto.visible = true
      }
      dibujadas++
      dibujados.push(vista.id)
      marcas.push({ id: vista.id, placa: Boolean(propio?.userData.marcaPropia.visible),
        rombo: Boolean(propio?.userData.insigniaPropia.visible) })
    }
    renderer.setScissorTest(false)
    escena.canvas.dataset.contextos = '1'
    escena.canvas.dataset.vistas = String(dibujadas)
    escena.canvas.dataset.jugadores = JSON.stringify(dibujados)
    escena.canvas.dataset.marcas = JSON.stringify(marcas)
    escena.canvas.dataset.llamadas = String(renderer.info.render.calls)
    if (!movil) escena.canvas.dataset.triangulos = String(renderer.info.render.triangles)
    contador++
    if (!desdeFps) desdeFps = ahoraActual
    if (ahoraActual - desdeFps >= 1000) {
      escena.canvas.dataset.fpsKarts = String(Math.round(contador * 1000 / (ahoraActual - desdeFps)))
      desdeFps = ahoraActual
      contador = 0
    }
    if (!movil && dibujadas > 0) alPintar?.(ahoraActual, escena.canvas)
  }

  escena.alCuadro((dt, ahora) => {
    if (globalThis.document?.hidden || ahora - ultimoPaso < (movil ? 66 : 33)) return
    dtActual = ultimoPaso ? Math.min(.1, (ahora - ultimoPaso) / 1000) : dt
    ultimoPaso = ahora
    ahoraActual = ahora
    if (!estado) return
    const tiempo = ahora / 1000
    const reducirTv = !movil && movimiento?.matches
    efectos?.iniciar(estado.etapa, ahora, reducirTv)
    for (const cubo of reducirTv ? [] : grupoCircuito?.userData.animados ?? []) {
      cubo.rotation.y = tiempo * 2
      cubo.position.y = 12 + Math.sin(tiempo * 3) * 2
    }
    for (const kart of estado.clasificacion) {
      const actual = interpolador.leer(kart.id, ahora)
      const malla = karts.get(kart.id)
      if (!actual || !malla) continue
      const p = posicion(estado.circuito, actual.distancia, actual.lateral)
      malla.position.set(p.x, suavizar(malla.position.y, kart.aire ? 11 : 0, dt, 12), p.y)
      malla.rotation.y = -p.angulo
      if (!movil) {
        const anterior = malla.userData.cuerpoTv.distancia
        animarConductor(malla, kart, actual, p.angulo, dt, reducirTv)
        if (!reducirTv) {
          efectos.pasarCaja(estado.circuito, actual, anterior, posicion, ahora)
          efectos.kart(p, kart, malla.userData.cuerpoTv, estado.etapa, ahora)
        }
      }
      malla.userData.sombra.position.set(p.x, .48, p.y)
      malla.userData.sombra.rotation.z = -p.angulo
      malla.userData.sombra.scale.set(movil ? (kart.aire ? 20 : 18) : (kart.aire ? 30 : 27),
        movil ? (kart.aire ? 12 : 11) : (kart.aire ? 18 : 16), 1)
      malla.userData.escudo.visible = Boolean(kart.escudo)
      if (!movil) {
        malla.userData.escudo.rotation.y = reducirTv ? 0 : tiempo * 1.65
        malla.userData.escudo.scale.setScalar(reducirTv ? 1 : 1 + .058 * Math.sin(tiempo * 7))
        malla.userData.turbo.visible = Boolean(kart.turbo)
        malla.userData.turbo.scale.x = reducirTv ? 1 : 1.11 + .16 * Math.sin(tiempo * 34)
      }
    }
    efectos?.terminar(ahora, escena.canvas)
    estado.peligros.forEach((p, i) => {
      const malla = peligros[i]
      if (!malla) return
      const destino = posicion(estado.circuito, p.distancia, p.lateral)
      const lejos = Math.hypot(malla.position.x - destino.x, malla.position.z - destino.y) > 80
      malla.position.x = suavizar(malla.position.x, destino.x, dt, lejos ? 1000 : 22)
      malla.position.z = suavizar(malla.position.z, destino.y, dt, lejos ? 1000 : 22)
      if (!movil && !reducirTv && p.tipo === 'nieve') malla.children[1].rotation.z = -p.distancia / 7.5
    })
  })

  function actualizar(nuevo) {
    if (!nuevo?.circuito || !Array.isArray(nuevo.clasificacion)) return
    if (nuevo.circuito.id !== circuitoId) {
      circuitoId = nuevo.circuito.id
      camaras.clear()
      if (grupoCircuito) {
        for (const pieza of grupoCircuito.userData.travesanos ?? []) pieza.material.dispose()
        grupoCircuito.getObjectByName('terreno-festival')?.material.dispose()
        grupoCircuito.getObjectByName('nubes-costa')?.material.dispose()
        grupoCircuito.traverse(objeto => {
          if (!objeto.userData.materialCinta) return
          objeto.material.map?.dispose()
          objeto.material.dispose()
        })
        retirar(grupoCircuito)
      }
      efectos?.limpiar()
      grupoCircuito = construirCircuito(escena, nuevo.circuito, posicion, !movil, calidad)
      escena.scene.add(grupoCircuito)
      interpolador.entradas.clear()
    }
    const ids = new Set(nuevo.clasificacion.map(k => k.id))
    for (const [id, malla] of karts) {
      if (ids.has(id)) continue
      retirar(malla.userData.sombra)
      retirar(malla)
      karts.delete(id)
      camaras.delete(id)
    }
    const ahora = performance.now()
    for (const kart of nuevo.clasificacion) {
      if (!karts.has(kart.id)) {
        const malla = crearKart(escena, kart.color || '#ffffff', kart.plaza ?? 0, materialCascoBaja)
        malla.userData.jugadorId = kart.id
        karts.set(kart.id, malla)
        escena.scene.add(malla.userData.sombra, malla)
      }
      interpolador.fijar(kart.id, { distancia: kart.distancia, lateral: kart.lateral }, ahora)
    }
    while (peligros.length < nuevo.peligros.length) {
      let malla
      if (movil) malla = new THREE.Mesh(new THREE.SphereGeometry(6, 8, 6), escena.material('#ffffff'))
      else {
        // El pool de TV conserva las dos siluetas y comparte sus geometrías entre objetos.
        formasPeligro ??= [
          new THREE.TorusGeometry(5.3, 1.8, 7, 11, Math.PI * 1.2),
          new THREE.SphereGeometry(7.5, 12, 8),
          new THREE.BoxGeometry(1.7, 3.5, 1.7),
          new THREE.IcosahedronGeometry(1, 0),
        ]
        const banana = new THREE.Mesh(formasPeligro[0], escena.material('#ffdc3b', { emisivo: '#8b4e08' }))
        banana.name = 'platano'
        const tallo = new THREE.Mesh(formasPeligro[2], escena.material('#a56834'))
        colocar(tallo, 5.35, 1, 0, banana)
        const nieve = new THREE.Mesh(formasPeligro[1], escena.material('#eafbff', { emisivo: '#4c86b8' }))
        nieve.name = 'bola-de-nieve'
        const cristales = escena.material('#addfff', { emisivo: '#233f69' })
        for (const [x, y, z] of [[4, 3, 5.5], [-2, 6.6, -2.6], [-5, -2, 5.6], [3, -5.7, -3.2]]) {
          const cristal = new THREE.Mesh(formasPeligro[3], cristales)
          cristal.scale.setScalar(1.32)
          colocar(cristal, x, y, z, nieve)
        }
        malla = new THREE.Group()
        malla.add(banana, nieve)
      }
      malla.position.y = 6
      escena.scene.add(malla)
      peligros.push(malla)
    }
    peligros.forEach((malla, i) => {
      malla.visible = i < nuevo.peligros.length
      if (!malla.visible) return
      const platano = nuevo.peligros[i].tipo === 'platano'
      if (movil) {
        malla.material = escena.material(platano ? '#ffd95b' : '#f2fbff')
        malla.scale.set(platano ? 1.3 : 1, platano ? .6 : 1, platano ? 1.3 : 1)
      } else {
        malla.children[0].visible = platano
        malla.children[1].visible = !platano
      }
    })
    estado = nuevo
  }

  return {
    actualizar,
    vistas(nuevas) { vistas = nuevas },
    desmontar() {
      renderer.render = renderizar
      liberarInstancias(escena.scene)
      escena.liberar()
      // Si todos se retiraron antes del cierre, el material ya no cuelga de la escena.
      if (!karts.size) materialCascoBaja?.dispose()
    },
  }
}

// El orden es el de la plaza inicial, nunca el de la clasificación cambiante.
function ordenarPlazas(clasificacion) {
  return clasificacion.filter(kart => !kart.cpu).sort((a, b) => a.plaza - b.plaza)
}

export default function montar3d(contenedor, _api, calidad, alPerder, posicion) {
  const plato = document.createElement('section')
  plato.className = 'karts-plato'
  const cabecera = document.createElement('header')
  cabecera.className = 'karts-cabecera'
  const titulo = Object.assign(document.createElement('strong'), { className: 'karts-titulo', textContent: 'Karts' })
  const reloj = Object.assign(document.createElement('span'), { className: 'karts-reloj' })
  cabecera.append(titulo, reloj)
  const caja = document.createElement('div')
  caja.className = 'v3d-escena v3d-karts karts-multivista'
  const cuadricula = document.createElement('div')
  cuadricula.className = 'karts-multicuadricula'
  const senal = Object.assign(document.createElement('div'), { className: 'karts-senal-tv', hidden: true })
  const recintoLuces = Object.assign(document.createElement('span'), { className: 'karts-lentes-tv', ariaHidden: 'true' })
  const lentes = Array.from({ length: 3 }, () => {
    const lente = Object.assign(document.createElement('span'), { className: 'karts-lente-tv' })
    recintoLuces.append(lente)
    return lente
  })
  const cuenta = Object.assign(document.createElement('strong'), { className: 'karts-senal-cuenta' })
  senal.append(recintoLuces, cuenta)
  caja.append(cuadricula, senal)
  plato.append(cabecera, caja)
  contenedor.append(plato)
  const mundo = crearMundo(caja, calidad, alPerder, posicion, false, _api?.alPintar)
  let clave = ''
  let celdas = []
  let lista
  let claveRanking = ''
  const cpu = Object.assign(document.createElement('span'), { className: 'karts-multicpu' })
  cabecera.append(cpu)
  return {
    actualizar(estado) {
      if (!estado?.circuito) return
      const orden = ordenarPlazas(estado.clasificacion)
      const nuevaClave = orden.map(k => `${k.plaza}:${k.id}`).join('|')
      if (nuevaClave !== clave) {
        clave = nuevaClave
        cuadricula.dataset.cantidad = String(orden.length)
        celdas = orden.map(k => {
          const elemento = document.createElement('div')
          elemento.className = 'karts-multicelda'
          elemento.dataset.plaza = String(k.plaza)
          elemento.dataset.jugadorId = k.id
          const nombre = document.createElement('strong')
          nombre.className = 'karts-multinombre'
          nombre.textContent = `Plaza ${k.plaza + 1} · ${k.nombre || 'Jugador'}`
          const datos = Object.assign(document.createElement('span'), { className: 'karts-multidatos' })
          const ficha = Object.assign(document.createElement('div'), { className: 'karts-multificha' })
          const pista = Object.assign(document.createElement('div'), { className: 'karts-multipista' })
          pista.dataset.plaza = String(k.plaza)
          ficha.append(nombre, datos)
          elemento.append(ficha, pista)
          return { id: k.id, elemento, pista, datos }
        })
        lista = document.createElement('ol')
        lista.className = 'karts-multiclasificacion'
        const ranking = document.createElement('div')
        ranking.className = 'karts-multiranking'
        const tituloRanking = Object.assign(document.createElement('strong'), { textContent: 'Puesto · Piloto · Vuelta' })
        ranking.append(tituloRanking, lista)
        claveRanking = ''
        cuadricula.replaceChildren(...celdas.map(c => c.elemento), ...(orden.length === 5 ? [ranking] : []))
        mundo.vistas(celdas.map(({ id, pista }) => ({ id, elemento: pista })))
      }
      const clasificacion = estado.clasificacion.map((k, i) => {
        const puesto = estado.resultados?.find(resultado => resultado.jugadorId === k.id)?.puesto ?? i + 1
        const vuelta = k.vuelta + '/' + estado.vueltas
        const meta = k.llegada != null ? ' · Meta' : estado.etapa === 'meta' ? ' · Sin meta' : ''
        return { ...k, puesto, vuelta, meta }
      })
      for (const { id, datos } of celdas) {
        const k = clasificacion.find(kart => kart.id === id)
        const texto = `Puesto ${k.puesto}º · Vuelta ${k.vuelta}${k.meta}`
        if (datos.textContent !== texto) datos.textContent = texto
      }
      const rivales = clasificacion.filter(k => k.cpu)
      cpu.hidden = !rivales.length
      cpu.textContent = rivales.map(k => `Plaza ${k.plaza + 1} · ${k.nombre}: Puesto ${k.puesto}º · Vuelta ${k.vuelta}${k.meta}`).join(' | ')
      if (lista && orden.length === 5) {
        const filas = clasificacion.map(k => `${k.puesto}º · ${k.nombre || 'Jugador'} · ${k.vuelta}${k.meta}`)
        const firma = JSON.stringify(filas)
        if (firma !== claveRanking) {
          claveRanking = firma
          lista.replaceChildren(...filas.map(texto => Object.assign(document.createElement('li'), { textContent: texto })))
        }
      }
      reloj.textContent = crono(estado.cronometro)
      const etapa = estado.etapa
      const salida = etapa === 'salida'
      const paso = etapa === 'carrera' && estado.cronometro < 800
      senal.hidden = !salida && !paso && etapa !== 'meta'
      senal.dataset.etapa = paso ? 'marcha' : etapa
      recintoLuces.hidden = !salida && !paso
      const encendidas = salida ? THREE.MathUtils.clamp(4 - estado.salida, 0, 3) : paso ? 3 : 0
      for (const [i, lente] of lentes.entries()) lente.dataset.activa = String(i < encendidas)
      const rotulo = salida ? String(estado.salida) : paso ? '¡YA!' : etapa === 'meta' ? '¡META!' : ''
      if (cuenta.textContent !== rotulo) cuenta.textContent = rotulo
      mundo.actualizar(estado)
    },
    desmontar() { mundo.desmontar(); plato.remove() },
  }
}

export function montarMando3d(contenedor, id, posicion, alPerder) {
  const superficie = document.createElement('div')
  superficie.className = 'karts-mando-superficie'
  superficie.dataset.jugadorId = id
  contenedor.append(superficie)
  const mundo = crearMundo(superficie, 'baja', alPerder, posicion, true)
  mundo.vistas([{ id, elemento: superficie }])
  return { actualizar: mundo.actualizar, desmontar() { mundo.desmontar(); superficie.remove() } }
}
