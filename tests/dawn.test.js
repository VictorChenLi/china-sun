import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { dawnScene } from '../src/dawn.js'
import { basis, orbitAt } from '../src/orbit.js'

function beijingSource() {
  const state = orbitAt()
  const up = state.spot.clone().applyMatrix3(state.geo)
  const enu = state.reflected
    .clone()
    .negate()
    .applyMatrix3(state.geo)
    .applyMatrix3(basis(up).transpose())
  return new Vector3(enu.x, enu.z, -enu.y)
}
const source = beijingSource()
const ctrl = { x: 0, y: 0, z: 0 }

test('The descent follows the ray and hands off to the same lens, camera pose, light and traffic phase', () => {
  const shot = dawnScene([])
  const camera = new PerspectiveCamera()
  const uniforms = shot.scene.getObjectByName('Beijing CBD').material.uniforms
  function at(method, p, ratio, controls) {
    shot[method](camera, p, controls, ratio, source, 0)
    camera.updateMatrixWorld()
    return [
      ...camera.matrixWorld.elements,
      ...camera.projectionMatrix.elements,
      ...uniforms.source.value,
      uniforms.phase.value,
      uniforms.exposureK.value,
    ]
  }
  for (const ratio of [0.46, 0.5625, 1, 16 / 9, 2.39]) {
    at('arrive', 0, ratio, ctrl)
    assert.ok(camera.getWorldDirection(new Vector3()).add(source).length() < 1e-9)
    for (const controls of [ctrl, { x: 0.24, y: -0.17, z: 0.28 }]) {
      const atZero = at('update', 0, ratio, controls)
      assert.deepEqual(at('arrive', 1, ratio, controls), atZero)
      const dt = 1e-5
      const left = at('arrive', 1 - dt / 8, ratio, controls)
      const right = at('update', dt / 12, ratio, controls)
      for (let i = 0; i < atZero.length; i++)
        assert.ok(Math.abs(left[i] + right[i] - 2 * atZero[i]) / dt < 0.003)
    }
  }
})

test('Buildings, cars, lights and the roof height field are reproducible on reload and scrub', () => {
  const a = dawnScene([]),
    b = dawnScene([])
  const cam = new PerspectiveCamera()
  a.update(cam, 0.81, ctrl, 1, source, 1)
  a.arrive(cam, 0.37, ctrl, 1, source, 0)
  for (const shot of [a, b]) shot.update(cam, 0.21, ctrl, 1, source, 0.11)
  for (const name of ['Beijing CBD', 'Avenue lights']) {
    const first = a.scene.getObjectByName(name),
      second = b.scene.getObjectByName(name)
    for (const [key, attribute] of Object.entries(first.geometry.attributes)) {
      assert.ok(attribute.array.every(Number.isFinite))
      assert.deepEqual(attribute.array, second.geometry.attributes[key].array)
    }
    const u = first.material.uniforms
    assert.deepEqual(u.roofs.value.image.data, second.material.uniforms.roofs.value.image.data)
    assert.ok(u.roofs.value.image.data.some((x) => x > 240))
    assert.equal(u.phase.value, 0.21)
    assert.equal(u.exposureK.value, 0.11)
  }
  const modes = a.scene.getObjectByName('Avenue lights').geometry.getAttribute('mode').array
  assert.ok(modes.includes(0) && modes.includes(1))
  assert.equal(modes.filter((x) => x === 1).length, modes.filter((x) => x === 2).length)
})
