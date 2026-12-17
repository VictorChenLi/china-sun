import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { launchScene } from '../src/launch.js'

const ctrl = { x: 0, y: 0, z: 0 }
const formats = [390 / 844, 1, 16 / 9, 2.4]

function setup() {
  const run = launchScene([])
  const camera = new PerspectiveCamera()
  const plane = run.scene.getObjectByName('Horizon')
  const steam = run.scene.getObjectByName('Launch vapor')
  function draw(p, aspect = 16 / 9, transit = false) {
    const fn = transit ? run.depart : run.update
    fn(camera, p, ctrl, aspect)
    camera.updateMatrixWorld()
    run.scene.updateMatrixWorld()
  }
  function project(x, y, z) {
    return new Vector3(x, y, z).applyMatrix4(plane.matrixWorld).project(camera)
  }
  return { camera, plane, steam, draw, project, sky: run.sky }
}

test('The vehicle stays inside the frame throughout ascent, including the banking shot', () => {
  const { draw, project } = setup()
  for (const aspect of formats) {
    for (let i = 0; i <= 336; i++) {
      draw(i / 336, aspect)
      for (const point of [
        [0, 9.77, 0],
        [0, 0, 0],
        [-3.35, 0.7, -0.35],
        [3.35, 0.7, -0.35],
      ]) {
        const v = project(...point)
        assert.ok(Math.max(...v.toArray().map(Math.abs)) < 1)
      }
    }
  }
})

test('Seeking through departure and back exactly reproduces the sorted vapor field', () => {
  const { draw, steam, camera } = setup()
  const { cloudCenter, params } = steam.geometry.attributes
  const direction = new Vector3(),
    point = new Vector3()
  for (const p of [0, 0.06, 0.11, 0.24, 0.38, 0.57]) {
    draw(p)
    assert.equal(steam.visible, true)
    const centers = cloudCenter.array.slice(),
      colors = params.array.slice()
    camera.getWorldDirection(direction)
    let previous = Infinity
    for (let i = 0; i < cloudCenter.count; i++) {
      const depth = point.fromBufferAttribute(cloudCenter, i).dot(direction)
      assert.ok(depth <= previous + 1e-5)
      previous = depth
      assert.ok(cloudCenter.getW(i) > 0)
      assert.ok(params.getZ(i) >= 0 && params.getZ(i) <= 1)
      assert.ok(params.getW(i) >= 0 && params.getW(i) <= 1)
    }
    draw(0.62, 1)
    draw(0.95, 1, true)
    assert.equal(steam.visible, false)
    draw(p)
    assert.deepEqual(cloudCenter.array, centers)
    assert.deepEqual(params.array, colors)
  }
})

test('Ascent and departure share one pose, then only the sky fades before arrival', () => {
  const { draw, project, plane, camera, sky } = setup()
  for (const aspect of formats) {
    draw(1, aspect)
    const pose = () =>
      [camera.matrixWorld, camera.projectionMatrix, plane.matrixWorld].map((m) => m.toArray())
    const end = pose()
    draw(0, aspect, true)
    assert.deepEqual(pose(), end)
    let opacity = 1
    for (let i = 0; i <= 144; i++) {
      const p = i / 144
      draw(p, aspect, true)
      assert.ok(sky.material.opacity <= opacity)
      opacity = sky.material.opacity
      assert.equal(opacity, sky.material.uniforms.opacity.value)
      if (p <= 0.25) assert.equal(opacity, 1)
      if (p >= 0.9) assert.equal(opacity, 0)
      assert.ok(plane.visible && plane.material.opacity === 1)
    }
    const hub = project(0, 4.9, 0)
    assert.ok(Math.abs(hub.x - 0.05) < 1e-7 && Math.abs(hub.y + (aspect < 1.1 ? 0.15 : 0.31)) < 1e-7)
    const a = project(3.35, 0.7, -0.35),
      b = project(-3.35, 0.7, -0.35)
    assert.ok(Math.hypot((a.x - b.x) * aspect, a.y - b.y) * 1080 < 0.25)
    draw(0, aspect)
    assert.ok(sky.visible && sky.material.opacity === 1)
  }
})

import { coast, putCamera } from '../src/flight.js'
import { orbitAt, geo } from '../src/orbit.js'
test('The spaceplane converges on the actual hub on narrow and wide screens', () => {
  const { draw, project } = setup()
  const orbit = orbitAt(undefined, undefined, geo(-16, 85))
  for (const aspect of formats) {
    const cam = new PerspectiveCamera()
    for (const u of [0.46, 1]) {
      putCamera(cam, coast(u, ctrl, aspect), aspect * 900, 900)
      cam.updateMatrixWorld()
      draw(u, aspect, true)
      if (u === 1) {
        const hub = new Vector3().project(cam)
        const ship = project(0, 4.9, 0)
        assert.ok(Math.hypot(ship.x - hub.x, ship.y - hub.y) < 0.0021)
      } else {
        assert.ok(orbit.earth.clone().project(cam).y < 1.085)
      }
    }
  }
})
