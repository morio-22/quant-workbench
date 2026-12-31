import {english, tr} from './i18n.js'

// All plotted samples come from a run snapshot. Missing observations stay missing.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const valid = Number.isFinite
// Canvas, HTML legends and inline SVG sparklines share one set of series colors.
export const chartColors = Object.freeze({
  primary: '#4F46E5', benchmark: '#B96A12', compare: '#C15218',
  up: '#D23B54', down: '#008052', flat: '#778298',
  sell: '#2563C9',
  drawdown: '#9333B8', priceDrawdown: '#B53573',
  averages: Object.freeze(['#BA6A08', '#7C42D3', '#394862', '#C34488'])
})
const AXIS = '#67728B', GUIDE = '#E4E8F2'
const font = '"Inter", "Segoe UI", "Microsoft YaHei UI", "PingFang SC", sans-serif'
const candleColor = b => b.close > b.open ? chartColors.up : b.close < b.open ? chartColors.down : chartColors.flat

export function candleAvailable(bar) {
  return !bar.suspended && [bar.open, bar.close, bar.high, bar.low, bar.volume].every(v => valid(v) && v > 0)
}

export function alignSeries(lines) {
  const columns = lines.map(line => new Map(line.points.map(({ date, value }) => [date, value])))
  const dates = [...new Set(columns.flatMap(col => [...col.keys()]))].sort()
  const values = columns.map(col => dates.map(d => valid(col.get(d)) ? col.get(d) : null))
  return { dates, values }
}

// Half-open intervals let both fill and stroke stop before every data gap.
export function lineSegments(values, start, end) {
  const segments = []
  for (let i = start; i < end;) {
    if (!valid(values[i])) { i++; continue }
    const from = i++
    while (i < end && valid(values[i])) i++
    segments.push([from, i])
  }
  return segments
}

export function viewport(total, count, center = total) {
  const width = clamp(Math.round(count || total), 0, total)
  const start = clamp(Math.round(center - width / 2), 0, total - width)
  return [start, start + width]
}

export function axisTicks(lo, hi, intervals) {
  if (lo === hi) {
    const pad = Math.abs(lo) * .02 || 1
    lo -= pad
    hi += pad
  }
  const raw = (hi - lo) / intervals
  const base = 10 ** Math.floor(Math.log10(raw))
  const step = base * [1, 2, 2.5, 4, 5, 10].find(n => n * base >= raw * .9999999)
  const first = Math.floor(lo / step + 1e-10)
  const last = Math.ceil(hi / step - 1e-10)
  return Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(13)))
}

const number = (v, precision = 2) => valid(v) ? v.toFixed(precision) : '—'
const percent = v => valid(v) ? number(v) + '%' : '—'
function volumeText(v) {
  if (!valid(v)) return '—'
  const scales = english() ? [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']] : [[1e8, '亿'], [1e4, '万']]
  const scale = scales.find(([size]) => v >= size)
  return scale ? number(v / scale[0], 1) + scale[1] : String(Math.round(v))
}

// Older runs only have one ma field. An explicit overlay list always uses the
// matching period in the saved snapshot, even if its value is unavailable.
export function candleOverlays(bars, overlays, maLabel = tr('均线', 'Moving average')) {
  const legacy = overlays === undefined
  const specs = legacy ? [{ label: maLabel, color: chartColors.averages[0] }] : overlays
  return specs.map(({ label, color, period }) => ({
    label, color,
    values: bars.map(b => {
      const value = legacy ? b.ma : b.averages?.[period]
      return candleAvailable(b) && valid(value) ? value : null
    })
  }))
}

export function candleRows(b, overlays, i, executions) {
  const direction = candleColor(b)
  return [
    [tr('开盘 / 收盘', 'Open / close'), number(b.open) + ' / ' + number(b.close), direction],
    [tr('最高 / 最低', 'High / low'), number(b.high) + ' / ' + number(b.low)],
    ...overlays.map(line => [line.label, number(line.values[i]), line.color]),
    [tr('成交量', 'Volume'), volumeText(b.volume), direction],
    ...(Object.hasOwn(b,'priceDrawdown') ? [[tr('股价距近期高点回撤', 'Below recent high'), percent(b.priceDrawdown), chartColors.priceDrawdown]] : []),
    ...executions.map(t => [
      t.side === 'buy' ? tr('买入', 'Buy') : tr('卖出', 'Sell'),
      t.quantity + tr(' 股 × ', ' shares × ') + number(t.price, 5),
      t.side === 'buy' ? chartColors.up : chartColors.sell
    ])
  ]
}

function createTip(host) {
  const tip = document.createElement('div')
  tip.style.cssText = 'position:absolute;display:none;z-index:2;pointer-events:none;max-width:calc(100% - 8px);' +
    'padding:10px 13px;border:1px solid #DDE2F1;border-radius:10px;background:rgba(255,255,255,.98);' +
    'box-shadow:0 5px 20px #2524501a;color:#222844;font:12px/1.7 ' + font + ';font-variant-numeric:tabular-nums;'
  host.append(tip)
  return function show(x, top, date, rows) {
    if (!date) { tip.style.display = 'none'; return }
    tip.replaceChildren()
    const title = document.createElement('div')
    title.style.cssText = 'font-weight:650;padding:0 0 5px;margin:0 0 5px;border-bottom:1px solid #E7EAF5;color:#303758;'
    title.textContent = date
    tip.append(title)
    rows.forEach(([label, value, color]) => {
      const row = document.createElement('div')
      row.style.cssText = 'display:flex;align-items:center;gap:16px;justify-content:space-between;'
      const name = document.createElement('span')
      name.style.cssText = 'min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#58627D'
      if (color) {
        const swatch = document.createElement('i')
        swatch.style.cssText = 'display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:6px;vertical-align:1px;'
        swatch.style.backgroundColor = color
        name.append(swatch)
      }
      name.append(label)
      const amount = document.createElement('span')
      amount.style.cssText = 'font-weight:600;white-space:nowrap;flex:none'
      amount.textContent = value
      row.append(name, amount)
      tip.append(row)
    })
    tip.style.display = 'block'
    const w = tip.offsetWidth, h = tip.offsetHeight
    const left = x + w + 18 < host.clientWidth ? x + 16 : x - w - 16
    tip.style.left = clamp(left, 4, host.clientWidth - w - 4) + 'px'
    tip.style.top = clamp(top, 2, host.clientHeight - h - 2) + 'px'
  }
}

export function mountChart(element, options) {
  const { type, trades = [], bars = [], compact, maLabel = tr('均线', 'Moving average') } = options
  const candles = type === 'candles'
  const dd = type === 'drawdown'
  const price = options.format === 'price'
  const asPct = !candles && options.format !== 'nav' && !price
  const lines = (options.lines || []).map((l, i) => ({
    color: i === 0 ? (dd ? chartColors.drawdown : chartColors.primary) : i === 1 ? chartColors.benchmark : chartColors.compare,
    fill: i === 0, ...l
  }))
  const overlays = candles ? candleOverlays(bars, options.overlays, maLabel) : []
  const { dates, values } = candles
    ? { dates: bars.map(b => b.date), values: overlays.map(line => line.values) }
    : alignSeries(lines)
  const byDate = new Map(dates.map((d, i) => [d, i]))
  const tradeMap = new Map()
  for (const t of trades) {
    if (!tradeMap.has(t.date)) tradeMap.set(t.date, [])
    tradeMap.get(t.date).push(t)
  }
  const total = dates.length
  const host = document.createElement('div')
  host.style.cssText = 'position:relative;width:100%;height:100%;min-width:0;isolation:isolate;'
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'display:block;width:100%;height:100%;cursor:crosshair;touch-action:pan-y;outline-offset:2px;'
  canvas.tabIndex = 0
  canvas.setAttribute('role', 'img')
  const title = price ? tr('收盘价', 'Close')
    : candles ? tr('日线 K 线与买卖点', 'Daily candles and trades')
    : dd ? (lines.length === 1 ? tr('价格回撤', 'Price drawdown') : tr('策略回撤', 'Strategy drawdown'))
    : asPct ? tr('累计收益率', 'Cumulative return') : tr('策略净值', 'Strategy NAV')
  const range = total ? tr('，', ', ') + dates[0] + tr(' 至 ', ' to ') + dates.at(-1) : tr('，暂无数据', ', no data')
  canvas.setAttribute('aria-label', title + range + tr('。方向键查看数据，加减键缩放，双击或 Home 键还原。',
    '. Use arrow keys to inspect, plus and minus to zoom, and double-click or press Home to reset.'))
  host.append(canvas)
  element.replaceChildren(host)
  const showTip = createTip(host)
  const ctx = canvas.getContext('2d')
  let start = 0, end = total, selected = -1, hover = -1, mouseX = null, mouseY = null
  let width, height, left, right, top, bottom, areaBottom, dx, x, y, ticks
  let pendingFrame, destroyed = false

  function update() {
    if (!pendingFrame && !destroyed) pendingFrame = requestAnimationFrame(draw)
  }
  function setRange(count) {
    ;[start, end] = viewport(total, count)
    selected = hover = -1
    update()
  }
  function focus(date) {
    if (!byDate.has(date)) return false
    selected = byDate.get(date)
    hover = -1
    ;[start, end] = viewport(total, 55, selected)
    update()
    return true
  }

  function path(x1, y1, x2, y2, color, size = 1, dash = []) {
    ctx.strokeStyle = color
    ctx.lineWidth = size
    ctx.setLineDash(dash)
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
    ctx.setLineDash([])
  }
  function text(content, sx, sy, align = 'left', color = AXIS, size = 11, weight = 400) {
    ctx.fillStyle = color
    ctx.font = weight + ' ' + size + 'px ' + font
    ctx.textAlign = align
    ctx.textBaseline = 'middle'
    ctx.fillText(content, sx, sy)
  }
  function dot(cx, cy, radius, fill, border = '#fff', borderWidth = 1.4) {
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
    if (!border) return
    ctx.lineWidth = borderWidth
    ctx.strokeStyle = border
    ctx.stroke()
  }

  function draw() {
    pendingFrame = null
    if (destroyed) return
    width = host.clientWidth
    height = host.clientHeight
    if (!width || !height) return
    const ratio = Math.min(window.devicePixelRatio || 1, 3)
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, width, height)
    const bounds = values.flatMap(col => col.slice(start, end)).filter(valid)
    if (candles) {
      for (let i = start; i < end; i++) {
        if (candleAvailable(bars[i])) bounds.push(bars[i].low, bars[i].high)
      }
    }
    if (!bounds.length || width < 100 || height < 65) {
      text(tr('暂无可绘制的数据', 'No data to plot'), width / 2, height / 2, 'center', AXIS, 13)
      showTip()
      return
    }
    let lo = Math.min(...bounds), hi = Math.max(...bounds)
    if (dd) { hi = Math.max(0, hi); lo = Math.min(-.01, lo) }
    top = candles ? 27 : compact ? 10 : 14
    areaBottom = height - (compact ? 24 : 29)
    bottom = candles ? areaBottom - Math.max(42, height * .18) - 14 : areaBottom
    ticks = axisTicks(lo, hi, clamp(Math.round((bottom - top) / (compact ? 37 : 45)), 3, 6))
    const precision = Math.max(...ticks.map(v => String(v).split('.')[1]?.length || 0))
    const labels = ticks.map(t => number(t, Math.min(6, Math.max(precision, asPct ? 0 : 2))) + (asPct ? '%' : ''))
    const labelSize = compact ? 11 : 12
    ctx.font = labelSize + 'px ' + font
    left = Math.ceil(Math.max(...labels.map(l => ctx.measureText(l).width), candles ? (english() ? 48 : 38) : 22)) + 12
    right = width - (candles ? 12 : 7)
    const count = end - start
    dx = (right - left) / Math.max(1, candles ? count : count - 1)
    x = i => count === 1 ? (left + right) / 2 : left + (i - start + (candles ? .5 : 0)) * dx
    y = v => bottom - (v - ticks[0]) / (ticks.at(-1) - ticks[0]) * (bottom - top)
    ticks.forEach((v, i) => {
      const sy = Math.round(y(v)) + .5
      const baseline = !candles && !price && v === (asPct ? 0 : 1)
      path(left, sy, right, sy, baseline ? '#BFC6DE' : GUIDE, 1, baseline ? [4, 3] : [3, 4])
      text(labels[i], left - 10, sy, 'right', AXIS, labelSize)
    })
    dateAxis()
    if (candles) drawCandles()
    else {
      // Fill first so that no series can obscure another line.
      lines.forEach((l, j) => {
        if (l.fill) curve(values[j], l.color, 'fill')
      })
      for (let j = lines.length - 1; j >= 0; j--)
        curve(values[j], lines[j].color, 'stroke', lines[j].dashed, j === 0 ? 2.1 : 1.75)
    }
    // Resolve the cursor after layout: a reset/resize and pointer event can share a frame.
    if (hover !== -1) hover = indexAt(mouseX)
    const active = hover !== -1 ? hover : selected
    if (active >= start && active < end) crosshair(active)
    else showTip()
  }

  function dateAxis() {
    const count = end - start
    if (count === 1) {
      text(dates[start], x(start), areaBottom + 17, 'center')
      return
    }
    const monthly = count > 174
    const short = dates[start].slice(0, 4) === dates[end - 1].slice(0, 4) && !monthly
    const minGap = monthly ? 88 : short ? 74 : 104
    const sections = clamp(Math.floor((right - left) / minGap), 1, Math.min(9, count - 1))
    for (let i = 0; i <= sections; i++) {
      const at = start + Math.round(i * (count - 1) / sections)
      const date = dates[at]
      const label = monthly ? date.slice(0, 7) : short ? date.slice(5) : date
      const sx = i === 0 ? left : i === sections ? right : x(at)
      text(label, sx, areaBottom + (compact ? 15 : 18), i === 0 ? 'left' : i === sections ? 'right' : 'center', AXIS, compact ? 11 : 12)
    }
  }

  function curve(column, color, mode, dashed = false, thickness = 1.5) {
    const baseY = dd ? y(0) : bottom
    if (mode === 'fill') {
      const gradient = ctx.createLinearGradient(0, dd ? bottom : top, 0, baseY)
      ctx.fillStyle = color
      const hex = ctx.fillStyle
      if (!/^#[\da-f]{6}$/i.test(hex)) return
      gradient.addColorStop(0, hex + (dd ? '35' : '31'))
      gradient.addColorStop(.65, hex + '12')
      gradient.addColorStop(1, hex + '02')
      ctx.fillStyle = gradient
    } else {
      ctx.strokeStyle = color
      ctx.setLineDash(dashed ? [5, 4] : [])
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      ctx.lineWidth = thickness
    }
    for (const [from, to] of lineSegments(column, start, end)) {
      if (from === to - 1) {
        if (mode === 'stroke') dot(x(from), y(column[from]), 2.5, color)
        continue
      }
      ctx.beginPath()
      ctx.moveTo(x(from), y(column[from]))
      for (let i = from + 1; i < to; i++) ctx.lineTo(x(i), y(column[i]))
      if (mode === 'fill') {
        ctx.lineTo(x(to - 1), baseY)
        ctx.lineTo(x(from), baseY)
        ctx.closePath()
        ctx.fill()
      } else ctx.stroke()
    }
    ctx.setLineDash([])
    ctx.lineCap = 'butt'
  }

  function drawCandles() {
    const barWidth = clamp(dx * .69, 1, 27)
    const volumeTop = bottom + 28
    const maxVolume = Math.max(1, ...bars.slice(start, end).filter(candleAvailable).map(b => b.volume))
    path(left, volumeTop, right, volumeTop, GUIDE)
    path(left, areaBottom, right, areaBottom, GUIDE)
    text(tr('成交量', 'Volume'), left - 10, volumeTop + 3, 'right')
    text(volumeText(maxVolume), left - 10, volumeTop + 19, 'right')
    for (let i = start; i < end; i++) {
      const b = bars[i]
      const sx = x(i)
      if (i === selected) {
        ctx.fillStyle = chartColors.primary + '16'
        const band = Math.max(8, dx)
        ctx.fillRect(sx - band / 2, top - 9, band, areaBottom - top + 9)
      }
      if (!candleAvailable(b)) continue
      const color = candleColor(b)
      path(sx, y(b.high), sx, y(b.low), color, 1)
      ctx.fillStyle = color
      ctx.fillRect(sx - barWidth / 2, y(Math.max(b.open, b.close)), barWidth, Math.max(1, Math.abs(y(b.open) - y(b.close))))
      const vh = (areaBottom - volumeTop - 3) * (b.volume || 0) / maxVolume
      ctx.fillStyle = color + '8a'
      ctx.fillRect(sx - barWidth / 2, areaBottom - vh, barWidth, vh)
    }
    for (const line of overlays) curve(line.values, line.color, 'stroke', false, 1.65)
    const marks = []
    for (let i = start; i < end; i++) {
      for (const trade of tradeMap.get(dates[i]) || []) marks.push({ i, trade })
    }
    // Give the focused execution first choice of label position, then stack nearby badges.
    const placed = []
    marks.sort((a, b) => Number(b.i === selected) - Number(a.i === selected))
    for (const { i, trade } of marks) {
      const buy = trade.side === 'buy'
      const sx = x(i), anchor = y(buy ? bars[i].low : bars[i].high)
      const direction = buy ? 1 : -1
      const color = buy ? chartColors.up : chartColors.sell
      const radius = i === selected ? 11 : 9
      const candidates = [1, 2, 3, 4, 5].map(l => anchor + direction * (l * 21 - 3))
      const cy = candidates.find(c => c > radius && c < volumeTop - radius &&
        placed.every(m => Math.abs(m.x - sx) > 21 || Math.abs(m.y - c) > 20))
      if (cy === undefined) {
        // Dense views still distinguish buys (up) and sells (down) by shape.
        ctx.beginPath()
        ctx.moveTo(sx, anchor + direction * 2)
        ctx.lineTo(sx - 4, anchor + direction * 9)
        ctx.lineTo(sx + 4, anchor + direction * 9)
        ctx.closePath()
        ctx.fillStyle = color
        ctx.fill()
        continue
      }
      path(sx, anchor + direction * 2, sx, cy, color, 1)
      dot(sx, cy, radius, color, '#fff', i === selected ? 2.2 : 1.5)
      text(buy ? 'B' : 'S', sx, cy + .5, 'center', '#fff', 11, 700)
      placed.push({ x: sx, y: cy })
    }
  }

  function crosshair(i) {
    const sx = x(i)
    const activeDate = dates[i]
    const rows = []
    ctx.save()
    ctx.globalAlpha = .78
    path(sx, top, sx, areaBottom, '#737F9E', 1, [4, 3])
    if (hover !== -1 && mouseY != null && mouseY >= top && mouseY <= areaBottom)
      path(left, mouseY, right, mouseY, '#737F9E', 1, [4, 3])
    ctx.restore()
    if (candles) {
      const b = bars[i]
      if (!candleAvailable(b)) {
        const reason = b.status === 'invalid' ? tr('存档价格无效', 'Invalid archived price')
          : b.status === 'no_volume' ? tr('无量，原因未确认', 'No volume, cause unknown')
          : b.suspended ? tr('停牌', 'Suspended')
          : b.volume === 0 ? tr('无成交量', 'No volume') : tr('数据缺失', 'Missing data')
        showTip(sx, top + 3, activeDate, [[tr('行情', 'Quote'), reason]])
        return
      }
      const executions = tradeMap.get(activeDate) || []
      rows.push(...candleRows(b, overlays, i, executions))
      for (const t of executions) {
        dot(sx, y(t.price), 4, t.side === 'buy' ? chartColors.up : chartColors.sell)
      }
    } else {
      lines.forEach((line, j) => {
        const v = values[j][i]
        if (valid(v)) {
          ctx.save()
          ctx.globalAlpha = .13
          dot(sx, y(v), 7, line.color, null)
          ctx.restore()
          dot(sx, y(v), 4, line.color, '#fff', 1.7)
        }
        rows.push([line.label, asPct ? percent(v) : number(v, price ? 2 : 4), line.color])
      })
    }
    showTip(sx, top + 3, activeDate, rows)
  }

  function indexAt(px) {
    return clamp(start + Math.round((px - left) / dx - (candles ? .5 : 0)), start, end - 1)
  }
  function zoomTo(count, anchor = (start + end - 1) / 2, relative = .5) {
    count = clamp(Math.round(count), Math.min(8, total), total)
    const first = clamp(Math.round(anchor - relative * (count - 1)), 0, total - count)
    start = first
    end = first + count
    hover = -1
    update()
  }

  const pointers = new Map()
  let drag = null, pinch = null
  function begin(e) {
    if (!total || !dx || e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, e.clientX)
    if (pointers.size === 2) {
      const [a, b] = pointers.values()
      const offset = (a + b) / 2 - canvas.getBoundingClientRect().left
      pinch = { distance: Math.max(1, Math.abs(a - b)), count: end - start, anchor: indexAt(offset),
        relative: clamp((offset - left) / (right - left), 0, 1) }
      drag = null
    } else drag = { at: e.clientX, start, end, moved: false }
  }
  function move(e) {
    if (!total || !dx) return
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, e.clientX)
    if (pinch && pointers.size === 2) {
      const [a, b] = pointers.values()
      zoomTo(pinch.count * pinch.distance / Math.max(1, Math.abs(a - b)), pinch.anchor, pinch.relative)
      return
    }
    if (drag && (drag.moved || Math.abs(e.clientX - drag.at) > 4)) {
      drag.moved = true
      const length = drag.end - drag.start
      start = clamp(drag.start - Math.round((e.clientX - drag.at) / dx), 0, total - length)
      end = start + length
      hover = -1
      canvas.style.cursor = 'grabbing'
    } else {
      mouseX = e.offsetX
      hover = indexAt(mouseX)
      mouseY = e.offsetY
    }
    update()
  }
  function release(e) {
    if (!pointers.has(e.pointerId)) return
    if (drag && !drag.moved && e.type === 'pointerup' && e.pointerType === 'touch') {
      hover = -1
      selected = indexAt(e.offsetX)
    }
    pointers.delete(e.pointerId)
    drag = pinch = null
    canvas.style.cursor = 'crosshair'
    update()
  }
  function wheel(e) {
    if (!total || !dx || e.offsetX < left || e.offsetX > right) return
    e.preventDefault()
    const amount = Math.sign(e.deltaY)
    const count = end - start
    zoomTo(count * (amount > 0 ? 1.22 : .82), indexAt(e.offsetX), (e.offsetX - left) / (right - left))
  }
  function key(e) {
    if (!total) return
    if (e.key === 'Home') setRange(0)
    else if (e.key === 'Escape') {
      selected = hover = -1
      update()
    } else if (['+', '=', '-'].includes(e.key)) zoomTo((end - start) * (e.key === '-' ? 1.25 : .8))
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const dir = e.key === 'ArrowLeft' ? -1 : 1
      const i = hover !== -1 ? hover : selected
      selected = i >= start && i < end ? clamp(i + dir, 0, total - 1) : dir < 0 ? end - 1 : start
      if (selected >= end || selected < start) { start += dir; end += dir }
      hover = -1
      update()
    } else return
    e.preventDefault()
  }

  const controller = new AbortController()
  const events = {
    pointerdown: begin, pointermove: move, pointerup: release, pointercancel: release,
    pointerleave: () => { hover = -1; update() }, keydown: key,
    wheel, dblclick: () => setRange(0)
  }
  for (const [event, fn] of Object.entries(events))
    canvas.addEventListener(event, fn, { passive: false, signal: controller.signal })
  const observer = new ResizeObserver(update)
  observer.observe(host)
  if (options.focusDate) focus(options.focusDate)
  update()
  return {
    setRange, focus,
    destroy() {
      destroyed = true
      observer.disconnect()
      controller.abort()
      cancelAnimationFrame(pendingFrame)
      host.remove()
    }
  }
}
