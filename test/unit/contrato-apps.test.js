import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

test('las apps usan el contexto para el azar y los bancos de contenido', () => {
  const apps = fileURLToPath(new URL('../../apps/', import.meta.url))
  function revisar(directorio) {
    for (const entrada of readdirSync(directorio, { withFileTypes: true })) {
      const ruta = join(directorio, entrada.name)
      if (entrada.isDirectory()) revisar(ruta)
      else if (entrada.name.endsWith('.js') && !entrada.name.endsWith('.test.js')) {
        const codigo = readFileSync(ruta, 'utf8')
        const nombre = relative(apps, ruta)
        assert.doesNotMatch(codigo, /\bMath\s*\.\s*random\b/, nombre)
        assert.doesNotMatch(codigo, /\bJSON\s*\.\s*parse\s*\(\s*(?:await\s+)?(?:fs\.)?readFile(?:Sync)?\s*\(/, nombre)
        assert.doesNotMatch(codigo, /\b(?:readFile(?:Sync)?|createReadStream)\b[\s\S]*?\.json\b/, nombre)
      }
    }
  }
  revisar(apps)
})
