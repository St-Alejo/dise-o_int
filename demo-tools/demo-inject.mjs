// Convierte un build normal en la demo sin servidor (solo para Vercel).
// Uso: node demo-tools/demo-inject.mjs <carpeta-del-build>
// Copia demo/ (manifest, cuerpos y shim) al build en /_demo (/demo es una ruta de la app), pone las copias de /api en su ruta y
// carga shim.js antes que la app.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = process.argv[2]
const data = join(root, 'demo')
if (!existsSync(join(data, 'manifest.json'))) throw new Error('falta demo/manifest.json (ver demo-tools/README.md)')

// copia propia: fs.cpSync se cae sin aviso en Windows con rutas no ASCII
function copyDir(from, to, skip = () => false) {
  mkdirSync(to, { recursive: true })
  for (const e of readdirSync(from, { withFileTypes: true })) {
    if (skip(e.name)) continue
    if (e.isDirectory()) copyDir(join(from, e.name), join(to, e.name))
    else copyFileSync(join(from, e.name), join(to, e.name))
  }
}

copyDir(data, join(dist, '_demo'), (name) => name === 'mirror')
if (existsSync(join(data, 'mirror', 'api'))) copyDir(join(data, 'mirror', 'api'), join(dist, 'api'))
copyFileSync(join(root, 'demo-tools', 'shim.js'), join(dist, '_demo', 'shim.js'))

const index = join(dist, 'index.html')
const html = readFileSync(index, 'utf8')
if (!html.includes('/_demo/shim.js')) writeFileSync(index, html.replace('<head>', '<head><script src="/_demo/shim.js"></script>'))
console.log('demo lista en', dist)
