import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { farmer } from '../src/farmer.js'
import { inspection } from '../src/inspection.js'
import { orbitAt, kmPerUnit, R } from '../src/orbit.js'
import {
  putCamera,
  pose,
  macro,
  micro,
  assembly,
  coast,
  inspectDive,
  deckDive,
  pullAway,
  alongRay,
  nightPose,
} from '../src/flight.js'
const origin = { x: 0, y: 0, z: 0 },
  state = orbitAt()
const w = 1920,
  h = 1080
function make(key) {
  const camera = new PerspectiveCamera()
  putCamera(camera, key, w, h)
  return camera
}
function match(a, b) {
  assert.ok(a.position.distanceTo(b.position) < 1e-8)
  assert.ok(a.quaternion.angleTo(b.quaternion) < 1e-6)
  assert.ok(Math.abs(a.fov - b.fov) < 1e-6)
  for (let i = 0; i < 16; i++)
    assert.ok(Math.abs(a.projectionMatrix.elements[i] - b.projectionMatrix.elements[i]) < 1e-7)
}
test('At every handoff the lens and world pose agree in portrait, square and landscape', () => {
  const eva = farmer(),
    survey = inspection()
  for (const aspect of [390 / 844, 1, w / h, 2.4]) {
    const work = (t) => {
      let key
      eva.update(t, origin, aspect, (...x) => (key = pose(...x)))
      return key
    }
    const pod = (p) => survey.update(new PerspectiveCamera(), p, origin, aspect)
    const night = nightPose(0, false, origin, aspect, state)
    match(make(coast(1, origin, aspect)), make(assembly(0, origin, aspect)))
    match(make(inspectDive(0, pod(0), origin, aspect)), make(assembly(1, origin, aspect)))
    match(make(inspectDive(1, pod(0), origin, aspect)), make(pod(0)))
    match(make(deckDive(0, pod(1), work(0))), make(pod(1)))
    match(make(micro(deckDive(1, pod(1), work(0)))), make(work(0)))
    match(make(pullAway(0, work(26), origin, aspect, state)), make(macro(work(26))))
    match(make(pullAway(1, work(26), origin, aspect, state)), make(night))
  }
})
test('The camera rounds the reflector without passing through the active surface', () => {
  let close = Infinity
  const eva = farmer()
  let work
  eva.update(26, origin, w / h, (...x) => (work = pose(...x)))
  for (let i = 0; i <= 480; i++) {
    const u = i / 480
    const a = make(pullAway(u, work, origin, w / h, state))
    const b = make(nightPose(1, false, origin, w / h, state))
    alongRay(b, state, origin, w, h, 0, u)
    for (const cam of [a, b]) {
      const { x, y, z } = cam.position
      if (y <= 0) close = Math.min(close, Math.hypot(x, z))
    }
  }
  assert.ok(close > R + 0.2, 'clearance ' + close)
})
test('On approach to the city, the camera lies on the reflected ray and follows it to Earth', () => {
  const cam = make(nightPose(1, false, origin, w / h, state))
  const batch = []
  for (let i = 52; i < 100; i++) batch.push([0, i / 100, 0])
  for (let i = 0; i <= 100; i++) batch.push([i / 100, 1, 0])
  for (let i = 1; i <= 41; i++) batch.push([1, 1, i / 100])
  let last = Infinity
  for (const args of batch) {
    alongRay(cam, state, origin, w, h, ...args)
    const ray = cam.getWorldDirection(new Vector3())
    assert.ok(ray.distanceTo(state.reflected) < 1e-7)
    const toTarget = state.hit.clone().addScaledVector(cam.position, -kmPerUnit)
    assert.ok(toTarget.length() < last)
    last = toTarget.length()
    assert.ok(toTarget.normalize().distanceTo(ray) < 1e-8)
  }
})

import { geo, planetKm } from '../src/orbit.js'
test('The final Earth disk fits above the farmer, and orbit controls cannot duck under the film', () => {
  const eva = farmer()
  const day = orbitAt(undefined, undefined, geo(-16, 83))
  for (const aspect of [0.36, 0.46, 0.72, 1, 1.25, 1.5, w / h, 2.4]) {
    let key
    const sample = (t, y, z) => eva.update(t, { x: 0, y, z }, aspect, (...a) => (key = pose(...a)))
    sample(26, 0, 0)
    const cam = new PerspectiveCamera()
    putCamera(cam, macro(key), 900 * aspect, 900)
    cam.updateMatrixWorld()
    for (let i = 0; i < 256; i++) {
      const a = (i * 2 * Math.PI) / 256
      const pt = new Vector3(Math.sin(a), Math.cos(a), 0)
        .applyQuaternion(cam.quaternion)
        .multiplyScalar(planetKm / kmPerUnit)
        .addScaledVector(day.earth, 1 / kmPerUnit)
        .project(cam)
      assert.ok(Math.max(Math.abs(pt.x), Math.abs(pt.y)) < 0.93)
    }
    for (const z of [-0.66, 0, 0.8])
      for (let t = 0; t <= 26; t += 0.5) {
        sample(t, -1.8, z)
        assert.ok(make(key).position.y >= 0.16999)
      }
  }
})

import { followSun } from '../src/atmosphere.js'
import { metre } from '../src/flight.js'
test('Both solar moves keep the disc within frame and arrive on the same focal length', () => {
  for (const fov of [40, 80, 91]) {
    const sun = new Vector3(0.41, 0.21, -1).normalize()
    let prior = Infinity
    for (let i = 0; i <= 100; i++) {
      const cam = new PerspectiveCamera(fov, 16 / 9, 0.025, 100)
      followSun(cam, sun, i / 100)
      cam.updateMatrixWorld()
      const p = sun.clone().project(cam)
      const r = Math.hypot(p.x, p.y)
      assert.ok(r <= prior + 1e-9)
      assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y)) < 0.93)
      prior = r
      if (i === 100) assert.ok(Math.abs(cam.fov - 18) < 1e-8 && r < 1e-8)
    }
  }
})
test('Resuming the trip after a low-angle drag cannot push the lens through the deck', () => {
  const eva = farmer()
  for (const aspect of [0.46, 1, 16 / 9])
    for (const zoom of [-0.66, 0, 0.8]) {
      let key
      for (let i = 0; i <= 160; i++) {
        const u = i / 160
        const ctrl = { x: 0, y: -1.8 * Math.exp(-u * 9), z: zoom * Math.exp(-u * 9) }
        eva.update(26, ctrl, aspect, (...k) => (key = pose(...k)))
        const cam = make(pullAway(u, key, ctrl, aspect, state))
        if (Math.hypot(cam.position.x, cam.position.z) < 10) assert.ok(cam.position.y > 0.16 * metre)
      }
    }
})
