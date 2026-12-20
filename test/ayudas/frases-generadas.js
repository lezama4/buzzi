import { readFileSync } from 'node:fs'

const piezas = JSON.parse(readFileSync(new URL('../../core/presentador/piezas.json', import.meta.url), 'utf8'))

function escapar(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Cada plantilla se convierte en un patrón: los marcadores aceptan cualquier valor.
function patron(plantilla) {
  return new RegExp(plantilla.split(/\{[a-z]+\}/).map(escapar).join('.+'))
}

// Devuelve la plantilla del generador local con la que se compuso el texto, si es de ese tipo.
export function nucleoGenerado(tipo, texto) {
  return (piezas.nucleos[tipo] ?? []).find(nucleo => patron(nucleo.texto).test(texto))?.texto
}
