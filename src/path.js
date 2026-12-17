// True angular section about the chief ray. Distance is compressed for the diagram.
export function drawPath(canvas, label, state, time, en) {
  const g = canvas.getContext('2d')
  const { sun, reflected } = state
  const fmt = (v) => ((Math.acos(Math.min(1, Math.max(-1, v.y))) * 180) / Math.PI).toFixed(2) + '°'
  const info =
    (en ? 'Incidence ' : '入射角 ') +
    fmt(sun) +
    '  ·  ' +
    (en ? 'Reflection ' : '反射角 ') +
    fmt(reflected)
  if (label.textContent !== info) label.textContent = info
  g.setTransform(2, 0, 0, 2, 300, 230)
  g.clearRect(-150, -115, 300, 153)
  g.strokeStyle = '#849aae'
  g.lineWidth = 1
  function line(x, y, X, Y) {
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(X, Y)
    g.stroke()
  }
  g.setLineDash([3, 4])
  line(0, 0, 0, -105)
  g.setLineDash([])
  line(-108, 1, 108, 1)
  for (let x = -99; x < 106; x += 7) line(x, 2, x - 6, 8)
  g.strokeStyle = '#f7eddc'
  g.lineWidth = 2
  line(-108, 0, 108, 0)
  g.font = '12px -apple-system, sans-serif'
  g.textAlign = 'center'
  g.fillStyle = '#bdd3ec'
  g.fillText(en ? 'Reflective face' : '反光面', 0, 26)
  for (const v of [sun, reflected]) {
    const side = v === sun ? 1 : -1,
      x = v.x * 96,
      y = -v.y * 96
    g.strokeStyle = side > 0 ? '#ffce87' : '#98d5ff'
    g.lineWidth = 1.5
    line(0, 0, x, y)
    g.fillStyle = g.strokeStyle
    g.fillText(side > 0 ? (en ? 'Sun' : '太阳') : en ? 'Earth' : '地球', x + side * 31, y + 4)
    g.beginPath()
    g.arc(x, y, 6, 0, 2 * Math.PI)
    g.fill()
    const f = (time * 0.68) % 1,
      h = side > 0 ? 1 - f : f
    g.beginPath()
    g.arc(x * h, y * h, 2.6, 0, 2 * Math.PI)
    g.fill()
    g.save()
    g.translate(x * 0.53, y * 0.53)
    g.rotate(Math.atan2(-y * side, -x * side))
    line(-6, 3, 0, 0)
    line(-6, -3, 0, 0)
    g.restore()
  }
}
