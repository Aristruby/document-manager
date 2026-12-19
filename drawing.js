import {
  geoAzimuthalEqualArea,
  geoGraticule10,
  geoPath,
  geoCentroid,
} from 'd3-geo'
import { feature } from 'topojson-client'
import atlas from 'world-atlas/countries-50m.json'

export const example =
  '伊尔库茨克,52.2892,104.28\n布拉茨克,56.117,101.6\n鄂霍次克,59.3675,143.25944'
const ink = '#193d40',
  green = '#146e62'
function paper(height = 980) {
  const canvas = document.createElement('canvas')
  canvas.width = 1600
  canvas.height = height
  const c = canvas.getContext('2d')
  c.fillStyle = '#f8f7f1'
  c.fillRect(0, 0, 1600, height)
  c.textBaseline = 'middle'
  return c
}
function text(c, t, x, y, size = 30, color = ink, width = 1440, bold = false) {
  c.fillStyle = color
  c.font = (bold ? '600 ' : '400 ') + size + 'px "PingFang SC",sans-serif'
  c.fillText(t, x, y, width)
}
function box(c, x, y, w, h, r, fill) {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fillStyle = fill
  c.fill()
}
export function drawMap(title, raw, region) {
  const points = raw
    .trim()
    .split(/\n+/)
    .map((line) => {
      const [label, lat, lon, ...extra] = line
        .split(/[,，]/)
        .map((s) => s.trim())
      if (
        !label ||
        !lat ||
        !lon ||
        extra.length ||
        !Number.isFinite(+lon) ||
        !Number.isFinite(+lat) ||
        Math.abs(+lat) > 90 ||
        Math.abs(+lon) > 180
      )
        throw Error('每行请填「地点,纬度,经度」，纬度 ±90，经度 ±180。')
      return { label, pos: [+lon, +lat] }
    })
  if (points.length > 12) throw Error('请保留 1 至 12 个地点')
  const c = paper(),
    countries = feature(atlas, atlas.objects.countries)
  const focus =
    region === 'ru'
      ? countries.features.find((f) => +f.id === 643)
      : { type: 'MultiPoint', coordinates: points.map((p) => p.pos) }
  const [lon, lat] = region === 'ru' ? [101, 63] : geoCentroid(focus)
  const proj = geoAzimuthalEqualArea().rotate([-lon, -lat]).clipAngle(179.9)
  if (points.length > 1 || region === 'ru')
    proj.fitExtent(
      [
        [170, 175],
        [1430, 805],
      ],
      focus,
    )
  else proj.scale(1700).translate([800, 490])
  if (!Number.isFinite(proj.scale()) || proj.scale() > 8000)
    proj.scale(8000).translate([800, 490])
  proj.clipExtent([
    [0, 123],
    [1600, 890],
  ])
  const path = geoPath(proj, c)
  c.fillStyle = '#daeaf0'
  c.fillRect(0, 123, 1600, 767)
  for (const f of countries.features) {
    c.beginPath()
    path(f)
    c.fillStyle = region === 'ru' && +f.id === 643 ? '#a7d5bf' : '#eff0df'
    c.fill()
    c.strokeStyle = '#ffffff'
    c.lineWidth = 1.4
    c.stroke()
  }
  c.beginPath()
  path(geoGraticule10())
  c.strokeStyle = '#47737430'
  c.lineWidth = 1
  c.stroke()
  text(c, title || '地点分布图', 58, 62, 46, ink, 1270, true)
  text(c, '位置示意', 1375, 64, 30, green)
  const labels = [],
    pins = points.map((p) => proj(p.pos))
  for (const [i, p] of points.entries()) {
    const [x, y] = pins[i]
    if (!(x >= 8 && x <= 1592 && y >= 135 && y <= 880))
      throw Error('地点超出地图范围，请切换为按标记缩放')
    c.font = '600 32px "PingFang SC",sans-serif'
    const w = Math.min(370, c.measureText(p.label).width + 42)
    let position
    for (const dy of [
      -82, 26, -32, -154, 104, -226, 176, -298, 248, 320, -370,
    ]) {
      for (const dx of [32, -w - 32, -w / 2]) {
        const a = Math.max(12, Math.min(1588 - w, x + dx)),
          b = y + dy
        if (
          b < 134 ||
          b > 816 ||
          labels.some(
            (o) =>
              o.a < a + w + 8 &&
              o.a + o.w + 8 > a &&
              o.b < b + 70 &&
              o.b + 70 > b,
          ) ||
          pins.some(
            ([px, py]) =>
              px > a - 19 && px < a + w + 19 && py > b - 19 && py < b + 81,
          )
        )
          continue
        position = { a, b, w }
        break
      }
      if (position) break
    }
    if (!position) throw Error('地点过于密集，请减少标记或调整范围')
    const { a, b } = position
    labels.push(position)
    c.strokeStyle = ink
    c.lineWidth = 2.5
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(a + w / 2, b + 31)
    c.stroke()
    box(c, a, b, w, 62, 12, ink)
    text(c, p.label, a + 21, b + 32, 32, 'white', w - 42, true)
  }
  for (const [x, y] of pins) {
    c.beginPath()
    c.arc(x, y, 12, 0, Math.PI * 2)
    c.fillStyle = '#d95237'
    c.fill()
    c.strokeStyle = 'white'
    c.lineWidth = 5
    c.stroke()
  }
  text(
    c,
    '底图  Natural Earth   /   地点依输入坐标标注',
    58,
    936,
    24,
    '#597478',
  )
  text(c, '仅供位置参考', 1380, 936, 23, '#597478')
  return c.canvas.toDataURL()
}
export function drawSteps(title, raw) {
  const rows = raw
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
  if (!rows.length || rows.length > 10)
    throw Error('请填写 1 至 10 个步骤，每行一步')
  const c = paper(205 + rows.length * 140)
  text(c, title || '流程图', 82, 72, 46, ink, 1430, true)
  rows.forEach((row, i) => {
    const y = 144 + i * 140
    box(c, 80, y, 1440, 96, 20, i % 2 ? '#e7efec' : '#d2e9de')
    box(c, 104, y + 17, 75, 62, 14, green)
    text(c, String(i + 1).padStart(2, '0'), 121, y + 49, 32, 'white', 47, true)
    text(c, row, 215, y + 49, 36, ink, 1250, true)
    if (i < rows.length - 1) text(c, '↓', 125, y + 118, 38, green)
  })
  return c.canvas.toDataURL()
}
