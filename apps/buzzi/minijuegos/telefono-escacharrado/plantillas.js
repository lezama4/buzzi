import { pathToFileURL } from 'node:url'

const sujetos = [
  ['castor', 'Un castor'],
  ['bruja', 'Una bruja'],
  ['mono', 'Un mono'],
]
const acciones = [
  ['desfile', 'desfila con cucharas'],
  ['nave', 'construye una nave'],
  ['campeonato', 'salta a la comba'],
]
const lugares = [
  ['colina', 'en una colina'],
  ['puente', 'bajo un puente'],
  ['castillo', 'en un castillo'],
]
const giros = [
  ['pato', 'con un pato'],
  ['globos', 'con globos'],
  ['estrellas', 'bajo estrellas'],
]

export const MAX_PLANTILLA = 60

export function generarPlantillas() {
  const combinaciones = []
  for (const [sujeto, nombre] of sujetos) {
    for (const [accion, verbo] of acciones) {
      for (const [lugar, sitio] of lugares) {
        for (const [giro, sorpresa] of giros) {
          // Los ids no dependen de la posición, así se puede ampliar el banco sin reiniciar el historial.
          const id = 'tpl-' + [sujeto, accion, lugar, giro].join('-')
          const texto = [nombre, verbo, sitio, sorpresa].join(' ')
          if (texto.length > MAX_PLANTILLA) throw new Error('Plantilla demasiado larga: ' + id)
          combinaciones.push({ id, texto })
        }
      }
    }
  }
  return combinaciones
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // node apps/buzzi/minijuegos/telefono-escacharrado/plantillas.js > apps/buzzi/data/telefono-escacharrado/plantillas.json
  console.log(JSON.stringify(generarPlantillas(), null, 2))
}
