import * as T from 'three'
import { phase } from './orbit.js'
import { createWorker } from './worker.js'
import { winch } from './hardware.js'
import { sweepMap } from './sweep.js'
const V = (...args) => new T.Vector3(...args)

// Travel and footfall phase are functions of the same clock, even while scrubbing.
export function workAt(t) {
  const first = phase(t, 0, 8),
    second = phase(t, 11, 12)
  const check = phase(t, 7.1, 1.35) - phase(t, 10.15, 1.28)
  const look = phase(t, 21.85, 2.25)
  const moving = phase(t, 0, 0.94) - phase(t, 6.9, 1.1) + phase(t, 11, 1) - phase(t, 21.9, 1.1)
  return { travel: 4 * first + 6 * second, moving, check, look }
}
export function farmer(sky) {
  const root = new T.Group(),
    focus = V(),
    brush = V()
  const { group, update: pose, polisher, socket } = createWorker(sky)
  group.rotation.y = -Math.PI / 2
  const spool = winch()
  spool.position.add(V(4.4, 0, -1.02))
  const path = new T.CubicBezierCurve3(V(), V(), V(), V(6.49, 0.235, -0.71))
  const link = new T.InstancedMesh(
    new T.CylinderGeometry(0.012, 0.012, 1, 7, 1, true),
    new T.MeshStandardMaterial({ color: 0xd6a55a, metalness: 0.37 }),
    64,
  )
  link.castShadow = true
  link.frustumCulled = false
  root.add(group, link, spool)
  const obj = new T.Object3D(),
    a = V(),
    b = V(),
    delta = V(),
    up = V(0, 1, 0)
  function tether(t) {
    socket.getWorldPosition(path.v0)
    path.v1.copy(path.v0).add(V(0.66 + 0.1 * Math.sin(t), 0.08, -0.52))
    path.v2
      .copy(path.v0)
      .lerp(path.v3, 0.7)
      .add(V(0, 0.42 + 0.16 * Math.sin(t * 0.5), -0.48))
    a.copy(path.v0)
    for (let i = 0; i < link.count; i++) {
      path.getPoint((i + 1) / link.count, b)
      delta.subVectors(b, a)
      obj.position.addVectors(a, b).multiplyScalar(0.5)
      obj.scale.y = delta.length() + 0.0015
      obj.quaternion.setFromUnitVectors(up, delta.normalize())
      obj.updateMatrix()
      link.setMatrixAt(i, obj.matrix)
      a.copy(b)
    }
    link.instanceMatrix.needsUpdate = true
  }
  function locate(t, act) {
    group.position.set(5 - act.travel, 0, 0)
    pose(t, act)
  }
  const pads = [V(), V()]
  function contact(t) {
    const act = workAt(t)
    locate(t, act)
    for (let i = 0; i < 2; i++) polisher.children[i].getWorldPosition(pads[i])
    return pads
  }
  const sweep = sweepMap((t) => {
    const act = workAt(t)
    if (act.check === 1 || act.look === 1) return null
    return contact(t)
  })
  locate(0, workAt(0))
  function update(t, ctrl, aspect, setCamera) {
    const act = workAt(t)
    locate(t, act)
    polisher.getWorldPosition(brush)
    tether(t)
    focus.copy(group.position)
    // The free glove is on the far side from the approach. Pass around
    // the visor while the operator bends, then follow the second pass.
    const read = phase(t, 5.3, 3.4) - phase(t, 10.05, 3.3)
    const pan = phase(t, 9.4, 13.1),
      push = phase(t, 3.5, 5.4) - phase(t, 11, 6),
      rise = phase(t, 16, 8.9)
    // Frame Earth above the helmet on narrow screens. Its azimuth in the
    // local frame is 1.658 rad and its angular diameter is about 17.4°.
    const narrow = 1 - phase(aspect, 0.38, 0.95)
    const theta = -1.04 - 0.84 * phase(t, 0, 9.4) + pan * 3.15 + ctrl.x + 0.33 * narrow * rise
    const dist =
      (5.32 - 2.57 * push - 1.065 * read + 1.6 * rise) * Math.max(1, 0.76 / aspect) * Math.exp(ctrl.z)
    const center = V(
      focus.x - 0.25 - 0.12 * push,
      0.82 - 0.15 * push + 0.49 * rise + 0.525 * read,
      0.23 + 0.15 * push - 0.39 * read,
    )
    const heightLimit = Math.asin((0.17 - center.y) / Math.max(dist, 1.35))
    const tilt = T.MathUtils.clamp(
      0.1 + 0.19 * push - 0.095 * read - (0.18 - 0.078 * narrow) * rise + ctrl.y,
      Math.max(-0.09, heightLimit),
      1.36,
    )
    setCamera(
      center,
      theta,
      tilt,
      Math.max(dist, 1.35),
      0.022 * Math.sin(t * 0.26),
      48 + 8 * narrow + Math.max(0, 0.45 - aspect) * 75,
      0.025 * narrow * (1 - rise) + 0.073 * rise,
      -0.063 + 0.07 * read,
    )
  }
  return { root, update, focus, brush, sweep, contact }
}
