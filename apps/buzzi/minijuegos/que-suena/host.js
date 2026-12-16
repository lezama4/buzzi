// Cada motivo combina notas, barridos de frecuencia y ritmo. No se descargan muestras.
const motivos = {
  despertador: ['square', 0.18, 0.1, 960, 960, 960, 0, 960, 960, 960],
  timbre: ['sine', 0.48, 0.95, 784, 622],
  sirena: ['triangle', 0.46, 0.47, [470, 960], [960, 470], [470, 960], [960, 470]],
  reloj: ['square', 0.5, 0.054, 940, 720, 940, 720],
  tren: ['triangle', 0.62, 0.56, [392, 377], [392, 377]],
  pajaro: ['sine', 0.17, 0.16, [1300, 2400], [2050, 1570], 0, [1800, 2600], [2050, 1570]],
  telefono: ['square', 0.085, 0.079, 680, 850, 680, 850, 680, 850, 0, 0, 0, 0, 680, 850, 680, 850, 680, 850],
  campana: ['sine', 0.73, 1.8, 390, 390],
  mosquito: ['sawtooth', 0.36, 0.38, [680, 865], [865, 730], [730, 780], [780, 620]],
  motor: ['sawtooth', 0.82, 0.84, [65, 165], [110, 228], [165, 88]],
  fantasma: ['sine', 0.8, 0.86, [260, 570], [570, 210]],
  tambor: ['triangle', 0.17, 0.16, [200, 74], 0, [200, 74], [170, 80], 0, [180, 78]],
  burbuja: ['sine', 0.14, 0.12, [210, 680], [260, 800], 0, [340, 900], [215, 690], [280, 770]],
  cohete: ['sawtooth', 0.9, 0.96, [55, 245], [245, 1800]],
  buho: ['sine', 0.55, 0.45, [400, 355], [366, 305]],
  gato: ['triangle', 0.32, 0.38, [480, 856], [856, 685], [685, 385]],
  muelle: ['triangle', 0.12, 0.14, [215, 660], [660, 300], [300, 555], [555, 355], [355, 485]],
  silbato: ['sine', 0.25, 0.18, 2220, 2220, 0, 2220],
  latido: ['sine', 0.22, 0.18, [105, 61], [120, 72], 0, 0, [105, 61], [120, 72]],
  gotas: ['sine', 0.65, 0.14, [780, 420], [965, 525], [830, 460]],
  gallo: ['sawtooth', 0.24, 0.26, [490, 690], 600, 805, [760, 690], [690, 590]],
  claxon: ['square', 0.38, 0.29, 345, 345],
  robot: ['square', 0.15, 0.11, 330, 880, 220, 660, 0, 990, 330, 495],
  escalera: ['triangle', 0.21, 0.24, 262, 294, 330, 349, 392, 440, 494, 523],
  bajada: ['triangle', 0.21, 0.24, 523, 494, 440, 392, 349, 330, 294, 262],
  sonar: ['sine', 0.48, 0.85, 1100, 0, 1100],
  pasos: ['triangle', 0.45, 0.15, [156, 80], [133, 72], [156, 80], [133, 72]],
  moneda: ['sine', 0.13, 0.37, 1318, 1760, 0, 1976],
  rebote: ['sine', 0.125, 0.12, [210, 87], 0, 0, 0, 0, [210, 97], 0, 0, [220, 95], 0, [230, 105], [245, 125]],
  ovni: ['sine', 0.2, 0.23, [420, 1150], [1150, 420], [420, 1150], [1150, 420], [420, 1150], [1150, 420]],
  sos: ['sine', 0.115, 0.085, 780, 780, 780, 0, 780, 0, 780, 0, 780, 0, 780, 780, 780],
}

export function tocar(id, salida) {
  if (!salida || !Object.hasOwn(motivos, id)) return null
  const audio = salida.context
  const [tipo, paso, duracion, ...notas] = motivos[id]
  const grupo = audio.createGain()
  grupo.connect(salida)
  const inicio = audio.currentTime + 0.03
  notas.forEach((nota, i) => {
    if (!nota) return
    const [desde, hasta] = Array.isArray(nota) ? nota : [nota, nota]
    const t = inicio + i * paso
    const onda = audio.createOscillator()
    const volumen = audio.createGain()
    onda.type = tipo
    onda.frequency.setValueAtTime(desde, t)
    onda.frequency.exponentialRampToValueAtTime(hasta, t + duracion)
    const pico = tipo === 'sine' ? 0.16 : 0.075
    volumen.gain.setValueAtTime(0.001, t)
    volumen.gain.exponentialRampToValueAtTime(pico, t + 0.012)
    volumen.gain.setValueAtTime(pico, t + duracion * 0.5)
    volumen.gain.exponentialRampToValueAtTime(0.001, t + duracion)
    onda.connect(volumen).connect(grupo)
    onda.start(t)
    onda.stop(t + duracion)
    onda.onended = () => {
      onda.disconnect()
      volumen.disconnect()
    }
  })
  return () => grupo.disconnect()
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
  estudio.append(ronda, disco)
  escena.append(estudio, opciones, pista)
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
      detener = respuesta ? null : tocar(estado.sonido, api.salidaAudio())
      ronda.textContent = 'SONIDO ' + numero + ' / ' + estado.total
      disco.textContent = respuesta ? '✓' : '♫'
      escena.dataset.sonando = String(Boolean(detener))
      opciones.replaceChildren(...estado.opciones.map((texto, i) => {
        const opcion = nodo('div', 'oido-color', texto)
        opcion.dataset.color = i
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
