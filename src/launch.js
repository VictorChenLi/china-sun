import * as T from 'three'

// A continuous, time-compressed tracking shot of Horizon over Xichang.
// The model and its markings are an imagined civilian spaceplane.
const vec = (x, y, z) => new T.Vector3(x, y, z)
const tau = 2 * Math.PI,
  up = vec(0, 1, 0),
  clamp = T.MathUtils.clamp
const smooth = (x, a, b) => T.MathUtils.smoothstep(x, a, b)
const white = 0xf4f1e9,
  gray = 0xaab5c3,
  red = 0xb92327,
  steel = 0x61697b,
  black = 0x18202c,
  warm = 0xcf8751,
  navy = 0x263d60,
  windowGlass = 0x203952
const seedGen = (seed) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296

// Static parts of each independently moving assembly are combined in a single draw.
function parts() {
  const verts = [],
    normals = [],
    colors = [],
    faces = []
  function add(g, c, x = 0, y = 0, z = 0, rotation) {
    if (rotation) g.applyQuaternion(rotation)
    const base = verts.length / 3
    const p = g.getAttribute('position'),
      n = g.getAttribute('normal'),
      col = new T.Color(c)
    for (let i = 0; i < p.count; i++) {
      verts.push(x + p.getX(i), y + p.getY(i), z + p.getZ(i))
      normals.push(n.getX(i), n.getY(i), n.getZ(i))
      colors.push(col.r, col.g, col.b)
    }
    if (g.index) for (const v of g.index.array) faces.push(v + base)
    else for (let i = 0; i < p.count; i++) faces.push(i + base)
    g.dispose()
  }
  function box(x, y, z, w, h, d, c, q) {
    add(new T.BoxGeometry(w, h, d), c, x, y, z, q)
  }
  function drum(x, y, z, bottom, top, h, c) {
    add(new T.CylinderGeometry(top, bottom, h, 40), c, x, y, z)
  }
  function contour(profile, color) {
    add(
      new T.LatheGeometry(
        profile.map(([h, r]) => new T.Vector2(r, h)),
        48,
      ),
      color,
    )
  }
  function beam(a, b, r, c) {
    const v = vec(...a),
      w = vec(...b),
      d = w.clone().sub(v),
      q = new T.Quaternion().setFromUnitVectors(up, d.clone().normalize())
    add(new T.CylinderGeometry(r, r, d.length() + 0.002, 6), c, ...v.lerp(w, 0.5), q)
  }
  function plate(points, d, c, z = 0, fin = false) {
    const shape = new T.Shape(points.map((pt) => new T.Vector2(...pt)))
    const g = new T.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false }).translate(
      0,
      0,
      z - d * 0.5,
    )
    if (fin) g.rotateY(-Math.PI * 0.5)
    add(g, c)
  }
  function finish() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    g.setIndex(faces)
    const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.16 })
    return new T.Mesh(g, m)
  }
  return { add, box, drum, beam, plate, contour, finish }
}

function emblem() {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 1024
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#d21c23'
  ctx.fillRect(3, 20, 250, 166)
  ctx.fillStyle = '#ffda50'
  for (const [x, y, r, a] of [
    [44, 62, 25, 0],
    [87, 36, 9, 0.45],
    [104, 52, 9, 0.8],
    [104, 78, 9, 0],
    [87, 96, 9, 0.1],
  ]) {
    ctx.beginPath()
    for (let i = 0; i < 10; i++) {
      const th = i * Math.PI * 0.2 + a,
        R = i % 2 ? r * 0.39 : r
      ctx.lineTo(x + Math.sin(th) * R, y - Math.cos(th) * R)
    }
    ctx.fill()
  }
  ctx.fillStyle = '#131d2c'
  ctx.font = 'bold 192px "Songti SC", "Noto Serif CJK SC",serif'
  ctx.textAlign = 'center'
  Array.from('地平线').forEach((ch, i) => ctx.fillText(ch, 128, 475 + i * 213))
  ctx.font = 'bold 44px Arial'
  ctx.fillText('HORIZON', 128, 990)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  const badge = new T.Mesh(
    new T.CylinderGeometry(0.777, 0.777, 2.02, 24, 1, true, -0.29, 0.65),
    new T.MeshStandardMaterial({
      map,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      roughness: 0.68,
    }),
  )
  badge.position.y = 5.31
  return badge
}

function spaceplane() {
  const b = parts()
  b.contour(
    [
      [0.34, 0.62],
      [0.73, 0.78],
      [1.7, 0.84],
      [3.32, 0.779],
      [4, 0.773],
      [6.67, 0.773],
      [6.95, 0.76],
    ],
    white,
  )
  // The fairing, collar and cabin share their boundary rings. Overlapping
  // skins shimmer where their radii cross as the camera rounds the hull.
  b.contour(
    [
      [8.69, 0.596],
      [8.86, 0.56],
      [9.23, 0.433],
      [9.51, 0.282],
    ],
    white,
  )
  b.contour(
    [
      [9.51, 0.282],
      [9.69, 0.167],
      [9.76, 0.07],
      [9.77, 0],
    ],
    black,
  )
  b.contour(
    [
      [0.18, 0.657],
      [0.28, 0.676],
      [0.35, 0.694],
      [0.61, 0.767],
    ],
    black,
  )
  b.contour(
    [
      [6.95, 0.76],
      [7.12, 0.79],
    ],
    gray,
  )
  b.contour(
    [
      [8.45, 0.679],
      [8.69, 0.596],
    ],
    gray,
  )
  b.contour(
    [
      [7.12, 0.79],
      [7.43, 0.845],
      [7.62, 0.858],
    ],
    white,
  )
  b.contour(
    [
      [8.105, 0.797],
      [8.18, 0.77],
      [8.45, 0.679],
    ],
    white,
  )
  b.contour(
    [
      [7.62, 0.858],
      [7.87, 0.842],
      [8.105, 0.797],
    ],
    black,
  )
  // Faceted observation deck windows in a charcoal thermal surround.
  for (let i = -6; i <= 6; i++) {
    const a = i * 0.269,
      q = new T.Quaternion().setFromAxisAngle(up, a)
    b.box(0.83 * Math.sin(a), 7.861, 0.83 * Math.cos(a), 0.18, 0.26, 0.036, windowGlass, q)
    b.box(0.854 * Math.sin(a), 7.96, 0.854 * Math.cos(a), 0.181, 0.029, 0.012, 0x6893b4, q)
  }
  for (const [h, r, c, w] of [
    [0.61, 0.787, steel, 0.058],
    [0.77, 0.793, red, 0.076],
    [1.41, 0.846, gray, 0.032],
    [1.51, 0.846, steel, 0.023],
    [1.68, 0.846, gray, 0.023],
    [2.23, 0.84, red, 0.062],
    [2.39, 0.84, red, 0.151],
    [3.38, 0.787, steel, 0.015],
    [3.98, 0.781, gray, 0.013],
    [6.58, 0.78, steel, 0.022],
    [6.69, 0.78, red, 0.068],
    [6.83, 0.779, red, 0.034],
    [7.44, 0.852, gray, 0.022],
    [8.38, 0.713, gray, 0.021],
  ]) {
    b.drum(0, h, 0, r, r, w, c)
  }
  for (let i = 0; i < 36; i++) {
    const a = (i * tau) / 36
    b.beam(
      [0.783 * Math.cos(a), 0.8, 0.783 * Math.sin(a)],
      [0.845 * Math.cos(a), 1.35, 0.845 * Math.sin(a)],
      0.018,
      gray,
    )
    b.drum(0.787 * Math.cos(a), 6.55, 0.787 * Math.sin(a), 0.012, 0.012, 0.048, steel)
  }
  // Swept wings, elevons, a single fin and high-contrast leading edges.
  for (const s of [-1, 1]) {
    const mirrored = (p) => p.map(([x, y]) => [s * x, y])
    b.plate(
      mirrored([
        [0.48, 0.58],
        [3.35, 0.7],
        [3.31, 1.46],
        [1.12, 4.47],
        [0.55, 6.22],
      ]),
      0.14,
      black,
      -0.35,
    )
    b.plate(
      mirrored([
        [0.64, 0.79],
        [3.26, 0.86],
        [3.19, 1.43],
        [1, 4.27],
        [0.6, 5.7],
      ]),
      0.165,
      white,
      -0.35,
    )
    b.plate(
      mirrored([
        [2.94, 0.82],
        [3.34, 0.72],
        [3.3, 1.45],
        [2.94, 1.89],
      ]),
      0.18,
      red,
      -0.35,
    )
    b.plate(
      mirrored([
        [1.99, 0.72],
        [2.9, 0.774],
        [2.9, 1.14],
        [2, 1.16],
      ]),
      0.19,
      gray,
      -0.35,
    )
    b.plate(
      mirrored([
        [2.58, 1.7],
        [2.65, 1.58],
        [1.19, 3.5],
        [1.08, 3.87],
      ]),
      0.192,
      navy,
      -0.35,
    )
    b.beam([s * 0.54, 1.05, 0.585], [s * 0.537, 6.6, 0.541], 0.044, gray)
    b.beam([s * 0.54, 1.05, 0.628], [s * 0.537, 6.6, 0.582], 0.018, white)
    for (let i = 0; i < 5; i++) {
      b.box(s * 0.373, 3.49 + i * 0.57, 0.675, 0.13, 0.076, 0.055, steel)
      b.box(s * 0.373, 3.49 + i * 0.57, 0.707, 0.1, 0.058, 0.011, black)
    }
    b.box(s * 0.627, 5.5, 0.45, 0.138, 1.89, 0.075, gray)
    b.box(s * 0.628, 5.56, 0.493, 0.126, 1.62, 0.038, white)
    b.drum(s * 0.36, 0.295, 0, 0.301, 0.234, 0.475, steel)
    b.drum(s * 0.36, 0.117, 0, 0.255, 0.249, 0.263, black)
  }
  b.plate(
    [
      [0.43, 0.6],
      [2.15, 0.35],
      [2.07, 0.91],
      [0.66, 3.02],
    ],
    0.111,
    black,
  )
  b.plate(
    [
      [0.71, 0.73],
      [2.11, 0.54],
      [2.01, 0.85],
      [0.73, 2.82],
    ],
    0.138,
    white,
  )
  b.plate(
    [
      [1.78, 0.566],
      [2.11, 0.54],
      [2.01, 0.85],
      [1.78, 1.132],
    ],
    0.145,
    red,
  )
  const plane = b.finish()
  plane.name = 'Horizon'
  if (typeof document !== 'undefined') plane.add(emblem())
  return plane
}

function companion() {
  const b = parts()
  b.contour(
    [
      [0.05, 0.447],
      [0.32, 0.494],
      [0.57, 0.482],
      [1, 0.472],
      [6.29, 0.472],
      [6.6, 0.465],
      [6.81, 0.438],
      [7.21, 0.342],
      [7.58, 0.197],
      [7.79, 0.084],
      [7.85, 0],
    ],
    white,
  )
  b.contour(
    [
      [0.48, 0.501],
      [0.74, 0.49],
      [0.96, 0.48],
    ],
    steel,
  )
  b.contour(
    [
      [7.34, 0.31],
      [7.67, 0.165],
      [7.865, 0.021],
      [7.876, 0],
    ],
    red,
  )
  for (const [y, c, w] of [
    [0.13, black, 0.21],
    [0.41, red, 0.107],
    [0.52, black, 0.034],
    [1.1, red, 0.12],
    [1.24, red, 0.05],
    [1.48, gray, 0.043],
    [3.68, gray, 0.031],
    [3.75, steel, 0.02],
    [5.31, gray, 0.014],
    [6.31, black, 0.14],
    [6.47, black, 0.036],
    [6.58, red, 0.109],
  ])
    b.drum(0, y, 0, 0.5, 0.5, w, c)
  for (let i = 0; i < 24; i++) {
    const a = (tau * i) / 24
    b.beam(
      [0.495 * Math.cos(a), 0.51, 0.495 * Math.sin(a)],
      [0.478 * Math.cos(a), 1.02, 0.478 * Math.sin(a)],
      0.014,
      gray,
    )
  }
  b.box(0, 3.48, 0.474, 0.087, 4.68, 0.039, gray)
  b.box(0, 3.46, 0.502, 0.061, 4.48, 0.023, white)
  for (let i = 0; i < 4; i++) b.box(0, i * 0.783 + 2.64, 0.507, 0.158, 0.077, 0.025, navy)
  b.drum(0, -0.115, 0, 0.375, 0.25, 0.36, black)
  b.drum(0, -0.29, 0, 0.38, 0.38, 0.028, steel)
  return b.finish()
}

// The valley floor recedes into the same haze as the distant ridges. A
// depth-faded ground plane avoids a hard, rectangular edge beyond the site.
function apron() {
  const ground = new T.Mesh(
    new T.PlaneGeometry(250, 250).rotateX(-Math.PI * 0.5),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 coord;
        void main(){
          coord=position.xz;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }
      `,
      fragmentShader: `
        varying vec2 coord;
        float random(vec2 p){
          vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));
          q+=dot(q,q.yzx+19.19);
          return fract((q.x+q.y)*q.z);
        }
        void main(){
          vec2 d=abs(coord);
          float r=length(d);
          vec2 uv=coord*vec2(.34,.25);
          vec2 edge=abs(fract(uv)-.5);
          float seam=smoothstep(.489,.497,max(edge.x,edge.y));
          float slab=.84+random(floor(uv))*.14-.21*seam;
          float service=abs(d.x-7.8);
          float line=(1.-smoothstep(.025,.054,service))*step(.45,fract(coord.y*.57));
          float road=1.-smoothstep(1.1,1.21,service);
          float contact=smoothstep(0.,1.58,length(max(d-vec2(6.5,5.3),vec2(0.))));
          vec3 concrete=mix(vec3(.165,.174,.211)*slab,vec3(.098,.119,.15),road);
          concrete+=vec3(.62,.42,.17)*line;
          concrete*=.32+.68*contact;
          float glint=exp(-abs(coord.x+coord.y*.2-8.)*.18);
          vec3 col=concrete+glint*vec3(.152,.088,.051)*contact;
          col=mix(col,vec3(.213,.216,.256),smoothstep(16.,85.,r)*.79);
          gl_FragColor=vec4(col,1.-smoothstep(31.,104.,r));
        }
      `,
    }),
  )
  ground.position.y = -3.54
  ground.renderOrder = -10
  return ground
}

function launchSite() {
  const b = parts()
  const color = 0x354458
  const rail = 0xc58746
  const rand = seedGen(912)
  // A small repeated handrail gives the eye a scale reference on every level.
  function railing(x, y, z, length, height = 0.21) {
    const n = Math.ceil(length / 0.34)
    for (let i = 0; i <= n; ++i)
      b.box(x + length * (i / n - 0.5), y + height / 2, z, 0.014, height, 0.014, steel)
    for (const h of [0.52, 1]) b.box(x, y + height * h, z, length, 0.016, 0.017, h === 1 ? rail : steel)
  }
  // Only the edges of the raised deck are solid. The sunken centre catches
  // the warm reflected light through the gap under the fuselage.
  b.box(0, -2.26, 0, 13, 2.74, 11, 0x38404d)
  for (const z of [-2.65, 2.65]) {
    b.box(0, -0.54, z, 4.21, 0.71, 3, color)
    b.box(0, -0.153, z, 4.12, 0.23, 3, steel)
  }
  for (let i = -6; i <= 6; i++) {
    b.box(i, -2.21, 5.52, 0.13, 2.73, 0.18, steel)
    b.box(i, -1.36, 5.64, 0.74, 0.03, 0.12, i % 3 === 0 ? 0xf8c482 : gray)
    b.box(i, -1.08, 5.54, 0.79, 0.21, 0.04, black)
    for (let k = 0; k < 3; k++) b.box(i, -1.14 + k * 0.061, 5.58, 0.79, 0.018, 0.04, steel)
  }
  for (const side of [-1, 1]) {
    b.box(side * 5.19, -2.11, 5.63, 0.35, 2.78, 0.28, gray)
    b.box(side * 3.56, -0.56, 0, 2.91, 0.75, 8, color)
    b.box(side * 3.64, -0.153, 0, 3.18, 0.23, 8.4, steel)
    b.box(side * 4.08, -0.45, 4.38, 2.26, 0.1, 0.39, steel)
    railing(side * 4.08, -0.4, 4.53, 2.24, 0.28)
    for (const x of [3.08, 4.09, 5.12])
      b.beam([side * x, -0.86, 4.07], [side * x, -0.46, 4.49], 0.035, color)
    // Service halls and distant utility buildings, staggered across the valley.
    for (let i = 0; i < 21; i++) {
      const x = side * (9 + rand() * 27),
        z = -6 - rand() * 35
      const width = 1.3 + rand() * 3,
        height = 0.59 + rand() * 1.42
      b.box(x, -3.55 + height * 0.5, z, width, height, 2.48, i % 3 === 0 ? 0x465164 : 0x313c4c)
      b.box(x, -3.55 + height, z, width + 0.12, 0.068, 2.61, 0x586378)
      b.box(x, -3.84 + height, z + 1.25, width * 0.91, 0.13, 0.037, navy)
      b.box(x - 0.16, -3.44 + height, z, 0.52, 0.19, 0.4, steel)
      for (let k = 0; k < 5; k++)
        if (rand() < 0.69)
          b.box(
            x + (k - 2) * width * 0.162,
            -3.84 + height,
            z + 1.28,
            width * 0.121,
            0.071,
            0.02,
            0xffbf72,
          )
    }
    for (let j = 0; j < 3; j++) {
      const x = side * (11.2 + 1.65 * j),
        z = -5.33 - j * 0.24
      b.drum(x, -2.38, z, 0.63, 0.63, 2.36, gray)
      b.drum(x, -1.11, z, 0.64, 0.39, 0.19, steel)
      b.drum(x, -1.66, z, 0.64, 0.64, 0.105, navy)
      b.drum(x, -2.68, z, 0.635, 0.635, 0.052, steel)
      b.beam([x, -1.44, z + 0.65], [x, -3.18, z + 0.65], 0.034, steel)
      b.beam([x, -3.18, z + 0.65], [side * 6.26, -3.18, z + 0.65], 0.034, gray)
    }
  }
  b.box(0, -0.61, 4.12, 10.62, 0.095, 0.37, 0x242938)
  for (let i = -34; i <= 34; i++)
    b.box(i * 0.15, -0.124, 4.21, 0.095, 0.128, 0.03, i % 2 ? 0xc08338 : navy)
  for (let i = 0; i < 2; i++) {
    const x = i ? -3.55 : -4.92
    for (const z of [-2.83, -1.11]) b.box(x, 4.61, z, 0.136, 10.23, 0.136, gray)
  }
  for (let i = 0; i <= 11; i++) {
    const y = i * 0.855
    b.box(-4.235, y, -1.98, 1.61, 0.106, 2.061, color)
    railing(-4.235, y + 0.05, -0.936, 1.6)
    if (i === 11) continue
    for (let k = 0; k < 9; k++) {
      const u = (k + 0.5) / 9
      b.box(-4.24 + (i % 2 ? -1 : 1) * (u - 0.5), y + u * 0.855, -1.45, 0.125, 0.044, 0.34, steel)
    }
    b.box(-3.87, y - 0.081, -0.98, 0.24, 0.035, 0.066, 0xffdf9b)
    for (const z of [-2.84, -1.14]) {
      b.beam([-4.92, y, z], [-3.55, y + 0.85, z], 0.032, steel)
      b.beam([-3.55, y, z], [-4.92, y + 0.85, z], 0.032, steel)
      b.beam([-5, y + 0.21, z], [-3.49, y + 0.21, z], 0.017, gray)
    }
    for (const x of [-4.92, -3.55]) {
      b.beam([x, y, -2.83], [x, y + 0.85, -1.11], 0.04, gray)
      b.beam([x, y, -1.11], [x, y + 0.85, -2.83], 0.04, gray)
    }
    b.box(-4.68, y + 0.43, -1.84, 0.321, 0.848, 0.851, color)
    if (i === 3 || i === 6 || i === 9) {
      b.box(-3.07, y, -1.83, 2.5, 0.18, 0.72, gray)
      b.beam([-4, y - 0.78, -1.83], [-2.1, y, -1.83], 0.071, gray)
      railing(-2.68, y + 0.09, -1.46, 1.72)
    }
  }
  for (let i = 0; i < 4; i++) {
    const z = -2.52 + i * 0.245
    b.beam([-5.13, 0, z], [-5.13, 9.49, z], 0.045, i === 2 ? 0x995236 : steel)
    for (let j = 0; j < 6; j++) b.drum(-5.13, 0.2 + j * 1.71, z, 0.06, 0.06, 0.086, gray)
  }
  b.box(-4.2, 9.644, -1.94, 1.996, 0.454, 2.139, gray)
  b.box(-4.164, 9.629, -0.855, 1.7, 0.19, 0.025, navy)
  b.box(-3.4, 10.09, -1.83, 3.74, 0.217, 0.35, red)
  for (let i = 0; i < 7; i++)
    b.beam([-4.87 + i * 0.481, 10.19, -1.83], [-4.63 + i * 0.481, 10.38, -1.83], 0.025, white)
  b.beam([-4.87, 10.36, -1.83], [-1.4, 10.36, -1.83], 0.028, gray)
  for (const [x, z, h] of [
    [-9, -9, 15],
    [8.68, -13, 12.6],
    [-7.5, -18, 13],
  ]) {
    b.box(x, -3.42, z, 1.5, 0.3, 1.47, steel)
    for (const s of [-1, 1]) {
      b.beam([x + s * 0.54, -3.33, z], [x + s * 0.535, -1, z], 0.037, gray)
      b.beam([x + s * 0.54, -3.33, z], [x - s * 0.535, -1, z], 0.027, steel)
      b.beam([x + s * 0.54, -3.33, z - 0.37], [x + s * 0.535, -1, z], 0.037, gray)
    }
    for (let i = 0; i < 13; i++) {
      const a = i / 13,
        d = 0.49 * (1 - a) + 0.045,
        e = 0.49 * (1 - (i + 1) / 13) + 0.045
      for (const s of [-1, 1]) {
        const c = i % 4 < 2 ? 0xa9533a : gray
        b.beam([x + s * d, h * a - 1, z], [x + s * e, h * a + h / 13 - 1, z], 0.03, c)
        b.beam([x + s * d, h * a - 1, z], [x - s * e, h * a + h / 13 - 1, z], 0.017, c)
      }
    }
    b.beam([x, h - 1, z], [x, h + 1, z], 0.024, gray)
  }
  const site = b.finish()
  site.material.roughness = 0.95
  site.material.metalness = 0.02
  site.add(apron())
  return site
}

const sun = vec(0.19, 0.157, -1).normalize()
function horizon(maps) {
  const uniforms = {
    sun: { value: sun },
    p: { value: 0 },
    departure: { value: 0 },
    opacity: { value: 1 },
    cloud: { value: maps[1] },
    stars: { value: maps[4] },
    land: { value: maps[0] },
  }
  const mesh = new T.Mesh(
    new T.SphereGeometry(1, 28, 14),
    new T.ShaderMaterial({
      uniforms,
      side: T.BackSide,
      // The transparent pass runs after the opaque shuttle. Placing the sky
      // at the far plane lets the hull occlude it throughout the dissolve.
      transparent: true,
      depthTest: true,
      depthWrite: false,
      vertexShader: `
      varying vec3 v;
      void main(){
        v=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position.z=gl_Position.w;
      }
    `,
      fragmentShader: `
      varying vec3 v;
      uniform vec3 sun;
      uniform sampler2D cloud,stars,land;
      uniform float p,departure,opacity;
      float random(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));
        q+=dot(q,q.yzx+19.19);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 uv){
        vec2 q=floor(uv),f=fract(uv); f=f*f*(3.-2.*f);
        return mix(mix(random(q),random(q+vec2(1,0)),f.x),mix(random(q+vec2(0,1)),random(q+vec2(1,1)),f.x),f.y);
      }
      float ridge(float x,float a){
        vec2 q=vec2(x,a);
        return noise(q)*.55+noise(q*2.31)*.24+noise(q*5.69)*.115+noise(q*14.2)*.058+
          noise(q*34.3)*.033+noise(q*78.6)*.021;
      }
      void main(){
        vec3 d=normalize(v);
        float day=1.-smoothstep(.25,.93,p), space=1.-day;
        float orbit=smoothstep(.40,1.,p);
        float h=d.y+.028+.11*smoothstep(.11,.54,p)+.168*orbit+.18*smoothstep(0.,.33,departure);
        float az=atan(d.x,-d.z);
        float dist=length(d-sun);
        vec2 uv=vec2(az*.159155+.5,asin(d.y)*.31831+.5);
        float brightness=exp(-dist*3.8);
        vec3 gold=vec3(1.,.515,.22);
        vec3 glow=gold*(1.02*exp(-dist*21.)+.44*brightness)+vec3(.9,.82,.66)*exp(-dist*53.);
        vec3 sky=mix(vec3(.82,.67,.56),vec3(.211,.407,.636),smoothstep(-.012,.27,d.y));
        sky=mix(sky,vec3(.041,.145,.307),smoothstep(.177,.69,d.y));
        vec3 night=vec3(.002,.01,.035)+texture2D(stars,uv+vec2(.33,.12)).rgb*.52;
        float fade=smoothstep(.16,.86,p+d.y*.38);
        vec3 col=mix(sky,night,fade);
        col+=vec3(.17,.122,.29)*smoothstep(.15,.65,p)*(1.-smoothstep(.62,.96,p));
        // The longitude wraps, latitude does not. Sample the body of the
        // cloud map, with the nearer layer passing more quickly beneath us.
        float climb=smoothstep(.09,.52,p);
        vec2 cirrus=vec2(uv.x*1.4+.095,.49+.59*d.y+.14*climb);
        vec2 steam=vec2(uv.x*3.7+.28,.45+.31*d.y+.29*climb);
        float c=texture2D(cloud,cirrus).r;
        float detail=texture2D(cloud,steam).r;
        float clouds=smoothstep(.105,.85,c*.86+detail*.34);
        vec3 tint=mix(vec3(.76,.785,.855),vec3(1.,.757,.558),brightness);
        col=mix(col,tint,clouds*.33*(1.-smoothstep(.29,.53,p)));
        float solarDisc=1.-smoothstep(.012,.014,dist);
        col+=(glow+vec3(1.,.92,.78)*solarDisc)*(.72+.28*day);
        float haze=exp(-abs(h)*31.);
        col+=vec3(.073,.32,.79)*haze*space;
        float sloped=d.y+mix(.06,.248,smoothstep(.0,.44,p));
        if(p<.54&&sloped<.31){
          for(int i=0;i<5;i++){
            float k=float(i);
            float u=az*(3.4-k*.317)+k*53.2+.064*k*climb;
            float ridgeY=.14*ridge(u,3.7*k)-.035*k-(.25+.032*k)*climb;
            float bank=ridgeY-d.y;
            vec3 terrain=mix(vec3(.43,.475,.571),vec3(.029,.067,.107),k*.24);
            terrain+=gold*brightness*(.96-k*.203);
            terrain+=vec3(.28,.27,.254)*smoothstep(0.,.145,bank);
            terrain+=vec3(.22,.18,.17)*smoothstep(.16,.8,detail)*.28;
            terrain+=tint*.17*exp(-abs(bank-.042)*52.)*(.41+.59*clouds);
            col=mix(col,terrain,smoothstep(-.0012,.0005,bank)*(1.-smoothstep(.31,.525,p)));
          }
        }
        float veil=exp(-abs(d.y+.229*climb-.013)*6.1);
        col=mix(col,tint,veil*(.21+.57*detail+.4*c)*smoothstep(.16,.34,p)*(1.-smoothstep(.35,.55,p)));
        if(h<.14){
          // Ground foreshortening increases at the tangent to the limb.
          float depth=sqrt(max(0.,-h))*.29;
          vec2 surfaceUV=vec2(az*(.213-.58*depth)+.775,.54-depth+p*.137);
          float cover=texture2D(cloud,surfaceUV).r;
          float swirl=texture2D(cloud,vec2(surfaceUV.x*4.56,.76-depth*3.84)).r;
          float shade=texture2D(cloud,surfaceUV+vec2(.0012,.002)).r;
          vec3 planet=texture2D(land,surfaceUV).rgb*.44+vec3(.017,.05,.11);
          planet*=1.-.46*shade;
          planet=mix(planet,vec3(.73,.822,.91)-.20*shade,smoothstep(.105,.89,cover+.22*swirl));
          planet=mix(planet,vec3(.136,.395,.754),exp(-abs(h)*10.));
          planet+=vec3(.52,.78,1.)*exp(-abs(h)*102.);
          col=mix(col,planet,(1.-smoothstep(-.012,.005,h))*smoothstep(.425,.61,p));
        }
        col+=vec3(1.,.87,.75)*exp(-abs(d.y-sun.y)*714.)*exp(-dist*12.)*.38;
        // A manually rotated view may still include the old Sun or limb.
        col=mix(col,night,smoothstep(.215,.315,departure));
        col+=vec3(.012*(random(gl_FragCoord.xy)-.5));
        gl_FragColor=vec4(col,opacity);
      }
    `,
    }),
  )
  mesh.frustumCulled = false
  mesh.renderOrder = -100
  return mesh
}

// Draw several turbulent, sunlit volumes into a small atlas once.
// The depth integral is then reused by the animated plume's billboards.
function vaporMap() {
  const random = seedGen(1903)
  const field = new Float32Array(32 ** 3)
  for (let i = 0; i < field.length; i++) field[i] = random()
  function noise(a, b, c) {
    const i = Math.floor(a),
      j = Math.floor(b),
      k = Math.floor(c)
    let x = a - i,
      y = b - j,
      z = c - k
    x *= x * (3 - 2 * x)
    y *= y * (3 - 2 * y)
    z *= z * (3 - 2 * z)
    const L = i & 31,
      M = (i + 1) & 31
    const D = (j & 31) << 5,
      U = ((j + 1) & 31) << 5
    const A = (k & 31) << 10,
      B = ((k + 1) & 31) << 10
    return (
      (1 - z) *
        ((1 - y) * ((1 - x) * field[A + D + L] + x * field[A + D + M]) +
          y * ((1 - x) * field[A + U + L] + x * field[A + U + M])) +
      z *
        ((1 - y) * ((1 - x) * field[B + D + L] + x * field[B + D + M]) +
          y * ((1 - x) * field[B + U + L] + x * field[B + U + M]))
    )
  }
  const size = 128,
    side = 2 * size,
    data = new Uint8Array(side * side * 4)
  for (let f = 0; f < 4; f++) {
    for (let row = 0; row < size; row++)
      for (let col = 0; col < size; col++) {
        const x = ((col + 0.5) / size) * 2 - 1,
          y = ((row + 0.5) / size) * 2 - 1
        const r2 = x * x + y * y
        if (r2 > 1) continue
        let opacity = 0,
          light = 0
        for (let k = 0; k < 13; k++) {
          const z = 1 - k / 6.5
          const l = Math.sqrt(r2 + z * z)
          if (l >= 1) continue
          const u = x * 3 + f * 9.6,
            v = y * 3,
            w = z * 3
          const m =
            noise(u, v, w) * 0.6 +
            noise(u * 2.34, v * 2.34, w * 2.34) * 0.24 +
            noise(u * 5.51, v * 5.51, w * 5.51) * 0.114 +
            noise(u * 12.3, v * 12.3, w * 12.3) * 0.046
          const d = clamp((m + 0.29 - l) * 2.9, 0, 0.76) * smooth(1 - l, 0, 0.197)
          const a = d * (1 - opacity)
          light += a * clamp(0.28 + 0.45 * (y + x * 0.47 + 0.13 * z) + 0.65 * (m - 0.47), 0, 1)
          opacity += a
        }
        const i = ((row + size * (f >> 1)) * side + col + size * (f % 2)) * 4
        data[i] = opacity > 0 ? (light / opacity) * 255 : 0
        data[i + 1] = data[i + 2] = 0
        data[i + 3] = 255 * opacity
      }
  }
  const tex = new T.DataTexture(data, side, side)
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}
function vapor() {
  const count = 184,
    base = new T.PlaneGeometry(1, 1)
  const g = new T.InstancedBufferGeometry()
  g.index = base.index
  g.setAttribute('position', base.attributes.position)
  g.setAttribute('uv', base.attributes.uv)
  const center = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4)
  const params = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4)
  g.setAttribute('cloudCenter', center)
  g.setAttribute('params', params)
  g.instanceCount = count
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { atlas: { value: vaporMap() } },
    vertexShader: `
      attribute vec4 cloudCenter,params;
      varying vec2 st; varying float alpha,heat;
      void main(){
        float c=cos(params.y),s=sin(params.y);
        vec4 m=modelViewMatrix*vec4(cloudCenter.xyz,1.);
        m.xy+=mat2(c,-s,s,c)*position.xy*cloudCenter.w;
        gl_Position=projectionMatrix*m;
        st=(uv+vec2(mod(params.x,2.),floor(params.x*.5)))*.5;
        alpha=params.z;heat=params.w;
      }
    `,
    fragmentShader: `
      uniform sampler2D atlas;
      varying vec2 st; varying float alpha,heat;
      void main(){
        vec4 t=texture2D(atlas,st);
        float light=smoothstep(.026,.77,t.r);
        vec3 smoke=mix(vec3(.188,.226,.304),vec3(1.,.94,.845),light);
        vec3 fire=mix(vec3(.943,.297,.05),vec3(1.31,.917,.676),light);
        smoke+=vec3(.17,.122,.09)*light*(1.-t.a);
        gl_FragColor=vec4(mix(smoke,fire,heat),alpha*t.a);
      }`,
  })
  const mesh = new T.Mesh(g, material)
  mesh.name = 'Launch vapor'
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  const rand = seedGen(5513)
  const puffs = Array.from({ length: count }, (_, i) => ({
    i,
    a: rand() * tau,
    b: rand(),
    c: rand(),
    d: rand(),
    e: rand(),
    pos: vec(0, 0, 0),
  }))
  const view = vec(0, 0, 0)
  function update(p, flight, camera, light, tilt) {
    mesh.visible = p < 0.725
    if (!mesh.visible) return
    const t = p * 14
    view.set(0, 0, -1).applyQuaternion(camera.quaternion)
    for (const q of puffs) {
      const { i, a, b, c, d, e, pos } = q
      q.spin = (d - 0.5) * 0.64 + (b - 0.5) * t * 0.19
      if (i < 24) {
        // Cold, falling condensate gives way to rising, wind-blown steam.
        const age = (b + t * 0.39) % 1
        const side = i % 2 ? 1 : -1
        pos.set(side * (1.7 + age * (0.46 + 0.94 * c)) - 0.34 * age, 3.88 - age * 3.69, 0.23 + e * 0.54)
        q.size = 0.33 + age * (1.13 + d)
        q.alpha = 0.29 * smooth(age, 0, 0.15) * (1 - smooth(age, 0.49, 1)) * (1 - smooth(p, 0.05, 0.168))
        q.heat = 0.04 * light
      } else if (i < 125) {
        const age = Math.max(0, t - 0.31 - 1.59 * c)
        const speed = 0.94 + 1.56 * b
        const l = 0.76 + b * 1.33 + speed * age * (1 + 0.34 * light)
        const rise = age * (0.68 + 0.53 * d)
        pos.set(
          l * Math.cos(a) - 0.19 * age * age,
          -0.16 + e * (0.87 + rise) + 0.19 * Math.sin(age * 2.6 + a),
          l * Math.sin(a) * 0.66,
        )
        q.size = (1.42 + 2.13 * d) * (1 + 0.67 * age)
        q.alpha = (0.37 + 0.42 * c) * (0.39 + 0.61 * smooth(age, 0, 0.6)) * (1 - smooth(p, 0.34, 0.55))
        q.heat = 1.13 * light * Math.exp(-l * 0.237 - flight * 0.11)
      } else {
        const age = (b + t * (0.54 + 0.063 * d)) % 1
        const l = (0.45 + c * 1.34) * (0.69 + age * 1.65)
        const tail = age * 17 + 0.89
        pos.set(
          l * Math.cos(a) + tail * Math.sin(tilt),
          Math.max(-0.64, flight - tail * Math.cos(tilt)),
          l * Math.sin(a),
        )
        q.alpha =
          0.56 * light * smooth(age, 0, 0.24) * (1 - smooth(age, 0.56, 1)) * (1 - smooth(p, 0.33, 0.69))
        q.size = 1.36 + age * (4.98 + 3.4 * c)
        q.heat = 0.95 * (1 - smooth(age, 0.18, 0.82))
      }
      q.depth = view.dot(pos)
    }
    puffs.sort((a, b) => b.depth - a.depth || a.i - b.i)
    puffs.forEach((q, i) => {
      center.setXYZW(i, q.pos.x, q.pos.y, q.pos.z, q.size)
      params.setXYZW(i, q.i % 4, q.spin, q.alpha, q.heat)
    })
    center.needsUpdate = params.needsUpdate = true
  }
  return { mesh, update }
}

// Separate conical volumes keep the individual exhaust streams attached to
// their outlets as the camera moves around the fuselage. Screen blending
// allows overlapping light to approach white without clipping to a rectangle.
function jets(twin = false) {
  const uniforms = {
    progress: { value: 0 },
    power: { value: 0 },
    widen: { value: 0 },
    radius: { value: twin ? 0.252 : 0.355 },
  }
  const m = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: T.CustomBlending,
    blendEquation: T.AddEquation,
    blendSrc: T.OneFactor,
    blendDst: T.OneMinusSrcColorFactor,
    blendSrcAlpha: T.ZeroFactor,
    blendDstAlpha: T.OneFactor,
    vertexShader: `
      varying vec2 st;
      varying float seed;
      uniform float widen,power,radius;
      void main(){
        float f=-position.y;
        float width=radius*3.28+f*(1.93+5.28*widen);
        vec3 axis=mat3(modelViewMatrix)*vec3(0,1,0);
        vec3 center=(modelViewMatrix*vec4(0.,-f*16.*power,0.,1.)).xyz;
        vec3 lateral=cross(axis,center);
        lateral*=inversesqrt(max(dot(lateral,lateral),.00001));
        vec3 radial=mat3(modelViewMatrix)*normal;
        st=vec2(dot(radial,lateral),f);
        seed=dot(modelMatrix[3].xyz,vec3(1.,0.,.5));
        gl_Position=projectionMatrix*vec4(center+radial*width,1.);
      }
    `,
    fragmentShader: `
      varying vec2 st;
      varying float seed;
      uniform float progress,power,widen;
      void main(){
        float f=st.y;
        float t=progress*6.1+seed;
        float streak=sin(f*78.-t*2.+sin(st.x*9.+f*17.));
        float noise=streak*.45+.31*sin(f*159.-t*3.3+st.x*14.)+.24*sin(f*256.-t*4.3-st.x*25.);
        float a=abs(st.x+(.006+.054*f)*noise);
        float spread=.208+.033*noise+.055*f+.084*widen*f;
        float core=exp(-a*a/(spread*spread));
        float plume=exp(-3.9*a*a)*(1.-smoothstep(.57,1.,a));
        float hottest=exp(-a*a*57.)*(1.-smoothstep(.01,.42,f));
        float pulse=.85+.15*cos(63.*f+seed);
        vec3 hue=mix(vec3(1.,.495,.149),vec3(.345,.563,1.),widen);
        vec3 light=hue*(.63*core+.147*plume*(1.+noise*.47));
        light+=vec3(.885,.904,1.)*(hottest*.83+core*pulse*.36);
        light+=vec3(.225,.31,.94)*core*exp(-f*26.);
        light*=power*(1.-smoothstep(.045,.91,f));
        gl_FragColor=vec4(1.-exp(-light*1.43),1.);
      }`,
  })
  const g = new T.CylinderGeometry(1, 1, 1, 32, 16, true).translate(0, -0.5, 0)
  const mesh = new T.Group()
  for (const x of twin ? [-0.36, 0.36] : [0]) {
    const stream = new T.Mesh(g, m)
    stream.position.set(x, twin ? -0.013 : 0, 0)
    stream.frustumCulled = false
    stream.renderOrder = 1
    mesh.add(stream)
  }
  function update(p, power) {
    uniforms.power.value = power
    uniforms.progress.value = p * 14
    uniforms.widen.value = smooth(p, 0.39, 0.91)
    mesh.visible = power > 0.001
  }
  return { mesh, update }
}

export function launchScene(maps) {
  const scene = new T.Scene()
  scene.fog = new T.Fog(0xb6a59c, 24, 76)
  const horizonMesh = horizon(maps)
  const plane = spaceplane(),
    tower = launchSite(),
    plume = vapor(),
    mainJet = jets(true)
  const lamp = new T.PointLight(0xff722b, 0, 20, 1.5)
  const key = new T.DirectionalLight(0xffe6be, 3.7)
  const ambient = new T.HemisphereLight(0xd8edff, 0xa1b3ca, 1.7)
  const rim = new T.DirectionalLight(0xb7daff, 1.52)
  key.position.copy(sun)
  rim.position.set(-2, 1.1, 0.34)
  scene.add(horizonMesh, plane, tower, plume.mesh, key, ambient, rim, lamp)
  plane.add(mainJet.mesh)
  const lamps = [-1, 1].map((side) => {
    const lamp = new T.Mesh(
      new T.SphereGeometry(0.045, 10, 8),
      new T.MeshBasicMaterial({ color: side < 0 ? 0xff3527 : 0x54ffbf }),
    )
    lamp.position.set(side * 3.338, 1.33, -0.35)
    plane.add(lamp)
    return lamp
  })
  const boosters = [-1, 1].map((s) => {
    const model = companion(),
      jet = jets()
    model.add(jet.mesh)
    jet.mesh.position.y = -0.28
    scene.add(model)
    return { s, model, jet }
  })
  const target = vec(0, 0, 0)
  function flight(camera, p, ctrl, aspect, coast) {
    const climb = smooth(p, 0.12, 0.99)
    const sep = Math.max(0, (p - 0.64) / 0.36)
    const high = smooth(p, 0.54, 0.95)
    const t = Math.max(0, p - 0.083)
    const altitude = 87 * t * t + 251 * t * t * t
    // Keep the camera and craft together once the launch site has receded.
    const power = smooth(p, 0.017, 0.108) * (1 - smooth(p, 0.89, 0.966))
    // Start at exactly the last launch pose, then swing aft as the craft
    // banks. Every transform is derived from time so seeks remain reversible.
    const swing = smooth(coast, 0, 0.43)
    const bank = smooth(coast, 0.02, 0.62)
    const approach = smooth(coast, 0.26, 0.93)
    const tilt = -0.06 * climb - 0.703 * smooth(p, 0.49, 1) - 0.14 * approach
    plane.position.set(0, altitude, 0)
    plane.rotation.set(0, 0, tilt)
    plane.rotateY(-1.23 * bank)
    plane.translateY(315 * coast * coast)
    const middle = 4.94 - 1.32 * smooth(p, 0.09, 0.295) + 1.28 * smooth(p, 0.71, 0.965)
    target.set(0, middle, 0).applyQuaternion(plane.quaternion).add(plane.position)
    // A gentle pass around the right wing reveals the fuselage depth before
    // separation. The move ends before the common ascent/departure pose.
    const flank = smooth(p, 0.15, 0.46) * (1 - smooth(p, 0.46, 0.87))
    const az =
      0.197 - 0.2 * smooth(p, 0.005, 0.83) + ctrl.x - 1.28 * swing - 0.265 * approach + 0.352 * flank
    const el = clamp(
      -0.091 + 0.071 * climb + 0.166 * high + ctrl.y - 0.716 * swing - 0.214 * approach - 0.071 * flank,
      -1.4,
      1.4,
    )
    const follow = (22.4 + 1.6 * climb + 1.4 * high) * Math.exp(clamp(ctrl.z, -0.6, 1.1))
    const range = (follow * (1 + 7 * Math.pow(coast, 3.55))) / (1 - 0.99925 * smooth(coast, 0.58, 1))
    scene.fog.near = range + 1.8 + 85 * smooth(p, 0.25, 0.49)
    scene.fog.far = scene.fog.near + 51
    camera.clearViewOffset()
    camera.aspect = aspect
    const halfHeight = 0.364 * Math.max(1, 0.72 / aspect)
    camera.fov = (2 * Math.atan(halfHeight) * 180) / Math.PI
    // Move the depth interval with the receding craft, without changing
    // its geometry or applying a fade to the hull.
    camera.near = Math.max(0.025, (range - 94) * 0.25)
    camera.far = Math.max(500, range * 1.45)
    camera.updateProjectionMatrix()
    camera.position
      .set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
      .multiplyScalar(range)
      .add(target)
    camera.up.set(0, 1, 0)
    camera.lookAt(target)
    // Hold the shuttle in the upper frame through the turn, then ease the
    // line of sight onto the projected construction hub for this aspect.
    // Small wingtip lenses stay registered to the hull while banking.
    const separation = 14 * p + coast * 6
    const strobe = Math.pow(0.5 + 0.5 * Math.cos(tau * separation * 0.84), 18)
    lamps.forEach((lamp) => lamp.scale.setScalar((1 + 0.72 * strobe) * (1 + 0.63 * approach)))
    const arc = smooth(coast, 0, 0.31)
    const offsetX = 0.092 * arc - 0.042 * approach
    const offsetY = 0.147 * arc - (aspect < 1.1 ? 0.297 : 0.457) * approach
    camera.translateX(-range * halfHeight * aspect * offsetX)
    camera.translateY(-range * halfHeight * offsetY)
    for (const { s, model, jet } of boosters) {
      model.position
        .set(s * (1.322 + sep * 4.38), 0.31 - sep * 4.35 - sep * sep * 26, 0.246 - sep * 0.94)
        .applyQuaternion(plane.quaternion)
        .add(plane.position)
      model.rotation.z = tilt + s * sep * 0.25
      model.visible = sep < 0.94
      jet.update(p, power * (1 - smooth(p, 0.565, 0.663)))
    }
    lamp.position.set(0, -0.72, 0.87).applyQuaternion(plane.quaternion).add(plane.position)
    lamp.intensity = power * (13 + 1.44 * Math.sin(167 * p))
    ambient.intensity = 1.37 - 0.7 * high - 0.13 * bank
    rim.intensity = 1.19 + 0.32 * high + 0.41 * bank
    tower.visible = altitude < 48
    const sky = horizonMesh.material
    sky.uniforms.p.value = p
    sky.uniforms.departure.value = coast
    sky.uniforms.opacity.value = sky.opacity = 1 - smooth(coast, 0.25, 0.71)
    horizonMesh.visible = sky.opacity > 0
    plume.update(p, altitude, camera, power, tilt)
    mainJet.update(p, power)
  }
  return {
    scene,
    sky: horizonMesh,
    update(camera, p, ctrl, aspect) {
      flight(camera, p, ctrl, aspect, 0)
    },
    depart(camera, p, ctrl, aspect) {
      flight(camera, 1, ctrl, aspect, clamp(p, 0, 1))
    },
  }
}
