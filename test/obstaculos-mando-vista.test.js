import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import * as THREE from '../core/cliente/vendor/three/three.module.js'
import Obstaculos from '../apps/obstaculos/server.js'
import { montar } from '../apps/obstaculos/player.js'
import { ACCION, FASE, INPUT, MANDO } from '../core/compartido/eventos.js'
import { adaptarMando } from '../core/entrada/mandos.js'
import { crearCtxFalso } from './ayudas/ctx-falso.js'
import { Salas } from '../core/servidor/salas.js'
import { Sesion } from '../core/servidor/sesion.js'

class Elemento {
  constructor(tipo) {
    this.tipo = tipo
    this.children = []
    this.dataset = {}
    this.atributos = {}
    this.eventos = {}
    this.style = { setProperty(clave, valor) { this[clave] = valor } }
    this.classList = { add() {} }
    this.hidden = false
    this.disabled = false
    this.textContent = ''
  }
  append(...elementos) { this.children.push(...elementos) }
  replaceChildren(...elementos) { this.children = [...elementos] }
  setAttribute(nombre, valor) { this.atributos[nombre] = String(valor) }
  addEventListener(nombre, accion) { this.eventos[nombre] = accion }
}

const perfiles = Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, nombre: `Perfil ${i}`,
  color: ['#ff485a', '#329fff', '#35dc85', '#ffc742', '#b25de6'][i],
  conectado: true, cpu: false, control: i === 2 ? 'sencillo' : i === 4 ? 'movimiento' : 'normal' }))
function crearJuego(jugadores) {
  const { ctx } = crearCtxFalso({ jugadores, aleatorio: () => .5 })
  const juego = new Obstaculos(ctx)
  juego.init()
  return juego
}

async function creadorTele() {
  const three = new URL('../core/cliente/vendor/three/three.module.js', import.meta.url).href
  const comun = `import * as THREE from '${three}'; export { THREE };
    export function crearEscena(){} export function crearPistaCarriles(){} export function quitarGrupo(){}
    export function caja3d(e,x,y,z,c){return new THREE.Mesh(new THREE.BoxGeometry(x,y,z),e.material(c))}
    export function colocar(o,x=0,y=0,z=0,p){o.position.set(x,y,z);p?.add(o);return o}
    export function carrilX(){} export function seguirGrupo(){} export class Interpolador{} export function liberarArbol(){}`
  const ruta = 'data:text/javascript;base64,' + Buffer.from(comun).toString('base64')
  const fuente = (await readFile(new URL('../apps/obstaculos/escena3d.js', import.meta.url), 'utf8'))
    .replace("'/core/cliente/comun/carreras3d.js'", `'${ruta}'`) + '\nexport { crearMuneco };'
  return (await import('data:text/javascript;base64,' + Buffer.from(fuente).toString('base64'))).crearMuneco
}

test('cinco mandos usan el mismo color y rasgo por plaza que la figura de TV', async t => {
  const anterior = globalThis.document
  globalThis.document = { createElement: tipo => new Elemento(tipo) }
  t.after(() => { globalThis.document = anterior })
  const juego = crearJuego(perfiles)
  const tele = juego.getHostState().juego.estado.corredores
  const crearMuneco = await creadorTele()
  const materiales = new Map()
  const escena = { material(color) {
    if (!materiales.has(color)) materiales.set(color, new THREE.MeshBasicMaterial({ color }))
    return materiales.get(color)
  } }
  const firmas = ['SphereGeometry', 'ConeGeometry', 'BoxGeometry', 'OctahedronGeometry', 'CylinderGeometry']
  const estilos = await readFile(new URL('../apps/obstaculos/player.css', import.meta.url), 'utf8')
  for (const [indice, perfil] of perfiles.entries()) {
    const propio = juego.getPlayerState(perfil.id).mando
    const mando = adaptarMando(propio, perfil.control)
    assert.equal(propio.plaza, indice)
    assert.equal(tele[indice].id, perfil.id)
    assert.equal(tele[indice].color, perfil.color)
    const figuraTele = crearMuneco(escena, tele[indice].color, indice)
    assert.equal(figuraTele.userData.insignia.geometry.type, firmas[indice])
    assert.equal(figuraTele.userData.casco.material.color.getHexString(), perfil.color.slice(1))
    const contenedor = new Elemento('div')
    const envios = []
    const vista = montar(contenedor, { enviar: entrada => envios.push(entrada) })
    vista.actualizar({ mando, yo: perfil })
    const pista = contenedor.children[2]
    const corredor = pista.children[0]
    assert.equal(corredor.dataset.plaza, String(indice))
    assert.equal(corredor.style['--color-corredor'], perfil.color)
    assert.equal(corredor.dataset.pose, 'carrera')
    assert.ok(corredor.children.some(e => e.className === 'obstaculos-muñeco-insignia'))
    assert.match(estilos, new RegExp(`data-plaza="${indice}"`))
    assert.equal(corredor.textContent, '', 'No se usa el emoji anterior')
    assert.equal(pista.atributos.role, 'img')
    assert.match(pista.atributos['aria-label'], /Tu corredor en el carril/)
    assert.equal(contenedor.children[3].hidden, mando.modo === MANDO.PULSADOR)
    contenedor.children[4].eventos.click()
    assert.deepEqual(envios, [{ tipo: INPUT.SALTAR }])
    vista.actualizar({ mando: { ...mando, alerta: true }, yo: perfil })
    assert.equal(corredor.dataset.pose, 'alerta')
    vista.actualizar({ mando: { ...mando, alerta: false, frenadoPor: 'Rival' }, yo: perfil })
    assert.equal(corredor.dataset.pose, 'frenado')
    vista.desmontar()
    figuraTele.traverse(objeto => { if (objeto.isInstancedMesh) objeto.dispose(); objeto.geometry?.dispose() })
  }
  for (const material of materiales.values()) material.dispose()
  assert.doesNotMatch(await readFile(new URL('../apps/obstaculos/player.js', import.meta.url), 'utf8'), /requestAnimationFrame|setInterval|setTimeout|WebGL|createElement\(['"]canvas/)
  assert.doesNotMatch(estilos, /\b(?:animation|transition)\s*:/)
})

test('las plazas son las de la carrera, aunque otros perfiles estén en la sala', () => {
  const seleccionados = [perfiles[0], perfiles[2], perfiles[4]]
  const juego = crearJuego(seleccionados)
  const tele = juego.getHostState().juego.estado.corredores
  assert.deepEqual(tele.map(j => j.id), ['p0', 'p2', 'p4'])
  for (const [indice, jugador] of seleccionados.entries()) {
    assert.equal(juego.getPlayerState(jugador.id).mando.plaza, indice)
  }
  assert.equal(juego.getPlayerState('p1').mando.modo, MANDO.ESPERA)
})


test('la sesión conserva plaza y color al volver una reserva con perfiles espectadores', async t => {
  const carpeta = join(process.cwd(), 'qa', 'tmp-mando-vista')
  mkdirSync(carpeta, { recursive: true })
  const dirDatos = mkdtempSync(join(carpeta, 'caso-'))
  let hora = 0
  const mapa = new Map(perfiles.map(perfil => [perfil.id, perfil]))
  const salas = new Salas({ perfiles: mapa, fecha: () => hora })
  const sala = salas.crear({ codigo: 'ABCD' })
  const reservas = new Map(perfiles.map(perfil => {
    const union = salas.unirse({ sala: sala.codigo, perfilId: perfil.id })
    assert.equal(union.ok, true)
    return [perfil.id, union.tokenDispositivo]
  }))
  const manifest = JSON.parse(await readFile(new URL('../apps/obstaculos/manifest.json', import.meta.url), 'utf8'))
  const apps = new Map([['obstaculos', { manifest, Clase: Obstaculos }]])
  const sesion = new Sesion({ sala, apps, registro: new Map(), partidaRapida: [], dirDatos,
    ahora: () => hora, aleatorio: () => .5 })
  sesion.presentador = { decir() {}, limpiar() {}, tick() {} }
  t.after(() => { sesion.cerrar(); rmSync(dirDatos, { recursive: true, force: true }) })
  sesion.accion(ACCION.EMPEZAR)
  sesion.accion(ACCION.MENU_OK)
  const participantes = ['p0', 'p2', 'p4']
  sesion.accion(ACCION.ELEGIR_JUGADORES, { perfiles: participantes })
  sesion.accion(ACCION.MENU_OK)
  assert.equal(sesion.fase, FASE.EXPLICACION)
  for (const id of participantes) sesion.entendido(id)
  assert.equal(sesion.fase, FASE.JUGANDO)
  assert.deepEqual(sesion.estadoHost().juego.estado.corredores.map(c => c.id), participantes)
  assert.equal(sesion.estadoJugador('p1').espectador, true)
  assert.equal(sesion.estadoJugador('p3').espectador, true)
  for (const [indice, id] of participantes.entries()) {
    assert.equal(sesion.estadoJugador(id).mando.plaza, indice)
    assert.equal(sesion.estadoJugador(id).yo.color, mapa.get(id).color)
  }
  salas.desconectar(sala, 'p2')
  sesion.cambioJugadores()
  hora += 500
  assert.equal(salas.unirse({ sala: sala.codigo, perfilId: 'p2', tokenDispositivo: reservas.get('p2') }).ok, true)
  sesion.cambioJugadores()
  assert.equal(sesion.estadoJugador('p2').mando.plaza, 1)
  assert.equal(sesion.estadoJugador('p2').yo.color, mapa.get('p2').color)
  assert.equal(sala.jugadores.length, 5)
})
