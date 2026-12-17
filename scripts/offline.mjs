// Inline the production build. Data URLs keep the standalone edition usable
// with file://, without a local server or a remote asset host.
import { readFile, writeFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const dist = fileURLToPath(new URL('../dist/', import.meta.url))
let html = await readFile(join(dist, 'index.html'), 'utf8')
const js = html.match(/<script [^>]*src="([^"]+)"[^>]*><\/script>/)
const css = html.match(/<link [^>]*href="([^"]+\.css)"[^>]*>/)
if (!js || !css) throw new Error('Missing production assets. Run npm run build first.')
const bundle = await readFile(join(dist, js[1]), 'utf8')
const styles = await readFile(join(dist, css[1]), 'utf8')
const credits = await readFile(join(dist, 'CREDITS.txt'), 'utf8')
const textures = {}
for (const name of await readdir(join(dist, 'textures'))) {
  if (name.endsWith('.jpg')) {
    const bytes = await readFile(join(dist, 'textures', name))
    textures[name.slice(0, -4)] = 'data:image/jpeg;base64,' + bytes.toString('base64')
  }
}
const embedded = '<script>window.__sunAssets=' + JSON.stringify(textures) + '</script>'
const script = '<script type="module">' + bundle.replace(/<\/script/gi, '<\\/script') + '</script>'
html = html.replace(js[0], '').replace(css[0], () => '<style>' + styles + '</style>')
html = html.replace('</body>', () => embedded + script + '\n<!--\n' + credits + '\n-->\n</body>')
const file = process.argv[2] || 'china-sun.html'
await writeFile(file, html)
console.log(file, Object.keys(textures).length, 'maps embedded')
