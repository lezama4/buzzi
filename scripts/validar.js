// Valida los JSON de data/ y los meta.json de games/. Uso: npm run validar
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
const text = x => typeof x === 'string' && !!x.trim()
const norm = x => x.trim().toLowerCase()
const obj = x => x && typeof x === 'object' && !Array.isArray(x)
export function validarMeta(m, carpeta) {
  if (!obj(m)) return ['debe ser un objeto']
  const e = []
  if (!text(m.id) || !/^[a-z0-9-]+$/.test(m.id) || m.id !== carpeta) e.push('id no coincide con la carpeta o es inválido')
  for (const k of ['nombre','icono','frase_mando','explicacion_corta','consejo_nino']) if (!text(m[k])) e.push(`${k} debe ser un texto no vacío`)
  if (!['reflejos','ver-oir','risas','familia','dibujo','equipos','eliminacion'].includes(m.tipo)) e.push('tipo no válido')
  if (!Number.isInteger(m.jugadores_min) || !Number.isInteger(m.jugadores_max) || m.jugadores_min < 1 || m.jugadores_max > 8 || m.jugadores_min > m.jugadores_max) e.push('límites de jugadores inválidos')
  if (!Number.isInteger(m.duracion_aprox) || m.duracion_aprox <= 0) e.push('duracion_aprox inválida')
  for (const k of ['admite_equipos','admite_eliminacion']) if (typeof m[k] !== 'boolean') e.push(`${k} debe ser booleano`)
  if (!Array.isArray(m.explicacion) || ![2,3].includes(m.explicacion.length) || !m.explicacion.every(text)) e.push('explicacion debe contener 2 o 3 textos no vacíos')
  if (!obj(m.demo) || typeof m.demo.segundos !== 'number' || !Number.isFinite(m.demo.segundos) || m.demo.segundos < 5 || m.demo.segundos > 10) e.push('demo.segundos debe estar entre 5 y 10')
  return e
}
function lista(a, clave, comprobar) {
  if (!Array.isArray(a) || !a.length) return ['debe ser un array no vacío']
  const errores = [], vistos = new Set()
  a.forEach((v,i) => { const error = m => errores.push(`[${i}]: ${m}`); if (!obj(v)) return error('debe ser un objeto'); if (!text(v[clave])) error(`${clave} debe ser un texto no vacío`); else if (vistos.has(norm(v[clave]))) error(`${clave} duplicado`); else vistos.add(norm(v[clave])); comprobar(v,error) })
  return errores
}
const campo = (v,k,e) => { if (!text(v[k])) e(`${k} debe ser un texto no vacío`) }
const nivel = (v,e) => { if (!['facil','normal'].includes(v.nivel)) e('nivel inválido') }
function textos(a,n,k,e) { if (!Array.isArray(a) || a.length !== n || !a.every(text)) { e(`${k} debe tener ${n} textos no vacíos`); return false } if (new Set(a.map(norm)).size !== n) e(`${k} debe tener textos distintos`); return true }
export function validarQueEsEsto(a) { return lista(a,'id',(v,e) => { nivel(v,e); campo(v,'respuesta',e); if (textos(v.opciones,4,'opciones',e) && text(v.respuesta) && !v.opciones.some(x => norm(x) === norm(v.respuesta))) e(`las opciones no incluyen la respuesta "${v.respuesta}"`); if (('emoji' in v) === ('svg' in v)) e('debe incluir exactamente uno de emoji o svg'); else campo(v,'emoji' in v ? 'emoji' : 'svg',e) }) }
export function validarQuienEsMasProbable(a) { return lista(a,'texto',()=>{}) }
export function validarTelefono(a) { return lista(a,'texto',()=>{}) }
export function validarMentiroso(a) { return lista(a,'pregunta',(v,e) => { campo(v,'respuesta',e); if (textos(v.sugerencias_nino,3,'sugerencias_nino',e) && text(v.respuesta) && v.sugerencias_nino.some(x => norm(x) === norm(v.respuesta))) e('las sugerencias deben ser distintas de la respuesta'); if ('fuente' in v && !text(v.fuente)) e('fuente debe ser un texto no vacío') }) }
export function validarPictionary(a) { return lista(a,'palabra',nivel) }
export const VALIDADORES = { 'que-es-esto/elementos.json': validarQueEsEsto, 'quien-es-mas-probable/frases.json': validarQuienEsMasProbable, 'el-mentiroso/preguntas.json': validarMentiroso, 'telefono-escacharrado/frases.json': validarTelefono, 'pictionary-equipos/palabras.json': validarPictionary }
export function validarTodo(raiz = process.cwd()) {
  const errores = [], avisos = [], correctos = []; let revisados = 0
  function revisar(ruta, validar) {
    revisados++; let datos
    try { datos = JSON.parse(readFileSync(join(raiz,ruta),'utf8')) } catch (e) { errores.push(`${ruta}: ${e.message}`); return }
    const antes = errores.length
    if (!validar) avisos.push(`${ruta}: sin validador`)
    else for (const e of validar(datos)) errores.push(`${ruta}${e.startsWith('[') ? ' ' : ': '}${e}`)
    if (ruta === 'data/que-es-esto/elementos.json' && Array.isArray(datos)) datos.forEach((v,i) => { if (obj(v) && text(v.svg)) { const base = resolve(raiz,'data/que-es-esto/svg'), destino = resolve(base,v.svg); if (!destino.startsWith(base + sep) || !existsSync(destino)) errores.push(`${ruta} [${i}]: no existe el svg "${v.svg}"`) } })
    if (Array.isArray(datos) && ['data/que-es-esto/elementos.json','data/pictionary-equipos/palabras.json'].includes(ruta)) { const minimo = ruta.includes('pictionary') ? 30 : 10; for (const n of ['facil','normal']) { const cantidad = datos.filter(x => x?.nivel === n).length; if (cantidad < minimo) avisos.push(`${ruta}: solo hay ${cantidad} elementos de nivel ${n} (se esperan ${minimo})`) } }
    if (errores.length === antes) correctos.push(ruta)
  }
  function recorrer(dir, relativa = '') { if (!existsSync(dir)) return; for (const e of readdirSync(dir,{withFileTypes:true})) { const ruta = relativa ? `${relativa}/${e.name}` : e.name; if (e.isDirectory()) recorrer(join(dir,e.name),ruta); else if (e.isFile() && e.name.endsWith('.json')) revisar(`data/${ruta}`,VALIDADORES[ruta]) } }
  recorrer(join(raiz,'data'))
  const juegos = join(raiz,'games'); if (existsSync(juegos)) for (const e of readdirSync(juegos,{withFileTypes:true})) if (e.isDirectory()) revisar(`games/${e.name}/meta.json`, m => validarMeta(m,e.name))
  return { errores, revisados, avisos, correctos }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) { const r = validarTodo(); for (const x of r.correctos) console.log(`✔ ${x}`); for (const x of r.errores) console.log(`✖ ${x}`); for (const x of r.avisos) console.log(`⚠ ${x}`); console.log(`Revisados ${r.revisados} archivos: ${r.errores.length} error(es), ${r.avisos.length} aviso(s).`); if (r.errores.length) process.exitCode = 1 }
