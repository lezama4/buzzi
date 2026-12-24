// ¿Qué suena?: grabaciones reales (apps/buzzi/data/que-suena/audios) y, para lo que no la tiene (el ovni,
// el láser…) o si el archivo falla, una "receta" de síntesis (Web Audio) que se cocina en la tele.
// Los tiempos van en segundos desde el inicio del sonido y ninguna receta pasa de 3 s.

// Azar repetible: el mismo sonido suena igual en todas las escuchas.
function sembrar(semilla) {
  let estado = semilla
  return () => {
    estado = (estado * 1664525 + 1013904223) % 4294967296
    return estado / 4294967296
  }
}

// Nota MIDI a hercios (69 = la de 440 Hz).
function nota(n) {
  return 440 * 2 ** ((n - 69) / 12)
}

// Un valor fijo o una curva [[segundo, valor], ...] que empieza en el segundo 0.
function curva(param, valor, t) {
  if (typeof valor === 'number') {
    param.setValueAtTime(valor, t)
    return
  }
  param.setValueAtTime(valor[0][1], t)
  for (const [segundo, v] of valor.slice(1)) param.exponentialRampToValueAtTime(v, t + segundo)
}

// Volumen: "golpe" se apaga solo (percusión); si no, sube, se mantiene y baja.
function envolvente(param, t, o) {
  const vol = o.vol ?? 0.2
  const ataque = Math.min(o.a ?? 0.01, o.d / 2)
  const caida = Math.min(o.r ?? 0.03, o.d / 2)
  param.setValueAtTime(0.0001, t)
  param.linearRampToValueAtTime(vol, t + ataque)
  if (!o.golpe) param.setValueAtTime(vol, t + o.d - caida)
  if (o.golpe) param.exponentialRampToValueAtTime(0.0001, t + o.d)
  else param.linearRampToValueAtTime(0.0001, t + o.d)
}

// Oscilador lento que mueve otro parámetro (vibrato o trémolo).
function mover(m, param, hz, cantidad, t, fin, tipo = 'sine') {
  const lento = m.audio.createOscillator()
  const fuerza = m.audio.createGain()
  lento.type = tipo
  lento.frequency.value = hz
  fuerza.gain.value = cantidad
  lento.connect(fuerza).connect(param)
  lento.start(t)
  lento.stop(fin)
}

// Camino común: filtros en paralelo -> envolvente -> trémolo -> mesa.
function conectar(m, origen, o) {
  const t = m.t0 + (o.t ?? 0)
  const fin = t + o.d + 0.02
  let salida = origen
  if (o.filtros) {
    salida = m.audio.createGain()
    for (const [tipo, frecuencia, q = 1] of o.filtros) {
      const filtro = m.audio.createBiquadFilter()
      filtro.type = tipo
      filtro.Q.value = q
      curva(filtro.frequency, frecuencia, t)
      origen.connect(filtro).connect(salida)
    }
  }
  const volumen = m.audio.createGain()
  envolvente(volumen.gain, t, o)
  salida = salida.connect(volumen)
  if (o.trem) {
    const [hz, hondo, tipo] = o.trem
    const temblor = m.audio.createGain()
    temblor.gain.value = 1 - hondo / 2
    mover(m, temblor.gain, hz, hondo / 2, t, fin, tipo)
    salida = salida.connect(temblor)
  }
  salida.connect(m.bus)
  origen.start(t)
  origen.stop(fin)
}

// Tono: { tipo, f, t, d, vol, a, r, golpe, vib: [hz, hercios], trem: [hz, 0..1, forma], filtros }.
function tono(m, o) {
  const onda = m.audio.createOscillator()
  onda.type = o.tipo ?? 'sine'
  curva(onda.frequency, o.f, m.t0 + (o.t ?? 0))
  if (o.vib) mover(m, onda.frequency, o.vib[0], o.vib[1], m.t0 + (o.t ?? 0), m.t0 + (o.t ?? 0) + o.d + 0.02)
  conectar(m, onda, o)
}

// Ruido blanco (soplidos, lluvia, golpes); admite las mismas opciones que un tono, salvo f y vib.
function ruido(m, o) {
  if (!m.ruido) {
    const azar = sembrar(1)
    m.ruido = m.audio.createBuffer(1, m.audio.sampleRate * 2, m.audio.sampleRate)
    const datos = m.ruido.getChannelData(0)
    for (let i = 0; i < datos.length; i++) datos[i] = azar() * 2 - 1
  }
  const fuente = m.audio.createBufferSource()
  fuente.buffer = m.ruido
  fuente.loop = true
  conectar(m, fuente, o)
}

// Voz de animal: diente de sierra (cuerdas vocales) por dos filtros que hacen de boca (vocales).
function voz(m, o, boca1, boca2) {
  tono(m, { tipo: 'sawtooth', a: 0.04, r: 0.1, ...o, filtros: [['bandpass', boca1, 5], ['bandpass', boca2, 7]] })
}

// Parciales que se apagan: campanas, láminas y teclas. Cada parcial: [múltiplo, peso, duración relativa].
function parciales(m, t, f, d, vol, lista) {
  for (const [multiplo, peso, dura] of lista) {
    tono(m, { f: f * multiplo, t, d: d * dura, vol: vol * peso, golpe: true, a: 0.004 })
  }
}
const CAMPANA = [[0.5, 0.5, 1], [1, 1, 0.9], [1.2, 0.6, 0.7], [1.5, 0.4, 0.6], [2, 0.6, 0.5], [2.5, 0.25, 0.4], [3, 0.2, 0.3], [4.2, 0.12, 0.2]]
const CARILLON = [[1, 1, 1], [2.76, 0.4, 0.5], [5.4, 0.2, 0.25]]
const LAMINA = [[1, 1, 1], [3.9, 0.3, 0.3], [9.2, 0.08, 0.12]]
const PIANO = [[1, 1, 1], [2, 0.5, 0.8], [3, 0.25, 0.6], [4, 0.12, 0.45], [5, 0.06, 0.3]]

// Golpe seco de madera (cascos, castañuelas, nudillos).
function madera(m, t, f, vol) {
  tono(m, { f, t, d: 0.06, vol, golpe: true, a: 0.002 })
  ruido(m, { t, d: 0.025, vol: vol * 0.6, golpe: true, a: 0.002, filtros: [['bandpass', f * 1.5, 2]] })
}

function bombo(m, t, vol) {
  tono(m, { f: [[0, 150], [0.12, 50]], t, d: 0.22, vol, golpe: true, a: 0.003 })
}

function caja(m, t, vol) {
  ruido(m, { t, d: 0.14, vol, golpe: true, a: 0.002, filtros: [['highpass', 1800]] })
  tono(m, { tipo: 'triangle', f: [[0, 220], [0.08, 160]], t, d: 0.09, vol: vol * 0.5, golpe: true, a: 0.002 })
}

function charles(m, t, vol) {
  ruido(m, { t, d: 0.05, vol, golpe: true, a: 0.002, filtros: [['highpass', 7000]] })
}

// Cuerda pulsada: brillante al principio y se va apagando.
function cuerda(m, t, f, d, vol) {
  tono(m, { tipo: 'sawtooth', f, t, d, vol, golpe: true, a: 0.003, filtros: [['lowpass', [[0, f * 7], [0.25, f * 2]]]] })
}

// Metal de viento: el filtro se abre al atacar la nota.
function metal(m, t, f, d, vol, vib) {
  tono(m, { tipo: 'sawtooth', f, t, d, vol, a: 0.03, r: 0.06, vib, filtros: [['lowpass', [[0, 500], [0.05, f * 5], [d, f * 3]]]] })
}

// ---------------------------------------------------------------------------------------------
// Recetas. La clave es el id del banco (apps/buzzi/data/que-suena/sonidos.json y demo.json).
// ---------------------------------------------------------------------------------------------
export const recetas = {
  // ----- Animales -----

  // "Miau" dos veces: la boca pasa de "i" a "a" y a "u" mientras la nota sube y baja.
  gato(m) {
    for (const [t, d] of [[0, 0.95], [1.4, 0.8]]) {
      voz(m, { f: [[0, 520], [d * 0.3, 790], [d, 460]], t, d, vol: 0.5, a: 0.08, r: 0.3, vib: [5, 8] },
        [[0, 350], [d * 0.3, 900], [d, 400]], [[0, 2400], [d * 0.3, 1500], [d, 800]])
    }
  },

  // "Guau, guau... guau": ladridos cortos y roncos que caen de tono.
  perro(m) {
    for (const t of [0, 0.42, 1.2, 1.62]) {
      voz(m, { f: [[0, 260], [0.05, 430], [0.22, 220]], t, d: 0.24, vol: 0.6, a: 0.015, r: 0.08, trem: [65, 0.5] },
        [[0, 450], [0.08, 850], [0.22, 500]], [[0, 900], [0.08, 1300], [0.22, 800]])
      ruido(m, { t, d: 0.2, vol: 0.08, a: 0.01, r: 0.1, filtros: [['bandpass', 1200, 1]] })
    }
  },

  // "Muuu": grave, largo y con la boca casi cerrada.
  vaca(m) {
    voz(m, { f: [[0, 95], [0.3, 135], [1.5, 125], [1.9, 100]], d: 2, vol: 0.6, a: 0.25, r: 0.4, vib: [4, 3] },
      [[0, 280], [0.4, 380], [1.9, 320]], [[0, 600], [0.4, 850], [1.9, 700]])
  },

  // "Beee": una "e" temblorosa, dos veces.
  oveja(m) {
    for (const [t, d] of [[0, 1.2], [1.6, 0.8]]) {
      voz(m, { f: [[0, 330], [0.15, 380], [d, 320]], t, d, vol: 0.5, a: 0.05, r: 0.2, trem: [9, 0.7] }, 600, 1900)
    }
  },

  // "Ki-ki-ri-kííí": tres notas cortas y una larga que se cae al final.
  gallo(m) {
    const canto = [[0, 0.18, 550, 700], [0.25, 0.18, 700, 760], [0.5, 0.15, 640, 660]]
    for (const [t, d, desde, hasta] of canto) {
      voz(m, { f: [[0, desde], [d, hasta]], t, d, vol: 0.5, a: 0.02, r: 0.05 }, 500, 2200)
    }
    voz(m, { f: [[0, 750], [0.2, 960], [0.7, 900], [1.1, 480]], t: 0.72, d: 1.15, vol: 0.5, r: 0.3, vib: [6, 10] }, 550, 2300)
  },

  // "Cuac, cuac, cuac": graznidos nasales y rasposos.
  pato(m) {
    for (const t of [0, 0.32, 0.64, 1.2, 1.52]) {
      tono(m, { tipo: 'square', f: [[0, 330], [0.15, 250]], t, d: 0.18, vol: 0.4, a: 0.015, r: 0.06, trem: [45, 0.6],
        filtros: [['bandpass', 1100, 5], ['bandpass', 2200, 6]] })
    }
  },

  // "Croac": un zumbido grave cortado a trocitos que sube.
  rana(m) {
    for (const t of [0, 0.7, 1.5]) {
      tono(m, { tipo: 'sawtooth', f: [[0, 90], [0.35, 130]], t, d: 0.4, vol: 0.5, a: 0.02, r: 0.08, trem: [28, 0.9, 'square'],
        filtros: [['bandpass', [[0, 700], [0.35, 1400]], 4]] })
    }
  },

  // "Cu-cú": dos notas dulces, la segunda más grave.
  cuco(m) {
    for (const t of [0, 1.3]) {
      tono(m, { tipo: 'triangle', f: 659, t, d: 0.3, vol: 0.3, a: 0.04, r: 0.15 })
      tono(m, { tipo: 'triangle', f: 523, t: t + 0.38, d: 0.5, vol: 0.3, a: 0.04, r: 0.25 })
    }
  },

  // "Hu... hu-huuu": notas graves y redondas.
  buho(m) {
    for (const [t, d] of [[0, 0.4], [0.8, 0.25], [1.15, 0.95]]) {
      tono(m, { f: [[0, 330], [d * 0.3, 372], [d, 315]], t, d, vol: 0.35, a: 0.08, r: d * 0.4 })
    }
  },

  // Trino: silbidos agudos muy rápidos y dos caídas.
  pajaro(m) {
    for (let i = 0; i < 8; i++) {
      tono(m, { f: [[0, i % 2 ? 4200 : 3400], [0.05, i % 2 ? 3500 : 4300]], t: i * 0.07, d: 0.055, vol: 0.15 })
    }
    for (const t of [0.75, 1.05, 1.7, 2]) {
      tono(m, { f: [[0, 4500], [0.2, 2600]], t, d: 0.22, vol: 0.15, a: 0.02, r: 0.08 })
    }
    for (let i = 0; i < 5; i++) tono(m, { f: [[0, 3000], [0.05, 4400]], t: 1.35 + i * 0.065, d: 0.05, vol: 0.15 })
  },

  // "Cri-cri": tres pulsos agudos muy seguidos, cada medio segundo.
  grillo(m) {
    for (let canto = 0; canto < 5; canto++) {
      for (let pulso = 0; pulso < 3; pulso++) {
        tono(m, { f: 4300, t: canto * 0.55 + pulso * 0.05, d: 0.035, vol: 0.12, a: 0.005, r: 0.01 })
      }
    }
  },

  // Zumbido fino que se acerca y se aleja de la oreja.
  mosquito(m) {
    tono(m, { tipo: 'sawtooth', f: [[0, 620], [0.6, 700], [1.2, 590], [1.9, 720], [2.6, 640]], d: 2.6, vol: 0.3, a: 0.3, r: 0.5,
      vib: [30, 12], trem: [0.8, 0.7], filtros: [['highpass', 500], ['bandpass', 2500, 2]] })
  },

  // "Auuu": aullido que sube despacio, aguanta y se cae.
  lobo(m) {
    voz(m, { f: [[0, 300], [0.5, 560], [1.6, 590], [2.5, 370]], d: 2.5, vol: 0.5, a: 0.3, r: 0.7, vib: [5, 6] },
      [[0, 700], [0.5, 450], [2.4, 400]], [[0, 1100], [0.5, 800], [2.4, 750]])
  },

  // Galope: "ta-ca-tá, ta-ca-tá" con cascos de madera.
  caballo(m) {
    for (let paso = 0; paso < 5; paso++) {
      madera(m, paso * 0.52, 900, 0.4)
      madera(m, paso * 0.52 + 0.11, 700, 0.4)
      madera(m, paso * 0.52 + 0.22, 1100, 0.5)
    }
  },

  // "Iii-aaa, iii-aaa": un chillido agudo y un rebuzno grave.
  burro(m) {
    for (const t of [0, 1.1]) {
      voz(m, { f: [[0, 700], [0.3, 900]], t, d: 0.35, vol: 0.5 }, 350, 2300)
      voz(m, { f: [[0, 330], [0.5, 235]], t: t + 0.4, d: 0.55, vol: 0.6, r: 0.2, trem: [50, 0.5] }, 800, 1200)
    }
  },

  // ----- Casa -----

  // Despertador digital: cuatro pitidos, pausa, y otra vez.
  despertador(m) {
    for (let grupo = 0; grupo < 3; grupo++) {
      for (let pitido = 0; pitido < 4; pitido++) {
        tono(m, { tipo: 'square', f: 2050, t: grupo * 0.8 + pitido * 0.12, d: 0.07, vol: 0.1, filtros: [['lowpass', 4000]] })
      }
    }
  },

  // "Din-don" de la puerta.
  timbre(m) {
    parciales(m, 0, 659, 1.2, 0.3, CARILLON)
    parciales(m, 0.65, 523, 1.6, 0.3, CARILLON)
  },

  // Teléfono antiguo: "rrring, rrring" con campanilla que tiembla.
  telefono(m) {
    for (const t of [0, 1.4]) {
      tono(m, { f: 1400, t, d: 0.9, vol: 0.15, trem: [22, 1, 'square'] })
      tono(m, { f: 2140, t, d: 0.9, vol: 0.1, trem: [22, 1, 'square'] })
    }
  },

  // "Tic-tac": chasquidos secos, uno más agudo que el otro.
  reloj(m) {
    for (let i = 0; i < 6; i++) {
      const f = i % 2 ? 2000 : 3000
      ruido(m, { t: i * 0.5, d: 0.03, vol: 0.5, golpe: true, a: 0.002, filtros: [['bandpass', f, 3]] })
      tono(m, { f: f * 0.7, t: i * 0.5, d: 0.02, vol: 0.1, golpe: true, a: 0.002 })
    }
  },

  // Campana grande de iglesia: dos campanadas que se quedan sonando.
  campana(m) {
    parciales(m, 0, 220, 2.6, 0.25, CAMPANA)
    parciales(m, 1.2, 220, 1.7, 0.25, CAMPANA)
  },

  // Gotas en el agua: "plic" que sube de tono muy rápido.
  gotas(m) {
    for (const [t, f] of [[0, 650], [0.55, 820], [0.95, 600], [1.6, 900], [2.1, 700]]) {
      tono(m, { f: [[0, f], [0.08, f * 2.3]], t, d: 0.1, vol: 0.35, golpe: true, a: 0.004 })
    }
  },

  // Puerta que chirría: muchos chasquidos lentos que se aceleran y se frenan.
  puerta(m) {
    tono(m, { tipo: 'sawtooth', f: [[0, 25], [0.8, 45], [1.4, 70], [2.2, 38]], d: 2.2, vol: 0.5, a: 0.1, r: 0.3,
      filtros: [['bandpass', [[0, 1500], [1.4, 2600], [2.2, 1700]], 6], ['bandpass', 3300, 8]] })
  },

  // "Toc, toc, toc" con los nudillos en una puerta de madera.
  llamar(m) {
    for (const t of [0, 0.22, 0.44, 1.3, 1.52, 1.74]) {
      tono(m, { f: [[0, 220], [0.08, 140]], t, d: 0.1, vol: 0.5, golpe: true, a: 0.003 })
      ruido(m, { t, d: 0.04, vol: 0.25, golpe: true, a: 0.002, filtros: [['bandpass', 900, 2]] })
    }
  },

  // Cremallera: los dientes pasan cada vez más rápido al subir y más lento al bajar.
  cremallera(m) {
    for (const [t, d, desde, hasta] of [[0, 0.7, 60, 260], [1.2, 0.9, 240, 50]]) {
      tono(m, { tipo: 'sawtooth', f: [[0, desde], [d, hasta]], t, d, vol: 0.3, a: 0.03, r: 0.05,
        filtros: [['bandpass', [[0, desde * 30], [d, hasta * 30]], 2]] })
      ruido(m, { t, d, vol: 0.15, a: 0.03, r: 0.05, filtros: [['bandpass', [[0, desde * 30], [d, hasta * 30]], 2]] })
    }
  },

  // Palomitas: estallidos sueltos que cada vez llegan más seguidos.
  palomitas(m) {
    const azar = sembrar(7)
    for (let i = 0; i < 24; i++) {
      const t = 2.7 * (i / 24) ** 0.7 + azar() * 0.05
      const f = 900 + azar() * 900
      ruido(m, { t, d: 0.04, vol: 0.5, golpe: true, a: 0.002, filtros: [['bandpass', f, 3]] })
      tono(m, { f: [[0, 400], [0.03, 150]], t, d: 0.04, vol: 0.2, golpe: true, a: 0.002 })
    }
  },

  // Burbujas: "glup, glup" desordenados que suben de tono.
  burbuja(m) {
    const azar = sembrar(3)
    for (let i = 0; i < 16; i++) {
      const f = 250 + azar() * 350
      tono(m, { f: [[0, f], [0.09, f * 2.5]], t: i * 0.17 + azar() * 0.08, d: 0.1, vol: 0.3, a: 0.01, r: 0.03 })
    }
  },

  // Serrucho: empujar (rasposo y agudo) y tirar (más flojo y grave).
  serrucho(m) {
    for (const t of [0, 0.85, 1.7]) {
      ruido(m, { t, d: 0.34, vol: 0.4, a: 0.03, r: 0.05, trem: [55, 0.8, 'sawtooth'], filtros: [['bandpass', [[0, 1800], [0.3, 2600]], 2.5]] })
      ruido(m, { t: t + 0.42, d: 0.34, vol: 0.25, a: 0.03, r: 0.05, trem: [45, 0.8, 'sawtooth'], filtros: [['bandpass', [[0, 2300], [0.3, 1500]], 2.5]] })
    }
  },

  // Móvil vibrando encima de la mesa: "bzzz, bzzz".
  movil(m) {
    for (const t of [0, 0.55, 1.5, 2.05]) {
      tono(m, { tipo: 'square', f: 150, t, d: 0.4, vol: 0.4, trem: [38, 0.8], filtros: [['lowpass', 600]] })
      ruido(m, { t, d: 0.4, vol: 0.08, trem: [38, 1, 'square'], filtros: [['bandpass', 1800, 2]] })
    }
  },

  // ----- Transporte -----

  // Ambulancia: dos notas que se turnan, "ni-no, ni-no".
  sirena(m) {
    for (let i = 0; i < 6; i++) {
      tono(m, { tipo: 'sawtooth', f: i % 2 ? 660 : 880, t: i * 0.45, d: 0.46, vol: 0.25, filtros: [['lowpass', 2500]] })
    }
  },

  // Tren de vapor: silbato "tuu-tuuu" y luego "chu-chu" cada vez más rápido.
  tren(m) {
    for (const [t, d] of [[0, 0.4], [0.55, 0.85]]) {
      for (const f of [520, 622, 740]) tono(m, { tipo: 'triangle', f, t, d, vol: 0.12, a: 0.04, r: 0.12 })
      ruido(m, { t, d, vol: 0.05, a: 0.04, r: 0.12, filtros: [['bandpass', 1500, 1]] })
    }
    for (const t of [1.55, 1.85, 2.1, 2.32, 2.52, 2.7]) {
      ruido(m, { t, d: 0.16, vol: 0.4, golpe: true, a: 0.02, filtros: [['bandpass', 800, 1]] })
    }
  },

  // Bocina de coche: "mec, meeec" con dos notas a la vez.
  claxon(m) {
    for (const [t, d] of [[0, 0.28], [0.45, 0.8]]) {
      for (const f of [410, 495]) tono(m, { tipo: 'sawtooth', f, t, d, vol: 0.2, filtros: [['lowpass', 2200]] })
    }
  },

  // Moto: tres acelerones, cada uno más alto.
  moto(m) {
    const giro = [[0, 55], [0.5, 160], [0.7, 70], [1.3, 210], [1.6, 80], [2.4, 260], [2.75, 120]]
    tono(m, { tipo: 'sawtooth', f: giro, d: 2.75, vol: 0.3, a: 0.05, r: 0.2, filtros: [['lowpass', 900]] })
    tono(m, { tipo: 'square', f: giro.map(([t, f]) => [t, f / 2]), d: 2.75, vol: 0.15, a: 0.05, r: 0.2, filtros: [['lowpass', 500]] })
  },

  // Helicóptero: las aspas cortan el aire unas trece veces por segundo.
  helicoptero(m) {
    ruido(m, { d: 2.8, vol: 0.6, a: 0.8, r: 0.8, trem: [13, 1, 'sawtooth'], filtros: [['lowpass', 500]] })
    tono(m, { tipo: 'sawtooth', f: 80, d: 2.8, vol: 0.25, a: 0.8, r: 0.8, trem: [13, 1, 'sawtooth'], filtros: [['lowpass', 400]] })
    tono(m, { f: 1200, d: 2.8, vol: 0.02, a: 0.8, r: 0.8 })
  },

  // Barco: bocina muy grave, una corta y otra larga.
  barco(m) {
    for (const [t, d] of [[0, 0.35], [0.6, 1.9]]) {
      for (const f of [87, 131, 175]) {
        tono(m, { tipo: 'sawtooth', f, t, d, vol: 0.3, a: 0.12, r: Math.min(0.5, d / 2), filtros: [['lowpass', 500]] })
      }
    }
  },

  // Timbre de bici: "rin-rin", martillito rápido sobre una campanilla aguda.
  bici(m) {
    for (const t of [0, 0.9]) {
      for (let golpe = 0; golpe < 4; golpe++) parciales(m, t + golpe * 0.09, 2400, 0.5, 0.15, CARILLON)
    }
  },

  // Coche de carreras: llega agudo, pasa por delante y se aleja grave.
  carreras(m) {
    tono(m, { tipo: 'sawtooth', f: [[0, 420], [1.2, 480], [1.5, 260], [2.6, 200]], d: 2.6, vol: 0.4, a: 1.25, r: 1.3,
      filtros: [['lowpass', [[0, 1500], [1.3, 5000], [2.6, 800]]]] })
    ruido(m, { d: 2.6, vol: 0.1, a: 1.25, r: 1.3, filtros: [['bandpass', [[0, 800], [1.3, 2500], [2.6, 500]], 1]] })
  },

  // ----- Instrumentos -----

  // Redoble: tres golpes, baquetas cada vez más rápidas y platillo final.
  tambor(m) {
    for (const t of [0, 0.25, 0.5]) caja(m, t, 0.4)
    for (let i = 0; i < 30; i++) caja(m, 0.75 + i * 0.045, 0.15 + i * 0.01)
    bombo(m, 2.15, 0.4)
    ruido(m, { t: 2.15, d: 0.7, vol: 0.3, golpe: true, a: 0.003, filtros: [['highpass', 5000]] })
  },

  // Piano: do-mi-sol-do y un acorde.
  piano(m) {
    for (const [i, n] of [60, 64, 67, 72].entries()) parciales(m, i * 0.25, nota(n), 0.9, 0.25, PIANO)
    for (const n of [60, 64, 67]) parciales(m, 1.2, nota(n), 1.6, 0.2, PIANO)
  },

  // Guitarra: rasgueo hacia abajo y hacia arriba de un acorde.
  guitarra(m) {
    const acorde = [40, 47, 52, 55, 59, 64]
    for (const [i, n] of acorde.entries()) cuerda(m, i * 0.035, nota(n), 1.3, 0.25)
    for (const [i, n] of acorde.toReversed().entries()) cuerda(m, 1 + i * 0.035, nota(n), 1.7, 0.25)
  },

  // Flauta dulce: notas limpias con un poco de aire.
  flauta(m) {
    for (const [t, d, n] of [[0, 0.33, 72], [0.35, 0.33, 74], [0.7, 0.33, 76], [1.05, 0.33, 72], [1.4, 1, 79]]) {
      tono(m, { f: nota(n), t, d, vol: 0.25, a: 0.06, r: 0.08, vib: [5, 4] })
      tono(m, { f: nota(n) * 2, t, d, vol: 0.05, a: 0.06, r: 0.08 })
      ruido(m, { t, d, vol: 0.04, a: 0.03, r: 0.08, filtros: [['bandpass', nota(n) * 2, 2]] })
    }
  },

  // Trompeta: fanfarria "ta-ta-ta-taaa".
  trompeta(m) {
    for (const [t, d, n] of [[0, 0.14, 67], [0.2, 0.14, 67], [0.4, 0.14, 67], [0.6, 1.1, 72]]) {
      metal(m, t, nota(n), d, 0.3, d > 0.5 ? [5.5, 5] : undefined)
    }
  },

  // Violín: notas largas con arco y vibrato.
  violin(m) {
    for (const [t, d, n] of [[0, 0.9, 69], [0.9, 0.55, 72], [1.45, 1.3, 76]]) {
      tono(m, { tipo: 'sawtooth', f: nota(n), t, d, vol: 0.25, a: 0.12, r: 0.15, vib: [5.5, nota(n) * 0.012],
        filtros: [['lowpass', 3000], ['bandpass', 2800, 2]] })
    }
  },

  // Xilófono: láminas de madera, notas cortas y secas que suben y bajan.
  xilofono(m) {
    for (const [i, n] of [72, 76, 79, 76, 72, 76, 79, 84, 84].entries()) parciales(m, i * 0.22, nota(n), 0.35, 0.3, LAMINA)
  },

  // Batería: bombo, caja y charles con ritmo de rock.
  bateria(m) {
    const ritmo = ['bombo', '', 'caja', '', 'bombo', 'bombo', 'caja', '']
    for (let paso = 0; paso < 16; paso++) {
      const t = paso * 0.17
      charles(m, t, 0.2)
      if (ritmo[paso % 8] === 'bombo') bombo(m, t, 0.7)
      if (ritmo[paso % 8] === 'caja') caja(m, t, 0.4)
    }
  },

  // Silbato de árbitro: pitido agudo con la bolita dando vueltas.
  silbato(m) {
    for (const [t, d] of [[0, 0.3], [0.5, 1.1]]) {
      tono(m, { f: 2900, t, d, vol: 0.15, vib: [38, 250] })
      ruido(m, { t, d, vol: 0.06, filtros: [['bandpass', 3000, 3]] })
    }
  },

  // Castañuelas: carretilla rápida y golpe final, tres veces.
  castanuelas(m) {
    for (const t of [0, 0.65, 1.3]) {
      for (let i = 0; i < 4; i++) madera(m, t + i * 0.08, 1900, 0.3)
      madera(m, t + 0.4, 1500, 0.5)
    }
    madera(m, 1.95, 1900, 0.4)
    madera(m, 2.15, 1500, 0.5)
  },

  // ----- Naturaleza y cuerpo -----

  // Lluvia: siseo continuo y gotitas sueltas.
  lluvia(m) {
    const azar = sembrar(11)
    ruido(m, { d: 2.8, vol: 0.15, a: 0.3, r: 0.5, filtros: [['highpass', 2500]] })
    ruido(m, { d: 2.8, vol: 0.1, a: 0.3, r: 0.5, filtros: [['bandpass', 900, 0.7]] })
    for (let i = 0; i < 45; i++) {
      ruido(m, { t: 0.1 + azar() * 2.5, d: 0.015, vol: 0.2 + azar() * 0.4, golpe: true, a: 0.001, filtros: [['highpass', 4000]] })
    }
  },

  // Trueno: chasquido y un retumbar grave que se aleja.
  trueno(m) {
    ruido(m, { d: 0.5, vol: 0.6, golpe: true, a: 0.005, filtros: [['lowpass', [[0, 3000], [0.3, 400]]]] })
    ruido(m, { d: 2.7, vol: 0.9, a: 0.05, r: 2.3, trem: [7, 0.6], filtros: [['lowpass', 180]] })
    tono(m, { f: 45, d: 2.2, vol: 0.4, a: 0.05, r: 1.9, trem: [5, 0.8] })
  },

  // Viento: silba subiendo y bajando por una rendija.
  viento(m) {
    const silbo = [[0, 400], [0.9, 1100], [1.6, 600], [2.3, 1300], [2.8, 500]]
    ruido(m, { d: 2.8, vol: 0.6, a: 0.5, r: 0.6, filtros: [['bandpass', silbo, 6]] })
    ruido(m, { d: 2.8, vol: 0.2, a: 0.5, r: 0.6, filtros: [['bandpass', silbo.map(([t, f]) => [t, f * 2]), 6]] })
  },

  // Olas: el agua llega despacio, rompe y se retira. Dos veces.
  olas(m) {
    for (const t of [0, 1.3]) {
      ruido(m, { t, d: 1.6, vol: 0.4, a: 0.9, r: 0.65, filtros: [['lowpass', [[0, 300], [0.9, 2500], [1.6, 500]]]] })
    }
  },

  // Corazón: "pum-pum", el segundo golpe más flojo.
  latido(m) {
    for (const t of [0, 0.85, 1.7]) {
      tono(m, { f: [[0, 90], [0.1, 50]], t, d: 0.14, vol: 0.7, golpe: true, a: 0.005 })
      tono(m, { f: [[0, 110], [0.08, 60]], t: t + 0.22, d: 0.1, vol: 0.5, golpe: true, a: 0.005 })
    }
  },

  // Pasos: tacón y punta, uno detrás de otro.
  pasos(m) {
    for (let i = 0; i < 5; i++) {
      const t = i * 0.55
      ruido(m, { t, d: 0.08, vol: 0.6, golpe: true, a: 0.003, filtros: [['lowpass', 400]] })
      tono(m, { f: [[0, i % 2 ? 120 : 135], [0.06, 70]], t, d: 0.08, vol: 0.4, golpe: true, a: 0.003 })
      ruido(m, { t: t + 0.09, d: 0.04, vol: 0.2, golpe: true, a: 0.003, filtros: [['bandpass', 1200, 1]] })
    }
  },

  // Ronquido: se coge aire a trompicones y se suelta con un silbidito.
  ronquido(m) {
    ruido(m, { d: 1, vol: 0.6, a: 0.3, r: 0.2, trem: [28, 0.95, 'sawtooth'], filtros: [['bandpass', 300, 1.5]] })
    tono(m, { tipo: 'sawtooth', f: 70, d: 1, vol: 0.3, a: 0.3, r: 0.2, trem: [28, 0.95, 'sawtooth'], filtros: [['lowpass', 400]] })
    ruido(m, { t: 1.2, d: 0.95, vol: 0.3, a: 0.2, r: 0.5, filtros: [['bandpass', [[0, 1800], [0.9, 900]], 4]] })
    tono(m, { f: [[0, 1500], [0.9, 900]], t: 1.2, d: 0.95, vol: 0.02, a: 0.2, r: 0.5 })
  },

  // Silbido con la boca: "fiu-fiuuu".
  silbido(m) {
    tono(m, { f: [[0, 900], [0.35, 2200]], d: 0.4, vol: 0.2, a: 0.04, r: 0.06 })
    tono(m, { f: [[0, 1100], [0.25, 2400], [0.8, 800]], t: 0.55, d: 0.85, vol: 0.2, a: 0.04, r: 0.2 })
    ruido(m, { d: 1.4, vol: 0.02, filtros: [['bandpass', 2000, 1]] })
  },

  // ----- Fantasía y videojuegos -----

  // Fantasma: "uuuUUUuuu" que sube y baja temblando.
  fantasma(m) {
    const lamento = [[0, 300], [0.8, 620], [1.6, 380], [2.2, 560], [2.8, 250]]
    tono(m, { f: lamento, d: 2.8, vol: 0.3, a: 0.4, r: 0.6, vib: [6, 18] })
    tono(m, { tipo: 'triangle', f: lamento.map(([t, f]) => [t, f * 1.5]), d: 2.8, vol: 0.08, a: 0.4, r: 0.6, vib: [6, 25] })
  },

  // Platillo volante: nota que sube poco a poco bailando muy rápido.
  ovni(m) {
    tono(m, { f: [[0, 400], [2.6, 900]], d: 2.6, vol: 0.25, a: 0.2, r: 0.4, vib: [8, 200] })
    tono(m, { f: [[0, 800], [2.6, 1800]], d: 2.6, vol: 0.06, a: 0.2, r: 0.4, vib: [8, 400] })
  },

  // Robot: pitidos cuadrados sin orden, como si hablara.
  robot(m) {
    const frase = [330, 880, 220, 660, 0, 990, 330, 495, 1200, 0, 440, 880, 220, 1100, 0, 660, 330, 990]
    for (const [i, f] of frase.entries()) {
      if (f) tono(m, { tipo: 'square', f, t: i * 0.13, d: 0.1, vol: 0.12, filtros: [['lowpass', 3000]] })
    }
  },

  // Moneda de videojuego: nota corta y otra más aguda que se queda sonando.
  moneda(m) {
    for (const t of [0, 1]) {
      tono(m, { tipo: 'square', f: 988, t, d: 0.08, vol: 0.12 })
      tono(m, { tipo: 'square', f: 1319, t: t + 0.08, d: 0.6, vol: 0.12, golpe: true })
    }
  },

  // Salto de videojuego: pitido que sube de golpe.
  salto(m) {
    for (const [t, f] of [[0, 300], [0.7, 300], [1.4, 380]]) {
      tono(m, { tipo: 'square', f: [[0, f], [0.25, f * 3]], t, d: 0.28, vol: 0.12, r: 0.08 })
    }
  },

  // Muelle: "boing" que tiembla mientras se apaga.
  muelle(m) {
    for (const [t, f] of [[0, 200], [1.2, 260]]) {
      tono(m, { tipo: 'triangle', f: [[0, f], [0.9, f * 1.5]], t, d: 1, vol: 0.4, golpe: true, vib: [11, f * 0.4] })
    }
  },

  // Pelota: botes cada vez más seguidos y más flojos.
  rebote(m) {
    for (const [i, t] of [0, 0.55, 1, 1.36, 1.64, 1.86, 2.02, 2.14, 2.23, 2.3].entries()) {
      const vol = 0.6 * 0.85 ** i
      tono(m, { f: [[0, 180], [0.07, 80]], t, d: 0.12, vol, golpe: true, a: 0.003 })
      ruido(m, { t, d: 0.03, vol: vol * 0.3, golpe: true, a: 0.002, filtros: [['bandpass', 600, 1]] })
    }
  },

  // Submarino: "ping" de sonar con su eco.
  sonar(m) {
    for (const t of [0, 1.5]) {
      tono(m, { f: 1150, t, d: 1.1, vol: 0.25, golpe: true })
      tono(m, { f: 1150, t: t + 0.35, d: 0.8, vol: 0.07, golpe: true })
    }
  },

  // Mensaje de pitidos: tres cortos, tres largos y tres cortos (S.O.S.).
  sos(m) {
    let t = 0
    for (const letra of ['...', '---', '...']) {
      for (const signo of letra) {
        const d = signo === '.' ? 0.09 : 0.27
        tono(m, { f: 780, t, d, vol: 0.2 })
        t += d + 0.09
      }
      t += 0.12
    }
  },

  // Notas que suben: la escala de do a do.
  escalera(m) {
    for (const [i, n] of [60, 62, 64, 65, 67, 69, 71, 72].entries()) {
      tono(m, { tipo: 'triangle', f: nota(n), t: i * 0.28, d: 0.26, vol: 0.3, r: 0.1 })
    }
  },

  // Notas que bajan: la misma escala al revés.
  bajada(m) {
    for (const [i, n] of [72, 71, 69, 67, 65, 64, 62, 60].entries()) {
      tono(m, { tipo: 'triangle', f: nota(n), t: i * 0.28, d: 0.26, vol: 0.3, r: 0.1 })
    }
  },

  // Rayo láser: "piu, piu, piu", un pitido que cae en picado.
  laser(m) {
    for (const t of [0, 0.35, 0.7, 1.4, 1.75]) {
      tono(m, { tipo: 'sawtooth', f: [[0, 2400], [0.22, 250]], t, d: 0.24, vol: 0.15, r: 0.05, filtros: [['lowpass', 5000]] })
    }
  },

  // Algo que cae en los dibujos animados: silbido que baja y "pom" al llegar al suelo.
  caida(m) {
    tono(m, { f: [[0, 1800], [1.6, 250]], d: 1.6, vol: 0.2, a: 0.05, r: 0.05, vib: [7, 20] })
    bombo(m, 1.7, 0.7)
    ruido(m, { t: 1.7, d: 0.3, vol: 0.4, golpe: true, a: 0.003, filtros: [['lowpass', 800]] })
  },

  // Explosión: estallido que se va haciendo grave y lejano.
  explosion(m) {
    ruido(m, { d: 0.6, vol: 0.4, golpe: true, a: 0.005, filtros: [['lowpass', [[0, 4000], [0.4, 600]]]] })
    ruido(m, { d: 2.4, vol: 0.8, a: 0.01, r: 2.1, filtros: [['lowpass', [[0, 2000], [0.5, 400], [2.2, 120]]]] })
    tono(m, { f: [[0, 120], [0.8, 30]], d: 1.2, vol: 0.3, golpe: true, a: 0.005 })
  },

  // Fuegos artificiales: silbido que sube, estallido y chispas.
  fuegos(m) {
    const azar = sembrar(5)
    tono(m, { f: [[0, 700], [0.9, 2600]], d: 0.9, vol: 0.1, a: 0.05, r: 0.05, vib: [18, 60] })
    ruido(m, { d: 0.9, vol: 0.05, a: 0.3, r: 0.05, filtros: [['bandpass', [[0, 1500], [0.9, 4000]], 3]] })
    ruido(m, { t: 1, d: 0.7, vol: 0.7, golpe: true, a: 0.003, filtros: [['lowpass', [[0, 5000], [0.3, 800]]]] })
    bombo(m, 1, 0.7)
    for (let i = 0; i < 35; i++) {
      const t = 1.2 + azar() * 1.5
      ruido(m, { t, d: 0.02, vol: 0.5 * (2.8 - t), golpe: true, a: 0.001, filtros: [['highpass', 3500]] })
    }
  },
}

// Volumen de cada receta para que todas suenen parecido de fuertes (medido con OfflineAudioContext).
// Los muy agudos van más flojos porque molestan antes; los graves, algo más fuertes porque se oyen menos.
const niveles = {
  gato: 0.47, perro: 0.89, vaca: 1.17, oveja: 1.54, gallo: 1.18, pato: 1.24,
  rana: 1.73, cuco: 0.54, buho: 0.36, pajaro: 0.55, grillo: 0.7, mosquito: 0.28,
  lobo: 0.78, caballo: 0.52, burro: 0.94, despertador: 0.76, timbre: 0.61, telefono: 0.51,
  reloj: 1.51, campana: 0.37, gotas: 0.74, puerta: 1.33, llamar: 0.55, cremallera: 1.13,
  palomitas: 0.95, burbuja: 0.46, serrucho: 1.68, movil: 0.32, sirena: 0.58, tren: 0.77,
  claxon: 0.52, moto: 0.53, helicoptero: 0.75, barco: 0.3, bici: 0.58, carreras: 0.55,
  tambor: 0.39, piano: 0.32, guitarra: 0.45, flauta: 0.44, trompeta: 0.52, violin: 0.61,
  xilofono: 0.7, bateria: 0.27, silbato: 0.4, castanuelas: 0.53, lluvia: 0.37, trueno: 0.48,
  viento: 1.72, olas: 0.81, latido: 0.42, pasos: 0.7, ronquido: 0.78, silbido: 0.35,
  fantasma: 0.37, ovni: 0.42, robot: 0.54, moneda: 0.84, salto: 0.49, muelle: 0.71,
  rebote: 0.47, sonar: 0.67, sos: 0.36, escalera: 0.5, bajada: 0.5, laser: 0.63,
  caida: 0.39, explosion: 0.25, fuegos: 0.25,
}

// Cocina una receta en la salida de audio de la tele. Devuelve la función que la corta.
export function tocar(id, salida) {
  if (!salida || !Object.hasOwn(recetas, id)) return null
  const audio = salida.context
  const bus = audio.createGain()
  const limitador = audio.createDynamicsCompressor()
  // Limitador: solo actúa si un pico se escapa; el volumen normal lo fija "niveles".
  limitador.threshold.value = -10
  limitador.knee.value = 0
  limitador.ratio.value = 20
  limitador.attack.value = 0.002
  limitador.release.value = 0.2
  bus.gain.value = niveles[id] ?? 1
  // El compresor del navegador sube el volumen por su cuenta (casi el doble): se compensa aquí.
  const final = audio.createGain()
  final.gain.value = 0.55
  bus.connect(limitador).connect(final).connect(salida)
  recetas[id]({ audio, bus, t0: audio.currentTime + 0.05 })
  return () => final.disconnect()
}

// Las grabaciones ya vienen recortadas y con el mismo volumen; aquí solo se igualan a las recetas.
const VOLUMEN_GRABACION = 0.8
const grabaciones = new Map()

function cargarGrabacion(audio, archivo) {
  if (!grabaciones.has(archivo)) {
    const carga = fetch('/apps/buzzi/data/que-suena/audios/' + encodeURIComponent(archivo))
      .then(respuesta => respuesta.ok ? respuesta.arrayBuffer() : Promise.reject(new Error('Sin grabación')))
      .then(datos => audio.decodeAudioData(datos))
    carga.catch(() => grabaciones.delete(archivo))
    grabaciones.set(archivo, carga)
  }
  return grabaciones.get(archivo)
}

// Toca la grabación y devuelve la función que la corta. Si no se puede, suena la receta de siempre.
export function tocarGrabacion(archivo, id, salida) {
  if (!salida) return null
  let cortar
  let cortado = false
  cargarGrabacion(salida.context, archivo).then(bufer => {
    if (cortado) return
    const fuente = salida.context.createBufferSource()
    const volumen = salida.context.createGain()
    volumen.gain.value = VOLUMEN_GRABACION
    fuente.buffer = bufer
    fuente.connect(volumen).connect(salida)
    fuente.start()
    cortar = () => volumen.disconnect()
  }).catch(() => {
    if (!cortado) cortar = tocar(id, salida)
  })
  return () => {
    cortado = true
    cortar?.()
  }
}

function nodo(tipo, clase, texto) {
  const elemento = document.createElement(tipo)
  elemento.className = clase
  if (texto) elemento.textContent = texto
  return elemento
}

export function montar(contenedor, api) {
  const escena = nodo('section', 'oido-escena')
  const estudio = nodo('div', 'oido-estudio')
  const ronda = nodo('div', 'oido-ronda')
  const disco = nodo('div', 'oido-disco', '♫')
  const opciones = nodo('div', 'oido-opciones')
  const pista = nodo('p', 'oido-pista')
  // Autor y licencia, en pequeño. Nunca el título del archivo: sería la respuesta.
  const credito = nodo('small', 'oido-credito')
  estudio.append(ronda, disco)
  escena.append(estudio, opciones, pista, credito)
  contenedor.replaceChildren(escena)
  let ultimo
  let detener
  return {
    actualizar(estado) {
      const { ronda: numero, repeticion, respuesta } = estado
      const clave = [numero, repeticion, respuesta].join(':')
      if (ultimo === clave) return
      ultimo = clave
      detener?.()
      detener = respuesta ? null : estado.audio ? tocarGrabacion(estado.audio, estado.sonido, api.salidaAudio())
        : tocar(estado.sonido, api.salidaAudio())
      credito.textContent = estado.audio && estado.credito ? 'Sonido: ' + estado.credito : ''
      ronda.textContent = 'SONIDO ' + numero + ' / ' + estado.total
      disco.textContent = respuesta ? '✓' : '♫'
      escena.dataset.sonando = String(Boolean(detener))
      opciones.replaceChildren(...estado.opciones.map((texto, i) => {
        const opcion = nodo('div', 'oido-color', texto)
        opcion.dataset.color = i
        // La misma forma que el botón del mando (estilo.css).
        opcion.dataset.forma = i
        opcion.classList.toggle('acierto', texto === respuesta)
        return opcion
      }))
      if (respuesta) pista.textContent = '¡Era ' + respuesta + '!'
      else if (!detener) pista.textContent = 'Sin sonido · ' + estado.pista
      else pista.textContent = repeticion ? 'Pista · ' + estado.pista : 'Escucha y elige un color'
    },
    desmontar() {
      detener?.()
      contenedor.replaceChildren()
    },
  }
}

export function demo(contenedor, api) {
  contenedor.classList.add('oido-demo')
  const vista = montar(contenedor, api)
  vista.actualizar({ ronda: 1, total: 1, repeticion: 0, sonido: 'despertador', pista: '¡Hora de levantarse!',
    opciones: ['Despertador', 'Tambor', 'Gato', 'Lluvia'] })
  return vista
}
