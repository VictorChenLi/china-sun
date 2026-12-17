import * as T from 'three'
import { phase } from './orbit.js'
import { height } from './mirror.js'

const tau = Math.PI * 2,
  Y = new T.Vector3(0, 1, 0)
const V = (...p) => new T.Vector3(...p)
const carbon = 0x172232,
  silver = 0xc8cdd2,
  amber = 0xbc7525,
  dark = 0x364453,
  cream = 0xe6ddca
const circle = (r, a, y = 0) => [r * Math.cos(a), y, r * Math.sin(a)]
const rotation = (a) => new T.Quaternion().setFromAxisAngle(Y, -a)

// A kit of instanced parts. Each type of rail, plate or cylinder is a single draw call.
function kit() {
  const group = new T.Group(),
    batches = {}
  function add(type, at, size, color, q) {
    const matrix = new T.Matrix4().compose(V(...at), q || new T.Quaternion(), V(...size))
    ;(batches[type] ??= []).push([matrix, new T.Color(color)])
  }
  const box = (at, size, c, q) => add('box', at, size, c, q)
  const cyl = (at, r, h, c, q) => add('drum', at, [r, h, r], c, q)
  function beam(A, B, r, c) {
    const a = V(...A),
      b = V(...B),
      d = b.clone().sub(a)
    add(
      'rail',
      a.lerp(b, 0.5).toArray(),
      [r, d.length(), r],
      c,
      new T.Quaternion().setFromUnitVectors(Y, d.normalize()),
    )
  }
  function build(shine = 0.48) {
    const mat = new T.MeshStandardMaterial({ metalness: shine, roughness: 0.36 })
    for (const [type, items] of Object.entries(batches)) {
      const geo =
        type === 'box' ? new T.BoxGeometry() : new T.CylinderGeometry(1, 1, 1, type === 'rail' ? 5 : 20)
      const mesh = new T.InstancedMesh(geo, mat, items.length)
      items.forEach(([m, c], i) => {
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, c)
      })
      group.add(mesh)
    }
    return group
  }
  return { box, cyl, beam, build }
}

function outerRing() {
  const circle = (r, a, y = 0) => [r * Math.cos(a), y - 0.23, r * Math.sin(a)]
  const { box, beam, build, cyl } = kit()
  for (let i = 0; i < 288; i++) {
    const a = (i * tau) / 288,
      b = ((i + 1) * tau) / 288,
      m = (a + b) * 0.5
    const top = 0.239,
      bottom = 0.044
    for (const [r, h, c] of [
      [10, top, cream],
      [10, bottom, silver],
      [9.88, 0.075, dark],
    ])
      beam(circle(r, a, h), circle(r, b, h), 0.019, c)
    beam(circle(10, a, top), circle(10, m, bottom), 0.011, silver)
    beam(circle(10, m, bottom), circle(10, b, top), 0.011, dark)
    beam(circle(10, m, bottom), circle(9.88, m, 0.075), 0.012, silver)
    box(circle(9.868, m, 0.132), [0.053, 0.152, 0.219], i % 4 === 1 ? dark : carbon, rotation(m))
    if (i % 3 === 0) {
      box(circle(9.998, a, 0.152), [0.089, 0.244, 0.076], i % 9 ? dark : silver, rotation(a))
      box(circle(10.04, a, 0.15), [0.033, 0.139, 0.047], i % 9 ? cream : amber, rotation(a))
    }
    if (i % 12 === 0) {
      const q = rotation(a)
      box(circle(10.028, a, 0.111), [0.32, 0.266, 0.38], carbon, q)
      for (const s of [-1, 1]) {
        box(circle(10.045, a + s * 0.016, 0.113), [0.338, 0.29, 0.068], silver, q)
        box(circle(10.193, a + s * 0.009, 0.116), [0.045, 0.17, 0.109], amber, q)
        cyl(circle(10.015, a + s * 0.009, -0.078), 0.049, 0.16, dark)
      }
      cyl(circle(10.02, a, 0.29), 0.042, 0.14, cream)
      if (i % 48 === 0) {
        beam(circle(10, a, 0.3), circle(10, a, 0.68), 0.009, silver)
        beam(circle(10, a, 0.64), circle(9.8, a, 0.25), 0.006, silver)
      }
    }
  }
  // Cross bracing follows the changing height on the back of the dish.
  for (let i = 0; i < 48; i++) {
    const a = (tau * i) / 48
    for (let j = 1; j <= 16; j++) {
      const r = j * 0.62,
        y = height(r, 0) + 0.23
      beam(circle(r, a, y - 0.17), circle(r - 0.62, a, height(r - 0.62, 0) + 0.06), 0.022, dark)
      beam(circle(r, a, y - 0.17), circle(r - 0.31, a, y - 0.034), 0.013, silver)
      if (i % 2 === 0 && j % 2 === 0) {
        box(circle(r, a, y - 0.23), [0.14, 0.15, 0.15], dark, rotation(a))
        cyl(circle(r, a, y - 0.32), 0.06, 0.09, carbon)
      }
    }
  }
  return build()
}

function controlStation() {
  const { box, cyl, beam, build } = kit()
  cyl([0, 0.065, 0], 0.5, 0.16, carbon)
  for (const [y, r, h, c] of [
    [0.13, 0.51, 0.045, silver],
    [0.23, 0.37, 0.17, amber],
    [0.31, 0.4, 0.044, dark],
    [0.42, 0.25, 0.28, cream],
    [0.57, 0.258, 0.065, dark],
    [0.61, 0.23, 0.03, cream],
    [0.65, 0.14, 0.07, amber],
  ])
    cyl([0, y, 0], r, h, c)
  for (let i = 0; i < 16; i++) {
    const a = (i * tau) / 16
    box(circle(0.376, a, 0.221), [0.045, 0.12, 0.084], i % 2 ? dark : silver, rotation(a))
    box(circle(0.251, a, 0.44), [0.015, 0.07, 0.055], carbon, rotation(a))
    if (i % 4 === 0) {
      beam(circle(0.26, a, 0.28), circle(0.68, a, 0.017), 0.021, silver)
      cyl(circle(0.68, a, 0.026), 0.057, 0.04, carbon)
    }
  }
  for (const s of [-1, 1]) {
    const q = new T.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI * 0.5)
    cyl([0.44 * s, 0.34, 0], 0.14, 0.52, cream, q)
    for (const x of [0.28, 0.33, 0.47, 0.58, 0.66]) cyl([x * s, 0.34, 0], 0.146, 0.023, dark, q)
    beam([0.69 * s, 0.34, 0], [1.21 * s, 0.34, 0], 0.021, silver)
    for (let i = 0; i < 5; i++) {
      box([(0.819 + i * 0.106) * s, 0.34, 0], [0.098, 0.017, 0.37], i % 2 ? 0x23406c : 0x253957)
      for (const side of [-1, 1])
        box([(0.819 + i * 0.106) * s, 0.342, 0.19 * side], [0.106, 0.02, 0.013], amber)
    }
  }
  const base = build(),
    mast = kit()
  for (let i = 0; i < 3; i++) {
    const a = (i * tau) / 3,
      b = ((i + 1) * tau) / 3
    mast.beam(circle(0.09, a, 0.66), circle(0.042, a, 1.61), 0.013, cream)
    for (let j = 0; j < 6; j++)
      mast.beam(
        circle(0.089 - 0.008 * j, a, 0.68 + j * 0.15),
        circle(0.081 - 0.008 * j, b, 0.83 + j * 0.15),
        0.008,
        silver,
      )
  }
  mast.cyl([0, 1.61, 0], 0.078, 0.09, amber)
  mast.cyl([0, 1.84, 0], 0.012, 0.41, cream)
  for (let i = 0; i < 2; i++) {
    const a = i * Math.PI
    mast.beam([0, 1.28, 0], circle(0.248, a, 1.33), 0.012, dark)
    mast.cyl(
      circle(0.242, a, 1.35),
      0.113,
      0.038,
      silver,
      new T.Quaternion().setFromAxisAngle(V(0, 0, 1), i ? 0.8 : -0.8),
    )
  }
  const tower = mast.build()
  base.add(tower)
  return { base, tower }
}

function signalTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d'),
    g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [p, l] of [
    [0, 1],
    [0.09, 1],
    [0.15, 0.69],
    [0.27, 0.32],
    [0.52, 0.088],
    [1, 0],
  ])
    g.addColorStop(p, 'rgba(255,255,255,' + l + ')')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(c)
}
function beacon(tex, color, size, pos) {
  const b = new T.Sprite(
    new T.SpriteMaterial({ map: tex, color, blending: T.AdditiveBlending, depthWrite: false }),
  )
  b.scale.setScalar(size)
  b.position.set(...pos)
  return b
}
function tender(tex) {
  const k = kit()
  k.box([0, 0, 0], [0.28, 0.145, 0.165], cream)
  k.box([-0.112, 0.041, 0], [0.083, 0.13, 0.173], amber)
  k.box([0.06, 0.079, 0], [0.136, 0.027, 0.155], carbon)
  for (const s of [-1, 1]) {
    k.box([0, 0, 0.108 * s], [0.228, 0.175, 0.061], dark)
    k.box([0, 0.024, 0.146 * s], [0.211, 0.076, 0.028], silver)
    k.beam([-0.09, 0, 0.109 * s], [-0.24, -0.1, 0.17 * s], 0.014, cream)
    k.cyl([-0.24, -0.108, 0.17 * s], 0.037, 0.029, carbon)
  }
  const m = k.build(),
    lamp = beacon(tex, 0xffbc63, 0.32, [0.1, 0.099, 0.05])
  m.add(lamp)
  return m
}

// Short banks of attitude-control jets illuminate the back of the reflector
// during alignment. Their local light is separate from the solar reflection.
function actuators() {
  const g = new T.BufferGeometry(),
    points = [],
    offsets = []
  for (let i = 0; i < 3000; i++) {
    const r = Math.sqrt((i + 5) / 3005) * 9.76,
      a = i * 2.39996323
    points.push(r * Math.cos(a), -0.18, r * Math.sin(a))
    offsets.push(0.28 + 0.38 * r + 0.43 * Math.sin(a * 3) + 0.46 * Math.sin(i * 11.7))
  }
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  g.setAttribute('delay', new T.Float32BufferAttribute(offsets, 1))
  const m = new T.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `attribute float delay;uniform float time;varying float glow;
 void main(){
   float t=time-delay;
   glow=smoothstep(0.,.36,t)*(1.-smoothstep(.46,1.66,t))*(.8+.2*cos(time*16.+delay*1.6));
   vec4 v=modelViewMatrix*vec4(position,1.);
   gl_Position=projectionMatrix*v;
   gl_PointSize=clamp((21.+glow*237.)/max(.1,-v.z),1.,28.);
 }`,
    fragmentShader: `varying float glow;
 void main(){
   float d=length(gl_PointCoord-.5)*2.;
   vec3 c=mix(vec3(.12,.31,.73),vec3(1.,.85,.66),exp(-d*d*24.));
   gl_FragColor=vec4(c,glow*(exp(-d*d*7.)+.42*exp(-d*14.)));
 }`,
  })
  return new T.Points(g, m)
}

export function structure() {
  const frame = outerRing(),
    { base, tower } = controlStation(),
    tex = signalTexture()
  const root = new T.Group(),
    patrol = tender(tex),
    service = tender(tex)
  const flash = beacon(tex, 0xb5ebff, 0.5, [0, -0.085, 0])
  service.add(flash)
  const lamps = []
  for (let i = 0; i < 24; i++) {
    const a = (i * tau) / 24
    const lamp = beacon(
      tex,
      i % 3 === 0 ? 0xff672f : 0xffdc9e,
      i % 3 === 0 ? 0.42 : 0.265,
      circle(10.075, a, i % 4 === 0 ? 0.45 : 0.13),
    )
    frame.add(lamp)
    lamps.push(lamp)
  }
  const top = beacon(tex, 0xff6633, 0.35, [0, 2.05, 0])
  tower.add(top)
  const jets = actuators()
  root.add(base, frame, patrol, service, jets)
  function update(t, seq, night) {
    jets.visible = night >= 0 && night < 7
    jets.material.uniforms.time.value = night
    const f = Math.max(0.001, seq.truss)
    frame.scale.set(f, 0.6 + 0.4 * f, f)
    frame.visible = f > 0.056
    tower.scale.y = Math.max(0.001, seq.mast)
    top.material.opacity = 0.24 + 0.72 * Math.pow(0.5 + 0.5 * Math.sin(t * 3), 6)
    lamps.forEach((b, i) => (b.material.opacity = 0.72 + 0.28 * Math.cos(i * 0.6 + t * 1.7)))
    patrol.visible = service.visible = seq.focus > 0.9
    const a = t * 0.033 + 0.75
    patrol.position.set(...circle(7.86, a, 0.34 + base.position.y * 0.63))
    patrol.rotation.y = -a - 1.57
    const cycle = t % 48,
      leg = phase(cycle, 0, 18) - phase(cycle, 30, 18)
    const r = 1.27 + leg * 5.2
    const route = 2.68 + (Math.floor(t / 48) + phase(cycle, 42, 6)) * 0.73
    service.position.set(...circle(r, route, height(r, 0) + 0.155 + base.position.y))
    service.rotation.y = -route
    flash.material.opacity =
      cycle > 18 && cycle < 30 ? 0.6 + 0.37 * Math.sin(t * 23) * Math.cos(t * 11) : 0
  }
  return { root, base, update }
}

export function lights(scene) {
  const main = new T.DirectionalLight(0xffdfae, 4.35)
  scene.add(main, main.target, new T.HemisphereLight(0xc5ddff, 0x92b0d5, 1.42))
  const pixels = new Float32Array(256 * 128 * 4)
  for (let j = 0; j < 128; j++)
    for (let i = 0; i < 256; i++) {
      const x = i / 256,
        y = j / 128,
        g = Math.exp(-Math.abs(0.5 - y) * 35)
      const e = y < 0.5 ? 0.18 + 0.11 * Math.cos(x * 42 + y * 14) : 0.005
      pixels.set([0.7 * e + g, e + g * 1.67, 1.55 * e + g * 2.1, 1], (j * 256 + i) * 4)
    }
  const env = new T.DataTexture(pixels, 256, 128, T.RGBAFormat, T.FloatType)
  env.mapping = T.EquirectangularReflectionMapping
  env.needsUpdate = true
  scene.environment = env
  main.castShadow = true
  main.shadow.mapSize.set(1024, 1024)
  main.shadow.camera.left = -2.1
  main.shadow.camera.right = 2.1
  main.shadow.camera.top = 2.1
  main.shadow.camera.bottom = -2.1
  main.shadow.camera.near = 0.25
  main.shadow.camera.far = 18
  main.shadow.camera.updateProjectionMatrix()
  main.shadow.normalBias = 0.003
  main.shadow.bias = -0.00012
  return main
}

export function winch() {
  const anchor = kit()
  anchor.cyl([-2.42, 0.064, -0.21], 0.249, 0.111, dark)
  anchor.cyl([-2.42, 0.135, -0.21], 0.224, 0.046, cream)
  anchor.cyl([-2.42, 0.226, -0.21], 0.121, 0.179, amber)
  anchor.cyl([-2.42, 0.315, -0.21], 0.16, 0.041, silver)
  for (let i = 0; i < 12; i++) {
    const a = (i * tau) / 12
    anchor.cyl([-2.42 + 0.188 * Math.sin(a), 0.161, -0.21 + 0.188 * Math.cos(a)], 0.013, 0.018, dark)
    anchor.box(
      [-2.42 + 0.234 * Math.sin(a), 0.066, -0.21 + 0.234 * Math.cos(a)],
      [0.043, 0.077, 0.037],
      i % 2 ? cream : amber,
      rotation(-a),
    )
  }
  const spool = anchor.build()
  spool.position.set(4.51, 0, 0.52)
  spool.traverse((m) => {
    if (m.isMesh) m.castShadow = m.receiveShadow = true
  })
  return spool
}
