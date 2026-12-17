import test from 'node:test'
import assert from 'node:assert/strict'
import { farmer } from '../src/farmer.js'
import { footprint } from '../src/sweep.js'
test('Both cleaning disks leave a reversible track only after actual surface contact', () => {
  const eva = farmer(),
    data = eva.sweep.image.data
  const { x, z, width, density } = footprint
  function arrival(a, b) {
    const i = 2 * (Math.floor((a - x) * density) + width * Math.floor((b - z) * density))
    return (data[i] * 256 + data[i + 1]) / 1024
  }
  assert.ok(arrival(0, -0.9) > 26 && arrival(-5, 2.3) > 26)
  for (const t of [0, 1, 2, 4, 6, 7, 13, 15, 16, 17, 19, 20, 21, 22]) {
    const pts = eva.contact(t)
    for (const pt of pts) {
      assert.ok(arrival(pt.x, pt.z) <= t + 0.001)
      if (t >= 2 && t < 22) assert.ok(arrival(pt.x, pt.z) > t - 2)
    }
  }
  const end = eva.contact(21)[1].clone()
  assert.ok(arrival(end.x, end.z) > 17)
  const first = eva.contact(0)[0].clone()
  assert.equal(arrival(first.x, first.z), 0)
  assert.ok(arrival(first.x, first.z + 0.65) > 26)
})
