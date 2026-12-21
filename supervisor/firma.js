import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

// La clave privada vive fuera del repo y nunca se imprime ni se registra.
export function rutaClavePrivada() {
  return process.env.KABIGAMES_CLAVE_FIRMA || join(homedir(), '.config', 'kabigames', 'firma-releases.pem')
}

// Huella comparable de una clave pública, sea cual sea el formato del PEM.
function huella(publica) {
  return publica.export({ type: 'spki', format: 'der' }).toString('base64')
}

export function publicaDesdePrivada(pemPrivada) {
  return createPublicKey(createPrivateKey(pemPrivada)).export({ type: 'spki', format: 'pem' })
}

// Firma los bytes exactos de release.json y devuelve la firma en base64.
export function firmar(bytes, pemPrivada) {
  return sign(null, bytes, createPrivateKey(pemPrivada)).toString('base64')
}

// Nunca lanza: una clave o firma ilegible simplemente no es válida.
export function verificarFirma(bytes, firmaBase64, pemPublica) {
  try {
    if (typeof firmaBase64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(firmaBase64.trim())) return false
    return verify(null, bytes, createPublicKey(pemPublica), Buffer.from(firmaBase64.trim(), 'base64'))
  } catch {
    return false
  }
}

// Lee la clave privada y comprueba que casa con la pública del repo, antes de tocar nada.
export function cargarClavePrivada(rutaPrivada, rutaPublica) {
  if (!existsSync(rutaPrivada)) {
    throw new Error('No hay clave de firma: créala una vez con `node scripts/publicar.js --crear-clave`')
  }
  let privada
  let publica
  try {
    privada = readFileSync(rutaPrivada, 'utf8')
    publica = createPublicKey(readFileSync(rutaPublica, 'utf8'))
    if (huella(createPublicKey(createPrivateKey(privada))) !== huella(publica)) throw new Error('distinta')
  } catch {
    throw new Error('La clave de firma no es válida o no casa con supervisor/clave-publica.pem')
  }
  return privada
}

// Crea el par una vez: nunca sobrescribe una privada existente.
export function crearPar(rutaPrivada, rutaPublica) {
  let privada
  if (existsSync(rutaPrivada)) {
    privada = readFileSync(rutaPrivada, 'utf8')
  } else {
    privada = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' })
    mkdirSync(dirname(rutaPrivada), { recursive: true, mode: 0o700 })
    writeFileSync(rutaPrivada, privada, { mode: 0o600, flag: 'wx' })
  }
  mkdirSync(dirname(rutaPublica), { recursive: true })
  writeFileSync(rutaPublica, publicaDesdePrivada(privada))
}
