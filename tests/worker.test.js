import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { createWorker } from '../src/worker.js'
import { workAt } from '../src/farmer.js'
import { geo, orbitAt } from '../src/orbit.js'

const vec = (...args) => new Vector3(...args)
const world = (mesh, ...offset) => vec(...offset).applyMatrix4(mesh.matrixWorld)
const near = (a, b) => assert.ok(a.distanceTo(b) < 1e-7, a.toArray() + ' vs ' + b.toArray())

function fixture() {
  const { group, update, polisher } = createWorker()
  const get = (name) => group.getObjectByName(name)
  function at(t) {
    const action = workAt(t)
    group.position.z = action.travel
    update(t, action)
    group.updateMatrixWorld(true)
    return action
  }
  return { at, get, polisher, group }
}

test('Every step plants a boot without sliding, keeps both pads clear, and locks the grip to the shaft', () => {
  const { get, polisher, at } = fixture()
  const feet = ['持杆侧腿', '操作侧腿'].map((name) => get(name).skeleton.bones[2])
  const wrist = get('持杆臂').skeleton.bones[2]
  const rod = get('伸缩杆')
  const discs = polisher.children.slice(0, 2)
  const held = new Map()
  let transfers = 0
  for (let i = 0; i <= 2600; i++) {
    at(i / 100)
    const contact = world(wrist, 0.087, -0.274, 0.139)
    near(contact, world(rod, 0, 1 - 0.015 / rod.scale.y, 0))
    const centers = discs.map((d) => world(d))
    for (const p of centers) assert.ok(Math.abs(p.y) < 1e-9)
    for (const foot of feet) {
      const toe = world(foot, 0, -0.154, 0.205)
      const heel = world(foot, 0, -0.154, -0.09)
      const clearance = Math.min(toe.y, heel.y)
      assert.ok(clearance > -1e-9)
      if (clearance < 1e-9) {
        if (held.has(foot)) near(held.get(foot), toe)
        else transfers++
        held.set(foot, toe)
      } else held.delete(foot)
      for (const p of centers) {
        const dx = Math.max(0, Math.abs(p.x - toe.x) - 0.094)
        const dz = Math.max(0, p.z - toe.z, heel.z - p.z)
        if (clearance < 0.14) assert.ok(Math.hypot(dx, dz) > 0.136)
      }
    }
    assert.ok(held.size >= 1)
  }
  assert.equal(transfers, 22) // two initial contacts and twenty half-metre steps
})

test('While the pads are still the glove touches two controls, retracting between taps', () => {
  const { get, polisher, at } = fixture()
  const arm = get('操作臂')
  const tip = (t) => {
    at(t)
    return arm.parent.worldToLocal(world(arm.skeleton.bones[2], 0.16, 0.077, -0.021))
  }
  const [a, b] = polisher.children
  near(tip(8.7), vec(-0.09, 1.244, 0.296))
  const angle = a.rotation.y
  assert.ok(tip(9.22).z > 0.34)
  near(tip(9.79), vec(-0.045, 1.244, 0.296))
  assert.ok(Math.abs(a.rotation.y - angle) < 1e-9)
  at(14)
  assert.ok(a.rotation.y > angle && b.rotation.y === -a.rotation.y)
  near(tip(8.7), vec(-0.09, 1.244, 0.296))
})

test('The final gaze settles on Earth and the polisher coasts to rest, even after a seek', () => {
  const { group, get, polisher, at } = fixture()
  group.rotation.y = -Math.PI / 2
  const direction = orbitAt(undefined, undefined, geo(-16, 83)).earth.normalize()
  const pad = polisher.children[0]
  at(26)
  const angle = pad.rotation.y
  for (const t of [24.2, 25.1, 26]) {
    at(t)
    near(get('头盔').getWorldDirection(vec()), direction)
    assert.ok(Math.abs(pad.rotation.y - angle) < 1e-9)
  }
})

test('The two glove presses light self-test and ready in sequence', () => {
  const { get, at } = fixture()
  function lamp(t, name) {
    at(t)
    return get(name).material.color.getHex()
  }
  assert.ok(lamp(9, '清洁机自检灯') > 0x900000)
  assert.equal(lamp(10, '清洁机就绪灯'), 0x75ffe4)
  assert.equal(lamp(26, '清洁机就绪灯'), 0x253039)
  assert.equal(lamp(9, '清洁机就绪灯'), 0x253039)
})
