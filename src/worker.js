// 镜面农夫. Coordinates are in metres. Each moving part is batched once,
// including its fabric, hardware, hoses and insignia.
import * as THREE from 'three'
import { goldVisor, instrument } from './visor.js'
import { orbitAt, geo } from './orbit.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const TAU = Math.PI * 2
const v = (a) => (a.isVector3 ? a.clone() : new THREE.Vector3(a[0], a[1], a[2]))
const white = 0xe2e3de,
  shell = 0xf1f1eb,
  canvas = 0xc5c6c1
const rubber = 0x323842,
  alloy = 0x818997,
  black = 0x101721
const red = 0xaa3023,
  trim = 0x606974,
  gold = 0xc29a57
const smooth = THREE.MathUtils.smoothstep

// Continuous weights on the pressure garment, rigid weights on the hardware.
// A weight of 1.4 means 60% of joint 1 and 40% of joint 2.
function rig(mesh, { joints, weight }) {
  const g = mesh.geometry,
    n = g.attributes.position.count
  const indices = new Uint16Array(4 * n),
    weights = new Float32Array(4 * n)
  for (let i = 0; i < n; ++i) {
    const k = weight(i),
      j = Math.floor(k)
    indices[4 * i] = j
    indices[4 * i + 1] = Math.min(j + 1, joints.length - 1)
    weights[4 * i] = 1 - (k - j)
    weights[4 * i + 1] = k - j
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4))
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4))
  const bones = joints.map(() => new THREE.Bone())
  bones.forEach((bone, i) => {
    bone.position.copy(v(joints[i]))
    if (i) bone.position.sub(v(joints[i - 1]))
    const parent = i ? bones[i - 1] : mesh
    parent.add(bone)
  })
  mesh.bind(new THREE.Skeleton(bones))
  mesh.frustumCulled = false
}

// A single indexed surface, including linear-light occlusion in the folds.
function batch() {
  const pos = [],
    norm = [],
    rgb = [],
    idx = []
  function add(geometry, color, shade) {
    const base = pos.length / 3,
      c = new THREE.Color(color)
    const { position, normal } = geometry.attributes
    for (let i = 0; i < position.count; ++i) {
      const a = shade ? shade[i] : 1
      pos.push(position.getX(i), position.getY(i), position.getZ(i))
      norm.push(normal.getX(i), normal.getY(i), normal.getZ(i))
      rgb.push(c.r * a, c.g * a, c.b * a)
    }
    const indices = geometry.index?.array
    if (indices) for (const index of indices) idx.push(base + index)
    else for (let i = 0; i < position.count; ++i) idx.push(base + i)
  }
  function box(p, size, color, radius = 0, rot = [0, 0, 0]) {
    const g = radius ? new RoundedBoxGeometry(...size, 1, radius) : new THREE.BoxGeometry(...size)
    add(
      g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot))).translate(...p),
      color,
    )
  }
  function oval(p, size, color, segments = 16) {
    add(new THREE.SphereGeometry(1, segments, segments / 2).scale(...size).translate(...p), color)
  }
  function cylinder(start, end, radius, color, segments = 20, endRadius = radius) {
    const a = v(start),
      b = v(end),
      dir = b.clone().sub(a)
    const g = new THREE.CylinderGeometry(endRadius, radius, dir.length(), segments)
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()),
    )
    add(g.translate(...a.lerp(b, 0.5)), color)
  }
  function hose(path, radius, color, segments = 18, closed = false) {
    const curve = new THREE.CatmullRomCurve3(path.map(v), closed)
    add(new THREE.TubeGeometry(curve, segments, radius, 7, closed), color)
  }
  // Loft elliptical sections perpendicular to a centreline. Two independent
  // families of bias folds break up the silhouette around the flex bearings.
  function cloth(path, color, pleats, depth = 0.0055, phase = 0, sleeve = false) {
    const start = pos.length / 3
    const spine = new THREE.CatmullRomCurve3(path.map(v), false, 'catmullrom', 0.38)
    const p = [],
      shade = [],
      faces = [],
      rings = pleats * 6,
      sides = 24
    const u = new THREE.Vector3(1, 0, 0),
      w = new THREE.Vector3()
    for (let j = 0; j <= rings; ++j) {
      const t = j / rings,
        point = spine.getPoint(t),
        d = spine.getTangent(t)
      w.crossVectors(d, u).normalize()
      u.crossVectors(w, d)
      const f = (path.length - 1) * t,
        i = Math.min(Math.floor(f), path.length - 2)
      const h = THREE.MathUtils.smoothstep(f - i, 0, 1)
      const radius = (k) => THREE.MathUtils.lerp(path[i][k], path[i + 1][k], h)
      const x = radius(3),
        z = radius(4)
      for (let k = 0; k < sides; k++) {
        const a = (TAU * k) / sides,
          c = Math.cos(a),
          s = Math.sin(a)
        const b = t * pleats * TAU + phase
        const bias = 1.55 * Math.sin(2 * a - b * 0.22) + 1.1 * Math.sin(3 * a + b * 0.15)
        const fold =
          0.62 * Math.cos(b + bias) +
          0.35 * Math.cos(0.63 * b + 3 * a + phase) +
          0.24 * Math.sin(1.7 * b - 2 * a)
        const r = fold * depth * Math.min(1, x / 0.05)
        const vertex = point
          .clone()
          .addScaledVector(u, c * (x + r))
          .addScaledVector(w, s * (z + r))
        p.push(...vertex)
        shade.push((0.9 + 0.1 * fold) * (0.58 + 0.42 * Math.min(1, 9 * t, 9 * (1 - t))))
        if (j < rings) {
          const m = j * sides + k,
            n = j * sides + ((k + 1) % sides)
          faces.push(m, n, m + sides, n, n + sides, m + sides)
        }
      }
    }
    const geom = new THREE.BufferGeometry()
    geom.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
    geom.setIndex(faces)
    geom.computeVertexNormals()
    add(geom, color, shade)
    if (sleeve) {
      // Dye the outer shell itself so no fold can break through the stripe.
      const stripe = new THREE.Color(red),
        offset = rgb.length - p.length
      for (let i = 28 * sides; i < 34 * sides; i++) {
        stripe
          .clone()
          .multiplyScalar(shade[i])
          .toArray(rgb, offset + 3 * i)
      }
    }
    const end = pos.length / 3
    return { start, end, along: (i) => Math.floor((i - start) / sides) / rings }
  }
  function flag(p, width, yaw, tilt = 0) {
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, tilt, 'ZYX'))
    const at = (x, y, z) =>
      v([x, y, z])
        .multiplyScalar(width / 30)
        .applyQuaternion(rotation)
        .add(v(p))
    box(p, [width, (width * 2) / 3, 0.004], 0xc2211b, 0, [0, yaw, tilt, 'ZYX'])
    for (const [x, y, r] of [
      [-10, 5, 3],
      [-5, 8, 1],
      [-3, 6, 1],
      [-3, 3, 1],
      [-5, 1, 1],
    ]) {
      const a = r === 3 ? Math.PI / 2 : Math.atan2(5 - y, -10 - x)
      const points = [],
        faces = []
      for (let j = 0; j < 10; j++) {
        const theta = a + (j * TAU) / 10,
          radius = j % 2 ? r * 0.382 : r
        points.push(
          ...at(x + radius * Math.cos(theta), y + radius * Math.sin(theta), (0.003 * 30) / width),
        )
        faces.push(10, j, (j + 1) % 10)
      }
      points.push(...at(x, y, (0.003 * 30) / width))
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
      g.setIndex(faces)
      g.computeVertexNormals()
      add(g, 0xffcf42)
    }
  }
  function finish(parent, material, pivot = [0, 0, 0], skeleton) {
    const geo = new THREE.BufferGeometry()
    for (const [name, data] of [
      ['position', pos],
      ['normal', norm],
      ['color', rgb],
    ]) {
      geo.setAttribute(name, new THREE.Float32BufferAttribute(data, 3))
    }
    geo.setIndex(idx)
    geo.translate(...pivot.map((x) => -x))
    const mesh = skeleton ? new THREE.SkinnedMesh(geo, material) : new THREE.Mesh(geo, material)
    if (skeleton) rig(mesh, skeleton)
    mesh.position.set(...pivot)
    mesh.castShadow = mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  return { add, box, oval, cylinder, hose, cloth, flag, finish, count: () => pos.length / 3 }
}

function helmet(group, material, sky) {
  const { box, oval, cylinder, hose, finish } = batch()
  oval([0, 0, 0], [0.19, 0.192, 0.189], shell, 40)
  // A curved gold shield with an unbroken rounded seal around its aperture.
  const points = [],
    indices = [],
    rim = [],
    steps = 64,
    rings = 16
  for (let j = 0; j <= rings; j++) {
    for (let i = 0; i < steps; i++) {
      const a = (i * TAU) / steps,
        c = Math.cos(a),
        s = Math.sin(a)
      const phi = j / rings / Math.sqrt((c / 1.22) ** 2 + (s / 0.69) ** 2)
      const p = [0.198 * c * Math.sin(phi), 0.198 * s * Math.sin(phi) - 0.002, 0.215 * Math.cos(phi)]
      points.push(...p)
      if (j === rings) rim.push(p)
      else {
        const k = j * steps + i,
          l = j * steps + ((i + 1) % steps)
        indices.push(k, k + steps, l, l, k + steps, l + steps)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  g.setIndex(indices)
  // Analytic normals also cover the duplicated pole at the visor centre.
  const normals = []
  for (let i = 0; i < points.length; i += 3) {
    normals.push(
      ...new THREE.Vector3(
        points[i] / 0.198 ** 2,
        (points[i + 1] + 0.002) / 0.198 ** 2,
        points[i + 2] / 0.215 ** 2,
      ).normalize(),
    )
  }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  hose(rim, 0.014, black, 64, true)
  hose(
    rim.map(([x, y, z]) => [x * 1.022, y * 1.09, z - 0.007]),
    0.012,
    alloy,
    64,
    true,
  )
  hose(
    rim.map(([x, y, z]) => [x * 1.022, y * 1.13, z - 0.016]),
    0.014,
    shell,
    64,
    true,
  )
  for (const s of [-1, 1]) {
    cylinder([s * 0.166, 0, 0], [s * 0.2, 0, 0], 0.063, rubber, 32)
    cylinder([s * 0.2, 0, 0], [s * 0.208, 0, 0], 0.052, canvas, 32)
    cylinder([s * 0.208, 0, 0], [s * 0.211, 0, 0], 0.03, alloy)
    cylinder([s * 0.211, 0, 0], [s * 0.213, 0, 0], 0.021, trim, 8)
    box([s * 0.151, 0.103, 0.071], [0.064, 0.06, 0.123], white, 0.012, [0, s * 0.15, 0])
    cylinder([s * 0.159, 0.103, 0.123], [s * 0.161, 0.103, 0.139], 0.025, rubber)
    cylinder([s * 0.161, 0.103, 0.138], [s * 0.161, 0.103, 0.142], 0.018, 0xa9c7da)
  }
  box([0, 0.153, 0.124], [0.075, 0.037, 0.072], canvas, 0.009)
  box([0, 0.153, 0.162], [0.055, 0.023, 0.005], black, 0.002)
  cylinder([0, 0.153, 0.16], [0, 0.153, 0.17], 0.009, 0x3a5162)
  const head = finish(group, material)
  head.name = '头盔'
  head.position.set(0, 1.66, 0.105)
  const visor = new THREE.Mesh(
    g,
    sky
      ? goldVisor(sky)
      : new THREE.MeshPhysicalMaterial({
          color: 0xd89840,
          metalness: 0.96,
          roughness: 0.092,
          clearcoat: 0.85,
          clearcoatRoughness: 0.045,
          envMapIntensity: 1.35,
          emissive: 0x170b03,
        }),
  )
  head.add(visor)
  return head
}

function suit(group, material) {
  const { box, oval, cylinder, hose, flag, cloth, finish } = batch()
  cloth(
    [
      [0, 0.822, -0.015, 0.075, 0.084],
      [0, 0.913, 0, 0.212, 0.163],
      [0, 1.05, 0, 0.201, 0.147],
      [0, 1.223, 0.012, 0.209, 0.157],
      [0, 1.39, 0.044, 0.24, 0.167],
      [0, 1.464, 0.068, 0.191, 0.142],
      [0, 1.515, 0.077, 0.139, 0.128],
    ],
    white,
    12,
    0.004,
  )
  // Neck and waist bearings.
  for (const [y, z, h, r, c] of [
    [1.45, 0.081, 0.037, 0.191, canvas],
    [1.482, 0.083, 0.024, 0.187, trim],
    [1.505, 0.083, 0.009, 0.19, alloy],
    [1.514, 0.083, 0.011, 0.179, black],
  ]) {
    cylinder([0, y, z], [0, y + h, z], r, c, 40)
  }
  oval([0, 0.994, 0], [0.213, 0.072, 0.163], trim, 32)
  for (const s of [-1, 1]) {
    box([s * 0.16, 0.982, 0.1], [0.092, 0.067, 0.08], alloy, 0.008, [0, s * 0.55, 0])
    box([s * 0.16, 0.987, 0.117], [0.064, 0.039, 0.066], rubber, 0.006, [0, s * 0.55, 0])
    box([s * 0.123, 1.319, 0.145], [0.044, 0.304, 0.035], canvas, 0.009, [0.16, s * 0.32, -s * 0.17])
    box([s * 0.123, 1.37, 0.166], [0.048, 0.044, 0.04], trim, 0.004, [0.16, s * 0.32, -s * 0.17])
    cylinder([s * 0.115, 1.115, 0.115], [s * 0.115, 1.115, 0.173], 0.049, rubber, 12)
    cylinder([s * 0.115, 1.115, 0.168], [s * 0.115, 1.115, 0.186], 0.039, s > 0 ? red : 0x3a5e83, 24)
    cylinder([s * 0.115, 1.115, 0.185], [s * 0.115, 1.115, 0.2], 0.03, alloy, 8)
    hose(
      [
        [s * 0.115, 1.115, 0.198],
        [s * 0.148, 1.072, 0.246],
        [s * 0.236, 0.991, 0.168],
        [s * 0.256, 1.024, -0.046],
        [s * 0.195, 1.173, -0.192],
      ],
      0.017,
      canvas,
      30,
    )
  }
  // Chest control unit with recessed switches and a short checklist plate.
  box([0, 1.294, 0.203], [0.27, 0.165, 0.097], trim, 0.019)
  box([0, 1.294, 0.219], [0.263, 0.153, 0.09], white, 0.014)
  box([0, 1.304, 0.267], [0.209, 0.072, 0.012], rubber, 0.004)
  box([-0.038, 1.308, 0.275], [0.109, 0.044, 0.007], 0x19333f, 0.004)
  for (let i = 0; i < 5; ++i) {
    box([-0.077 + 0.017 * i, 1.304, 0.28], [0.009, 0.013 + 0.004 * i, 0.003], 0x8ac7ce)
    cylinder([-0.09 + 0.045 * i, 1.244, 0.262], [-0.09 + 0.045 * i, 1.244, 0.277], 0.01, alloy, 12)
  }
  for (let i = 0; i < 2; i++)
    cylinder(
      [0.045 + 0.035 * i, 1.304, 0.273],
      [0.045 + 0.035 * i, 1.304, 0.285],
      0.013,
      i ? red : canvas,
      12,
    )
  box([0, 0.994, 0.166], [0.124, 0.078, 0.035], alloy, 0.007)
  box([0, 0.994, 0.186], [0.082, 0.045, 0.017], rubber, 0.005)
  // Life support pack, thermal blanket, service covers and comms.
  box([0, 1.272, -0.206], [0.46, 0.611, 0.207], trim, 0.032)
  box([0, 1.298, -0.273], [0.448, 0.608, 0.235], white, 0.043)
  box([0, 1.346, -0.393], [0.39, 0.445, 0.02], canvas, 0.01)
  box([0, 1.346, -0.403], [0.377, 0.428, 0.019], white, 0.009)
  box([0, 1.219, -0.414], [0.295, 0.101, 0.016], rubber, 0.006)
  for (let i = 0; i < 7; i++) box([0, 1.18 + 0.013 * i, -0.424], [0.282, 0.007, 0.01], alloy)
  box([0, 1.043, -0.332], [0.396, 0.107, 0.163], canvas, 0.023)
  for (const s of [-1, 1]) {
    box([s * 0.209, 1.314, -0.226], [0.056, 0.508, 0.055], canvas, 0.014)
    box([s * 0.226, 1.315, -0.287], [0.018, 0.173, 0.1], trim, 0.007)
    box([s * 0.197, 1.115, -0.277], [0.057, 0.043, 0.217], alloy, 0.004)
    for (const y of [1.154, 1.356, 1.54])
      cylinder([s * 0.17, y, -0.41], [s * 0.17, y, -0.418], 0.008, trim, 6)
    hose(
      [
        [s * 0.174, 1.454, -0.394],
        [s * 0.182, 1.512, -0.435],
        [s * 0.182, 1.548, -0.43],
        [s * 0.168, 1.57, -0.39],
      ],
      0.007,
      alloy,
    )
  }
  flag([0, 1.435, -0.416], 0.19, Math.PI)
  cylinder([-0.168, 1.56, -0.245], [-0.168, 1.644, -0.245], 0.019, rubber)
  cylinder([-0.168, 1.64, -0.245], [-0.168, 1.853, -0.25], 0.005, alloy, 8)
  hose(
    [
      [-0.21, 1.08, -0.19],
      [-0.245, 1.08, -0.149],
      [-0.252, 1.02, -0.156],
      [-0.21, 1.012, -0.19],
    ],
    0.011,
    gold,
  )
  return finish(group, material)
}

function leg(group, material, s) {
  const { box, oval, cylinder, cloth, finish, count } = batch()
  const hip = [s * 0.113, 0.91, -0.015]
  const x = s * 0.181,
    kx = s * 0.15,
    y = 0.154,
    ky = 0.531,
    kz = 0.137,
    z = -0.035
  const knee = [kx, ky, kz],
    ankle = [x, y, z]
  const fabric = cloth(
    [
      [...hip, 0.101, 0.123],
      [s * 0.138, 0.842, 0.013, 0.128, 0.137],
      [s * 0.151, (0.84 + ky) / 2, kz * 0.57, 0.123, 0.13],
      [kx, ky + 0.083, kz - 0.029, 0.113, 0.112],
      [kx, ky, kz, 0.106, 0.112],
      [(x + kx) * 0.5, (y + ky) * 0.5, (z + kz) * 0.5, 0.106, 0.106],
      [x, y + 0.058, z + 0.024, 0.094, 0.093],
      [x, y, z, 0.083, 0.079],
    ],
    white,
    21,
    0.006,
    s * 1.6,
  )
  oval(hip, [0.115, 0.105, 0.121], canvas)
  const pads = count()
  // Segmented knee pads and thigh tool pouch.
  box([kx, ky, kz + 0.106], [0.158, 0.16, 0.044], canvas, 0.021, [0.12, s * 0.15, 0])
  box([kx, ky, kz + 0.124], [0.123, 0.126, 0.025], trim, 0.012, [0.12, s * 0.15, 0])
  for (let i = -1; i < 2; i++)
    box([kx, ky + 0.036 * i, kz + 0.137 + 0.004 * i], [0.113, 0.027, 0.009], alloy, 0.004, [
      0.12,
      s * 0.15,
      0,
    ])
  const thigh = count()
  const pouch = [s * 0.262, 0.774, kz * 0.38]
  box(pouch, [0.066, 0.176, 0.17], canvas, 0.024, [-0.28, s * -0.3, s * 0.16])
  box([s * 0.284, 0.807, kz * 0.32], [0.037, 0.069, 0.159], white, 0.012, [-0.28, s * -0.3, s * 0.16])
  box([s * 0.309, 0.772, kz * 0.37], [0.009, 0.04, 0.045], trim, 0.003, [0, s * -0.3, s * 0.16])
  const boots = count()
  // Boots with an overlapping pressure seal and separate tread blocks.
  cylinder([x, y - 0.025, z], [x, y + 0.04, z + 0.017], 0.103, canvas)
  cylinder([x, y + 0.006, z + 0.008], [x, y + 0.03, z + 0.014], 0.105, trim)
  cylinder([x, y + 0.031, z + 0.014], [x, y + 0.052, z + 0.026], 0.103, red)
  const boot = (h, length, size, col, r = 0) => box([x, y + h, z + length], size, col, r)
  boot(-0.051, 0, [0.182, 0.158, 0.195], white, 0.042)
  boot(-0.083, 0.067, [0.181, 0.108, 0.299], canvas, 0.035)
  boot(-0.103, 0.151, [0.178, 0.07, 0.14], trim, 0.025)
  boot(-0.084, 0.14, [0.18, 0.062, 0.02], white, 0.008)
  boot(-0.129, 0.059, [0.187, 0.032, 0.322], rubber, 0.015)
  for (let i = 0; i < 8; i++) boot(-0.149, -0.079 + i * 0.039, [0.173, 0.01, 0.022], trim)
  const mesh = finish(group, material, undefined, {
    joints: [hip, knee, ankle],
    weight(i) {
      if (i >= boots) return 2
      if (i >= thigh) return 0
      if (i >= pads) return 0.52
      if (i >= fabric.end) return 0
      const t = fabric.along(i)
      return smooth(t, 0.445, 0.695) + smooth(t, 0.825, 1)
    },
  })

  mesh.name = s > 0 ? '持杆侧腿' : '操作侧腿'
  const vHip = new THREE.Vector3(hip[0], 0, 0)
  const [femur, shin, foot] = mesh.skeleton.bones
  const upper = v(knee).sub(v(hip)),
    lower = v(ankle).sub(v(knee))
  const a = upper.length(),
    b = lower.length()
  upper.normalize()
  lower.normalize()
  const direction = new THREE.Vector3(),
    pole = new THREE.Vector3(),
    target = new THREE.Vector3()
  const shinRotation = new THREE.Quaternion(),
    toeAxis = new THREE.Vector3(1, 0, 0)

  // Use travelled distance as the gait clock. Each boot holds a fixed point
  // on the mirror for 56% of the stride. A short double support period at
  // each transfer keeps both soles planted while the pelvis changes sides.
  return (travel, moving, pelvis) => {
    const phase = (travel + (s < 0 ? 0.5 : 0)) % 1
    const swing = THREE.MathUtils.clamp((phase - 0.53) / 0.44, 0, 1),
      float = Math.sin(Math.PI * swing) ** 2
    const step = 0.25 - phase + smooth(swing, 0, 1)
    const pitch = float * (0.075 + 0.28 * Math.cos(Math.PI * swing))
    target.set(x + s * 0.016 * float, y + float * (0.089 + 0.064 * moving), z + step)
    femur.position.copy(vHip).applyQuaternion(pelvis.quaternion).add(pelvis.position)

    // Two-link IK. Project a forward knee pole onto the plane normal to
    // the hip-to-ankle axis, then solve the triangle by the cosine rule.
    direction.subVectors(target, femur.position)
    const d = direction.length()
    direction.multiplyScalar(1 / d)
    const reach = (a * a - b * b + d * d) / (2 * d)
    const bend = Math.sqrt(Math.max(0, a * a - reach * reach))
    pole.set(s * 0.04, 0, 1)
    pole.addScaledVector(direction, -pole.dot(direction)).normalize()
    pole.multiplyScalar(bend).addScaledVector(direction, reach)
    direction.multiplyScalar(d).sub(pole)
    femur.quaternion.setFromUnitVectors(upper, pole.normalize())
    shinRotation.setFromUnitVectors(lower, direction.normalize())
    shin.quaternion.copy(femur.quaternion).invert().multiply(shinRotation)
    foot.quaternion.setFromAxisAngle(toeAxis, pitch).premultiply(shinRotation.invert())
  }
}

function arm(group, material, s) {
  const { box, oval, cylinder, hose, cloth, flag, finish, count } = batch()
  const pivot = [s * 0.231, 1.382, 0.052]
  const elbow = s > 0 ? [0.373, 1.096, 0.115] : [-0.406, 1.112, 0.099]
  const wrist = s > 0 ? [0.449, 1.01, 0.352] : [-0.233, 1.171, 0.314]
  const shoulder = [s * 0.307, 1.332, 0.065]
  oval(pivot, [0.121, 0.123, 0.128], canvas, 24)
  const band = (a, b, t1, t2, r, c) => cylinder(v(a).lerp(v(b), t1), v(a).lerp(v(b), t2), r, c)
  band(pivot, shoulder, 0.17, 0.43, 0.125, trim)
  band(pivot, shoulder, 0.4, 0.52, 0.127, alloy)
  const fabric = cloth(
    [
      [...pivot, 0.096, 0.118],
      [...shoulder, 0.124, 0.118],
      [s * 0.347, 1.254, 0.074, 0.109, 0.106],
      [...elbow, 0.099, 0.096],
      [...v(elbow).lerp(v(wrist), 0.36), 0.093, 0.094],
      [...wrist, 0.076, 0.077],
    ],
    white,
    15,
    0.005,
    s * 0.48,
    true,
  )
  box([s * 0.424, 1.348, 0.07], [0.042, 0.093, 0.127], canvas, 0.011, [0, 0, s * 0.38])
  if (s > 0) flag([0.445, 1.356, 0.07], 0.115, Math.PI / 2, 0.38)
  else {
    cylinder([-0.432, 1.35, 0.069], [-0.448, 1.357, 0.069], 0.041, 0x233e5d)
    cylinder([-0.448, 1.357, 0.069], [-0.452, 1.35875, 0.069], 0.022, gold)
  }
  const cuffs = count()
  band(elbow, wrist, 0.741, 0.777, 0.092, trim)
  band(elbow, wrist, 0.777, 0.852, 0.094, alloy)
  band(elbow, wrist, 0.852, 0.954, 0.09, s > 0 ? red : 0x354d71)
  band(elbow, wrist, 0.954, 1.025, 0.082, rubber)
  const glove = count()
  if (s > 0) {
    // The silver inner shaft slides inside this grip as the worker leans.
    const end = shaftSocket,
      top = shaftTop
    cylinder(end, top, 0.024, alloy)
    band(end, top, 0, 0.05, 0.028, rubber)
    band(end, top, 0.05, 0.09, 0.027, gold)
    band(end, top, 0.15, 0.27, 0.025, white)
    band(end, top, 0.3, 0.96, 0.025, rubber)
    band(end, top, 0.96, 1, 0.028, gold)
    hose(
      [
        [0.428, 1.084, 0.311],
        [0.55, 1.051, 0.294],
        [0.596, 0.938, 0.369],
        [0.539, 0.853, 0.468],
        [0.509, 0.874, 0.46],
      ],
      0.005,
      gold,
    )
    oval([0.49, 1.012, 0.405], [0.069, 0.094, 0.069], white)
    for (let j = 0; j < 4; ++j) {
      const h = j * 0.034,
        x = 0.482 - h * 0.22,
        z = 0.445 - h * 0.195
      hose(
        [
          [x + 0.039, 0.965 + h, z - 0.059],
          [x + 0.048, 0.965 + h, z + 0.015],
          [x + 0.023, 0.957 + h, z + 0.047],
          [x - 0.023, 0.957 + h, z + 0.041],
        ],
        0.0185,
        canvas,
        9,
      )
      oval([x - 0.022, 0.957 + h, z + 0.038], [0.024, 0.018, 0.02], trim, 10)
    }
    hose(
      [
        [0.453, 1.047, 0.381],
        [0.41, 1.07, 0.433],
        [0.437, 1.083, 0.458],
      ],
      0.026,
      white,
    )
    oval([0.437, 1.083, 0.458], [0.025, 0.025, 0.026], trim, 12)
  } else {
    oval([-0.183, 1.205, 0.341], [0.079, 0.067, 0.055], white)
    for (let j = 0; j < 4; j++) {
      const h = j * 0.026
      hose(
        [
          [-0.161, 1.15 + h, 0.349],
          [-0.094, 1.165 + h, 0.33],
          [-0.073, 1.17 + h, 0.299],
        ],
        0.017,
        canvas,
        8,
      )
      oval([-0.073, 1.17 + h, 0.293], [0.018, 0.017, 0.019], trim, 10)
    }
    hose(
      [
        [-0.213, 1.223, 0.339],
        [-0.192, 1.278, 0.315],
        [-0.149, 1.293, 0.308],
      ],
      0.024,
      white,
    )
    oval([-0.149, 1.293, 0.308], [0.025, 0.024, 0.024], trim, 12)
  }
  const mesh = finish(group, material, undefined, {
    joints: [pivot, elbow, wrist],
    weight(i) {
      if (i >= glove) return 2
      if (i >= cuffs) return 1
      if (i < fabric.start || i >= fabric.end) return 0
      return smooth(fabric.along(i), 0.47, 0.74)
    },
  })
  mesh.name = s > 0 ? '持杆臂' : '操作臂'
  const [upper, lower, hand] = mesh.skeleton.bones
  const origin = v(pivot)
  const humerus = v(elbow).sub(origin)
  const forearm = v(wrist).sub(v(elbow))
  const a = humerus.length(),
    b = forearm.length()
  humerus.normalize()
  forearm.normalize()

  // Project a stable elbow pole out of the chest. Both sleeves keep their
  // rest lengths while the wrist is constrained by the handle or switches.
  const direction = new THREE.Vector3(),
    pole = new THREE.Vector3()
  const swing = new THREE.Quaternion(),
    bend = new THREE.Quaternion()
  function reach(point, orientation) {
    direction.subVectors(point, origin)
    const distance = direction.length()
    direction.normalize()
    const along = (a * a - b * b + distance * distance) / (2 * distance)
    const offset = Math.sqrt(Math.max(0, a * a - along * along))
    pole.set(s > 0 ? 0.24 : -0.79, -0.8, s > 0 ? -0.79 : -0.48)
    pole.addScaledVector(direction, -pole.dot(direction)).normalize()
    pole.multiplyScalar(offset).addScaledVector(direction, along)
    direction.multiplyScalar(distance).sub(pole)
    swing.setFromUnitVectors(humerus, pole.normalize())
    bend.setFromUnitVectors(forearm, direction.normalize())
    upper.quaternion.copy(swing)
    lower.quaternion.copy(swing).invert().multiply(bend)
    hand.quaternion.copy(bend).invert().multiply(orientation)
  }

  if (s > 0) {
    const socketOffset = v(shaftSocket).sub(v(wrist))
    const guide = v(shaftSocket).sub(v(shaftTop)).normalize()
    const projection = guide.dot(socketOffset)
    const side2 = socketOffset.lengthSq() - projection * projection
    const delta = new THREE.Vector3(),
      axis = new THREE.Vector3()
    const palm = new THREE.Quaternion(),
      point = new THREE.Vector3()

    // The swivel is the driving end. Solve for the exposed length of rod
    // and the hand rotation together, including the offset inside the glove.
    return (swivel, sweep, check, look, advance) => {
      point.set(
        0.446 + 0.108 * sweep - 0.028 * check,
        1.041 + 0.027 * sweep + 0.033 * check - 0.04 * look,
        0.37 + 0.033 * advance - 0.04 * sweep * sweep - 0.044 * check - 0.04 * look,
      )
      delta.subVectors(swivel, point)
      const extension = Math.sqrt(delta.lengthSq() - side2) - projection
      axis.copy(socketOffset).addScaledVector(guide, extension).normalize()
      palm.setFromUnitVectors(axis, delta.normalize())
      reach(point, palm)
      return axis.copy(guide).applyQuaternion(palm).multiplyScalar(extension)
    }
  }

  const point = new THREE.Vector3(),
    palm = new THREE.Quaternion()
  const shoulderFree = new THREE.Quaternion(),
    elbowFree = new THREE.Quaternion()
  const angles = new THREE.Euler()
  return (t, check, swing, sweep) => {
    shoulderFree.setFromEuler(angles.set(0.065 - 0.29 * swing + 0.045 * sweep, -0.14, -0.078))
    elbowFree.setFromEuler(angles.set(0.86, -0.57, 0.041))
    if (check === 0) {
      upper.quaternion.copy(shoulderFree)
      lower.quaternion.copy(elbowFree)
      hand.quaternion.identity()
      return
    }
    // The index pad rests 19 mm above each button centre. Withdraw before
    // moving sideways so the glove never drags across the other controls.
    const tap = (start) => smooth(t, start, start + 0.23) - smooth(t, start + 0.34, start + 0.58)
    const press = tap(8.42) + tap(9.49)
    point.set(-0.25 + 0.045 * smooth(t, 9.02, 9.45), 1.167, 0.317 + 0.053 * (1 - press))
    reach(point, palm.identity())
    upper.quaternion.slerp(shoulderFree, 1 - check)
    lower.quaternion.slerp(elbowFree, 1 - check)
    hand.quaternion.slerp(palm, 1 - check)
  }
}

// Twin direct-drive pads rotate in opposite directions to cancel torque on
// the operator. The exposed witness marks turn with the pad, not its shroud.
const shaftTop = [0.442, 1.154, 0.409]
const shaftSocket = [0.536, 0.736, 0.491]
const pivotHeight = 0.147
function cleaner(group) {
  const polisher = new THREE.Group()
  group.add(polisher)
  polisher.name = '双盘镜面清洁机'
  const { box, cylinder, finish } = batch(),
    lights = batch(),
    pad = batch()
  const metal = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.32,
    roughness: 0.43,
  })
  const led = new THREE.MeshBasicMaterial({ vertexColors: true })
  pad.cylinder([0, 0.0003, 0], [0, 0.019, 0], 0.132, trim, 40, 0.136)
  pad.cylinder([0, 0.019, 0], [0, 0.033, 0], 0.136, rubber, 40)
  pad.cylinder([0, 0.033, 0], [0, 0.046, 0], 0.134, alloy, 40, 0.128)
  pad.cylinder([0, 0.046, 0], [0, 0.058, 0], 0.103, black, 40)
  for (let i = 0; i < 12; i++) {
    const a = (i * TAU) / 12,
      c = Math.cos(a),
      s = Math.sin(a)
    pad.box([s * 0.119, 0.047, c * 0.119], [0.014, 0.006, 0.023], i % 3 ? trim : gold, 0.001, [0, a, 0])
    pad.box([s * 0.136, 0.025, c * 0.136], [0.034, 0.015, 0.003], i % 3 ? trim : white, 0, [0, a, 0])
  }
  const disk = pad.finish(polisher, metal)
  const other = disk.clone()
  polisher.add(other)
  disk.position.x = 0.141
  other.position.x = -0.141
  for (const s of [-1, 1]) {
    const x = s * 0.141
    cylinder([x, 0.053, 0], [x, 0.07, 0], 0.116, rubber, 32)
    cylinder([x, 0.07, 0], [x, 0.101, 0], 0.114, white, 32, 0.104)
    cylinder([x, 0.101, 0], [x, 0.112, 0], 0.082, trim, 32)
    cylinder([x, 0.112, 0], [x, 0.135, 0], 0.071, canvas, 32, 0.065)
    box([x, 0.135, 0], [0.081, 0.008, 0.027], red, 0.003)
    for (let j = 0; j < 8; j++) {
      const a = (j * TAU) / 8
      cylinder(
        [x + 0.093 * Math.cos(a), 0.1, 0.093 * Math.sin(a)],
        [x + 0.093 * Math.cos(a), 0.106, 0.093 * Math.sin(a)],
        0.006,
        alloy,
        6,
      )
    }
    box([x, 0.079, 0.111], [0.121, 0.048, 0.045], trim, 0.007)
    lights.box([x, 0.081, 0.134], [0.105, 0.023, 0.006], 0xb4e8ff, 0.002)
    box([x, 0.079, -0.111], [0.093, 0.036, 0.038], rubber, 0.006)
    lights.box([x, 0.08, -0.131], [0.076, 0.014, 0.005], 0xff9c46, 0.002)
  }
  box([0, 0.092, 0], [0.182, 0.067, 0.123], alloy, 0.012)
  cylinder([-0.081, pivotHeight, 0], [0.081, pivotHeight, 0], 0.052, rubber, 24)
  cylinder([-0.049, pivotHeight, 0], [0.049, pivotHeight, 0], 0.057, alloy, 24)
  for (const s of [-1, 1]) {
    box([s * 0.043, 0.101, s * 0.063], [0.039, 0.038, 0.006], black, 0.002)
    lights.box([s * 0.043, 0.102, s * 0.067], [0.026, 0.012, 0.003], 0x65e4ee)
  }
  finish(polisher, metal)
  const lamps = lights.finish(polisher, led)
  lamps.castShadow = lamps.receiveShadow = false
  const shaft = batch()
  shaft.cylinder([0, 0, 0], [0, 1, 0], 0.017, alloy)
  shaft.cylinder([0, 0.052, 0], [0, 0.18, 0], 0.028, trim)
  shaft.cylinder([0, 0.155, 0], [0, 0.19, 0], 0.029, gold)
  const stem = shaft.finish(group, metal)
  stem.name = '伸缩杆'
  const local = new THREE.Vector3()
  const axis = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  const inverse = new THREE.Matrix4()
  // Integral of a smoothstep speed ramp. The two rotors can stop for a
  // check and coast down at the end without a phase jump on timeline seek.
  function integrated(t, start, length) {
    const u = THREE.MathUtils.clamp((t - start) / length, 0, 1)
    return length * u * u * u * (1 - 0.5 * u) + Math.max(0, t - start - length)
  }
  function run(t, torso, pointHand, sweep, check, look, advance) {
    const idle = check + look
    const running = 1 - idle
    polisher.position.set(
      0.659 + 0.291 * sweep - 0.089 * idle,
      0,
      0.746 + 0.063 * advance - 0.072 * sweep * sweep - 0.078 * look,
    )
    polisher.rotation.y = 0.1 + 0.27 * sweep
    stem.position.copy(polisher.position)
    stem.position.y = pivotHeight
    inverse.copy(torso).invert()
    local.copy(stem.position).applyMatrix4(inverse)
    axis.copy(pointHand(local, sweep, check, look, advance))
    stem.scale.y = axis.length() + 0.015
    axis.transformDirection(torso).negate()
    stem.quaternion.setFromUnitVectors(up, axis)
    const elapsed =
      integrated(t, 0, 0.72) -
      integrated(t, 7.1, 1.35) +
      integrated(t, 10.15, 1.28) -
      integrated(t, 21.85, 2.25)
    disk.rotation.y = 7.3 * elapsed
    other.rotation.y = -disk.rotation.y
    led.color.setRGB(1.16 + 0.44 * running, 0.68 + 0.96 * running, 0.35 + 1.3 * running)
  }
  return { polisher, run }
}

const homeward = orbitAt(undefined, undefined, geo(-16, 83))
  .earth.normalize()
  .applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2)

export function createWorker(sky) {
  const group = new THREE.Group(),
    pelvis = new THREE.Group(),
    body = new THREE.Group()
  group.name = '镜面农夫'
  group.add(pelvis)
  pelvis.add(body)
  body.position.set(0, -0.91, 0.015)
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.065,
  })
  suit(body, material)
  const head = helmet(body, material, sky)
  const lights = instrument(body)
  const brush = arm(body, material, 1),
    freeArm = arm(body, material, -1)
  const left = leg(group, material, -1),
    right = leg(group, material, 1)
  const { polisher, run } = cleaner(group)
  const socket = new THREE.Object3D()
  socket.position.set(-0.225, 1.05, -0.16)
  body.add(socket)
  const torso = new THREE.Matrix4(),
    aim = new THREE.Vector3(),
    forward = new THREE.Vector3(0, 0, 1)
  const inverse = new THREE.Quaternion(),
    gaze = new THREE.Quaternion()
  body.updateMatrix()

  // Stateless posing also supports seeking or rendering a single film frame.
  function update(t, { travel = 0, moving = 0, look = 0, check = 0 } = {}) {
    lights(t, check, look)
    const stride = TAU * travel,
      shift = moving * Math.sin(stride)
    const work = (1 - check) * (1 - look)
    const phase = 1.04 * t + 2.45 * travel
    const sweep = (0.48 + 0.52 * moving) * work * Math.sin(phase)
    const breath = Math.sin(1.47 * t)
    pelvis.position.set(
      0.036 * shift,
      0.895 + 0.024 * shift * shift - 0.035 * check + 0.012 * look + 0.002 * breath,
      -0.015,
    )
    const lean = 0.075 + 0.145 * check - 0.098 * look + 0.009 * breath
    pelvis.rotation.set(
      lean,
      0.08 * moving * Math.cos(stride) + 0.082 * sweep,
      -0.034 * shift - 0.045 * check,
      'YXZ',
    )
    left(travel, moving, pelvis)
    right(travel, moving, pelvis)

    // Check the tool first, then the panel. On the last pass the head
    // rises a moment before the torso, settling on the actual Earth.
    const read = smooth(t, 7.78, 8.63) - smooth(t, 9.86, 10.68)
    head.rotation.set(
      0.285 + 0.247 * check + 0.026 * Math.sin(t * 0.87),
      0.39 - 0.58 * read + 0.214 * sweep + 0.05 * work * Math.sin(phase + 0.61),
      -0.03 + 0.071 * check - 0.023 * sweep,
      'YXZ',
    )
    if (look > 0) {
      aim.copy(homeward).applyQuaternion(inverse.copy(pelvis.quaternion).invert())
      gaze.setFromUnitVectors(forward, aim)
      head.quaternion.slerp(gaze, 1 - (1 - look) ** 1.35)
    }
    freeArm(t, check, moving * Math.cos(stride - 0.33), sweep)
    pelvis.updateMatrix()
    torso.multiplyMatrices(pelvis.matrix, body.matrix)
    run(t, torso, brush, sweep, check, look, work * Math.cos(phase))
  }

  update(0)
  return { group, update, polisher, socket }
}
