// Bake the first contact time of each pad into two channels. Reconstructing
// time after bilinear sampling avoids visible steps when scrubbing backwards.
// 1 texel = 1 cm, 1 encoded tick = 1/1024 s. Unvisited foil stays at 65535.
import { DataTexture, RGFormat, LinearFilter } from 'three'

export const footprint = Object.freeze({
  x: -7,
  z: -1,
  width: 1300,
  height: 350,
  density: 100,
  radius: 0.136,
})
export function sweepMap(visit) {
  const { x, z, width, height, density, radius } = footprint
  const data = new Uint8Array(2 * width * height).fill(255)
  const r = radius * density
  function touch(point, code) {
    const u = (point.x - x) * density - 0.5,
      v = (point.z - z) * density - 0.5
    const x0 = Math.max(0, Math.ceil(u - r)),
      x1 = Math.min(width - 1, Math.floor(u + r))
    const y0 = Math.max(0, Math.ceil(v - r)),
      y1 = Math.min(height - 1, Math.floor(v + r))
    for (let j = y0; j <= y1; j++) {
      const extent = r * r - (j - v) ** 2
      for (let i = x0; i <= x1; i++) {
        const k = 2 * (j * width + i)
        if (data[k] !== 255 || (i - u) ** 2 > extent) continue
        data[k] = code >> 8
        data[k + 1] = code & 255
      }
    }
  }
  // Keep the stationary inspection and shutdown poses. A stopped brush
  // should not erase additional material when the operator looks up.
  for (let i = 0; i <= 26 * 96; i++) {
    const time = i / 96,
      code = Math.round(1024 * time)
    const pair = visit(time)
    if (!pair) continue
    touch(pair[0], code)
    touch(pair[1], code)
  }
  const tex = new DataTexture(data, width, height, RGFormat)
  tex.magFilter = tex.minFilter = LinearFilter
  tex.needsUpdate = true
  return tex
}
