import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import {
  geo,
  surface,
  orbitAt,
  planetKm,
  orbitKm,
  kmPerUnit,
  R,
  cities,
  basis,
  sequence,
  duration,
  normalFor,
} from '../src/orbit.js'
import { cells } from '../src/mirror.js'
import { createWorker } from '../src/worker.js'

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, a + ' vs ' + b)
test('217 deterministic cells tile the whole 192-sided rim once', () => {
  const faces = cells()
  assert.equal(faces.length, 217)
  let area = 0
  for (const { x, z, shape, delay } of faces) {
    assert.ok(shape.length >= 5)
    assert.ok(delay >= 0 && delay + 0.218 <= 1)
    for (let i = 0; i < shape.length; i++) {
      const [a, b] = shape[i],
        [c, d] = shape[(i + 1) % shape.length]
      const wedge = ((a - x) * (d - z) - (b - z) * (c - x)) / 2
      assert.ok(wedge >= -1e-10)
      area += wedge
    }
  }
  near(area, 96 * R * R * Math.sin(Math.PI / 96))
  near(area * kmPerUnit ** 2, 30000, 6)
})
test('deployment is monotonic and reversible without state accumulation', () => {
  let prev = sequence(0)
  for (let i = 1; i <= duration * 100; i++) {
    const next = sequence(i / 100)
    for (const k in prev) assert.ok(prev[k] <= next[k] && next[k] <= 1)
    prev = next
  }
  assert.deepEqual(sequence(duration), { truss: 1, mast: 1, film: 1, focus: 1 })
  assert.deepEqual(sequence(-1), { truss: 0, mast: 0, film: 0, focus: 0 })
  near(sequence(14.4).focus, 0)
})
test('the centre normal reflects sunlight down the intended path', () => {
  const { sun, aim } = orbitAt()
  near(sun.clone().negate().reflect(normalFor(sun, aim)).distanceTo(aim), 0)
})
test('all five sites are intersected at their geographic coordinates', () => {
  const zenith = geo(22, -14)
  for (const [, , lat, lon] of cities) {
    const pos = geo(lat, lon)
    const { sun, earth, aim, normal, range, geo: toGeo } = orbitAt(lat, lon)
    near(earth.length(), orbitKm)
    near(
      aim.clone().multiplyScalar(range).sub(earth).distanceTo(normal.clone().multiplyScalar(planetKm)),
      0,
    )
    near(
      sun
        .clone()
        .negate()
        .reflect(new Vector3(0, 1, 0))
        .distanceTo(aim),
      0,
    )
    near(normal.clone().applyMatrix3(toGeo).distanceTo(pos), 0)
    const target = surface(aim, earth.normalize(), Math.asin(planetKm / orbitKm))
    near(target.distanceTo(normal), 0)
    const map = basis(pos).multiply(basis(zenith).transpose())
    near(zenith.clone().applyMatrix3(map).distanceTo(pos), 0)
    near(map.determinant(), 1)
  }
  assert.equal(surface(geo(0, 0), geo(0, 180), 0.2), null)
})
test('EVA joints remain finite through a sweep', () => {
  const { group, update } = createWorker()
  for (const t of [0, 1, 3, 7, 11, 120]) {
    update(t)
    group.updateMatrixWorld(true)
    group.traverse((m) => assert.ok(m.matrixWorld.elements.every(Number.isFinite)))
  }
})

import { reflector } from '../src/mirror.js'
test('Every triangular fold pair flattens into the original mirror footprint', () => {
  const dish = reflector([], { uniforms: {} }, { uTime: { value: 0 } })
  const { aFold, position, aCell } = dish.group.children[0].geometry.attributes
  assert.equal(aFold.count, position.count)
  assert.equal(aCell.count, position.count)
  assert.ok(aFold.array.every(Number.isFinite))
  let area = 0
  for (let i = 0; i < position.count; i += 3) {
    const x = (j) => position.getX(i + j),
      z = (j) => position.getZ(i + j)
    const signed = (x(1) - x(0)) * (z(2) - z(0)) - (z(1) - z(0)) * (x(2) - x(0))
    assert.ok(signed < 0)
    area -= signed * 0.5
    for (const j of [1, 2]) {
      const rise = aFold.getX(i + j) - aFold.getX(i)
      near(rise, (x(j) - x(0)) * aFold.getY(i) + (z(j) - z(0)) * aFold.getZ(i), 0.000003)
    }
  }
  near(area, 9600 * Math.sin(Math.PI / 96), 0.00001)
  assert.equal(dish.update(40, sequence(18)), 217)
  assert.equal(dish.update(26, sequence(4)), 0)
})
