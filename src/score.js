import { chapters, total } from './story.js'
import { workAt } from './farmer.js'
const chords = [
  [38, 45, 54, 59, 64],
  [31, 50, 55, 59, 64],
  [35, 47, 54, 62, 64],
  [33, 45, 52, 59, 62],
  [31, 43, 50, 59, 66],
  [38, 45, 52, 57, 66],
  [40, 47, 55, 62, 66],
  [35, 47, 54, 57, 62],
  [33, 45, 52, 59, 64],
]

function orchestra(ctx) {
  const master = ctx.createGain()
  // Let the wind and a sustained open fifth carry the loop point. The
  // convolver's last tail must be silent before the buffer wraps.
  master.gain.setValueAtTime(0, 0)
  master.gain.linearRampToValueAtTime(0.92, 0.18)
  master.gain.setValueAtTime(0.92, total - 2.6)
  master.gain.linearRampToValueAtTime(0, total)
  master.connect(ctx.destination)
  const bus = ctx.createBiquadFilter()
  bus.type = 'lowpass'
  bus.frequency.setTargetAtTime(2700, ctx.currentTime, 0.72)
  bus.Q.value = -0.7
  bus.connect(master)

  // A stereo diffuse tail with a short predelay. Generate it just once.
  const ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 5.4), ctx.sampleRate)
  let seed = 217
  for (let channel = 0; channel < 2; channel++) {
    const samples = ir.getChannelData(channel)
    let prev = 0
    for (let i = Math.floor(0.036 * ctx.sampleRate); i < samples.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      prev = 0.7 * prev + 0.3 * (seed / 2147483648 - 1)
      samples[i] = prev * (1 - i / samples.length) ** 4
    }
  }
  const hall = ctx.createConvolver()
  hall.buffer = ir
  bus.connect(hall)
  const wet = ctx.createGain()
  wet.gain.value = 0.95
  hall.connect(wet).connect(master)

  const strings = ctx.createPeriodicWave(
    new Float32Array(10),
    new Float32Array([0, 1, 0.42, 0.22, 0.14, 0.085, 0.07, 0.039, 0.019, 0.012]),
  )

  // The long release tails overlap the next phrase.
  function voice(midi, start, level, pan, cents, bowed, length) {
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    const stereo = ctx.createStereoPanner()
    stereo.pan.value = pan
    osc.frequency.value = 440 * 2 ** ((midi - 69) / 12)
    osc.detune.setValueAtTime(cents, start)
    const g = env.gain
    g.setValueAtTime(0, start)
    if (bowed) {
      osc.setPeriodicWave(strings)
      osc.detune.linearRampToValueAtTime(cents * 0.25, start + length)
      g.linearRampToValueAtTime(level, start + 3.7)
      g.linearRampToValueAtTime(level * 0.75, start + length - 4)
      g.linearRampToValueAtTime(0, start + length)
    } else {
      g.linearRampToValueAtTime(level, start + 0.026)
      g.exponentialRampToValueAtTime(0.00001, start + length)
    }
    osc.connect(env).connect(stereo).connect(bus)
    osc.onended = () => {
      osc.disconnect()
      env.disconnect()
      stereo.disconnect()
    }
    osc.start(start)
    osc.stop(start + length + 0.01)
  }

  return {
    pad(chord, when, duration, strength) {
      voice(chord[0], when, 0.092 * strength, 0, 0, true, duration + 3.6)
      for (let i = 1; i < chord.length; i++) {
        const level = (0.039 - 0.0045 * i) * strength
        const pan = i % 2 ? -0.52 : 0.52
        voice(chord[i], when + i * 0.15, level, pan, i + 0.8, true, duration + 3.4)
        voice(chord[i], when + i * 0.21, level * 0.8, -pan, -i, true, duration + 3.8)
      }
    },
    key(midi, when, level, pan) {
      // A felt strike: the higher, slightly stretched partials die first.
      voice(midi, when, level, pan, 0, false, 9.1)
      voice(midi, when + 0.009, level * 0.34, -pan, 3.5, false, 7)
      voice(midi + 12, when, level * 0.31, pan, 1, false, 3.8)
      voice(midi + 19, when, level * 0.12, pan, 4, false, 1.9)
      voice(midi + 24, when, level * 0.07, -pan, 7, false, 0.9)
    },
    light({ end, bridge }) {
      // A pair of string harmonics converge on D, with a fifth above.
      // The motion in vacuum is musical, with no wind until cloud entry.
      voice(74, end, 0.012, -0.58, -8, true, bridge)
      voice(74, end, 0.012, 0.58, 8, true, bridge)
      voice(81, end, 0.006, 0, 2, true, bridge)
    },
  }
}

// Each cue follows the chapter clock. Pitch, relative onset, velocity.
// The launch's rising fifth returns an octave higher in the city sequence.
function score(ctx) {
  const orch = orchestra(ctx)

  const [launch, truss, film, scan, worker, orbit, cities, dawn] = chapters
  function cue({ start, duration }, harmony, notes, strength = 1) {
    const span = duration / harmony.length
    harmony.forEach((id, i) => orch.pad(chords[id], start + span * i, span, strength))
    notes.forEach(([note, beat, level, pan], i) =>
      orch.key(note, start + beat * duration, level, pan ?? 0.26 * Math.sin(3 * start + 2 * i)),
    )
  }
  function travel({ end, bridge }, chord, notes) {
    if (bridge) cue({ start: end, duration: bridge }, [chord], notes, 0.74)
  }
  cue(
    launch,
    [7, 8],
    [
      [50, 0.04, 0.1],
      [57, 0.32, 0.08],
      [59, 0.51, 0.09],
      [62, 0.7, 0.11],
      [64, 0.83, 0.07],
    ],
  )
  cue(
    truss,
    [0],
    [
      [66, 0.04, 0.11],
      [69, 0.41, 0.076],
      [62, 0.81, 0.065],
    ],
  )
  cue(
    film,
    [4, 5],
    [
      [59, 0.06, 0.093],
      [64, 0.23, 0.086],
      [69, 0.36, 0.078],
      [71, 0.45, 0.072],
      [74, 0.55, 0.1],
      [69, 0.79, 0.054],
    ],
  )
  cue(
    scan,
    [6],
    [
      [64, 0.1, 0.082],
      [59, 0.24, 0.068],
      [57, 0.6, 0.065],
    ],
  )
  cue(
    worker,
    [2, 1],
    [
      [50, 0.06, 0.075],
      [57, 0.21, 0.062],
      [54, 0.28, 0.072],
      [52, 0.37, 0.052],
      [50, 0.54, 0.084],
      [59, 0.7, 0.068],
      [62, 0.76, 0.092],
      [64, 0.9, 0.059],
    ],
  )
  cue(
    orbit,
    [3, 0],
    [
      [57, 0.03, 0.095],
      [64, 0.15, 0.083],
      [69, 0.35, 0.062],
      [66, 0.53, 0.105],
      [74, 0.56, 0.04],
      [64, 0.79, 0.073],
    ],
  )
  cue(
    cities,
    [4, 7],
    [
      [62, 0.04, 0.115],
      [69, 0.28, 0.088],
      [71, 0.5, 0.095],
      [74, 0.71, 0.1],
    ],
  )
  cue(
    dawn,
    [8, 0],
    [
      [69, 0.035, 0.084],
      [64, 0.21, 0.072],
      [62, 0.5, 0.102],
      [50, 0.52, 0.068],
      [74, 0.61, 0.027],
    ],
  )

  // Keep the intervening bars more spacious. The framework and membrane
  // already share a continuous take with no additional travel time.
  travel(launch, 3, [
    [69, 0.18, 0.06],
    [64, 0.65, 0.042],
  ])
  travel(film, 1, [
    [66, 0.14, 0.067],
    [62, 0.56, 0.054],
  ])
  travel(scan, 8, [
    [52, 0.12, 0.064],
    [59, 0.5, 0.052],
  ])
  travel(worker, 5, [
    [66, 0.08, 0.07],
    [69, 0.34, 0.051],
    [64, 0.72, 0.054],
  ])
  // Answer the reflection with a small cascade across the stereo field.
  orch.light(orbit)
  travel(orbit, 2, [
    [66, 0.06, 0.068, -0.43],
    [69, 0.27, 0.062, -0.18],
    [71, 0.4, 0.058, 0.09],
    [74, 0.51, 0.069, 0.32],
    [78, 0.56, 0.031, 0.46],
    [71, 0.78, 0.047, 0.14],
  ])
  travel(cities, 6, [
    [71, 0.1, 0.072],
    [66, 0.28, 0.067],
    [64, 0.48, 0.061],
    [59, 0.72, 0.05],
  ])
  // The shorter final return needs no new bass attack.
  orch.key(57, dawn.end + dawn.bridge * 0.1, 0.057, -0.14)
}

// Synthesise structure-borne sounds from the ship and suit. The exterior
// sound of moving air returns on Earth. Seeded noise keeps exports repeatable.
function foley(ctx) {
  const [launch, , film, scan, worker, , cities, dawn] = chapters
  const rate = ctx.sampleRate
  const tau = 2 * Math.PI
  // Use the same bands for the interactive mix (32 kHz) and film (48 kHz).
  const bands = [28, 118, 420, 1640].map((hz) => 1 - Math.exp((-tau * hz) / rate))
  const normalize = Math.sqrt(rate / 48000)
  const smooth = (x) => {
    x = Math.max(0, Math.min(x, 1))
    return x * x * (3 - 2 * x)
  }
  let seed = 42164
  function layer(start, length, sample) {
    const buffer = ctx.createBuffer(2, Math.ceil(rate * length), rate)
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c)
      let bass = 0,
        sub = 0,
        body = 0,
        air = 0
      for (let i = 0; i < data.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        const white = (seed / 2147483648 - 1) * normalize
        sub += bands[0] * (white - sub)
        bass += bands[1] * (white - bass)
        body += bands[2] * (white - body)
        air += bands[3] * (white - air)
        const t = i / rate
        data[i] = sample(t, t / length, bass - sub, body - bass, air - body, c ? 1 : -1)
      }
    }
    function play(when, offset) {
      const src = ctx.createBufferSource()
      src.buffer = buffer
      src.connect(ctx.destination)
      src.start(when, offset)
    }
    play(start, 0)
    // Keep consecutive samples on either side of the loop for any layer
    // that extends across the end of the timeline.
    if (start + length > total) play(0, total - start)
  }
  layer(launch.start, launch.duration, (t, p, rumble, roar, hiss) => {
    const ignition = smooth((p - 0.017) / 0.091)
    const power = ignition * (1 - smooth((p - 0.27) / 0.49))
    const wash = 1 + 0.11 * Math.sin(17 * t) + 0.07 * Math.sin(31.7 * t)
    const engine = 0.028 * Math.sin(tau * (41 * t + 1.2 * t * t))
    return power * (wash * (1.37 * rumble + 0.38 * roar + 0.085 * hiss) + engine)
  })
  // Booster separation, then the truss and mast latching just as
  // the first mirror cells start to unfold.
  for (const at of [
    launch.start + 0.64 * launch.duration,
    film.start + 0.075 * film.duration,
    film.start + 0.112 * film.duration,
  ]) {
    layer(at, 0.84, (t, p, low, mid, high) => {
      const impact = 0.064 * Math.sin(tau * (82 * t + 0.3 * (1 - Math.exp(-60 * t))))
      return smooth(t * 230) * ((impact + mid) * Math.exp(-13 * t) + high * 0.48 * Math.exp(-37 * t))
    })
  }
  layer(scan.start, scan.duration, (t, p, low, mid) => {
    const arm = smooth((p - 0.37) / 0.12) * smooth((0.79 - p) / 0.11)
    const servo = Math.sin(tau * (144 * t + 0.48 * t * t))
    return arm * (0.011 * servo + 0.071 * mid)
  })
  // Sample the worker's animation at control rate. The tool falls quiet
  // during inspection and as the worker looks up towards the next shot.
  const motions = Array.from({ length: worker.duration * 100 + 1 }, (_, i) => {
    const { check, look, travel } = workAt(i / 100)
    return { level: (1 - check) * (1 - look), travel }
  })
  layer(worker.start, worker.duration, (t, p, low, mid, high, side) => {
    const at = t * 100,
      i = Math.floor(at),
      k = at - i
    const a = motions[i],
      b = motions[i + 1]
    const contact = smooth(t) * (a.level + (b.level - a.level) * k)
    const travel = a.travel + (b.travel - a.travel) * k
    const sweep = Math.sin(1.04 * t + 2.45 * travel)
    const motor = Math.sin(tau * 110 * t + 2.8 * sweep) + 0.3 * Math.sin(tau * 221 * t)
    const brush = (0.12 * mid + 0.049 * high) * (1 - 0.56 * sweep * sweep)
    return contact * (0.011 * motor + brush) * (1 + 0.26 * side * sweep)
  })
  // Dry switch contact and a short two-tone confirmation inside the suit.
  for (const [tap, hz] of [
    [8.7, 554.37],
    [9.79, 830.61],
  ]) {
    layer(worker.start + tap, 0.36, (t, p, low, mid, high) => {
      const latch = (0.35 * mid + 0.16 * high) * Math.exp(-t * 118)
      const u = Math.max(0, t - 0.056)
      const tone = 0.033 * Math.sin(tau * hz * u) * smooth(u / 0.012) * Math.exp(-u * 16)
      return latch + tone
    })
  }
  layer(cities.end, cities.bridge, (t, p, low, mid, high, side) => {
    const cloud = smooth((p - 0.18) / 0.47) * smooth((1 - p) / 0.34)
    const gust = 0.83 + 0.13 * Math.sin(3.1 * t + 0.5 * side) + 0.07 * Math.sin(7.3 * t)
    return cloud * gust * (0.49 * low + 0.21 * mid + 0.065 * high)
  })
  // A single gust runs from the last part of the descent to the street
  // and over the loop into the launch site before ignition takes over.
  const airStart = cities.end + cities.bridge * 0.62
  layer(airStart, total - airStart + 2, (t, p, low, mid, high, side) => {
    const breeze = 0.76 + 0.2 * Math.sin(0.94 * t + side * 0.3) + 0.1 * Math.cos(2.2 * t)
    const loopTime = t + airStart - total
    const wind = smooth(t / 2.7) * breeze * (low * 0.24 + mid * 0.073 + high * 0.019)
    const fifth = 0.032 * Math.sin(tau * 146.8324 * t) + 0.017 * Math.sin(tau * 220 * t)
    return smooth((2 - loopTime) / 2) * (wind + smooth(1 + loopTime / dawn.bridge) * fifth)
  })
}

export async function soundtrack(rate) {
  const ctx = new OfflineAudioContext(2, total * rate, rate)
  score(ctx)
  foley(ctx)
  return ctx.startRendering()
}

// Render only on first consent to audio. Seeks and resumes get a short
// crossfade, while ordinary loop boundaries are sample-continuous.
export function createScore() {
  let ctx,
    buffer,
    synth,
    playhead,
    enabled = false
  function stop() {
    if (!playhead) return
    const { gain, node } = playhead
    const now = ctx.currentTime
    gain.gain.cancelScheduledValues(now)
    gain.gain.setTargetAtTime(0, now, 0.012)
    node.stop(now + 0.065)
    playhead = null
  }
  function sync(t, playing) {
    if (!enabled || !buffer || !playing || document.hidden) return stop()
    if (playhead) {
      const drift = Math.abs(((ctx.currentTime - playhead.start) % total) - t)
      if (Math.min(drift, total - drift) < 0.24) return
    }
    stop()
    const gain = ctx.createGain(),
      node = ctx.createBufferSource()
    node.buffer = buffer
    node.loop = true
    node.connect(gain).connect(ctx.destination)
    const now = ctx.currentTime
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(0.88, now + 0.065)
    node.start(now, t)
    playhead = { node, gain, start: now - t }
  }
  function hide() {
    if (document.hidden) stop()
  }
  document.addEventListener('visibilitychange', hide)
  return {
    sync,
    async setEnabled(on) {
      enabled = on
      if (!on) {
        stop()
        return false
      }
      try {
        ctx ??= new AudioContext()
        await ctx.resume()
        synth ??= soundtrack(32000)
        buffer = await synth
        return enabled
      } catch {
        synth = null
        enabled = false
        return false
      }
    },
    dispose() {
      enabled = false
      document.removeEventListener('visibilitychange', hide)
      stop()
      ctx?.close().catch(() => {})
      buffer = synth = null
    },
  }
}
