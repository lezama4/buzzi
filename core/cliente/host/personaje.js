// El presentador, vivo: mueve la boca al hablar, gesticula y cambia de cara.
// Es el mismo micrófono de comun/presentador.svg, dibujado por piezas para poder moverlas por separado.
const PIEZAS = `<svg viewBox="0 0 240 270" aria-hidden="true">
  <defs>
    <linearGradient id="presentador-metal" x2="0.9" y2="1"><stop stop-color="#f8f6ff"/><stop offset=".48" stop-color="#a7b9f4"/><stop offset="1" stop-color="#6975c1"/></linearGradient>
    <linearGradient id="presentador-oro" x2="1" y2="1"><stop stop-color="#fff3ac"/><stop offset="1" stop-color="#ff9c42"/></linearGradient>
    <pattern id="presentador-rejilla" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="1.8" fill="#303963" opacity=".48"/></pattern>
  </defs>
  <ellipse cx="124" cy="252" rx="91" ry="12" fill="#070b26" opacity=".5"/>
  <g stroke="#191332" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
    <g class="pr-brazo pr-izquierdo">
      <path d="M75 132q-25 34-48 21" fill="none" stroke="#a3a6e6" stroke-width="10"/>
      <path d="M18 146q-9-9-5-16 7-5 13 6 6-14 14-9 5 5-1 13 15-1 13 7-2 10-17 11-11 0-17-12z" fill="#fff1d2"/>
    </g>
    <g class="pr-brazo pr-derecho">
      <path d="M163 139q27 21 51-4" fill="none" stroke="#a3a6e6" stroke-width="10"/>
      <path d="M203 128q-6-10 2-14 7-2 10 8 6-14 14-8 7 11-3 20-10 12-23 5z" fill="#fff1d2"/>
    </g>
    <path d="M84 136h74l-10 59q-4 18-21 20v16h29q15 0 15 13H71q0-13 15-13h26v-16q-16-2-20-20z" fill="url(#presentador-metal)"/>
    <g class="pr-cabeza">
      <path d="M79 80v38q0 26 23 32m61-69v38q0 25-23 31" fill="none" stroke="#ffe68a" stroke-width="8"/>
      <rect x="69" y="12" width="104" height="131" rx="50" fill="url(#presentador-metal)"/>
      <rect x="77" y="20" width="88" height="112" rx="42" fill="url(#presentador-rejilla)" stroke="none"/>
      <g class="pr-ojos">
        <ellipse cx="98" cy="82" rx="13" ry="14" fill="#fff" stroke-width="4"/><ellipse cx="144" cy="82" rx="13" ry="14" fill="#fff" stroke-width="4"/>
        <g class="pr-pupilas" fill="#191332" stroke="none"><circle cx="98" cy="83" r="6"/><circle cx="144" cy="83" r="6"/></g>
      </g>
      <g class="pr-gafas">
        <path d="M72 71q23-7 44 1h10q23-8 44-1l-5 12q-4 20-38 15l-6-16-6 16q-34 5-38-15z" fill="#231c44"/>
        <path d="M83 76l13-3m41 4 14-4" stroke="#fffffb" stroke-width="3"/>
      </g>
      <g class="pr-bocas" fill="#ff638d">
        <path data-boca="normal" d="M105 109q16 4 31-4-1 17-17 17-10 0-14-13z"/>
        <path data-boca="contento" d="M98 107q23 7 46-1-2 25-23 25-19 0-23-24z"/>
        <path data-boca="guasa" d="M108 116q14 5 32-9-2 14-16 16-11 1-16-7z"/>
        <ellipse data-boca="sorpresa" cx="121" cy="119" rx="11" ry="13"/>
        <path data-boca="pena" d="M105 123q16-14 32 0" fill="none"/>
        <path data-boca="cerrada" d="M108 115q13 5 26-1" fill="none"/>
        <ellipse data-boca="media" cx="121" cy="115" rx="12" ry="6"/>
        <path data-boca="abierta" d="M104 107q17 3 34-1 1 21-17 22-15 0-17-21z"/>
        <ellipse data-boca="redonda" cx="121" cy="116" rx="8" ry="9"/>
      </g>
    </g>
    <path d="M113 159l-30-14v34l31-13m14-7 30-14v34l-31-13" fill="#ec437a"/>
    <rect x="112" y="151" width="17" height="19" rx="5" fill="#ff83a5"/>
    <path d="M68 29l-10-12m120 28 15-7" stroke="#ffdb6b" stroke-width="5"/>
    <path d="M30 50l5 8 9 2-9 4-5 9-4-9-9-4 9-2zm184-14 4 8 9 4-9 3-4 9-4-9-8-3 8-4z" fill="url(#presentador-oro)" stroke="none"/>
  </g>
</svg>`

export const CARAS = ['normal', 'contento', 'guasa', 'sorpresa', 'pena']
// No sigue las sílabas de verdad (la voz del ordenador no las da): va cambiando lo bastante para que parezca.
const HABLA = ['media', 'abierta', 'cerrada', 'redonda', 'media', 'abierta', 'media', 'cerrada', 'abierta', 'redonda', 'cerrada', 'media']
const GESTOS = ['gafas', 'mirar', 'saludar']
const CADA_MS = 110
const MS_POR_LETRA = 62 // lo que tarda en «decir» un globo que no suena
const GESTO_CADA_MS = 9000
const GESTO_MS = 1300

// La boca que toca: hablando va cambiando; callado, la de su cara.
export function bocaEn(cara, habla, paso) {
  return habla ? HABLA[paso % HABLA.length] : cara
}

export function crearPersonaje(nodo, { sonando = () => false, ahora = () => performance.now() } = {}) {
  nodo.innerHTML = PIEZAS
  let cara = 'normal'
  let caraHasta = Infinity
  let hablaHasta = 0
  let paso = 0
  let proximoGesto = ahora() + GESTO_CADA_MS
  let gesto = 0

  function pintar(clave, valor) {
    if (nodo.dataset[clave] !== valor) nodo.dataset[clave] = valor
  }

  function latir() {
    const t = ahora()
    if (t >= caraHasta) {
      cara = 'normal'
      caraHasta = Infinity
    }
    const habla = sonando() || t < hablaHasta
    if (habla) paso++
    pintar('cara', cara)
    pintar('boca', bocaEn(cara, habla, paso))
    pintar('habla', String(habla))
    // Callado un rato, hace algún gesto para que no parezca una foto.
    if (habla || cara !== 'normal') proximoGesto = Math.max(proximoGesto, t + GESTO_MS)
    if (t >= proximoGesto + GESTO_MS) {
      delete nodo.dataset.gesto
      proximoGesto = t + GESTO_CADA_MS
    } else if (t >= proximoGesto && !nodo.dataset.gesto) nodo.dataset.gesto = GESTOS[gesto++ % GESTOS.length]
    else if (t < proximoGesto) delete nodo.dataset.gesto
  }

  latir()
  setInterval(latir, CADA_MS)
  return {
    poner(nueva, ms = Infinity) {
      cara = CARAS.includes(nueva) ? nueva : 'normal'
      caraHasta = ahora() + ms
      latir()
    },
    // Un texto que solo se lee también se «dice»; si además suena la voz, manda la voz.
    decir(texto) { hablaHasta = ahora() + texto.length * MS_POR_LETRA },
    callar() { hablaHasta = 0 },
  }
}
