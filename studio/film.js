import { createScene } from '../src/scene.js'
import { soundtrack } from '../src/score.js'
import { total, shotAt } from '../src/story.js'

const $ = (s) => document.querySelector(s)
const status = (s) => ($('#state').textContent = s)
const { key } = document.body.dataset
const fps = Number(document.body.dataset.fps)
const rate = Number(document.body.dataset.rate)

async function post(name, body) {
  const res = await fetch('/render/' + name, {
    method: 'POST',
    body,
    headers: { 'X-Render-Key': key },
  })
  if (!res.ok) throw Error(await res.text())
}

async function track() {
  const out = await soundtrack(rate)
  const l = out.getChannelData(0),
    r = out.getChannelData(1)
  const mix = new Float32Array(l.length * 2)
  let peak = 0
  for (let i = 0; i < l.length; i++) {
    peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]))
    mix[2 * i] = l[i]
    mix[2 * i + 1] = r[i]
  }
  // Leave headroom for AAC reconstruction and keep the quieter passages intact.
  const gain = Math.min(1.33, 0.84 / peak)
  for (let i = 0; i < mix.length; i++) mix[i] *= gain
  await post('mix.raw', mix)
}

async function render() {
  const canvas = $('canvas')
  const W = canvas.width,
    H = canvas.height
  const app = await createScene(canvas, (k) => status('载入贴图 ' + k * 100 + '%'))
  try {
    app.resize(W, H, 1)
    status('合成音乐')
    await track()
    const frames = total * fps
    for (let f = 0; f < frames; f++) {
      if (canvas.width !== W || canvas.height !== H) app.resize(W, H, 1)
      const t = f / fps
      app.draw(shotAt(t))
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.976))
      if (!blob || app.renderer.getContext().isContextLost()) throw Error('画面输出中断')
      await post(String(f).padStart(4, '0') + '.jpg', blob)
      if (!(f % 36)) status('镜头渲染 ' + (f + 1) + ' / ' + frames)
    }
    await post('finish', 'done')
    status('影片渲染完毕 · film/china-sun.mp4')
  } finally {
    app.renderer.dispose()
  }
}

$('button').onclick = async function () {
  this.disabled = true
  try {
    await render()
  } catch (e) {
    status(e.message)
    this.disabled = false
  }
}
