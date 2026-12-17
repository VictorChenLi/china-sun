import test from 'node:test'
import assert from 'node:assert/strict'
import { Ray, Sphere, Vector3 } from 'three'
import {
  cities,
  geo,
  kmPerUnit,
  normalFor,
  orbitAt,
  orbitKm,
  planetKm,
  sunRadius,
} from '../src/orbit.js'
import { cells } from '../src/mirror.js'

const up = new Vector3(0, 1, 0)
const sunGeo = geo(-16, -115)
const earthGeo = geo(0, 105).multiplyScalar(-orbitKm)
const origin = new Vector3()
const aperture = cells().map(({ x, z }) => new Vector3(x * kmPerUnit, 0, z * kmPerUnit))

// Trace from the illuminated side of the mirror, independently of the
// production intersection code. The nearer intersection must be the city.
function trace(sun, at, normal, planet) {
  const outgoing = sun.clone().negate().reflect(normal)
  const hit = new Ray(at, outgoing).intersectSphere(planet, new Vector3())
  assert.ok(hit, 'reflected ray missed Earth')
  return hit
}

test('one Sun lights the active face and each reflected ray reaches its night-side target', () => {
  assert.equal(cities.length, 5)
  for (const [, name, lat, lon] of cities) {
    const { earth, sun, normal, aim, range, geo: toGeo, hit, spot, illuminated } = orbitAt(lat, lon)
    const planet = new Sphere(earth, planetKm)
    assert.equal(illuminated, true, name)
    assert.ok(sun.clone().applyMatrix3(toGeo).distanceTo(sunGeo) < 1e-10, name)
    assert.ok(earth.clone().applyMatrix3(toGeo).distanceTo(earthGeo) < 1e-7, name)
    assert.ok(sun.angleTo(earth) > Math.asin(planetKm / orbitKm) + sunRadius, 'Earth eclipses the Sun')
    assert.ok(sun.x > 0 && aim.x < 0 && sun.y > 0 && aim.y > 0, name)
    assert.ok(Math.abs(sun.dot(up) - aim.dot(up)) < 1e-10, 'unequal incidence and reflection')
    assert.ok(normal.dot(sun) < 0 && normal.dot(aim) < 0, name)
    const point = trace(sun, origin, up, planet)
    assert.ok(hit && point.distanceTo(hit) < 1e-6, name)
    assert.ok(point.distanceTo(aim.clone().multiplyScalar(range)) < 1e-6, name)
    const targetGeo = point.sub(earth).applyMatrix3(toGeo)
    assert.ok(targetGeo.distanceTo(geo(lat, lon).multiplyScalar(planetKm)) < 1e-6, name)
    assert.ok(spot.distanceTo(normal) < 1e-10, 'drawn spot must coincide with the ray hit')
  }
})

test('each of the 217 panel centres needs its own bisector for a common focus', () => {
  assert.equal(aperture.length, 217)
  for (const [, name, lat, lon] of cities) {
    const { earth, sun, hit } = orbitAt(lat, lon)
    const planet = new Sphere(earth, planetKm)
    for (const at of aperture) {
      const toCity = hit.clone().sub(at).normalize()
      const normal = normalFor(sun, toCity)
      assert.ok(normal.dot(sun) > 0 && normal.dot(toCity) > 0, name)
      assert.ok(trace(sun, at, normal, planet).distanceTo(hit) < 1e-6, name)
    }
  }
})

test('Earth blocks the incoming sunlight even when the city is dark and visible', () => {
  const [, , lat, lon] = cities[0]
  const eclipsed = orbitAt(lat, lon, geo(0, -75))
  assert.ok(eclipsed.normal.dot(eclipsed.sun) < 0 && eclipsed.normal.dot(eclipsed.aim) < 0)
  assert.equal(eclipsed.clear, false)
  assert.equal(eclipsed.illuminated, false)
})

test('the full solar disc must clear the limb for full-power illumination', () => {
  const [, , lat, lon] = cities[0]
  const limb = Math.asin(planetKm / orbitKm)
  const nearLimb = (factor) => geo(0, -75 + ((limb + factor * sunRadius) * 180) / Math.PI)
  assert.equal(orbitAt(lat, lon, nearLimb(0.5)).illuminated, false)
  assert.equal(orbitAt(lat, lon, nearLimb(1.5)).illuminated, true)
})

test('daylit locations do not receive the artificial night glow', () => {
  const [, , lat, lon] = cities[0]
  const daylight = orbitAt(lat, lon, geo(0, 90))
  assert.ok(daylight.normal.dot(daylight.sun) > 0 && daylight.normal.dot(daylight.aim) < 0)
  assert.equal(daylight.illuminated, false)
})

test('a dark target below the mirror horizon cannot be reached through Earth', () => {
  const hidden = orbitAt(0, 12)
  assert.ok(hidden.normal.dot(hidden.sun) < 0 && hidden.normal.dot(hidden.aim) > 0)
  assert.equal(hidden.visible, false)
  assert.equal(hidden.illuminated, false)
})
