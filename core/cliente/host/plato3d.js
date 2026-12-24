// El plató de KabiBuzzi: público, escalera, atriles con pulsador y un concursante por jugador.
// Es decorado: no decide nada del juego. Si el ordenador no puede con WebGL 2, la tele usa los atriles planos.
// Viene del ensayo «DV1» de diciembre; las figuras son esferas, barras y cajas repetidas, sin texturas.

// ---- Motor: instancias de tres mallas (caja, esfera y esfera lejana) ----
const vertice = `#version 300 es
  layout(location=0) in vec3 posicion;
  layout(location=1) in vec3 normal;
  layout(location=2) in vec3 centro;
  layout(location=3) in vec3 ejeX;
  layout(location=4) in vec3 ejeY;
  layout(location=5) in vec3 ejeZ;
  layout(location=6) in vec4 material;
  uniform vec3 camara;
  // Escala horizontal, escala vertical y altura del horizonte: dependen del tamaño de la tele.
  uniform vec3 encuadre;
  out vec3 n;
  out vec3 vista;
  out vec4 pintura;
  out vec3 mundo;
  void main() {
    mat3 base=mat3(ejeX, ejeY, ejeZ);
    mundo=centro+base*posicion;
    n=transpose(inverse(base))*normal;
    vista=camara-mundo;
    float d=vista.z;
    gl_Position=vec4(-vista.x*encuadre.x, -vista.y*encuadre.y+encuadre.z*d, d*.99-.8, d);
    pintura=material;
  }`
const fragmento = `#version 300 es
  precision highp float;
  in vec3 n;
  in vec3 vista;
  in vec4 pintura;
  in vec3 mundo;
  out vec4 pixel;
  void main() {
    vec3 N=normalize(n), V=normalize(vista);
    vec3 L=normalize(vec3(-.44, .8, .65));
    float dif=max(0., dot(N, L));
    float brillo=pow(max(0., dot(N, normalize(L+V))), 38.);
    float borde=pow(1.-abs(dot(N, V)), 3.);
    vec3 contraluz=mix(vec3(.05, .70, 1.), vec3(1., .15, .62), smoothstep(-.5, .5, N.x));
    vec3 color=pintura.rgb*(vec3(.39, .40, .52)+vec3(.78, .73, .65)*dif+pintura.w);
    color+=brillo*.16+borde*contraluz*.46;
    if (mundo.y<.001) {
      float reflejo=exp(-abs(mundo.x)*.63);
      color+=vec3(.19, .012, .12)*reflejo+vec3(.01, .08, .14)*pow(abs(sin(mundo.x*2.)), 12.);
    }
    color=mix(color, vec3(.025, .025, .095), smoothstep(3., 14., -mundo.z)*.62);
    pixel=vec4(color, 1.);
  }`

function esfera(columnas, filas) {
  const vertices = []
  const indices = []
  for (let i = 0; i <= filas; i++) {
    const v = Math.PI * i / filas
    for (let j = 0; j <= columnas; j++) {
      const u = Math.PI * 2 * j / columnas
      const p = [Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)]
      vertices.push(...p, ...p)
      if (!i || !j) continue
      const a = i * (columnas + 1) + j
      indices.push(a, a - 1, a - columnas - 1, a - 1, a - columnas - 2, a - columnas - 1)
    }
  }
  return { vertices, indices }
}

function cubo() {
  const vertices = []
  const indices = []
  for (let cara = 0; cara < 6; cara++) {
    const eje = Math.floor(cara / 2)
    const normal = [0, 0, 0]
    normal[eje] = cara % 2 ? 1 : -1
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const punto = [...normal]
      punto[(eje + 1) % 3] = a
      punto[(eje + 2) % 3] = b
      vertices.push(...punto, ...normal)
    }
    for (const i of [0, 1, 2, 0, 2, 3]) indices.push(cara * 4 + i)
  }
  return { vertices, indices }
}

function crearMotor(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false })
  if (!gl) throw new Error('El plató necesita WebGL 2')
  const programa = gl.createProgram()
  for (const [tipo, codigo] of [[gl.VERTEX_SHADER, vertice], [gl.FRAGMENT_SHADER, fragmento]]) {
    const shader = gl.createShader(tipo)
    gl.shaderSource(shader, codigo)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader))
    gl.attachShader(programa, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(programa)
  if (!gl.getProgramParameter(programa, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(programa))
  gl.useProgram(programa)
  gl.enable(gl.DEPTH_TEST)
  gl.clearColor(.035, .025, .105, 1)
  const camara = gl.getUniformLocation(programa, 'camara')
  const encuadre = gl.getUniformLocation(programa, 'encuadre')

  function malla({ vertices, indices }) {
    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    const puntos = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, puntos)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW)
    for (const i of [0, 1]) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12)
    }
    const orden = gl.createBuffer()
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, orden)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW)
    const copias = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, copias)
    for (let i = 2; i <= 6; i++) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, i === 6 ? 4 : 3, gl.FLOAT, false, 64, (i - 2) * 12)
      gl.vertexAttribDivisor(i, 1)
    }
    const datos = []
    return {
      datos,
      pintar() {
        if (!datos.length) return 0
        gl.bindVertexArray(vao)
        gl.bindBuffer(gl.ARRAY_BUFFER, copias)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(datos), gl.DYNAMIC_DRAW)
        gl.drawElementsInstanced(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0, datos.length / 16)
        const total = datos.length / 16
        datos.length = 0
        return total
      },
    }
  }
  const cajas = malla(cubo())
  const bolas = malla(esfera(22, 14))
  const fondo = malla(esfera(9, 6))

  function grupo(x0 = 0, z0 = 0, giro = 0, escala = 1, color, lejano = false) {
    const c = Math.cos(giro) * escala
    const s = Math.sin(giro) * escala
    const rotar = (x, y, z) => [c*x + s*z, y*escala, c*z - s*x]
    function pieza(malla, x, y, z, a, b, d, tono, emision) {
      const rgb = parseInt(tono.slice(1), 16)
      malla.datos.push(x0+c*x+s*z, y*escala, z0+c*z-s*x, ...rotar(...a), ...rotar(...b), ...rotar(...d),
        (rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255, emision)
    }
    function bola(x, y, z, a, b, d, tono, emision = 0) {
      pieza(lejano ? fondo : bolas, x, y, z, [a, 0, 0], [0, b, 0], [0, 0, d], tono, emision)
    }
    function caja(x, y, z, a, b, d, tono, emision = 0) {
      pieza(cajas, x, y, z, [a/2, 0, 0], [0, b/2, 0], [0, 0, d/2], tono, emision)
    }
    function barra(x, y, z, X, Y, Z, r, tono) {
      const dx = X-x
      const dy = Y-y
      const dz = Z-z
      const largo = Math.hypot(dx, dy, dz)
      if (!largo) return bola(x, y, z, r, r, r, tono)
      const h = Math.hypot(dx, dy)
      const u = h ? -dy/h : 1
      const v = h ? dx/h : 0
      const k = .5 + r/largo
      pieza(bolas, (x+X)/2, (y+Y)/2, (z+Z)/2, [u*r, v*r, 0], [dx*k, dy*k, dz*k],
        [-v*dz*r/largo, u*dz*r/largo, (v*dx-u*dy)*r/largo], tono, 0)
    }
    return { bola, barra, caja, color }
  }
  return {
    grupo,
    pintar([x, y, z], marco) {
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.uniform3f(camara, x, y, z)
      gl.uniform3f(encuadre, ...marco)
      return fondo.pintar() + cajas.pintar() + bolas.pintar()
    },
    soltar() { gl.getExtension('WEBGL_lose_context')?.loseContext() },
  }
}

// ---- Concursantes ----
const blanco = '#fff9ee'
const oscuro = '#20223a'
const boca = '#462234'

function gafas(g, y) {
  for (const centro of [-.13, .13]) {
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6
      const b = (i + 1) * Math.PI / 6
      g.barra(centro + Math.cos(a) * .095, y + Math.sin(a) * .075, .035,
        centro + Math.cos(b) * .095, y + Math.sin(b) * .075, .035, .012, '#673d79')
    }
  }
  g.barra(-.035, y, .035, .035, y, .035, .012, '#673d79')
}

// Peinados: cada uno se reconoce por la silueta desde el sofá.
const PEINADOS = {
  corto(g, y, color) {
    for (const [x, alto] of [[-.2, .24], [-.07, .29], [.07, .3], [.2, .25]]) g.bola(x, y + alto, -.27, .13, .09, .13, color)
  },
  melena(g, y, color) {
    for (const lado of [-1, 1]) g.bola(lado * .29, y - .15, -.45, .12, .34, .14, color)
    g.bola(-.08, y + .25, -.29, .24, .1, .13, color)
    g.bola(.17, y + .23, -.28, .14, .09, .12, color)
  },
  pinchos(g, y, color) {
    for (let i = -2; i <= 2; i++) g.barra(i * .11, y + .21, -.33, i * .12, y + .47 - Math.abs(i) * .025, -.33, .055, color)
  },
  coleta(g, y, color) {
    g.bola(-.12, y + .26, -.28, .2, .1, .13, color)
    g.bola(.14, y + .25, -.28, .17, .1, .13, color)
    g.bola(.35, y + .12, -.48, .13, .2, .12, color)
    g.bola(.38, y - .05, -.49, .1, .18, .1, color)
    g.bola(.28, y + .22, -.39, .07, .055, .07, '#efbc67')
  },
  rizos(g, y, color) {
    const puntos = [[-.27, .08], [-.3, .19], [-.24, .29], [-.14, .35], [-.03, .37], [.08, .36], [.19, .32], [.28, .23], [.3, .11]]
    for (const [x, alto] of puntos) g.bola(x, y + alto, -.36, .095, .095, .09, color)
  },
}

function cabello(g, personaje, cabezaY) {
  g.bola(0, cabezaY + .15, -.41, .32, .25, .2, personaje.pelo)
  PEINADOS[personaje.peinado](g, cabezaY, personaje.pelo)
}

function corona(g, y) {
  g.barra(-.17, y, -.3, .17, y, -.3, .035, '#ffcf3d')
  for (const [x, alto] of [[-.18, .13], [0, .17], [.18, .13]]) {
    g.barra(x, y, -.3, x, y + alto, -.3, .03, '#ffcf3d')
    g.bola(x, y + alto + .03, -.3, .04, .04, .04, '#ff5a7a', .5)
  }
}

function cara(g, personaje, cabezaY, reaccion, parpadeo) {
  g.bola(0, cabezaY, -.34, .34, .35, .29, personaje.piel)
  g.bola(-.34, cabezaY - .02, -.34, .065, .085, .06, personaje.piel)
  g.bola(.34, cabezaY - .02, -.34, .065, .085, .06, personaje.piel)
  for (const x of [-.13, .13]) {
    g.bola(x, cabezaY + .055, -.065, .085, .095, .045, blanco)
    g.bola(x, cabezaY + .045, -.022, .035, .047, .026, oscuro)
    g.bola(x - .009, cabezaY + .063, .004, .011, .014, .01, blanco)
    if (parpadeo) g.bola(x, cabezaY + .055, -.05, .092, .1, .055, personaje.piel)
  }
  const ceja = reaccion === 'pensar' ? .035 : reaccion === 'fallar' ? -.025 : .015
  g.barra(-.22, cabezaY + .18, -.07, -.06, cabezaY + .18 + ceja, -.07, .019, personaje.pelo)
  g.barra(.06, cabezaY + .18 + (reaccion === 'fallar' ? ceja : -ceja), -.07,
    .22, cabezaY + .18, -.07, .019, personaje.pelo)
  g.bola(0, cabezaY - .035, -.035, .045, .05, .035, personaje.piel)
  if (reaccion === 'celebrar') {
    g.bola(0, cabezaY - .145, -.055, .13, .09, .04, boca)
    g.barra(-.075, cabezaY - .115, -.01, .075, cabezaY - .115, -.01, .018, blanco)
  } else if (reaccion === 'fallar') {
    g.barra(-.09, cabezaY - .17, -.045, 0, cabezaY - .135, -.025, .017, boca)
    g.barra(0, cabezaY - .135, -.025, .09, cabezaY - .17, -.045, .017, boca)
  } else if (reaccion === 'pensar') {
    g.barra(-.07, cabezaY - .15, -.035, .07, cabezaY - .16, -.035, .016, boca)
  } else {
    g.barra(-.10, cabezaY - .135, -.04, 0, cabezaY - .17, -.025, .017, boca)
    g.barra(0, cabezaY - .17, -.025, .10, cabezaY - .135, -.04, .017, boca)
  }
  if (personaje.gafas) gafas(g, cabezaY + .055)
  if (personaje.bigote) {
    g.barra(-.1, cabezaY - .1, -.02, 0, cabezaY - .085, 0, .026, personaje.pelo)
    g.barra(0, cabezaY - .085, 0, .1, cabezaY - .1, -.02, .026, personaje.pelo)
  }
}

function brazo(g, lado, mano, color, piel, caido = false) {
  const hombro = [lado * .31, caido ? 1.40 : 1.48, -.34]
  const codo = [lado * .43, caido ? 1.20 : 1.26 + .57 * Math.max(0, Math.min(1, (mano.y - 1.56) / .7)), -.20]
  g.barra(...hombro, ...codo, .095, color)
  g.barra(...codo, mano.x, mano.y, mano.z, .075, color)
  g.bola(mano.x, mano.y, mano.z, .09, .09, .08, piel)
}

function dibujarConcursante(g, personaje, reaccion, t, avance, { lider, parpadeo }) {
  const estado = ['neutro', 'pensar', 'celebrar', 'fallar'].includes(reaccion) ? reaccion : 'neutro'
  const tiempo = Number.isFinite(t) ? Math.max(0, t) : 0
  const oscilacion = Math.sin(tiempo * 4)
  const cabezaY = 1.84 + (estado === 'celebrar' ? .035 * Math.abs(oscilacion) : estado === 'fallar' ? -.04 : 0)
  const ropa = /^#[0-9a-f]{6}$/i.test(g.color) ? g.color : '#627cbb'
  g.bola(0, estado === 'fallar' ? 1.26 : 1.30, -.34, .37, .42, .20, ropa)
  g.bola(0, estado === 'fallar' ? 1.56 : 1.60, -.34, .10, .16, .10, personaje.piel)
  let cabeza = g
  if (estado === 'fallar') {
    // Inclinar también los rasgos conserva la identidad y hace visible la mirada baja.
    const punto = (x, y, z) => [x, cabezaY + (y - cabezaY) * Math.cos(.38) - (z + .34) * Math.sin(.38),
      -.34 + (y - cabezaY) * Math.sin(.38) + (z + .34) * Math.cos(.38)]
    cabeza = {
      bola(x, y, z, ...resto) { g.bola(...punto(x, y, z), ...resto) },
      barra(x1, y1, z1, x2, y2, z2, ...resto) { g.barra(...punto(x1, y1, z1), ...punto(x2, y2, z2), ...resto) },
    }
  }
  cabello(cabeza, personaje, cabezaY)
  cara(cabeza, personaje, cabezaY, estado, parpadeo)
  if (lider) corona(cabeza, cabezaY + (personaje.peinado === 'pinchos' ? .5 : .42))

  let izquierda = { x: -.42, y: 1.18, z: -.02 }
  let derecha = { x: .08, y: 1.15, z: .18 }
  if (estado === 'pensar') {
    izquierda = { x: -.40, y: 1.20, z: -.02 }
    derecha = { x: .16, y: 1.56, z: .06 }
  } else if (estado === 'celebrar') {
    izquierda = { x: -.58, y: 2.32 + .06 * oscilacion, z: -.08 }
    derecha = { x: .58, y: 2.32 - .06 * oscilacion, z: -.08 }
  } else if (estado === 'fallar') {
    izquierda = { x: -.56, y: 1.04, z: -.10 }
    derecha = { x: .56, y: 1.04, z: -.10 }
  }
  // Los brazos parten de la pose de espera, sin saltar de golpe al resultado.
  const paso = (desde, hasta) => ({
    x: desde.x + (hasta.x - desde.x) * avance,
    y: desde.y + (hasta.y - desde.y) * avance,
    z: desde.z + (hasta.z - desde.z) * avance,
  })
  brazo(g, -1, paso({ x: -.40, y: 1.20, z: -.02 }, izquierda), ropa, personaje.piel, estado === 'fallar')
  brazo(g, 1, paso({ x: .16, y: 1.56, z: .06 }, derecha), ropa, personaje.piel, estado === 'fallar')
}

// ---- Decorado ----
function dibujarEscenario(motor, t) {
  const g = motor.grupo(0, 0, 0, 1, null, true)
  g.caja(0, -.12, -2, 23, .22, 10, '#161533')
  for (let i=0;i<8;i++) {
    const y = .2+i*.35
    const z = -3-i*.48
    g.caja(0, y, z, 3.8, .34, .58, '#37123f')
    g.caja(0, y+.14, z+.30, 3.76, .062, .025, '#ff249a', 1)
  }
  for (const lado of [-1, 1]) {
    for (let i=0;i<6;i++) {
      const x = lado*(2.15+i*1.35)
      g.caja(x, 5, -9, .19, 13, .2, '#0c0c27')
      g.caja(x, 5, -8.86, .04, 13, .04, i%2 ? '#7633fa' : '#158bff', .84)
      for(let j=0;j<16;j++)g.bola(x, j*.54+.24, -8.7, .062, .062, .05, '#b4eaff', 1)
    }
  }
  for (let fila=0;fila<5;fila++) {
    for (let j=-22;j<=22;j++) {
      const x = j*.53+(fila%2)*.24
      if (Math.abs(x)<2) continue
      const y = .42+fila*.68+.055*Math.sin(j*23+fila)
      const z = -5.8-fila*.79+.021*x*x
      g.bola(x, y, z, .265, .4, .19, '#100d23')
      g.bola(x, y+.4, z, .15, .19, .15, '#201631')
      if ((j+fila*2)%6===0)g.bola(x-.19, y+.2, z+.21, .038, .038, .04, '#3b85ff', .45+.45*Math.sin(t+x))
    }
  }
  for(const z of [1, 1.44])g.caja(0, 0, z, 18, .022, .035, '#259ce6', .72)
  for (let i=-16;i<=16;i++)g.bola(i*.52, .015, 1.2, .032, .018, .032, '#b9edff', 1)
}

// `listo` enciende el pulsador en verde: ya ha dicho «¡Entendido!».
function dibujarAtril(g, ancho, reaccion, t, listo) {
  const brillo = reaccion==='celebrar' ? '#ffd65e' : reaccion==='fallar' ? '#ff7854' : g.color
  g.bola(0, .01, 0, ancho*.67, .016, .68, '#040617')
  g.caja(0, .46, 0, ancho*.88, .87, .61, '#182042')
  g.caja(0, .47, .322, ancho*.76, .65, .045, '#10132e')
  for(const lado of [-1, 1]) {
    g.caja(lado*ancho*.413, .45, .32, .045, .78, .038, brillo, .65)
    g.caja(lado*ancho*.45, .45, 0, .052, .77, .53, '#49507c')
  }
  for(const y of [.08, .87]){
    g.caja(0, y, 0, ancho, .12, .8, '#393c63')
    g.caja(0, y+.01, .405, ancho, .038, .02, brillo, .68)
  }
  g.caja(0, .95, 0, ancho, .055, .86, '#668098')
  g.bola(0, .984, .18, .22, .055, .20, '#131227')
  g.bola(0, 1.03, .18, .166, .081, .15, listo ? '#35d46a' : '#ed3153', listo ? .7 : .24)
  const cuantos = reaccion==='celebrar' ? 10 : reaccion==='fallar' ? 1 : 4+Math.round(Math.sin(t*3)*2)
  for(let i=0;i<10;i++){
    const activo = i<cuantos
    g.caja((i-4.5)*ancho*.067, .28, .353, ancho*.047, .115, .025, activo?brillo:'#343856', activo?.85:0)
  }
  g.bola(0, .59, .36, .175, .175, .031, brillo, .36)
  g.bola(0, .59, .385, .145, .145, .024, '#101431')
  g.bola(0, .59, .41, .068, .068, .015, brillo, .92)
}

// ---- Quién es quién en el plató ----
// `talla`: el peque de la casa es algo más bajo que los demás.
const ASPECTOS = {
  atxitxe: { piel: '#efc19c', pelo: '#c9c9d6', peinado: 'corto', gafas: true, bigote: true },
  leire: { piel: '#efc19c', pelo: '#6b4128', peinado: 'coleta' },
  belen: { piel: '#e8b395', pelo: '#8a4b2f', peinado: 'melena' },
  amets: { piel: '#efc19c', pelo: '#49312e', peinado: 'pinchos', talla: .88 },
  koldobika: { piel: '#e8b395', pelo: '#33262a', peinado: 'corto' },
}
const ASPECTO_CPU = { piel: '#9fb4d8', pelo: '#56678f', peinado: 'pinchos' }
const ASPECTO_OTRO = { piel: '#bc805c', pelo: '#25202b', peinado: 'rizos' }

// Encuadre fijo: los concursantes ocupan el tercio de abajo y el juego, la pantalla de encima.
const CAMARA_Y = 2.5
const CAMARA_Z = 9.25
const TAMANO = 1.34 // distancia focal respecto al alto de la tele
const FOTOGRAMA_MS = 1000 / 30
const DURACION = { celebrar: 2600, fallar: 2000 }

export function crearPlato3d(canvas) {
  const motor = crearMotor(canvas)
  const quieto = window.matchMedia('(prefers-reduced-motion: reduce)')
  const figuras = new Map()
  let activo = false
  let cuadro = 0
  let ultimo = 0

  function medir() {
    const ancho = canvas.clientWidth
    const alto = canvas.clientHeight
    if (canvas.width !== ancho || canvas.height !== alto) {
      canvas.width = ancho
      canvas.height = alto
    }
    return { ancho, alto }
  }

  function dibujar(ahora) {
    const { ancho, alto } = medir()
    if (!ancho || !alto) return
    const t = quieto.matches ? 0 : ahora / 1000
    const focal = TAMANO * alto
    // Los atriles pisan justo por debajo de las placas: la fila sube o baja según lo que haya en la pantalla.
    let suelo = .97
    dibujarEscenario(motor, t)
    for (const figura of figuras.values()) {
      const caja = figura.placa.getBoundingClientRect()
      if (!caja.width) continue
      suelo = Math.min(1.02, caja.bottom / alto + .015)
      // La figura se pone justo encima de la placa con su nombre, esté donde esté.
      const x = (caja.left + caja.width / 2 - ancho / 2) * CAMARA_Z / focal
      const hueco = caja.width * CAMARA_Z / focal
      dibujarFigura(figura, x, Math.min(1.5, hueco * .92), t, ahora)
    }
    const escalaY = 2 * focal / alto
    const horizonte = 1 - 2 * suelo + escalaY * CAMARA_Y / CAMARA_Z
    motor.pintar([Math.sin(t * .6) * .055, CAMARA_Y, CAMARA_Z], [2 * focal / ancho, escalaY, horizonte])
  }

  function dibujarFigura(figura, x, ancho, t, ahora) {
    if (figura.hasta && ahora >= figura.hasta) ponerPose(figura, null, ahora)
    // Sin nada que celebrar, cada cual alterna a su ritmo entre esperar y pensar.
    const pensando = figura.jugando && Math.sin(t * .45 + figura.fase) > -.2
    const pose = figura.pose ?? (figura.eliminado ? 'fallar' : pensando ? 'pensar' : 'neutro')
    if (pose !== figura.poseAnterior) {
      figura.poseAnterior = pose
      figura.desde = ahora
    }
    const avance = quieto.matches ? 1 : 1 - (1 - Math.min(1, (ahora - figura.desde) / 360)) ** 3
    const balanceo = quieto.matches ? 0 : Math.sin(t * .9 + figura.fase) * .05
    dibujarAtril(motor.grupo(x, 0, -x * .045, 1, figura.color), ancho, pose, t + figura.fase, figura.listo)
    if (!figura.presente) return
    const g = motor.grupo(x, 0, -x * .045 + balanceo, figura.aspecto.talla ?? 1, figura.color)
    const parpadeo = !quieto.matches && (t + figura.fase * 1.7) % 4.3 < .13
    dibujarConcursante(g, figura.aspecto, pose, t + figura.fase, avance, { lider: figura.lider, parpadeo })
  }

  function ponerPose(figura, pose, ahora = performance.now()) {
    figura.pose = pose
    figura.hasta = pose ? ahora + DURACION[pose] : 0
  }

  function bucle(ahora) {
    cuadro = 0
    if (!activo) return
    if (ahora - ultimo >= FOTOGRAMA_MS - 2) {
      ultimo = ahora
      dibujar(ahora)
    }
    // Con movimiento reducido basta con repintar unas pocas veces por segundo, por si cambia una pose.
    if (quieto.matches) cuadro = setTimeout(() => bucle(performance.now()), 250)
    else cuadro = requestAnimationFrame(bucle)
  }

  return {
    // `jugadores`: [{ id, color, puntos, cpu, presente, eliminado, listo, lider, placa }]
    actualizar(jugadores, jugando) {
      for (const id of figuras.keys()) if (!jugadores.some(jugador => jugador.id === id)) figuras.delete(id)
      jugadores.forEach((jugador, indice) => {
        const anterior = figuras.get(jugador.id)
        const figura = anterior ?? { fase: indice * 2.1, desde: 0,
          aspecto: jugador.cpu ? ASPECTO_CPU : ASPECTOS[jugador.id] ?? ASPECTO_OTRO }
        if (anterior && jugador.puntos > anterior.puntos) ponerPose(figura, 'celebrar')
        Object.assign(figura, jugador, { jugando })
        figuras.set(jugador.id, figura)
      })
    },
    reaccionar(id, pose) {
      const figura = figuras.get(id)
      if (figura) ponerPose(figura, pose)
    },
    mostrar(visible) {
      canvas.hidden = !visible
      if (visible === activo) return
      activo = visible
      if (visible) bucle(performance.now())
      else {
        cancelAnimationFrame(cuadro)
        clearTimeout(cuadro)
      }
    },
  }
}
