// 镜面巡检 · the camera and service pod share the main reflector's coordinates.
// The pod is enlarged for readability, like the other equipment on the mirror.
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const white = 0xe1ded6,
  ceramic = 0xaaaeb2,
  shadow = 0x101b2d,
  gasket = 0x283343
const alloy = 0x8491a0,
  safety = 0xb3361b,
  foil = 0xd48f32,
  brass = 0xae7638
const V = (...a) => new T.Vector3(...a)
const tau = Math.PI * 2
const yAxis = V(0, 1, 0),
  zAxis = V(0, 0, 1)
const rot = (axis, r) => new T.Quaternion().setFromAxisAngle(axis, r)
const along = (p, q, t) =>
  V(...p)
    .lerp(V(...q), t)
    .toArray()
const inRange = (a, b, p) => T.MathUtils.smoothstep(p, a, b)

// Bake small repeated components into a single buffer per material and joint.
function buildPodParts(parent, materials) {
  const groups = new Map()
  function add(part, tint, type = 'paint') {
    let g = part
    if (g.index) g = g.toNonIndexed()
    g.deleteAttribute('uv')
    const n = g.attributes.position.count
    const color = new T.Color(tint),
      colors = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) color.toArray(colors, 3 * i)
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    if (!groups.has(type)) groups.set(type, [])
    groups.get(type).push(g)
  }
  function box(at, size, tint, r = 0, q, type) {
    const b = r ? new RoundedBoxGeometry(...size, 1, r) : new T.BoxGeometry(...size)
    if (q) b.applyQuaternion(q)
    add(b.translate(...at), tint, type)
  }
  function pipe(a, b, r, tint, type = 'metal', sides = 12, top = r) {
    const d = V(...b).sub(V(...a))
    const q = new T.Quaternion().setFromUnitVectors(yAxis, d.clone().normalize())
    const shape = new T.CylinderGeometry(top, r, d.length(), sides)
    add(shape.applyQuaternion(q).translate(...along(a, b, 0.5)), tint, type)
  }
  function ring(c, r, gauge, tint, q, type = 'metal') {
    const g = new T.TorusGeometry(r, gauge, 8, 48)
    if (q) g.applyQuaternion(q)
    add(g.translate(...c), tint, type)
  }
  function oval(at, diameters, tint, type = 'paint') {
    add(new T.SphereGeometry(1, 28, 18).scale(...diameters).translate(...at), tint, type)
  }
  function crinkle(at, size) {
    // Flat microfacets catch the key light differently across the thermal blankets.
    const g = new T.BoxGeometry(...size, 9, 5, 8).toNonIndexed()
    const p = g.attributes.position
    for (let j = 0; j < p.count; j++) {
      const x = p.getX(j),
        y = p.getY(j),
        z = p.getZ(j)
      const k = 1 + 0.025 * Math.sin(x * 743 + y * 257 + z * 427)
      p.setXYZ(j, x * k, y * k, z * k)
    }
    g.computeVertexNormals()
    add(g.translate(...at), foil, 'foil')
  }
  function finish() {
    for (const [type, list] of groups) {
      const mesh = new T.Mesh(mergeGeometries(list), materials[type])
      mesh.castShadow = mesh.receiveShadow = type !== 'lamp'
      parent.add(mesh)
      for (const g of list) g.dispose()
    }
  }
  return { add, box, pipe, ring, oval, crinkle, finish }
}

function moduleHull(chassis, materials) {
  const { add, pipe, ring, box, oval, crinkle, finish } = buildPodParts(chassis, materials)
  // Pressurized cylindrical cabin, heat shield and docking collar.
  pipe([0, 0, -1.36], [0, 0, 0.55], 0.96, white, 'paint', 48)
  oval([0, 0, -1.33], [0.94, 0.94, 0.45], ceramic)
  for (const [z, r, w, c] of [
    [-1.36, 0.966, 0.055, gasket],
    [-1.25, 0.977, 0.025, ceramic],
    [-0.76, 0.968, 0.022, alloy],
    [-0.08, 0.973, 0.022, gasket],
    [0.06, 0.97, 0.028, white],
    [0.49, 0.97, 0.045, shadow],
  ])
    ring([0, 0, z], r, w, c)
  pipe([0, 0, -1.94], [0, 0, -1.51], 0.61, gasket, 'metal', 24, 0.72)
  ring([0, 0, -1.91], 0.611, 0.055, alloy)
  for (let i = 0; i < 16; i++) {
    const a = (tau * i) / 16
    const x = Math.cos(a),
      y = Math.sin(a)
    box(
      [x * 0.962, y * 0.962, -1.034],
      [0.045, 0.317, 0.38],
      i % 3 ? ceramic : gasket,
      0.008,
      rot(zAxis, a),
    )
    box([x * 0.97, y * 0.97, -0.021], [0.039, 0.114, 0.15], brass, 0.006, rot(zAxis, a))
  }

  // Armoured convex windows with radial ribs, side rails and a pilot under the canopy.
  const window = new T.SphereGeometry(0.924, 64, 32, 0, tau, 0, 1.47)
  add(
    window
      .rotateX(Math.PI / 2)
      .scale(1, 1, 1.15)
      .translate(0, 0, 0.47),
    0x1f4056,
    'window',
  )
  oval([0, 0, 0.57], [0.76, 0.76, 0.155], shadow, 'metal')
  for (const side of [-1, 1]) {
    box([0.35 * side, -0.18, 0.748], [0.37, 0.66, 0.33], gasket, 0.08)
    oval([0.305 * side, -0.125, 0.881], [0.274, 0.257, 0.254], white)
    oval([0.303 * side, 0.18, 0.894], [0.207, 0.232, 0.23], white)
    oval([0.3 * side, 0.183, 1.024], [0.19, 0.145, 0.142], 0xcca16b, 'metal')
    for (let j = 0; j < 5; j++)
      box(
        [side * 0.31 + j * 0.04 - 0.076, -0.114, 1.187],
        [0.025, 0.022, 0.032],
        j === 3 ? 0xf19d45 : 0x78d7ff,
        0,
        undefined,
        'lamp',
      )
    box([side * 0.272, -0.206, 1.175], [0.47, 0.159, 0.146], shadow, 0.03)
  }
  ring([0, 0, 0.574], 0.925, 0.058, white, undefined, 'paint')
  ring([0, 0, 0.625], 0.916, 0.019, alloy)
  const rim = (a, b) => [
    0.943 * Math.cos(a) * Math.cos(b),
    0.943 * Math.sin(b),
    0.47 + 1.073 * Math.sin(a) * Math.cos(b),
  ]
  for (const b of [-0.53, 0.64])
    for (let i = 0; i < 26; i++)
      pipe(rim(0.1 + i * 0.113, b), rim(0.1 + (i + 1) * 0.113, b), 0.038, ceramic, 'paint', 8)
  for (const a of [0.65, Math.PI - 0.65, Math.PI / 2])
    for (let i = 0; i < 12; i++)
      pipe(rim(a, -0.53 + i * 0.0975), rim(a, -0.53 + (i + 1) * 0.0975), 0.027, shadow, 'metal', 7)
  // Insulated crown and lower cockpit shell.
  for (const side of [-1, 1]) {
    const cap = new T.SphereGeometry(0.946, 34, 12, 0, Math.PI, 0, side > 0 ? 0.93 : 1.04)
    add(cap.scale(side, side, 1.146).translate(0, 0, 0.47), white)
    box([side * 0.369, -0.698, 0.932], [0.27, 0.135, 0.225], gasket, 0.034)
    pipe([side * 0.369, -0.698, 1.032], [side * 0.369, -0.698, 1.071], 0.046, 0xbae3ff, 'lamp', 20)
  }
  // Two service racks housing folded radiators, gas bottles and thermal foil.
  for (const s of [-1, 1]) {
    const q = rot(yAxis, Math.PI / 2)
    const X = 1.147 * s
    box([X, -0.272, -0.474], [0.608, 0.738, 2.203], gasket, 0.046)
    for (const a of [-1.17, -0.463, 0.234]) {
      crinkle([1.445 * s, -0.281, a], [0.087, 0.622, 0.613])
      for (const dy of [-0.26, 0.26]) box([1.49 * s, dy - 0.281, a], [0.032, 0.023, 0.612], brass)
      for (const dy of [-0.29, 0.29])
        for (const dz of [-0.303, 0.303])
          box(
            [1.488 * s, dy - 0.281, a + dz],
            [0.039, 0.064, 0.061],
            dy > 0 ? 0xe2e4e0 : 0xb8bab7,
            0.008,
          )
    }
    for (const z of [-1.512, -0.828, -0.116, 0.574])
      box([1.319 * s, -0.289, z], [0.391, 0.773, 0.049], ceramic, 0.01)
    for (const y of [-0.62, 0.09]) {
      pipe([1.495 * s, y, -1.57], [1.495 * s, y, 0.618], 0.024, alloy)
      pipe([1.505 * s, y, -0.6], [1.505 * s, y, -0.062], 0.029, white, 'paint')
    }
    for (const z of [-1.495, 0.55]) {
      box([X, -0.263, z], [0.606, 0.701, 0.309], white, 0.06)
      pipe([X, -0.229, z + 0.13], [X, -0.229, z + 0.18], 0.206, shadow, 'metal', 24)
      ring([X, -0.229, z + 0.194], 0.183, 0.017, alloy)
      pipe([X, -0.229, z + 0.17], [X, -0.229, z + 0.193], 0.15, 0x22354b, 'metal', 24)
      for (const y of [-0.55, 0.044])
        box(
          [X, y, z + 0.156],
          [0.314, 0.046, 0.041],
          y > 0 ? 0x9edfff : 0xff9837,
          0.006,
          undefined,
          'lamp',
        )
    }
    oval([1.17 * s, 0.349, -0.692], [0.238, 0.25, 0.764], alloy, 'metal')
    for (const z of [-1.14, -0.744, -0.309]) ring([1.17 * s, 0.349, z], 0.233, 0.027, ceramic)
    for (const y of [0.735, 0.84]) pipe([s * 0.628, y, -1.279], [s * 0.628, y, 0.344], 0.021, ceramic)
    for (const z of [-1.26, -0.7, -0.25, 0.31])
      pipe([s * 0.628, 0.706, z], [s * 0.628, 0.85, z], 0.019, alloy)
    // Lateral hatch, four perimeter locking lugs.
    const hatch = [0.976 * s, 0.16, -0.422]
    pipe(hatch, [1.033 * s, 0.16, -0.422], 0.282, shadow, 'metal', 32)
    ring([1.04 * s, 0.16, -0.422], 0.25, 0.031, alloy, q)
    pipe([1.041 * s, 0.16, -0.422], [1.048 * s, 0.16, -0.422], 0.206, 0x203c58, 'metal', 32)
    for (let i = 0; i < 4; i++)
      box(
        [
          1.06 * s,
          0.16 + 0.25 * Math.sin((i * Math.PI) / 2),
          -0.422 + 0.25 * Math.cos((i * Math.PI) / 2),
        ],
        [0.045, 0.06, 0.053],
        ceramic,
        0.008,
      )
    // Outriggers, handrails and a pair of passive landing skids.
    for (const z of [-1.147, 0.267]) {
      pipe([X, -0.58, z], [X, -1.262, z], 0.044, white)
      pipe([X, -0.85, z], [X, -1.02, z], 0.052, brass)
      pipe([0.72 * s, -0.565, z], [X, -1.242, z], 0.021, alloy)
      pipe([X, -1.24, z], [1.41 * s, -0.578, z], 0.018, alloy)
    }
    pipe([X, -1.26, -1.34], [X, -1.26, 0.659], 0.049, gasket)
    pipe([X, -1.26, 0.659], [X, -1.152, 0.868], 0.046, alloy)
    for (const z of [-1.16, -0.646, -0.095, 0.367])
      box([X, -1.314, z], [0.15, 0.077, 0.322], shadow, 0.014)
    box([X, -0.274, 0.695], [0.512, 0.09, 0.018], safety)
  }
  // Roof-mounted electronics, white ceramic patch antenna and UHF dipole.
  box([0, 0.965, -0.59], [0.733, 0.233, 1.05], gasket, 0.05)
  for (let i = 0; i < 8; i++) box([0, 1.092, -0.978 + i * 0.095], [0.681, 0.031, 0.061], ceramic, 0.006)
  pipe([0, 1.01, -0.204], [0, 1.219, -0.204], 0.155, alloy)
  oval([0, 1.223, -0.204], [0.249, 0.147, 0.249], white)
  box([0.256, 1.031, -0.892], [0.116, 0.201, 0.144], white, 0.019)
  pipe([0.257, 1.079, -0.892], [0.257, 1.659, -0.892], 0.017, alloy)
  pipe([0.257, 1.659, -0.892], [0.257, 1.962, -0.892], 0.008, white)
  oval([0.257, 1.962, -0.892], [0.025, 0.025, 0.025], 0xff6534, 'lamp')
  // Three narrow survey optics under the forward port.
  box([0, -0.944, 0.461], [0.787, 0.254, 0.54], shadow, 0.031)
  for (const x of [-0.212, 0, 0.212]) {
    pipe([x, -0.944, 0.73], [x, -0.944, 0.837], 0.089, ceramic)
    pipe(
      [x, -0.944, 0.837],
      [x, -0.944, 0.863],
      0.063,
      x === 0 ? 0x86daff : 0x112733,
      x === 0 ? 'lamp' : 'metal',
    )
  }
  finish()
}

function instrument(chassis, materials) {
  const rails = new T.Group(),
    probe = new T.Group()
  chassis.add(rails, probe)
  const k = buildPodParts(rails, materials)
  const h = buildPodParts(probe, materials)
  for (const s of [-1, 1]) {
    const x = s * 0.22
    k.pipe([x, -1.057, 0.474], [x, -1.169, 1.455], 0.091, shadow)
    k.pipe([x, -1.169, 1.44], [x, -1.68, 3.415], 0.049, alloy)
    k.pipe([x, -1.169, 1.44], [x, -1.413, 2.38], 0.063, ceramic)
    k.pipe([x, -1.308, 1.975], [x, -1.342, 2.1], 0.07, brass)
    k.pipe([x, -1.017, 0.511], [x, -1.39, 2.215], 0.029, brass)
    k.box([x, -1.17, 1.448], [0.22, 0.24, 0.12], white, 0.017)
    h.box([s * 0.415, 0, 0], [0.224, 0.238, 0.292], white, 0.025)
    h.pipe([s * 0.416, -0.025, 0.148], [s * 0.416, -0.025, 0.213], 0.055, 0x88dfff, 'lamp')
    h.box([s * 0.394, -0.11, 0.034], [0.154, 0.041, 0.186], 0xb3edff, 0, undefined, 'lamp')
  }
  k.pipe([-0.24, -1.603, 3.08], [0.24, -1.603, 3.08], 0.034, alloy)
  h.box([0, 0.0, 0], [0.96, 0.223, 0.245], gasket, 0.04)
  h.box([0, -0.118, 0], [0.644, 0.027, 0.171], 0xc8faff, 0.004, undefined, 'lamp')
  h.box([0, 0.118, 0], [0.603, 0.038, 0.226], foil, 0.006)
  k.finish()
  h.finish()
  return { rails, probe }
}

export function inspection() {
  const root = new T.Group(),
    pod = new T.Group()
  root.name = '镜面巡检'
  root.add(pod)
  const standard = (metalness, roughness) =>
    new T.MeshStandardMaterial({ vertexColors: true, metalness, roughness })
  const materials = {
    paint: standard(0.14, 0.49),
    metal: standard(0.72, 0.28),
    foil: standard(0.81, 0.25),
    window: new T.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.12,
      metalness: 0.24,
      clearcoat: 1,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    }),
    lamp: new T.MeshBasicMaterial({ vertexColors: true }),
  }
  moduleHull(pod, materials)
  const { rails, probe } = instrument(pod, materials)
  const scale = 0.124
  pod.scale.setScalar(scale)
  // The straight seam between third and fourth axial cells lies at their midpoint.
  const seamX = (2.53171875 + 3.789451171875) * 0.5
  const focus = new T.Vector3()
  const scan = new T.Vector4()
  const center = new T.Vector3()
  function update(cam, p, ctrl, aspect) {
    const approach = inRange(0, 0.4, p),
      depart = inRange(0.73, 1, p)
    const hover = inRange(0.24, 0.425, p) - inRange(0.73, 0.91, p)
    const transit = inRange(0.4, 0.73, p)
    const z = -0.429 - 1.68 * (1 - approach) + 1.992 * depart
    const y = 0.293 + 0.071 * (1 - hover) + 0.005 * Math.sin(tau * p * 2)
    const reach = 0.316 + 0.233 * transit + 0.016 * Math.sin(tau * transit * 2)
    pod.position.set(seamX, y, z)
    rails.scale.z = reach / (3.415 * scale)
    probe.position.set(0, -1.68, reach / scale)
    scan.set(
      seamX,
      z + reach,
      0.137 + 0.018 * Math.cos(transit * tau),
      hover * (0.9 + 0.1 * Math.sin(p * 52)),
    )
    focus.set(seamX, 0, z + 0.115)

    const portrait = aspect < 1
    const angle = 1.166 - 0.413 * p + ctrl.x
    const elevation = T.MathUtils.clamp(0.137 + 0.117 * hover + ctrl.y, 0.012, 1.44)
    const width = Math.max(1, 1.31 / aspect)
    const distance =
      (1.74 - 0.338 * hover - 0.121 * p) * width * T.MathUtils.clamp(Math.exp(ctrl.z), 0.46, 2.8)
    center.set(seamX, 0.225 - 0.034 * hover, z + reach * 0.352)
    const side = distance * Math.cos(elevation)
    cam.position
      .set(side * Math.sin(angle), distance * Math.sin(elevation), side * Math.cos(angle))
      .add(center)
    cam.up.set(0, 1, 0)
    cam.lookAt(center)
    cam.clearViewOffset()
    cam.aspect = aspect
    cam.fov = portrait ? 41 : 39
    cam.near = 0.004
    cam.updateProjectionMatrix()
    return {
      center: center.clone(),
      theta: angle,
      tilt: elevation,
      distance,
      roll: 0,
      fov: cam.fov,
      ox: 0,
      oy: 0,
    }
  }
  return { root, update, focus, scan }
}
