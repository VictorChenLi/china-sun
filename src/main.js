import { chapters, total, advance, shotAt, atEnd } from './story.js'
import { drawPath } from './path.js'
import { createScene } from './scene.js'
import { createScore } from './score.js'
import { cities, phase } from './orbit.js'
import { headset } from './xr.js'

const $ = (q) => document.querySelector(q)
const buttons = [...document.querySelectorAll('nav button')]
const canvas = $('#space'),
  loader = $('#loader')
const score = createScore()
const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches
const clamp = (v, min, max) => Math.max(min, Math.min(max, v))
let front = false,
  viewFront = false,
  mode = 0,
  solo = -1,
  time = 0,
  city = 0,
  en = false,
  paused = false,
  music = false,
  hidden = false,
  diagram = false,
  scrubbing = false
let lat = cities[0][2],
  lon = cities[0][3],
  fromLat = lat,
  fromLon = lon,
  cityDuration = 2.9,
  cityTime = 4
let messageTimer,
  hideTimer,
  request = 0
const slider = $('#timeline')
const seekLabel = $('#seekLabel')
const two = (n) => String(Math.floor(n)).padStart(2, '0')
const clock = (t) => two(t / 60) + ':' + two(t % 60)
function write(selector, msg) {
  const el = $(selector)
  if (el.textContent !== msg) el.textContent = msg
}
const words = (zh, eng) => (en ? eng : zh)
function announce(message) {
  $('#message').textContent = message
  $('#message').style.opacity = 1
  clearTimeout(messageTimer)
  messageTimer = setTimeout(() => ($('#message').style.opacity = 0), 2300)
}
function label(id, zh, eng) {
  const el = $('#' + id)
  el.title = words(zh, eng)
  el.setAttribute('aria-label', el.title)
}
function locationLabel() {
  const [name, english] = cities[city]
  const a = lat,
    b = lon
  $('#where').textContent = en ? english : name
  $('#coords').textContent =
    Math.abs(a).toFixed(2) +
    '°' +
    (a >= 0 ? 'N' : 'S') +
    '  ' +
    Math.abs(b).toFixed(2) +
    '°' +
    (b >= 0 ? 'E' : 'W')
}
function text() {
  document.documentElement.lang = en ? 'en' : 'zh-CN'
  $('h1').textContent = words('中国太阳', 'The Chinese Sun')
  $('.subtitle').textContent = words('THE CHINESE SUN', '中国太阳')
  $('#language').textContent = words('EN', '中')
  $('#language').title = words('English', '中文')
  $('#language').setAttribute('aria-label', $('#language').title)
  label('audio', music ? '关闭配乐' : '开启配乐', music ? 'Mute music' : 'Play music')
  if (atEnd(time, solo)) label('pause', '重播本幕 (空格)', 'Replay scene (Space)')
  else
    label('pause', paused ? '继续播放 (空格)' : '暂停 (空格)', paused ? 'Play (Space)' : 'Pause (Space)')
  label('reset', '重置视角 (R)', 'Reset view (R)')
  label('hide', '隐藏界面 (H)', 'Hide controls (H)')
  label('prev', '上一站', 'Previous location')
  label('next', '下一站', 'Next location')
  label('timeline', solo < 0 ? '全片进度' : '本幕进度', solo < 0 ? 'Film timeline' : 'Chapter timeline')
  label(
    'full',
    document.fullscreenElement ? '退出全屏' : '全屏',
    document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen',
  )
  label('vr', '进入 VR', 'Enter VR')
  canvas.setAttribute('aria-label', words('中国太阳三维场景', 'The Chinese Sun in 3D'))
  $('nav').setAttribute('aria-label', words('场景', 'Chapters'))
  $('#full').classList.toggle('on', !!document.fullscreenElement)
  $('#audio').setAttribute('aria-pressed', music)
  $('#pause').setAttribute('aria-pressed', paused)
  $('#pause').classList.toggle('ended', atEnd(time, solo))
  const holdTitle = solo < 0 ? ['停在幕末', 'Stop at scene end'] : ['直达末帧', 'Last frame']
  $('#hold span').textContent = words(...holdTitle)
  label('hold', ...holdTitle)
  seekLabel.hidden = true
  buttons.forEach((button, i) => {
    const name = words(chapters[i].zh, chapters[i].en)
    button.lastElementChild.textContent = name
    button.title = words('单独播放 · ', 'Play scene · ') + name + ' (' + (i + 1) + ')'
    button.setAttribute('aria-pressed', i === mode)
  })
  $('#gesture').textContent = paused
    ? words('拖动旋转  ·  逗号 / 句号逐帧', 'Drag to orbit  ·  , / . step frames')
    : words('拖动旋转  ·  滚轮缩放', 'Drag to orbit  ·  Scroll to zoom')
  $('#loop').setAttribute('aria-pressed', solo < 0)
  $('#loop span').textContent =
    solo < 0 ? words('完整循环', 'Full loop') : words('继续循环', 'Resume loop')
  $('#loop').title =
    solo < 0
      ? words('从头播放 (L)', 'Restart film (L)')
      : words('从这里继续全片 (L)', 'Continue the film (L)')
  $('#city').hidden = mode !== 6
  $('#face').hidden = mode !== 5
  $('#face').textContent = viewFront ? words('看镜背', 'Rear view') : words('看反光面', 'Front view')
  $('#path').hidden = mode < 5
  $('#diagram').hidden = mode < 5 || !diagram
  $('#path').setAttribute('aria-pressed', diagram)
  $('#path span').textContent = words('光路', 'Rays')
  $('#path').title = words('查看镜面光路 (P)', 'Reflection angles (P)')
  $('#rays').setAttribute(
    'aria-label',
    words(
      '太阳光照到镜面，沿法线另一侧反射至地球',
      'Sunlight reflects toward Earth, on the opposite side of the normal.',
    ),
  )
  slider.max = solo < 0 ? total : chapters[mode].duration
  $('#end').textContent = clock(+slider.max)
  $('#markers').hidden = solo >= 0
  locationLabel()
}
function describe(shot, result) {
  const { local: t, seq } = shot
  const journey = [
    ['追随地平线号', 'Following Horizon'],
    null,
    ['飞向巡检舱', 'Approaching the inspection pod'],
    ['掠过银色平原', 'Over the silver plain'],
    ['越过镜缘 · 迎向夜半球', 'Over the rim · Nightfall'],
    ['沿反射光飞向地球', 'Following the reflected light'],
    ['穿过云海 · 北京上空', 'Through the clouds · Beijing'],
    ['从朝霞回到晨曦', 'Into the morning light'],
  ]
  const copy = shot.transit
    ? journey[mode]
    : [
        t < 1.35
          ? ['西昌 · 地平线号', 'Xichang · Horizon']
          : t < 8.96
            ? ['穿过云层', 'Above the clouds']
            : t < 11
              ? ['助推器分离', 'Booster separation']
              : ['飞向同步轨道', 'Bound for orbit'],
        ['同步轨道 · 桁架展开', 'Deploying the frame'],
        seq.film < 1
          ? ['纳米镜膜 · ' + result.count + ' / 217', 'Mirror film · ' + result.count + ' / 217']
          : ['校准镜面 · 30,000 km²', 'Alignment · 30,000 km²'],
        t < 4.5
          ? ['巡检舱抵近', 'Inspection approach']
          : t < 8.8
            ? ['扫描接缝', 'Scanning the seam']
            : ['收回探头', 'Retracting the probe'],
        t < 7.3
          ? ['银色平原 · 清扫镜膜', 'Silver plain · Sweeping']
          : t < 11.2
            ? ['停步检查清洁机', 'Checking the cleaner']
            : t < 22
              ? ['沿接缝前行', 'Following the seam']
              : ['抬头望向故乡', 'Looking homeward'],
        result.viewFront
          ? ['反光面 · 向地球投光', 'Reflecting toward Earth']
          : t < 5.5
            ? ['镜背 · 调整姿态', 'Rear face · Aligning']
            : ['反光面朝向太阳与地球', 'Sun and Earth face the mirror'],
        ['反射光斑', 'Reflected sunlight'],
        t < 2 ? ['北京 · 夜空', 'Beijing · Night'] : ['北京 · 环形朝霞', 'Beijing · Second dawn'],
      ][mode]
  write('#status', two(mode + 1) + ' / ' + two(chapters.length))
  write('#data', words(...copy))
  $('#rest').hidden = !shot.ended
  $('#hold').hidden = shot.ended || !!shot.transit
  if (shot.ended) write('#rest', words('已停留', 'At rest'))
  $('#face').hidden = mode !== 5 || !!shot.transit
  $('#city').hidden = mode !== 6 || !!shot.transit
  $('#diagram').hidden = mode < 5 || !diagram || !!shot.transit
  $('#path').hidden = mode < 5 || !!shot.transit
  if (diagram && result.state && mode >= 5)
    drawPath($('#rays'), $('#angles'), result.state, shot.time, en)
  const current = solo < 0 ? shot.time : t
  if (!scrubbing) slider.value = current
  slider.style.setProperty('--pos', (100 * current) / +slider.max + '%')
  const readable =
    words(chapters[mode].zh, chapters[mode].en) + ' ' + clock(current) + ' / ' + clock(+slider.max)
  if (slider.getAttribute('aria-valuetext') !== readable) slider.setAttribute('aria-valuetext', readable)
  write('#now', clock(current))
}
function setHidden(next, notice = false) {
  hidden = next
  document.body.classList.toggle('clean', hidden)
  $('#hud').inert = hidden
  if (hidden && notice) announce(words('轻触画面或按 H 恢复界面', 'Tap or press H to show controls'))
}
function wake() {
  clearTimeout(hideTimer)
  if (document.fullscreenElement && !hidden && !paused)
    hideTimer = setTimeout(() => setHidden(true), 8000)
}
function setPaused(state) {
  paused = state
  text()
  wake()
}
function moveCity(step, resume = false) {
  fromLat = lat
  fromLon = lon
  city = (city + cities.length + step) % cities.length
  cityTime = 0
  cityDuration = solo === 6 && !resume ? clamp(chapters[6].end - time, 0.01, 2.9) : 2.9
  if ((paused && !resume) || reduced || scrubbing) {
    lat = fromLat = cities[city][2]
    lon = fromLon = cities[city][3]
    cityTime = 4
  }
  locationLabel()
}
function controls(app) {
  const { aim, reset } = app
  for (const c of chapters.slice(1)) {
    const mark = document.createElement('i')
    mark.style.left = (100 * c.start) / total + '%'
    $('#markers').appendChild(mark)
  }
  function change(i) {
    const resuming = i < 0 && solo >= 0
    if (i < 0) {
      if (solo < 0) time = 0
      if (solo === 6 && city !== 0) moveCity(-city, true)
      solo = -1
    } else {
      solo = i
      time = chapters[i].start
      city = 0
      lat = cities[0][2]
      lon = cities[0][3]
      cityTime = 4
    }
    if (!resuming) {
      front = false
      reset()
    }
    mode = shotAt(time, solo).chapter
    setHidden(false)
    setPaused(false)
  }
  // Enter single-scene playback *here*. Keep the camera, timer, target and
  // pause state. The scene buttons still play from the start of a scene.
  $('#hold').onclick = () => {
    if (solo < 0) {
      solo = mode
      text()
      announce(
        words('本幕结束后停留，仍可转动视角', 'Stopping at scene end · View controls stay active'),
      )
    } else {
      time = chapters[solo].end
      setPaused(true)
    }
  }
  $('#loop').onclick = () => change(-1)
  $('#face').onclick = () => {
    front = !viewFront
    reset()
    text()
  }
  $('#path').onclick = () => {
    diagram = !diagram
    text()
  }
  buttons.forEach((b, i) => (b.onclick = () => change(i)))
  $('#language').onclick = () => {
    en = 1 - en
    text()
  }
  $('#audio').onclick = async () => {
    const n = ++request
    music = !music
    text()
    const active = await score.setEnabled(music)
    if (n !== request) return
    if (music && !active) announce(words('此浏览器无法播放声音', 'Audio is unavailable'))
    music = active
    text()
  }
  function togglePlay() {
    if (atEnd(time, solo)) {
      time = chapters[solo].start
      reset()
      front = false
      setPaused(false)
    } else setPaused(!paused)
  }
  $('#pause').onclick = togglePlay
  $('#prev').onclick = () => moveCity(-1)
  $('#next').onclick = () => moveCity(1)
  $('#hide').onclick = () => setHidden(true, true)
  $('#reset').onclick = reset
  function previewAt(event) {
    const box = slider.getBoundingClientRect()
    const offset = clamp(event.clientX - box.left, 4.5, box.width - 4.5)
    const seconds = ((offset - 4.5) / Math.max(1, box.width - 9)) * Number(slider.max)
    const shot = shotAt(
      solo < 0 ? Math.min(total - 0.001, seconds) : chapters[solo].start + seconds,
      solo,
    )
    const chapter = chapters[shot.chapter]
    const title = words(chapter.zh, chapter.en)
    const next = chapters[(shot.chapter + 1) % chapters.length]
    const direction = shot.transit ? ' → ' + words(next.zh, next.en) : ''
    seekLabel.textContent = clock(seconds) + '  ·  ' + title + direction
    seekLabel.hidden = false
    const edge = Math.min(box.width / 2, seekLabel.offsetWidth / 2)
    seekLabel.style.left = clamp(offset, edge, box.width - edge) + 'px'
  }
  slider.onpointermove = previewAt
  slider.onpointerleave = () => (seekLabel.hidden = true)
  slider.onpointerdown = (event) => {
    previewAt(event)
    scrubbing = true
  }
  for (const ev of ['pointercancel', 'pointerup', 'blur'])
    window.addEventListener(ev, () => {
      scrubbing = false
      seekLabel.hidden = true
    })
  slider.oninput = () => {
    const start = solo < 0 ? 0 : chapters[solo].start
    const prior = atEnd(time, solo)
    time = start + Math.min(+slider.value, +slider.max - (solo < 0 ? 0.001 : 0))
    if (atEnd(time, solo)) setPaused(true)
    else if (prior) text()
  }
  $('#full').hidden = !document.fullscreenEnabled
  $('#full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      announce(words('无法进入全屏', 'Fullscreen is unavailable'))
    }
  }
  document.onfullscreenchange = () => {
    text()
    setHidden(false)
    wake()
  }
  window.addEventListener('pointermove', wake)
  window.addEventListener('pointerdown', wake)
  const points = new Map()
  let moved = 0,
    dist = 0
  function pinch() {
    const [a, b] = [...points.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  function zoom(d) {
    aim.z = clamp(aim.z + d, mode === 4 ? -0.66 : -1.21, mode === 4 ? 0.8 : 1.14)
  }
  function rotate(x, y) {
    const f = mode === 6 ? 0.00092 * Math.exp(aim.z) : 0.0041
    aim.x -= x * f
    if (mode === 6) aim.x = clamp(aim.x, -0.55, 0.55)
    aim.y = clamp(aim.y + y * f, mode === 6 ? -0.5 : -1.8, mode === 6 ? 0.55 : 1.8)
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    points.set(e.pointerId, { x: e.clientX, y: e.clientY })
    moved = points.size > 1 ? 50 : 0
    if (points.size === 2) dist = pinch()
  }
  canvas.onpointermove = (e) => {
    const p = points.get(e.pointerId)
    if (!p) return
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y
    p.x = e.clientX
    p.y = e.clientY
    moved += Math.abs(dx) + Math.abs(dy)
    if (points.size === 2) {
      const now = pinch()
      if (dist > 0 && now > 0) zoom(Math.log(dist / now))
      dist = now
    } else if (moved > 3) rotate(dx, dy)
  }
  canvas.onpointerup = (e) => {
    if (points.delete(e.pointerId) && moved < 5) setHidden(!hidden, !hidden)
  }
  canvas.onlostpointercapture = canvas.onpointercancel = (e) => points.delete(e.pointerId)
  canvas.onwheel = (e) => {
    e.preventDefault()
    zoom(clamp(e.deltaY * (e.deltaMode === 1 ? 0.037 : e.ctrlKey ? 0.009 : 0.00115), -0.22, 0.22))
  }
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.target === slider && e.key.startsWith('Arrow')) {
      e.preventDefault()
      const delta = ['ArrowLeft', 'ArrowDown'].includes(e.key) ? -1 : 1
      slider.value = +slider.value + delta
      slider.oninput()
      return
    }
    if (
      e.code === 'Space' &&
      e.target.matches('button:focus-visible') &&
      e.target.id !== 'pause' &&
      e.target.id !== 'loop' &&
      !e.target.closest('nav')
    )
      return
    const k = e.key.toLowerCase()
    if ('12345678'.includes(k) && k.length === 1) change(Number(k) - 1)
    else if (k === ',' || k === '.') {
      const frames = Math.round(time * 24) + (k === ',' ? -1 : 1)
      time = advance(frames / 24, 0, solo)
      setPaused(true)
    } else if (k === 'l') change(-1)
    else if (k === 'p' && mode >= 5) $('#path').click()
    else if (k === 'g') change(5)
    else if (k === 'h') setHidden(!hidden)
    else if (k === 'escape') setHidden(false)
    else if (k === 'r') reset()
    else if (k === ' ') togglePlay()
    else if (k === 'arrowright') mode === 6 ? moveCity(1) : rotate(-24, 0)
    else if (k === 'arrowleft') mode === 6 ? moveCity(-1) : rotate(24, 0)
    else if (k === 'arrowup') rotate(0, 24)
    else if (k === 'arrowdown') rotate(0, -24)
    else if (k === '+' || k === '=') zoom(-0.1)
    else if (k === '-') zoom(0.1)
    else return
    e.preventDefault()
  })
  text()
}
function fail(error) {
  console.error(error)
  loader.classList.remove('done')
  loader.removeAttribute('aria-hidden')
  $('#loading').textContent = words(
    '场景加载失败，请检查 WebGL 2 和贴图',
    'Scene unavailable. Check WebGL 2 and textures.',
  )
  $('#retry').hidden = false
  $('#retry').onclick = () => location.reload()
}
async function start() {
  const app = await createScene(canvas, (f) => ($('.bar div').style.width = f * 100 + '%'))
  controls(app)
  const move = headset(app, $('#vr'), () => announce(words('无法启动 VR', 'VR is unavailable')))
  let last = 0,
    first = true,
    redrawUntil = 0
  // Let damped camera controls settle after a gesture, then let a paused
  // scene rest on the last presented frame.
  const invalidate = () => {
    redrawUntil = performance.now() + 1550
  }
  for (const ev of [
    'pointerdown',
    'pointermove',
    'keydown',
    'input',
    'click',
    'wheel',
    'resize',
    'pageshow',
  ]) {
    window.addEventListener(ev, invalidate, { passive: true })
  }
  document.addEventListener('visibilitychange', () => (last = 0))
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    fail('WebGL context lost')
  })
  let lastMode = -1
  const tick = (stamp) => {
    if (!app.renderer.xr.isPresenting) {
      if (document.hidden || (!first && paused && stamp > redrawUntil)) return
      if (stamp - last < 14 && last > 0) return
    }
    const dt = last ? clamp((stamp - last) / 1000, 0, 0.12) : 0
    last = stamp
    if (!paused && !scrubbing) {
      time = advance(time, dt, solo)
      if (atEnd(time, solo)) {
        setPaused(true)
      }
    }
    const shot = shotAt(time, solo, city)
    mode = shot.chapter
    if (mode !== lastMode) {
      if (lastMode >= 0 && (scrubbing || Math.abs(mode - lastMode) > 1)) app.reset()
      if (mode !== 6) {
        city = 0
        cityTime = 4
        lat = cities[0][2]
        lon = cities[0][3]
      }
      front = false
      lastMode = mode
      text()
    }
    if (
      mode === 6 &&
      city !== 0 &&
      solo < 0 &&
      (shot.transit || shot.local > chapters[mode].duration - 3.1)
    )
      moveCity(-city)
    if (mode === 6) {
      // A seek or direct jump must arrive at the selected city, even
      // if the independently timed pan hasn't finished yet.
      if (shot.ended && cityTime < cityDuration) cityTime = cityDuration
      if (!paused && !scrubbing) cityTime += dt
      const f = phase(cityTime, 0, cityDuration)
      lat = fromLat + (cities[city][2] - fromLat) * f
      lon = fromLon + (cities[city][3] - fromLon) * f
      shot.latitude = lat
      shot.longitude = lon
      if (cityTime < 3.2) locationLabel()
    }

    if (app.renderer.xr.isPresenting) move(dt)
    score.sync(time, !paused && !scrubbing)
    shot.front = front
    if (shot.transit && solo < 0 && !paused) app.release(dt)
    shot.dt = dt
    const result = app.draw(shot)
    if (mode === 5 && viewFront !== result.viewFront) {
      viewFront = result.viewFront
      text()
    }
    describe(shot, result)
    if (first) {
      loader.classList.add('done')
      loader.setAttribute('aria-hidden', 'true')
      first = false
    }
  }
  app.renderer.setAnimationLoop(tick)
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) {
      score.dispose()
      app.renderer.setAnimationLoop(null)
      app.renderer.dispose()
    }
  })
}
start().catch(fail)
