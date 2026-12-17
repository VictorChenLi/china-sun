// Camera paths are functions of time. A pose can be evaluated in mirror
// units, or rebased to the metre-scale set without changing its projection.
import * as T from 'three'
import { phase, kmPerUnit } from './orbit.js'

const V = (...a) => new T.Vector3(...a)
const { lerp, degToRad, radToDeg, clamp } = T.MathUtils
export const metre = 1 / (kmPerUnit * 1000)
export const anchor = V(1.19, 0, 3.95)
const logMix = (a, b, t) => Math.exp(lerp(Math.log(a), Math.log(b), t))
const wide = (deg, base, aspect) =>
  radToDeg(2 * Math.atan(Math.tan(degToRad(deg) * 0.5) * Math.max(1, base / aspect)))

export function pose(center, theta, tilt, distance, roll, fov, ox = 0, oy = 0) {
  return { center, theta, tilt, distance, roll, fov, ox, oy }
}
export function putCamera(cam, key, w, h) {
  const { theta, tilt, roll, center, distance, fov, ox, oy } = key
  cam.fov = fov
  cam.setViewOffset(w, h, -w * ox, h * oy, w, h)
  cam.quaternion.setFromEuler(new T.Euler(-tilt, theta, roll, 'YXZ'))
  cam.position.set(0, 0, distance).applyQuaternion(cam.quaternion).add(center)
}
function interpolate(a, b, t) {
  const key = { center: a.center.clone().lerp(b.center, t), distance: logMix(a.distance, b.distance, t) }
  for (const name of ['theta', 'tilt', 'roll', 'fov', 'ox', 'oy']) key[name] = lerp(a[name], b[name], t)
  return key
}
export function macro(key) {
  return {
    ...key,
    center: key.center.clone().multiplyScalar(metre).add(anchor),
    distance: key.distance * metre,
  }
}
export function micro(key) {
  return {
    ...key,
    center: key.center.clone().sub(anchor).divideScalar(metre),
    distance: key.distance / metre,
  }
}

export function assembly(track, ctrl, aspect) {
  const e = phase(track, 0, 1)
  // Crane above the truss while the rolls of foil are still in motion.
  // Keep space for the leading rim and ease back into the grazing view.
  const lift = phase(track, 0.18, 0.41) - phase(track, 0.64, 0.36)
  const tall = 1 - phase(aspect, 0.62, 0.88)
  return pose(
    V(),
    1.95 - 0.45 * e + 0.16 * Math.sin(e * Math.PI) + ctrl.x,
    0.151 + 0.006 * e + (0.4 + 0.25 * tall) * lift + ctrl.y,
    (6.6 + 16.2 * phase(track, 0, 0.39) - 3.1 * e - (1.65 + 1.05 * phase(aspect, 1.3, 0.5)) * lift) *
      Math.exp(ctrl.z),
    -0.111 + 0.009 * e,
    wide(58, 1.36, aspect),
    0.025,
    lerp(aspect < 1.1 ? -0.075 : -0.154, 0.187 - 0.136 * tall, lift),
  )
}
export function coast(u, ctrl, aspect) {
  const key = assembly(0, ctrl, aspect),
    fall = 1 - phase(u, 0.17, 0.83)
  key.distance *= Math.exp(1.92 * fall)
  key.theta += 0.112 * fall
  // Let the limb enter before Horizon recedes to a few pixels.
  key.tilt += 0.184 * fall
  return key
}
export function inspectDive(u, pod, ctrl, aspect) {
  const from = assembly(1, ctrl, aspect),
    e = phase(u, 0, 1)
  const key = interpolate(from, pod, e)
  // Ease onto the seam before pulling level alongside the inspection pod.
  key.tilt += 0.24 * Math.sin(Math.PI * e)
  key.theta += 0.09 * Math.sin(Math.PI * 2 * e)
  key.center.lerpVectors(from.center, pod.center, phase(u, 0, 0.87))
  return key
}
export function deckDive(u, pod, farmer) {
  const goal = macro(farmer),
    e = phase(u, 0, 1)
  const key = interpolate(pod, goal, e)
  key.center.lerpVectors(pod.center, goal.center, phase(u, 0, 0.44))
  key.distance = logMix(pod.distance, goal.distance, phase(u, 0.12, 0.88))
  key.tilt += 0.35 * Math.sin(Math.PI * e)
  key.theta = lerp(pod.theta, goal.theta, phase(u, 0.08, 0.9))
  return aboveFilm(key)
}
export function nightPose(p, front, ctrl, aspect, state) {
  const { x, y, z } = ctrl
  if (front) {
    const theta = Math.atan2(state.reflected.x, state.reflected.z)
    return pose(
      V(),
      theta + 0.31 - 0.18 * p + x,
      Math.asin(state.reflected.y) - 0.072 + y,
      32 * Math.exp(z),
      -0.09,
      wide(49, 1.06, aspect),
      0,
      0.037,
    )
  }
  return pose(
    V(),
    x - 0.16 + 0.22 * p,
    y - 0.92 - 0.014 * p,
    (31 - 2.5 * p) * Math.exp(z),
    -0.055 + 0.09 * p,
    wide(69, 1.39, aspect),
    0,
    aspect < 1.1 ? -0.15 : -0.195,
  )
}
// Keep the lens above the working surface while departing a manually
// selected low angle. The camera can pass to the rear only beyond the rim.
function aboveFilm(key) {
  const clearance = key.distance - Math.hypot(key.center.x, key.center.z)
  if (clearance <= 10.2) {
    const floor = Math.asin(clamp((0.165 * metre - key.center.y) / key.distance, -1, 1))
    key.tilt = Math.max(key.tilt, floor)
  }
  return key
}
export function pullAway(u, farmer, ctrl, aspect, state) {
  const start = macro(farmer),
    dest = nightPose(0, false, ctrl, aspect, state)
  const key = interpolate(start, dest, phase(u, 0, 1))
  key.distance = logMix(start.distance, dest.distance, phase(u, 0, 0.84))
  key.center.lerpVectors(start.center, dest.center, phase(u, 0.51, 0.43))
  key.theta = lerp(start.theta, dest.theta, phase(u, 0.39, 0.61))
  // Stay above the foil until physically clear of the ten-unit rim.
  key.tilt = lerp(lerp(start.tilt, 0.105 + ctrl.y, phase(u, 0, 0.29)), dest.tilt, phase(u, 0.655, 0.345))
  key.oy = lerp(start.oy, dest.oy, phase(u, 0.1, 0.5))
  return aboveFilm(key)
}

// The return camera first rounds the rim. Once in the reflected beam it
// stays exactly on the ray from the mirror centre to the actual surface hit.
export function alongRay(cam, state, ctrl, w, h, p, approach = 1, cloud = 0) {
  const f = phase(approach, 0, 0.44)
  const offset = cam.position.clone()
  const oldRotation = cam.quaternion.clone()
  const oldFov = cam.fov
  const oldY = cam.view?.enabled ? cam.view.offsetY / h : 0
  const slant = logMix(7800, 2900, phase(p, 0, 1))
  const flight = phase(approach, 0.27, 0.73)
  const run = lerp(state.range, slant, flight)
  const remaining = logMix(run, 24, phase(cloud, 0, 0.52))
  const ray = state.reflected
  cam.position.copy(ray).multiplyScalar((state.range - remaining) / kmPerUnit)
  if (approach < 1) {
    const lift = phase(approach, 0, 0.34)
    if (offset.y < 0) {
      offset.z = lerp(offset.z, 17, lift)
      offset.y = lerp(offset.y, 6, lift)
      offset.x *= 1 - lift
    }
    cam.position.addScaledVector(offset, 1 - phase(approach, 0.32, 0.2))
  }
  const orientation = new T.Matrix4().lookAt(V(), ray, state.spot)
  const look = new T.Quaternion().setFromRotationMatrix(orientation)
  const drift = 1 - phase(cloud, 0, 0.46)
  look.multiply(
    new T.Quaternion().setFromEuler(new T.Euler(-ctrl.y, ctrl.x, (-0.065 + 0.104 * p) * drift, 'YXZ')),
  )
  cam.quaternion.slerpQuaternions(oldRotation, look, f)
  cam.fov = lerp(
    oldFov,
    clamp((48 - 10 * phase(p, 0, 1) + 17 * phase(cloud, 0, 0.42)) * Math.exp(ctrl.z), 9, 98),
    f,
  )
  cam.setViewOffset(w, h, 0, h * lerp(oldY, 0.053 * drift, f), w, h)
}
