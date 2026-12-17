// Optional 24 fps offline render. Only loopback requests from this exact
// one-shot render page are accepted. Frames are streamed directly to FFmpeg.
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { createReadStream, existsSync, mkdirSync, writeFileSync, unlinkSync } from 'node:fs'
import { once } from 'node:events'
import { spawn, spawnSync } from 'node:child_process'
import { build } from 'vite'
import { resolve } from 'node:path'
import { total } from '../src/story.js'

if (spawnSync('ffmpeg', ['-version']).status !== 0) throw Error('请先安装 FFmpeg，并启用 libx264')
const fps = 24
const rate = 48000
const frameCount = total * fps
const audioBytes = total * rate * 2 * Float32Array.BYTES_PER_ELEMENT
const output = 'film/china-sun.mp4'
if (existsSync(output)) throw Error('请先移走已有的 ' + output)
const key = randomBytes(24).toString('hex')
const audio = 'film/audio-' + key + '.raw'
const built = await build({
  configFile: false,
  logLevel: 'warn',
  base: '/',
  build: {
    lib: { entry: resolve('studio/film.js'), formats: ['es'] },
    write: false,
    minify: true,
  },
})
const chunks = (Array.isArray(built) ? built[0] : built).output
const script = chunks.find((chunk) => chunk.isEntry).code
const page = `<!doctype html>
<html lang="zh-CN"><meta charset="UTF-8"><title>中国太阳 · 输出短片</title>
<body data-key="${key}" data-fps="${fps}" data-rate="${rate}" style="background:#04070d;color:white">
<button>开始渲染</button> <span id="state">输出 ${total} 秒无界面短片，请保留本页直至完成。</span>
<canvas width="1920" height="1080" style="max-width:100%;height:auto;display:block"></canvas>
<script type="module" src="/run.js"></script></body></html>`
let encoder,
  completion,
  frame = 0
function encode() {
  const p = spawn(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-n',
      '-framerate',
      String(fps),
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      '-i',
      'pipe:0',
      '-f',
      'f32le',
      '-ar',
      String(rate),
      '-ac',
      '2',
      '-i',
      audio,
      '-vf',
      'scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '18',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-colorspace',
      'bt709',
      '-c:a',
      'aac',
      '-b:a',
      '256k',
      '-movflags',
      '+faststart',
      '-metadata',
      'title=中国太阳 · The Chinese Sun',
      '-metadata',
      'comment=Earth and sky textures by Solar System Scope (CC BY 4.0), night lights by NASA Earth Observatory. https://www.solarsystemscope.com/textures/ https://creativecommons.org/licenses/by/4.0/',
      output,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  )
  p.stdin.on('error', (e) => console.error(e.message))
  completion = once(p, 'close')
  return p
}
const server = createServer(async (req, res) => {
  const path = req.url
  const send = (status, text, type = 'text/plain') => {
    res.writeHead(status, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(text)
  }
  if (req.headers.host !== server.hostName) return send(403, 'Invalid host')
  if (req.method === 'GET' && path === '/') return send(200, page, 'text/html')
  if (req.method === 'GET' && path === '/run.js') return send(200, script, 'text/javascript')
  if (
    req.method === 'GET' &&
    /^\/textures\/[a-zA-Z0-9_]+\.jpg$/.test(path) &&
    existsSync('public' + path)
  ) {
    res.setHeader('Content-Type', 'image/jpeg')
    return createReadStream('public' + path).pipe(res)
  }
  if (
    req.method !== 'POST' ||
    req.headers['x-render-key'] !== key ||
    req.headers.origin !== 'http://' + server.hostName
  )
    return send(403, 'Invalid render key')
  try {
    if (path === '/render/finish' && frame === frameCount) {
      encoder.stdin.end()
      const [code] = await completion
      if (code !== 0) throw Error('FFmpeg 编码失败')
      unlinkSync(audio)
      console.log('已输出 ' + output)
      send(200, 'ok')
      server.close()
      return
    }
    const limit = encoder ? 6000000 : audioBytes
    const size = Number(req.headers['content-length'])
    if (!Number.isInteger(size) || size < 1 || size > limit) return send(413, 'Invalid size')
    const data = []
    for await (const block of req) data.push(block)
    if (path === '/render/mix.raw' && !encoder && size === limit) {
      mkdirSync('film', { recursive: true })
      writeFileSync(audio, Buffer.concat(data), { flag: 'wx' })
      encoder = encode()
    } else if (
      path === '/render/' + String(frame).padStart(4, '0') + '.jpg' &&
      encoder &&
      frame < frameCount
    ) {
      if (!encoder.stdin.writable) throw Error('FFmpeg stopped')
      if (!encoder.stdin.write(Buffer.concat(data))) await once(encoder.stdin, 'drain')
      frame++
    } else return send(409, '请重新启动渲染服务')
    send(200, 'ok')
  } catch (error) {
    send(500, error.message)
  }
})
server.listen(0, '127.0.0.1', () => {
  server.hostName = '127.0.0.1:' + server.address().port
  console.log('请在浏览器打开 http://' + server.hostName + '/')
})
