import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, shotAt, total, chapters, atEnd } from '../src/story.js'
import { orbitAt } from '../src/orbit.js'
test('The feature plays every scene, wraps and never accumulates state', () => {
  assert.equal(total, 156)
  const seen = new Set()
  for (let i = 0; i < total * 24; i++) {
    const shot = shotAt(i / 24)
    seen.add(shot.chapter)
    assert.ok(shot.p >= 0 && shot.p <= 1 && shot.transit >= 0 && shot.transit < 1)
    if (shot.energy > 0) assert.ok(orbitAt(shot.latitude, shot.longitude).illuminated)
  }
  assert.deepEqual([...seen], [0, 1, 2, 3, 4, 5, 6, 7])
  assert.deepEqual(shotAt(total), shotAt(0))
  assert.equal(shotAt(-1).chapter, 7)
})
test('Each selected chapter stops exactly on its own final pose, even after a long delay', () => {
  for (const { index, start, duration, end } of chapters) {
    const t = advance(start, duration, index)
    assert.equal(t, end)
    assert.equal(atEnd(t, index), true)
    assert.equal(advance(start, duration * 10, index), end)
    assert.equal(advance(end, 1 / 60, index), end)
    assert.equal(advance(start, -1, index), start)
    const shot = shotAt(t, index)
    assert.equal(shot.chapter, index)
    assert.equal(shot.p, 1)
    assert.equal(shot.transit, 0)
    assert.equal(shot.local, duration)
    assert.equal(shot.ended, true)
    assert.equal(shotAt(start + 0.42, index).ended, false)
    assert.equal(atEnd(end, -1), false)
    assert.equal(shotAt(end, -1).time, end)
  }
})
test('Travel joins are only on the complete journey and contain no blackout', () => {
  for (const c of chapters) {
    const stop = shotAt(c.end, c.index)
    assert.ok(!('fade' in stop))
    if (c.bridge) {
      const middle = shotAt(c.end + c.bridge / 2)
      assert.equal(middle.transit, 0.5)
      assert.equal(middle.chapter, c.index)
      assert.equal(middle.p, 1)
      assert.equal(shotAt(c.end + c.bridge).chapter, (c.index + 1) % chapters.length)
    }
  }
})
test('Truss and film share a continuous take', () => {
  const a = shotAt(chapters[2].start - 1e-7),
    b = shotAt(chapters[2].start)
  assert.equal(a.transit + b.transit, 0)
  assert.ok(Math.abs(a.track - b.track) < 1e-6)
  for (const k of Object.keys(a.seq)) assert.ok(Math.abs(a.seq[k] - b.seq[k]) < 1e-6)
})

import { workAt, farmer } from '../src/farmer.js'
import { sourceAt } from '../src/scene.js'
import { geo, planetKm, orbitKm, cities } from '../src/orbit.js'
import { Vector3 } from 'three'
test('The camera on the ground looks back at the same orbital reflector', () => {
  for (const [, name, lat, lon] of cities) {
    const state = orbitAt(lat, lon)
    const view = sourceAt(state)
    const craft = geo(0, 105).multiplyScalar(orbitKm)
    const vertical = geo(lat, lon)
    const east = geo(0, lon + 90),
      north = vertical.clone().cross(east)
    const toMirror = new Vector3()
      .addScaledVector(east, view.x)
      .addScaledVector(vertical, view.y)
      .addScaledVector(north, -view.z)
    assert.ok(view.y > 0, name)
    assert.ok(
      toMirror.multiplyScalar(state.range).addScaledVector(vertical, planetKm).distanceTo(craft) < 1e-5,
      name,
    )
  }
})
test('Farmer travels ten metres, stops for inspection and looks up at the end', () => {
  const actor = farmer()
  assert.equal(workAt(9).check, 1)
  assert.equal(workAt(9).moving, 0)
  assert.equal(workAt(11).travel, 4)
  assert.equal(workAt(24.5).look, 1)
  let prev = 0
  function sample(t) {
    actor.update(t, { x: 0, y: 0, z: 0 }, 16 / 9, () => {})
    return actor.brush.clone()
  }
  const stop = sample(9)
  for (let i = 0; i <= 260; i++) {
    const t = i / 10,
      b = sample(t)
    assert.ok(Math.abs(b.y) < 1e-6, 'pad separated at ' + t)
    assert.ok(workAt(t).travel >= prev)
    prev = workAt(t).travel
  }
  assert.equal(prev, 10)
  assert.ok(sample(9).distanceTo(stop) < 1e-6, 'scrubbing must give the identical pose')
})
