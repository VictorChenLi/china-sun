import { cities, phase, sequence, duration } from './orbit.js'

// Each stop has its own final pose. Only the complete journey includes the
// travel from that pose to the start of the next scene.
export let total = 0
export const chapters = [
  ['发射升空', 'Liftoff', 14, 6],
  ['桁架展开', 'Framework', 7, 0],
  ['铺设镜面', 'Mirror film', 13, 6],
  ['镜面巡检', 'Inspection', 12, 6],
  ['镜面农夫', 'Sun farmer', 26, 8],
  ['轨道反射', 'Reflection', 12, 8],
  ['照亮城市', 'City lights', 14, 8],
  ['环形朝霞', 'Second dawn', 12, 4],
].map(([zh, en, duration, bridge], index) => {
  const start = total,
    end = start + duration
  total = end + bridge
  return { zh, en, duration, index, start, end, bridge }
})
const wrap = (t, len) => (t >= 0 && t < len ? t : ((t % len) + len) % len)
export function advance(t, dt, solo = -1) {
  if (solo === -1) return wrap(t + dt, total)
  const { start, end } = chapters[solo]
  return Math.max(start, Math.min(end, t + dt))
}
export const atEnd = (time, solo) => solo >= 0 && time >= chapters[solo].end

// The exact shared time of two adjacent chapters belongs to the selected
// chapter in solo mode, even at p=1. No epsilon or frame-rate dependence.
export function shotAt(t, solo = -1, site = 0) {
  const time = advance(t, 0, solo)
  const c = solo < 0 ? chapters.findLast((c) => time >= c.start) : chapters[solo]
  const { index: chapter, start, duration: len, end, bridge } = c
  const local = Math.min(time - start, len),
    p = local / len
  const transit = solo < 0 && bridge > 0 && time > end ? (time - end) / bridge : 0
  const deploy =
    chapter === 0 ? 0 : chapter === 1 ? p * 4.6 : chapter === 2 ? 4.6 + p * (duration - 4.6) : duration
  const track = Math.min(
    1,
    Math.max(0, (time - chapters[1].start) / (chapters[2].end - chapters[1].start)),
  )
  const seq = sequence(deploy)
  const [, , latitude, longitude] = cities[chapter === 6 ? site : 0]
  const energy =
    chapter === 5
      ? phase(local, 5, 5) * 0.32
      : chapter === 6
        ? 0.32 + 0.68 * phase(p, 0, 0.52)
        : chapter === 7
          ? phase(local, 1.15, 6.8)
          : 0
  return {
    time,
    chapter,
    local,
    p,
    track,
    seq,
    latitude,
    longitude,
    energy,
    transit,
    ended: atEnd(time, solo),
  }
}
