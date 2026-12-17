import { Vector3, MathUtils, Matrix3, Matrix4 } from 'three'
export const R = 10
export const cities = [
  ['北京', 'Beijing', 39.9042, 116.4074],
  ['上海', 'Shanghai', 31.2304, 121.4737],
  ['兰州', 'Lanzhou', 36.0611, 103.8343],
  ['东京', 'Tokyo', 35.6762, 139.6503],
  ['乞力马扎罗', 'Kilimanjaro', -3.0674, 37.3556],
]
export function geo(lat, lon) {
  const a = MathUtils.degToRad(lat),
    b = MathUtils.degToRad(lon)
  return new Vector3(Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b))
}
// Construct a local east / north / zenith frame without rolling the camera at each waypoint.
export function basis(up, pole = new Vector3(0, 1, 0)) {
  const east = new Vector3().crossVectors(pole, up).normalize()
  return new Matrix3().setFromMatrix4(
    new Matrix4().makeBasis(east, new Vector3().crossVectors(up, east), up),
  )
}
export function surface(ray, center, radius) {
  const proj = ray.dot(center),
    rs = Math.sin(radius)
  const delta = rs * rs - 1 + proj * proj
  if (delta < 0 || proj < 0) return null
  return ray
    .clone()
    .multiplyScalar(proj - Math.sqrt(delta))
    .sub(center)
    .normalize()
}

export const smooth = (v) => {
  v = Math.max(0, Math.min(1, v))
  return v * v * (3 - 2 * v)
}
export function phase(t, delay, length) {
  return smooth((t - delay) / length)
}
export const normalFor = (sun, aim) => sun.clone().add(aim).normalize()
export const duration = 18
export function sequence(t) {
  return {
    truss: phase(t, 0, 5.6),
    mast: phase(t, 2.8, 3.3),
    film: MathUtils.clamp((t - 4.6) / 9.8, 0, 1),
    focus: phase(t, 14.4, duration - 14.4),
  }
}

// The science view uses kilometres for the planet and an orthonormal frame
// at the centre of the reflector. The ephemeris is a chosen instant.
export const planetKm = 6378.137
export const orbitKm = 42164
export const kmPerUnit = Math.sqrt(30000 / Math.PI) / R
export const sunRadius = 0.00465
const axis = new Vector3(0, 1, 0)
export function hitSphere(origin, direction, center, radius = planetKm) {
  const offset = center.clone().sub(origin)
  const b = direction.dot(offset)
  const delta = b * b - offset.lengthSq() + radius * radius
  if (delta < 0) return null
  const t = b - Math.sqrt(delta)
  return t <= 0 ? null : origin.clone().addScaledVector(direction, t)
}
// All distances in km. From Earth-fixed coordinates construct a right-handed
// mirror frame. +Y bisects the directions to the Sun and to the target.
export function orbitAt(latitude = 39.9042, longitude = 116.4074, solarDirection = geo(-16, -115)) {
  const craft = geo(0, 105).multiplyScalar(orbitKm)
  const target = geo(latitude, longitude)
  const sunlight = solarDirection.clone().normalize()
  const path = target.clone().multiplyScalar(planetKm).sub(craft)
  const ray = path.clone().normalize()
  const Y = normalFor(sunlight, ray)
  const X = sunlight.clone().sub(ray).normalize()
  if (Y.lengthSq() < 1e-12) Y.setFromMatrix3Column(basis(ray), 0)
  if (X.lengthSq() < 1e-12) X.setFromMatrix3Column(basis(Y), 0)
  const Z = X.clone().cross(Y).normalize()
  X.copy(Y).cross(Z)
  const local = new Matrix3().set(...X, ...Y, ...Z)
  const earth = craft.clone().negate().applyMatrix3(local)
  const sun = sunlight.applyMatrix3(local)
  const aim = ray.applyMatrix3(local)
  const normal = target.applyMatrix3(local)
  const reflected = sun.clone().negate().reflect(axis)
  const hit = hitSphere(new Vector3(), reflected, earth)
  const spot = hit?.clone().sub(earth).normalize() ?? new Vector3()
  const solarAltitude = Math.asin(MathUtils.clamp(normal.dot(sun), -1, 1))
  const clear = earth.angleTo(sun) > Math.asin(planetKm / orbitKm) + sunRadius
  const front = sun.y > 0 && aim.y > 0
  const visible = normal.dot(aim) < 0 && !!hit && spot.distanceTo(normal) < 1e-7
  const illuminated = clear && front && visible && solarAltitude < -sunRadius
  return {
    earth,
    sun,
    normal,
    aim,
    range: path.length(),
    geo: local.transpose(),
    reflected,
    hit,
    spot,
    solarAltitude,
    clear,
    visible,
    illuminated,
  }
}
