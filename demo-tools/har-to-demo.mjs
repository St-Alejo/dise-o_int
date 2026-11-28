// Convierte un HAR grabado de la demo real en la carpeta estática que lee shim.js.
// Uso: node demo-tools/har-to-demo.mjs <grabacion.har>[,<otra.har>...] <carpeta-salida> [rutas-json]
//   rutas-json: rutas JSON separadas por coma que además se copian como <ruta>.json (p. ej.
//   /api/textures → api/textures.json), para que otra web las pida directo con una reescritura
//   <salida>/manifest.json   "MÉTODO /api/ruta?consulta[#hash-del-cuerpo]" → { s, t, f }
//   <salida>/f/<sha1>.<ext>  cuerpos sin repetir
//   <salida>/mirror/api/...  copias de imágenes y modelos en su ruta, para <img src="/api/...">
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const [harPaths, out, jsonArg = ''] = process.argv.slice(2)
const mirrorJson = new Set(jsonArg.split(',').filter(Boolean))

const EXT = { 'application/json': 'json', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'model/gltf-binary': 'glb', 'image/svg+xml': 'svg', 'application/pdf': 'pdf', 'text/plain': 'txt', 'video/mp4': 'mp4' }

function fnv(text) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

function sortedQuery(u) {
  const pairs = [...u.searchParams].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
  return pairs.length ? '?' + pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&') : ''
}

rmSync(out, { recursive: true, force: true })
mkdirSync(join(out, 'f'), { recursive: true })
const manifest = {}
const mirror = new Map()

const entries = harPaths.split(',').flatMap((harPath) =>
  JSON.parse(readFileSync(harPath, 'utf8')).log.entries.map((e) => ({ ...e, harDir: dirname(harPath) })),
)

for (const e of entries) {
  const harDir = e.harDir
  const u = new URL(e.request.url)
  const status = e.response.status
  if (!u.pathname.startsWith('/api/') || status <= 0 || status === 101) continue
  if (u.pathname.includes('/socket.io') || u.searchParams.has('EIO')) continue
  const method = e.request.method
  const type = (e.response.content.mimeType || '').split(';')[0]
  let file = null
  const src = e.response.content._file
  if (src && existsSync(join(harDir, src))) {
    const data = readFileSync(join(harDir, src))
    const sha = createHash('sha1').update(data).digest('hex')
    file = `f/${sha}.${EXT[type] ?? 'bin'}`
    if (!existsSync(join(out, file))) writeFileSync(join(out, file), data)
  } else if (status !== 204 && status !== 304) {
    continue // sin cuerpo guardado: no sirve para repetirla
  }
  if (status === 304) continue
  // el navegador deja vacías las respuestas que no alcanzó a leer al cambiar de página:
  // una vacía nunca reemplaza a una con contenido
  const empty = e.response.content.size === 0
  const entry = { s: status, t: type, f: file, empty }
  const base = `${method} ${u.pathname}`
  const put = (key) => {
    const old = manifest[key]
    if (empty && old && !old.empty) return
    // un error (p. ej. el refresh antes de entrar) nunca reemplaza a una respuesta buena
    if (status >= 400 && old && old.s < 400) return
    manifest[key] = entry
  }
  put(base + sortedQuery(u))
  const body = e.request.postData?.text
  if (body) put(`${base}#${fnv(body)}`)
  if (method === 'GET' && status === 200 && file && !empty && type !== 'application/json') mirror.set(u.pathname, file)
  if (method === 'GET' && status === 200 && file && !empty && mirrorJson.has(u.pathname)) mirror.set(u.pathname + '.json', file)
}

// una ruta no puede ser archivo y carpeta a la vez: esas se quedan solo en el manifest
const paths = [...mirror.keys()]
let mirrored = 0
for (const [path, file] of mirror) {
  if (paths.some((p) => p !== path && p.startsWith(path + '/'))) continue
  const target = join(out, 'mirror', ...path.split('/').filter(Boolean).map(decodeURIComponent))
  mkdirSync(dirname(target), { recursive: true })
  copyFileSync(join(out, file), target)
  mirrored++
}
for (const v of Object.values(manifest)) delete v.empty
writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest))
console.log(`${Object.keys(manifest).length} respuestas, ${mirrored} archivos en su ruta`)
